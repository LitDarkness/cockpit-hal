# cockpit-hal

在 Cockpit 侧栏添加由 `tmux` 保持运行的终端。预置 `btop` 和 `amdtop`，从 Cockpit 首页登录时默认打开 `btop`。

在「终端管理」里输入名称和启动命令，即可创建并打开一个新的侧栏终端。点「设为默认」可以更改登录落地页。关闭浏览器后，会话仍在服务器上运行。服务器重启后，终端配置会保留，下次打开时会重新执行启动命令。

## 安装

在 Cockpit 服务器上，以平常登录 Cockpit 的 Linux 用户运行。插件需要 Cockpit 360 或更新版本、Python 3、Bash、`tmux` 和 `tmux-256color` terminfo 条目。已在 Ubuntu 26.04、Cockpit 360 和 tmux 3.6 上验证。

在克隆的仓库根目录运行以下命令，将已提交的插件文件安装到用户目录。安装目录已存在时，`mkdir` 会报错并停止，保留已配置的终端。

```bash
(
    set -euo pipefail
    package_dir="${XDG_DATA_HOME:-$HOME/.local/share}/cockpit/cockpit-hal"
    mkdir -p -- "$(dirname -- "$package_dir")"
    mkdir -- "$package_dir"
    git archive HEAD -- manifest.json index.html btop.html amdtop.html \
        hal.css hal.js hal.py tmux.conf vendor | tar -xf - -C "$package_dir"
    cockpit-bridge --packages | grep -F cockpit-hal
)
```

`btop` 预置项使用 `/usr/bin/btop`。`amdtop` 预置项使用 `~/.local/bin/amdtop`，可以按 [amdtop 上游说明](https://github.com/lhl/amdtop) 安装，也可以用 Cargo 安装已验证的版本。

```bash
cargo install --locked amdtop --version 0.2.6 --root "$HOME/.local"
```

登录或刷新 Cockpit 后，侧栏的「系统」下会出现 `btop`、`amdtop` 和「终端管理」。

## 会话与配置

- 启动命令由登录用户的 Bash 执行，工作目录为用户主目录。
- 各终端使用专用的 `cockpit-hal` tmux 服务。可用 `tmux -L cockpit-hal list-sessions` 查看正在运行的会话。
- 安装目录里的 `manifest.json` 保存终端名称、命令和默认项，新增终端也会在安装目录生成对应的 HTML 符号链接。备份配置时保存整个安装目录。

## 前端依赖

仓库包含 `@xterm/xterm` 5.5.0 和 `@xterm/addon-fit` 0.10.0，无需 Node.js 构建。相应许可见 [vendor](vendor/) 目录。
