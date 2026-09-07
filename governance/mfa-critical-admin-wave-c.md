# Critical-Admin MFA Readback — Governance Wave C

**Scope:** validation evidence only; no Production mutation.  
**Auth authority inspected:** Neon Auth / Better Auth on project `icy-recipe-58630437`, branch `development`.  
**Governance rule:** MFA cannot be inferred from password strength, OAuth, email OTP capability, or successful browser authentication.

## Provider/config readback

The authoritative Neon Auth configuration currently reports:

- auth provider: `better_auth`;
- email/password: enabled;
- sign-up: enabled;
- email verification on sign-up/sign-in: not required;
- email verification method available: OTP;
- shared Google OAuth provider configured;
- no exposed configuration field proving mandatory TOTP/WebAuthn/second-factor enforcement for critical-admin profiles.

The connected Neon control surface also exposes user roles and OAuth/trusted-domain controls, but no MFA/2FA enablement or enforcement action for this managed Better Auth integration.

## Negative gate

A critical-admin login cannot currently be proven to require two independent factors. Therefore:

- `PASSWORD + OPTIONAL_EMAIL_OTP_CAPABILITY` is **not** accepted as MFA evidence;
- OAuth presence is **not** accepted as MFA evidence;
- a successful login/browser E2E is **not** accepted as MFA evidence;
- D10 critical-admin MFA must remain `OPEN_SOURCE_FEASIBLE` until a real enforcement mechanism is configured and positive/negative tests prove it.

## Closure routes

Any one of these routes is acceptable only after evidence:

1. provider-managed MFA/2FA becomes available and is enabled for critical-admin roles;
2. application-owned Better Auth MFA plugin / TOTP / WebAuthn is implemented with server-side enrollment and enforcement;
3. an upstream identity provider with mandatory MFA is adopted for critical-admin identities, with policy readback and bypass-negative tests.

Required closure test: critical-admin without second factor must be denied; the same identity with valid second factor must succeed; recovery/bypass paths must be governed and audited.

**Wave C classification:** `OPEN_SOURCE_FEASIBLE` — capability gap materially evidenced; no false PASS asserted.
