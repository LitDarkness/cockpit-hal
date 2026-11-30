"use strict";

const $ = (id) => document.getElementById(id);
const terminalId = location.pathname.split("/").pop().replace(/\.html$/, "");
const homeRoute = "/cockpit-hal";
const registry = [
    "/bin/sh", "-c",
    'exec /usr/bin/python3 "${XDG_DATA_HOME:-$HOME/.local/share}/cockpit/cockpit-hal/hal.py" "$@"',
    "cockpit-hal",
];

function describe(error) {
    return error.message || error.problem || String(error);
}

async function backend(action, ...args) {
    return JSON.parse(await cockpit.spawn([...registry, action, ...args], { err: "message" }));
}

function openRoute(id) {
    cockpit.jump(id ? homeRoute + "/" + id : homeRoute);
}

async function setupManager() {
    $("manager").hidden = false;
    const bus = cockpit.dbus(null, { bus: "internal" });
    const form = $("create");
    const list = $("terminals");
    const status = $("manager-status");
    let busy = false;

    function showStatus(message) {
        status.textContent = message;
        status.hidden = !message;
    }

    function button(text, onClick) {
        const control = document.createElement("button");
        control.type = "button";
        control.textContent = text;
        control.addEventListener("click", onClick);
        return control;
    }

    function render(config) {
        list.replaceChildren();
        $("empty").hidden = config.terminals.length !== 0;
        for (const entry of config.terminals) {
            const item = document.createElement("li");
            const details = document.createElement("div");
            const name = button(entry.name, () => openRoute(entry.id));
            name.className = "link";
            const command = document.createElement("code");
            command.textContent = entry.command;
            details.append(name, command);

            const actions = document.createElement("div");
            actions.className = "actions";
            if (entry.id === config.default) {
                const marker = document.createElement("span");
                marker.className = "default-label";
                marker.textContent = "Default at sign-in";
                actions.append(marker);
            } else {
                actions.append(button("Make default", () => change("default", entry.id)));
            }
            actions.append(button("Delete", () => {
                if (window.confirm(`Delete "${entry.name}" and end its tmux session?`))
                    change("delete", entry.id);
            }));
            item.append(details, actions);
            list.append(item);
        }
    }

    async function change(action, ...args) {
        if (busy)
            return;
        busy = true;
        form.querySelector("button").disabled = true;
        showStatus("");
        try {
            const config = await backend(action, ...args);
            render(config);
            if (action === "create")
                form.reset();
            try {
                await bus.call("/packages", "cockpit.Packages", "Reload", []);
            } catch (error) {
                showStatus("Saved. Refresh Cockpit to update the sidebar.");
                return;
            }
            if (action === "create")
                openRoute(config.terminals.at(-1).id);
        } catch (error) {
            showStatus(describe(error));
        } finally {
            busy = false;
            form.querySelector("button").disabled = false;
        }
    }

    form.addEventListener("submit", (event) => {
        event.preventDefault();
        change("create", $("name").value, $("command").value);
    });
    try {
        render(await backend("list"));
    } catch (error) {
        showStatus(describe(error));
    }
}

async function setupTerminal() {
    $("terminal-page").hidden = false;
    $("manage").addEventListener("click", () => openRoute());
    const state = $("connection-state");
    const connectButton = $("connect");
    const screen = $("screen");

    try {
        const config = await backend("list");
        const entry = config.terminals.find(({ id }) => id === terminalId);
        if (!entry) {
            state.textContent = "This terminal no longer exists.";
            return;
        }
        $("terminal-title").textContent = entry.name;
    } catch (error) {
        state.textContent = describe(error);
        return;
    }

    const term = new Terminal({
        cursorBlink: true,
        fontFamily: "ui-monospace, SFMono-Regular, Consolas, monospace",
        fontSize: 14,
        scrollback: 5000,
        theme: { background: "#12161b", foreground: "#e5e9f0", cursor: "#e5e9f0" },
    });
    const fit = new FitAddon.FitAddon();
    term.loadAddon(fit);
    term.open(screen);
    let channel = null;
    let connecting = true;

    const windowSize = () => ({ rows: term.rows, cols: term.cols });
    const encoder = new TextEncoder();
    term.onData((input) => channel?.send(encoder.encode(input)));
    term.onResize(() => channel?.control({ command: "options", window: windowSize() }));

    function connectWhenVisible() {
        if (cockpit.hidden || !screen.clientWidth || !screen.clientHeight)
            return;
        fit.fit();
        if (!connecting)
            return;
        connecting = false;
        connectButton.hidden = true;
        state.textContent = "Connecting…";
        term.reset();
        const current = cockpit.channel({
            payload: "stream",
            spawn: [...registry, "attach", terminalId],
            pty: true,
            binary: true,
            environ: ["TERM=xterm-256color"],
            window: windowSize(),
        });
        channel = current;
        current.addEventListener("ready", () => {
            state.textContent = "";
            if (!cockpit.hidden)
                term.focus();
        });
        current.addEventListener("message", (_, bytes) => term.write(bytes));
        current.addEventListener("close", (_, options) => {
            channel = null;
            state.textContent = options.message || (options.problem
                ? cockpit.message(options.problem)
                : "The session ended or disconnected.");
            connectButton.hidden = false;
        });
    }

    connectButton.addEventListener("click", () => {
        connecting = true;
        connectWhenVisible();
    });
    new ResizeObserver(connectWhenVisible).observe(screen);
    cockpit.addEventListener("visibilitychange", connectWhenVisible);
    window.addEventListener("pagehide", () => channel?.close(), { once: true });
    connectWhenVisible();
}

if (terminalId === "index" || terminalId === "")
    setupManager();
else
    setupTerminal();
