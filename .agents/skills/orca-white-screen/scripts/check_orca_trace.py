#!/usr/bin/env python3
"""Summarize an Orca main.trace.ndjson for white-screen/boot-stall diagnosis.

Usage: python check_orca_trace.py [path-to-main.trace.ndjson]
Default path: %APPDATA%/orca/logs/main.trace.ndjson
"""
import json
import os
import sys
import datetime
import collections


def default_path():
    appdata = os.environ.get("APPDATA") or os.path.join(os.path.expanduser("~"), "AppData", "Roaming")
    return os.path.join(appdata, "orca", "logs", "main.trace.ndjson")


def main():
    path = sys.argv[1] if len(sys.argv) > 1 else default_path()
    if not os.path.isfile(path):
        print("trace not found:", path)
        return 1

    counts = collections.Counter()
    stalls = []
    loops = []
    last_events = []
    total = 0

    with open(path, "r", encoding="utf-8", errors="replace") as fh:
        for i, line in enumerate(fh):
            total = i + 1
            try:
                it = json.loads(line)
            except Exception:
                continue
            if not isinstance(it, dict):
                continue
            name = it.get("name", "")
            attrs = it.get("attributes", {})
            if not isinstance(attrs, dict):
                attrs = {}
            try:
                ts = int(it.get("startTimeUnixNano", 0)) // 1_000_000
            except Exception:
                ts = 0
            if attrs.get("breadcrumb.name"):
                counts[attrs["breadcrumb.name"]] += 1
            if name == "main_thread.stall" and attrs.get("kind") == "hang-watchdog":
                stalls.append((ts, attrs.get("stall.unresponsive_ms"), attrs.get("stall.tier")))
            if name == "eventLoop.stalls":
                loops.append((ts, attrs.get("eventLoop.maxGapMs")))
            if name in ("main_thread.stall", "eventLoop.stalls") or "renderer" in name or "bootstrap" in name:
                last_events.append((ts, name, attrs))

    print("trace:", path)
    print("events:", total)
    print("rendered boots:", counts.get("renderer_bootstrap_rendered", 0),
          "/ started:", counts.get("renderer_bootstrap_started", 0))
    for key in ("renderer_unresponsive", "renderer_hang_capture",
                "utility_worker_host_unavailable", "main_thread_stall_detected"):
        print(f"{key}: {counts.get(key, 0)}")
    print("main_thread.stall (hang-watchdog):", len(stalls))
    if stalls:
        vals = [s[1] for s in stalls if isinstance(s[1], (int, float))]
        if vals:
            ordered = sorted(vals)
            median = ordered[len(ordered) // 2]
            print(f"  median={median}ms max={max(vals)}ms")
        for ts, ms, tier in stalls[-5:]:
            t = datetime.datetime.fromtimestamp(ts / 1000).isoformat(sep=" ") if ts else "?"
            print("  last:", t, ms, "ms", tier)
    print("eventLoop.stalls (last 5 maxGapMs):")
    for ts, gap in loops[-5:]:
        t = datetime.datetime.fromtimestamp(ts / 1000).isoformat(sep=" ") if ts else "?"
        print("  ", t, gap)

    bootstraps_ok = (counts.get("renderer_bootstrap_started", 0) > 0 and
                     counts.get("renderer_bootstrap_started") == counts.get("renderer_bootstrap_rendered"))
    if not bootstraps_ok:
        print("verdict: INVESTIGATE - renderer did not bootstrap on every boot")
    elif stalls:
        print("verdict: renderer bootstraps matched; historical stalls present - compare the last stall timestamp with the latest boot")
    else:
        print("verdict: renderer bootstraps matched, no hang-watchdog stalls")
    return 0


if __name__ == "__main__":
    sys.exit(main())
