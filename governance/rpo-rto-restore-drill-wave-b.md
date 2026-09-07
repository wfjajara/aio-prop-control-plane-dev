# Restore Drill / Observed RPO-RTO Readback — Governance Wave B

**Scope:** evidence-only; no Production DB mutation.  
**Neon project:** `aio-prop-control-plane-dev` / `icy-recipe-58630437`.

## Existing authoritative restore evidence

- Manual snapshot: `snap-noisy-smoke-ac02ikne` (`jarvis-v2-pv1-root-backup-20260906`).
- Snapshot created: `2026-09-06T17:50:53Z`.
- Restored/default branch `development` records `restore_status=finalized` and `restored_from=snap-noisy-smoke-ac02ikne`.
- Restored branch creation/state timestamp: `2026-09-06T17:51:01Z`.
- Observed control-plane restore interval from snapshot creation to restored branch ready: **8 seconds upper bound**.

This is valid evidence that the restore operation completed and gives an observed RTO control-plane upper bound for that drill. It is not equivalent to an externally validated Production RTO objective.

## RPO measurement attempt in Wave B

Wave B attempted to create a fresh marker-based snapshot/restore drill without touching Production:

1. A dedicated child validation branch was created and RBAC hardening was tested there.
2. Neon rejected snapshot creation from that child branch because snapshots are allowed only on root branches.
3. A marker row was then written on the existing isolated root restore-drill branch (`jarvis-v2-pv1-restore-drill (1)`), committed at `2026-09-07T21:22:17.129Z`.
4. Neon rejected a new snapshot because the account snapshot limit is already exhausted.

No existing snapshot was deleted or overwritten because destructive cleanup was not authorized.

## Classification

- **Observed RTO:** recorded — 8s upper bound for the prior restore drill.
- **Observed RPO/data-loss bound:** still **not fully measured** because a fresh marker could not be snapshotted and restored under the current snapshot quota.
- **Automatic snapshot schedule:** none configured on the current `development` branch (`schedule=[]`).

Therefore the combined D10 observed RPO/RTO requirement remains `OPEN_SOURCE_FEASIBLE`; its distance is reduced to a single evidence blocker: obtain one additional snapshot slot (or an authority-approved alternate PITR drill), snapshot a known committed marker, restore it to an isolated branch, and verify zero committed-marker loss plus measured recovery timestamps.
