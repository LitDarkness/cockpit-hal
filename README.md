# cockpit-hal

Add persistent `tmux` terminals to the Cockpit sidebar. The plugin comes with `btop` and `amdtop` presets and opens `btop` by default when you sign in from the Cockpit home page.

In **Terminal Manager**, enter a name and a startup command to create a sidebar entry and open its terminal. Select **Make default** to change the terminal that opens at sign-in. Sessions keep running on the server when you close the browser. After a server reboot, the terminal settings are preserved and the command starts again the next time you open the terminal.

## Installation

Install on the Cockpit server as the same Linux user you sign in with. The plugin requires Cockpit 360 or later, Python 3, Bash, `tmux`, and the `tmux-256color` terminfo entry. It was tested on Ubuntu 26.04 with Cockpit 360 and tmux 3.6.

Run the following from the root of the cloned repository to install the committed plugin files in your user directory. If the installation directory already exists, the command stops to preserve your terminal settings.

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

The presets expect `btop` at `/usr/bin/btop` and `amdtop` at `~/.local/bin/amdtop`. The following Cargo command installs the tested version of `amdtop`. See the [amdtop installation instructions](https://github.com/lhl/amdtop).

```bash
cargo install --locked amdtop --version 0.2.6 --root "$HOME/.local"
```

Sign in to Cockpit or refresh the page. **btop**, **amdtop**, and **Terminal Manager** appear under **System** in the sidebar.

## Sessions and configuration

- Startup commands run in Bash as the signed-in user, starting in that user's home directory.
- The terminals share a dedicated `cockpit-hal` tmux server. Run `tmux -L cockpit-hal list-sessions` to see active sessions.
- The installed `manifest.json` stores terminal names, startup commands, and the default terminal. Each new terminal also gets an HTML symlink in the installation directory. Back up the entire directory to preserve your configuration.

## Frontend dependencies

The repository includes prebuilt copies of `@xterm/xterm` 5.5.0 and `@xterm/addon-fit` 0.10.0. Their licenses are in the [vendor directory](vendor/).
