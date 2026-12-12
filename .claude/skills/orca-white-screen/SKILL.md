---
name: orca-white-screen
description: This skill should be used when the Orca desktop app opens blank/white, hangs on boot, crash-loops, or shows multi-second main-thread stalls on Windows. It covers the proven `--disable-gpu` fix (CPU rendering), renderer-bootstrap verification, cleanup of corrupt updater/lock/cache state, and boot-load mitigations for many registered repositories.
---

# Orca white screen, frozen boot, and GPU rendering

## Purpose

Restore a painted, responsive Orca desktop window on Windows. Prefer the proven fix — launch Orca with `--disable-gpu` from the shortcuts — and confirm it with renderer breadcrumbs before investigating deeper. Record the original fix credit: implemented by the Devin agent on 2026-12-11.

## When to use

- The Orca window opens white/blank, or paints then freezes.
- `orca status` reports the app running and runtime ready but the window is unusable.
- The trace shows `main_thread.stall`, `renderer_unresponsive`, `renderer_hang_capture`, or `utility_worker_host_unavailable`.
- Boot takes minutes with many repositories registered.

## Quick fix (do this first)

1. Add `--disable-gpu` to every Orca desktop shortcut (Desktop, Start Menu, taskbar). This forces stable CPU rendering and avoids depending on the GPU driver. Normal UI CPU cost is imperceptible.
2. Restart Orca from a modified shortcut.
3. Verify the flag on the live process:

   ```powershell
   Get-CimInstance Win32_Process -Filter "Name='Orca.exe'" |
     Where-Object { $_.CommandLine -notmatch '--type=' } |
     Select-Object ProcessId, CommandLine
   ```

   The main process should show `Orca.exe --disable-gpu`. Renderer children normally carry `--disable-gpu-compositing`.
4. Confirm paint and runtime health:

   ```powershell
   orca status
   ```

   Expect `appRunning: true`, `desktopWindowStatus: available`, `runtimeState: ready`, `runtimeReachable: true`.
5. Capture a screenshot of the window and read it. A correct result shows the full chat/sidebar UI, not a blank rectangle. Use `orca computer get-app-state --app pid:<PID> --window-id <ID> --json`, take the `result.screenshot.path`, then read that PNG.

Do not also add `--disable-software-rasterizer` solely to "be safe": with `--disable-gpu` it can remove the CPU fallback. Only use it if explicitly required and verified.

## Verify the renderer actually booted

Run `scripts/check_orca_trace.py` against `%APPDATA%\orca\logs\main.trace.ndjson`:

```powershell
python scripts/check_orca_trace.py "$env:APPDATA\orca\logs\main.trace.ndjson"
```

Interpretation:

- `renderer_bootstrap_started` and `renderer_bootstrap_rendered` counts should match the number of boots. Missing rendered = the entry module never ran (lazy-chunk/preload failure) → reload or reinstall.
- `renderer_unresponsive` / `renderer_hang_capture` = JS ran but the renderer hung → focus on GPU/compositing and stale GPU caches.
- `main_thread.stall` with `stall.unresponsive_ms` of 8–10 s = main process blocked; check the boot workload below.
- `eventLoop.stalls` `maxGapMs` of a few seconds after the fix is acceptable; 8–10 s is not.
- `utility_worker_host_unavailable` / `ready-timeout` for "Orca chat reader" or "background worker" = utility workers never became ready, usually downstream of main-thread stalls.

Detailed commands and interpretation are in `references/diagnosis.md`.

## If the screen is still blank after `--disable-gpu`

1. Move (do not delete) stale GPU/shader caches in `%APPDATA%\orca`: `GPUCache`, `GPUPersistentCache`, `DawnGraphiteCache`, `DawnWebGPUCache`, `ShaderCache`, `GrShaderCache`, `Code Cache`. Rename with a `.bak-<epoch>` suffix, then restart.
2. Check for an incomplete update. `%LOCALAPPDATA%\orca-updater\pending\` with a mismatched hash (seen with 1.4.305) can leave `resources/` missing. Remove the pending folder and reinstall with the official installer for the release from `https://github.com/stablyai/orca/releases`.
3. Remove orphan lock files from `%APPDATA%\orca\.profile-state-access\participants` and `candidates` — these belong to dead Orca processes and can block profile-state access.
4. Inspect the trace for `renderer_bootstrap_*` and `electron.process_gone` to distinguish a renderer that never started from one that died.

## Slow boot with many repositories

Do not unregister the repositories. Apply these settings in Orca UI (they persist in `%APPDATA%\orca\profiles\local-default\profile-state.db`, domain `settings`):

- **Settings → Git e Controle de Versão → Atualizações de PR**: `Manual` (`prAutoRefresh: "off"`).
- **Settings → Aparência → Mostrar Arquivos Ignorados pelo Git**: off (`showGitIgnoredFiles: false`). This avoids scanning vendored runtimes such as `.aiox-core` and caches.
- **Settings → Agentes**: keep only the agents actually used; disable the rest. Verify with `disabledTuiAgents`. Each enabled agent is probed for its model catalog at boot; 12 probes accumulated ~37 minutes in one trace.

The remaining core git sweep (`worktree list`, `remote`, `for-each-ref`) is an upstream regression, documented at `stablyai/orca#65083`. Verify local settings with:

```powershell
python -c "import sqlite3,json; c=sqlite3.connect(r'$env:APPDATA\orca\profiles\local-default\profile-state.db'); s=json.loads(c.execute(\"select payload from profile_state_documents where domain='settings'\").fetchone()[0]); print({k:s.get(k) for k in ('prAutoRefresh','showGitIgnoredFiles','disabledTuiAgents')})"
```

Prefer the UI toggles over direct DB writes while Orca is running, because the app can overwrite external DB edits on its next settings write.

## Verification checklist

- `orca status` → app running, window available, runtime ready/reachable.
- Shortcut/main process includes `--disable-gpu`.
- Screenshot shows a fully painted UI.
- `renderer_bootstrap_started` == `renderer_bootstrap_rendered` for the latest boot.
- No new `main_thread.stall` after the fix; recent `eventLoop.stalls` `maxGapMs` in the low seconds.
- Utility workers no longer emit `utility_worker_host_unavailable` on every startup.
