# RPO / PITR Route Readback — Governance Wave C

**Scope:** no Production mutation; no snapshot deletion; no destructive cleanup.  
**Neon project:** `aio-prop-control-plane-dev` / `icy-recipe-58630437`.

## Authoritative provider readback

- Project history retention: `21600` seconds (**6 hours**).
- Existing manual snapshot retained: `snap-noisy-smoke-ac02ikne` (`jarvis-v2-pv1-root-backup-20260906`).
- Existing restore drill remains authoritative and recorded an 8-second control-plane restore upper bound.
- Current `development` branch snapshot schedule readback was empty before Wave C.
- Wave C attempted to configure a non-destructive daily snapshot schedule while retaining the existing snapshot; Neon returned: `backup schedule creation is not enabled for this project`.
- A fresh marker snapshot/restore path remains constrained by the current snapshot capacity/quota; Wave C did not delete or overwrite the existing snapshot.

## Route decision

The recovery architecture is now explicit:

1. **Short-window PITR capability:** provider history retention exists for 6 hours, but the currently exposed ChatGPT/Neon action surface does not provide timestamp-based branch restore; available restore action is snapshot-based.
2. **Durable recovery point:** snapshot + isolated restore is the currently executable route and has already proven restore completion.
3. **Fresh RPO measurement:** requires either an additional snapshot slot or provider/plan support for scheduled snapshots / timestamp PITR through an authorized surface.
4. **No destructive workaround:** deleting the existing backup merely to obtain a test slot is prohibited by Wave C.

## Classification

- Observed RTO evidence: **present** (8-second upper bound from the prior drill).
- Provider history window: **present** (6 hours).
- Fresh measured RPO/data-loss bound: **not yet proven**.
- Automatic backup schedule: **not enabled for this project**.

Therefore D10 observed RPO/RTO remains `OPEN_SOURCE_FEASIBLE`, but the blocker is now narrowed to provider capacity/feature access rather than an undefined recovery design.

**Closure condition:** obtain an additional safe recovery-point mechanism without deleting the retained snapshot, write a known committed marker, create/identify its recovery point, restore to an isolated branch, verify the marker and record recovery timestamps + measured data-loss bound.
