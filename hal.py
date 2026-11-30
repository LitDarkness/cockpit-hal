"""Manage Cockpit HAL's per-user terminal registry and tmux sessions."""

import contextlib
import fcntl
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys
import tempfile

PACKAGE = Path(__file__).resolve().parent
MANIFEST = PACKAGE / "manifest.json"
TMUX = ["/usr/bin/tmux", "-L", "cockpit-hal", "-f", str(PACKAGE / "tmux.conf")]
MANAGER_PATH = "index.html"
CONFIG_KEY = "x-cockpit-hal"


@contextlib.contextmanager
def registry_lock():
    # Lock the same inode across manifest replacements, outside the served package.
    with (PACKAGE.parent / ".cockpit-hal.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        yield


def read_manifest():
    return json.loads(MANIFEST.read_text(encoding="utf-8"))


def save(manifest):
    config = manifest[CONFIG_KEY]
    menu = {"index": {"label": "终端管理", "order": -999}}
    for entry in config["terminals"]:
        terminal_id = entry["id"]
        menu[terminal_id] = {
            "label": entry["name"],
            "order": -1000 if terminal_id == config["default"] else -998,
        }
    manifest["menu"] = menu

    # The registry and sidebar entries are published in one atomic replacement.
    with tempfile.NamedTemporaryFile(
        dir=PACKAGE.parent, prefix=".cockpit-hal-", mode="w", encoding="utf-8", delete=False
    ) as output:
        tmp = Path(output.name)
        try:
            json.dump(manifest, output, ensure_ascii=False, indent=2)
            output.write("\n")
            output.close()
            tmp.replace(MANIFEST)
        finally:
            tmp.unlink(missing_ok=True)


def validate(name, command):
    name, command = name.strip(), command.strip()
    if not name or len(name) > 48 or any(not char.isprintable() for char in name):
        raise ValueError("终端名称须为 1–48 个可见字符。")
    if not command or len(command) > 2048 or "\0" in command:
        raise ValueError("请输入 1–2048 个字符的启动命令。")
    return name, command


def find_entry(config, terminal_id):
    for entry in config["terminals"]:
        if entry["id"] == terminal_id:
            return entry
    raise ValueError("该终端已删除或不存在。")


def tmux(*args, check=True):
    return subprocess.run(TMUX + list(args), check=check, capture_output=True, text=True)


def attach(terminal_id):
    with registry_lock():
        entry = find_entry(read_manifest()[CONFIG_KEY], terminal_id)
        if tmux("has-session", "-t", "=" + terminal_id, check=False).returncode != 0:
            size = os.get_terminal_size(0)
            tmux(
                "new-session", "-d", "-s", terminal_id, "-c", str(Path.home()),
                "-x", str(size.columns or 80), "-y", str(size.lines or 24),
                "--", "/bin/bash", "-lc", entry["command"],
            )
    os.execv(TMUX[0], TMUX + ["attach-session", "-t", "=" + terminal_id])


def update(action, args):
    with registry_lock():
        manifest = read_manifest()
        config = manifest[CONFIG_KEY]
        if action == "list":
            return config

        if action == "create":
            name, command = validate(*args)
            if any(entry["name"] == name for entry in config["terminals"]):
                raise ValueError("这个终端名称已经存在。")
            while True:
                terminal_id = "t-" + secrets.token_hex(6)
                page = PACKAGE / (terminal_id + ".html")
                try:
                    page.symlink_to(MANAGER_PATH)
                    break
                except FileExistsError:
                    pass
            config["terminals"].append({"id": terminal_id, "name": name, "command": command})
            config["default"] = config["default"] or terminal_id
            try:
                save(manifest)
            except Exception:
                page.unlink()
                raise
            return config

        terminal_id, = args
        entry = find_entry(config, terminal_id)
        if action == "default":
            config["default"] = terminal_id
            save(manifest)
        elif action == "delete":
            config["terminals"].remove(entry)
            if config["default"] == terminal_id:
                config["default"] = next((item["id"] for item in config["terminals"]), None)
            save(manifest)
            tmux("kill-session", "-t", "=" + terminal_id, check=False)
            (PACKAGE / (terminal_id + ".html")).unlink(missing_ok=True)
        else:
            raise ValueError("未知操作。")
        return config


def main():
    action, *args = sys.argv[1:]
    if action == "attach":
        terminal_id, = args
        if not re.fullmatch(r"btop|amdtop|t-[0-9a-f]{12}", terminal_id):
            raise ValueError("无效的终端 ID。")
        attach(terminal_id)
    else:
        print(json.dumps(update(action, args), ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except (OSError, subprocess.CalledProcessError, ValueError) as error:
        print(getattr(error, "stderr", None) or str(error), file=sys.stderr)
        sys.exit(1)
