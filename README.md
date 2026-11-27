# AIO Prop — Development Control Plane

**Portfolio:** AIO Prop Intelligence  
**Repository class:** PRODUCT_VENTURE — development implementation component  
**Visibility:** Private  
**Default branch:** main  
**Status:** Controlled development; not a production-readiness declaration.

## Purpose

This repository contains development implementation work for the AIO Prop control plane and supporting web/API surfaces. The current main tree includes a Next.js application, API routes, browser-side clients, diagnostic/E2E scripts, and GitHub Actions workflows.

It is not the global AIO Digital Office repository, not one of the 14 AIO Digital Office functional modules, and not by itself the complete AIO Prop product or its canonical business-data source.

## Product and data boundaries

- AIO Prop Intelligence is an independently governed product in the AIO portfolio.
- The AIO Prop Base Oficial remains the authoritative operational data source identified by the project documentation.
- Prop Web is the product/user experience surface; this repository contains development control-plane and supporting implementation components. The exact long-term split between Prop Web and this repository remains subject to canonical product architecture and ownership reconciliation.
- This repository must not silently become the source of truth for firm, program, rule, evidence, claim, freshness, corporate-event, or news records.
- AIO Digital Office provides ecosystem governance; it does not absorb AIO Prop product code or domain records.

## Current source map

Observed main-branch surfaces include:
- API routes for A2 and A2 session resources;
- authentication bridge routes and browser clients;
- health/live and operational canary endpoints;
- sync-status and Wave 2 auth-closure endpoints;
- browser E2E and diagnostic scripts;
- GitHub Actions workflows for browser and auth validation.

The presence of a route, script, or workflow does not prove that it is publicly exposed, connected to a provider, deployed, or safe for live use.

## External dependencies and security

The current implementation documentation references Google Sheets and a Google service account for the sync-status path. Environment variable names documented by the implementation are:
- `GOOGLE_SERVICE_ACCOUNT_EMAIL`
- `GOOGLE_PRIVATE_KEY`
- `AIO_PROP_BASE_SHEET_ID` (optional)
- `AIO_PROP_TRACE_SHEET` (optional)

Never commit secret values, private keys, tokens, personal data, or operational datasets. Do not configure credentials or execute provider calls based only on this README.

Before any external exposure or provider use, the relevant gates must demonstrate server-side authentication and authorization, tenant binding, restricted CORS, outbound destination controls, rate/quota limits, request/response caps, timeouts, audit evidence, honest readiness, and exact readback.

Neon is excluded from the AIO environment. Do not add Neon as an implementation dependency or configure a Neon project.

## Pull requests and evidence

Open pull requests and CI results are version- and SHA-specific. A successful workflow is evidence only for its exact commit, workflow, environment, and executed tests; it does not establish product acceptance, provider integration, security approval, merge readiness, or production readiness.

Current project documentation records unresolved security, identity, data-provenance, and provider-readiness gates. Keep affected PRs in their recorded HOLD/DRAFT disposition until the corresponding evidence and authority gates are closed.

## Working rules

- Preserve history, branches, PRs, and evidence.
- Prefer small, reviewable changes with explicit contracts and rollback plans.
- Do not expose preview or canary endpoints publicly without specific authorization and verified controls.
- Do not run live workflows, external calls, provider integrations, or paid services without the applicable approval.
- Distinguish APPROVED, IMPLEMENTED, TESTED, VERIFIED, and SYNCED.
- A README or static code inspection does not prove runtime behavior or production readiness.
