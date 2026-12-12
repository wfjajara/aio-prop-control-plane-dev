---
name: wsl-xrdp-desktop
description: This skill should be used when setting up or troubleshooting a full XFCE desktop over XRDP on Ubuntu in WSL, including port conflicts, MobaXterm or Windows RDP connections, WSLg display variables, authentication, and disconnected sessions.
---

# Full XFCE Desktop on Ubuntu WSL with XRDP

## Purpose

Configure a persistent XFCE desktop session for Ubuntu running in WSL, accessed from Windows with an RDP client. Distinguish this from WSLg, which opens individual Linux GUI applications as Windows windows.

## Workflow

1. **Confirm the requested experience.** Use WSLg for individual GUI apps. Use XRDP for a complete XFCE desktop. Do not launch `xfce4-session` manually from a WSLg or MobaXterm shell to test XRDP; that shell may have a WSLg `DISPLAY` such as `wayland-0`, unrelated to the XRDP Xorg display.

2. **Inspect before changing.** Confirm the distro is Ubuntu, check whether systemd is active, and inspect current package, listener, service, and session-file state. Avoid reinstalling components that are already present.

   ```bash
   dpkg -l xrdp xorgxrdp xfce4 xfce4-session dbus-x11
   sudo systemctl is-active xrdp xrdp-sesman
   sudo ss -ltnp | grep -E ':(3389|3390)\b'
   ```

3. **Install only missing components.** The relevant packages are `xrdp`, `xorgxrdp`, `xfce4`, `xfce4-session`, and `dbus-x11`. Use the Ubuntu package manager only for packages shown as absent.

4. **Configure the XFCE session.** Preserve any existing user files unless their content has been inspected. For a standard XRDP XFCE session, set `~/.xsession` to:

   ```sh
   #!/bin/sh
   unset DBUS_SESSION_BUS_ADDRESS
   unset XDG_RUNTIME_DIR
   exec startxfce4
   ```

   Make it executable with `chmod 700 ~/.xsession`. Do not unset `DISPLAY`; XRDP must supply its own Xorg display.

5. **Allow XRDP to read its TLS key safely.** Add the `xrdp` service account to `ssl-cert`, restart the service so the new group membership applies, and verify key readability. Never make the private key world-readable.

   ```bash
   sudo adduser xrdp ssl-cert
   sudo -u xrdp test -r /etc/xrdp/key.pem
   ```

6. **Choose a loopback-only port.** Prefer `127.0.0.1` binding to avoid exposing RDP to the network. If port 3389 produces a Windows console-session error or an RDP attempt does not appear in XRDP logs, use an alternate port to avoid collision or incorrect localhost routing. The tested configuration for this setup was:

   ```ini
   port=tcp://127.0.0.1:3390
   ```

   Edit the `port` setting in the `[Globals]` section of `/etc/xrdp/xrdp.ini`; do not blindly replace unrelated settings. Restart and verify:

   ```bash
   sudo systemctl enable xrdp xrdp-sesman
   sudo systemctl restart xrdp xrdp-sesman
   sudo systemctl is-active xrdp xrdp-sesman
   sudo ss -ltnp | grep ':3390'
   ```

7. **Connect from Windows.** Create an actual **RDP** session, not Telnet or a WSL terminal. In MobaXterm, set host `127.0.0.1`, port `3390`, and the Linux username/password. Windows Remote Desktop uses `127.0.0.1:3390` in its Computer field. The port and address are separate fields in MobaXterm.

8. **Troubleshoot using fresh evidence.** After a real RDP attempt, inspect:

   ```bash
   sudo tail -n 40 /var/log/xrdp.log /var/log/xrdp-sesman.log
   ```

   An accepted RDP attempt should add a recent connection line to `xrdp.log`; session startup or authentication details should appear in `xrdp-sesman.log`. If timestamps stop at service startup, the client attempt has not reached that XRDP process; verify the client's protocol, host, port, and Windows listener before changing XFCE. `Test-NetConnection` tests only TCP; a resulting XRDP `header read error` is expected because it does not perform an RDP handshake. Do not treat old log entries as evidence about a later attempt.

9. **Handle WSL lifecycle.** XRDP packages, `/etc/xrdp/xrdp.ini`, and `~/.xsession` persist across WSL shutdowns. `wsl --shutdown` stops all running WSL distributions and processes; warn before using it. After reopening Ubuntu, ensure both XRDP services are active before connecting.

## Safety and scope

- Keep the listener bound to loopback unless the user explicitly needs LAN access and understands the exposure.
- Never use `chmod 777` on `/etc/xrdp/key.pem` or disable authentication to work around an error.
- Avoid repeatedly restarting services without a fresh log or a specific configuration change.
- Explain the difference between WSLg application windows and a full XRDP desktop in plain language.
