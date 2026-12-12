# Orca diagnostic reference (Windows)

## Paths

| Item | Path |
|---|---|
| Main trace | `%APPDATA%\orca\logs\main.trace.ndjson` |
| Daemon log | `%APPDATA%\orca\logs\daemon.log` |
| Profile settings | `%APPDATA%\orca\profiles\local-default\profile-state.db` → table `profile_state_documents`, domain `settings` |
| Pending update | `%LOCALAPPDATA%\orca-updater\pending\` |
| Install dir | `%LOCALAPPDATA%\Programs\orca\` |
| Stale participant locks | `%APPDATA%\orca\.profile-state-access\participants` and `candidates` |
| GPU/shader caches | `%APPDATA%\orca\GPUCache`, `GPUPersistentCache`, `DawnGraphiteCache`, `DawnWebGPUCache`, `ShaderCache`, `GrShaderCache`, `Code Cache` |

## Status and process flags

```powershell
orca status
orca status --json
Get-CimInstance Win32_Process -Filter "Name='Orca.exe'" |
  Select-Object ProcessId, CommandLine | Format-List
```

`--disable-gpu` must be on the main process (not just a renderer child). `orca status` can report `appVersion: 1.4.306` even when `Orca.exe` file metadata still shows `1.4.0`; that discrepancy alone is not a failure after a clean reinstall.

## Window screenshot via computer-use

```powershell
orca computer list-windows --app pid:<PID>
orca computer get-app-state --app pid:<PID> --window-id <ID> --max-elements 40 --json
```

Read the `result.screenshot.path` value from the JSON, then open that PNG. A blank window shows an empty/light rectangle with no sidebar or chat; a healthy window shows the full UI.

Coordinate clicks on Windows require `--restore-window` (foreground takeover). Ask the user before doing that. Semantic actions (`click --element-index`, `set-value`, `perform-secondary-action`) work in the background; toggles need `perform-secondary-action --action Toggle`, not `set-value`.

## Trace mining

`scripts/check_orca_trace.py` prints the useful summary. Manual queries:

### Renderer bootstrap

```python
import json, collections
c = collections.Counter()
for line in open(r"C:\Users\WFJA\AppData\Roaming\orca\logs\main.trace.ndjson", encoding="utf-8", errors="replace"):
    try: it = json.loads(line)
    except Exception: continue
    a = it.get("attributes", {})
    if isinstance(a, dict) and a.get("breadcrumb.name"):
        c[a["breadcrumb.name"]] += 1
for k in ("renderer_bootstrap_started", "renderer_bootstrap_rendered", "renderer_unresponsive", "renderer_hang_capture"):
    print(k, c.get(k, 0))
```

Equal counts for started/rendered mean each landed document executed its entry module. A started without rendered means JavaScript never ran (lazy chunk/preload failure).

### Main-thread stalls and worker readiness

```python
import json, datetime
stalls, workers = [], 0
for line in open(r"C:\Users\WFJA\AppData\Roaming\orca\logs\main.trace.ndjson", encoding="utf-8", errors="replace"):
    try: it = json.loads(line)
    except Exception: continue
    a = it.get("attributes", {})
    if it.get("name") == "main_thread.stall" and a.get("kind") == "hang-watchdog":
        stalls.append((a.get("stall.unresponsive_ms"), a.get("stall.tier")))
    if a.get("breadcrumb.name") == "utility_worker_host_unavailable":
        workers += 1
print("stalls", len(stalls), "last", stalls[-5:], "workers", workers)
```

Baseline from the incident: 88 stalls (median 9,576 ms, max 50,301 ms, ~988 s total), 112 `utility_worker_host_unavailable` events, 21 bootstraps.

### Boot git sweep and agent probes

A heavy boot shows `git.exec` spans (817 remote/worktree/config calls in the observed case) and `agentModelCatalog.discovery` spans. `prAutoRefresh: off`, `showGitIgnoredFiles: false` and disabling unused agents remove most of this noise; the remaining core sweep is tracked in `stablyai/orca#65083`.

## Cleanup commands

```powershell
# Incomplete/corrupt pending update
Remove-Item "$env:LOCALAPPDATA\orca-updater\pending" -Recurse -Force -ErrorAction SilentlyContinue

# Orphan profile-state locks from dead processes
Get-ChildItem "$env:APPDATA\orca\.profile-state-access" -Recurse -Force |
  Remove-Item -Recurse -Force -ErrorAction SilentlyContinue

# Rename (do not delete) stale GPU/shader caches
Get-ChildItem "$env:APPDATA\orca" -Directory |
  Where-Object { $_.Name -match '^(GPUCache|GPUPersistentCache|DawnGraphiteCache|DawnWebGPUCache|ShaderCache|GrShaderCache|Code Cache)$' } |
  ForEach-Object { Rename-Item $_.FullName "$($_.Name).bak-$( [int][double]::Parse((Get-Date -UFormat %s)) )" }
```

Never remove repositories registered in Orca just to speed up boot. Never kill Orca processes from inside an Orca-hosted agent session: that terminates the session itself.
