// Smoke gate: this repo previously had no executable test entrypoint.
// Asserts the Next.js skeleton + AIOX runtime footprint are intact.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('package.json parses and identifies the app', () => {
  const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.name, 'aio-prop-control-plane-dev');
  assert.ok(pkg.scripts?.test, 'package.json must expose a test script');
});

test('Next.js app skeleton is present', () => {
  assert.ok(existsSync(path.join(root, 'app', 'page.js')), 'app/page.js missing');
  assert.ok(existsSync(path.join(root, 'app', 'layout.js')), 'app/layout.js missing');
  assert.ok(existsSync(path.join(root, 'app', 'api', 'health')), 'app/api/health route missing');
});

test('scaffold closure endpoint stays removed (Fase 0, 2026-12-12)', () => {
  assert.ok(
    !existsSync(path.join(root, 'app', 'api', 'wave2-auth-closure', 'route.js')),
    'app/api/wave2-auth-closure must not ship in production code',
  );
  const page = readFileSync(path.join(root, 'app', 'page.js'), 'utf8');
  assert.ok(!page.includes('wave2-auth-closure'), 'app/page.js must not reference the closure scaffold');
});

test('security hardening guards stay in place (2026-12-13)', () => {
  const nextConfig = readFileSync(path.join(root, 'next.config.mjs'), 'utf8');
  for (const header of ['Strict-Transport-Security', 'X-Content-Type-Options', 'X-Frame-Options']) {
    assert.ok(nextConfig.includes(header), `next.config.mjs must set ${header}`);
  }
  const bridge = readFileSync(path.join(root, 'app', 'auth-bridge', 'page.js'), 'utf8');
  assert.ok(!bridge.includes("|| '*'"), 'auth-bridge must not fall back to postMessage target *');
  const authRoute = readFileSync(path.join(root, 'app', 'api', 'auth', '[...path]', 'route.js'), 'utf8');
  assert.ok(authRoute.includes('AUTH_PATH_REJECTED'), 'auth proxy must reject ./.. segments');
  for (const rel of ['app/api/auth/[...path]/route.js', 'app/api/a2/[resource]/route.js', 'app/api/a2-session/[resource]/route.js']) {
    const src = readFileSync(path.join(root, rel), 'utf8');
    assert.ok(!src.includes('String(error?.message'), `${rel} must not leak upstream error messages to clients`);
  }
});

test('AIOX runtime manifest is installed', () => {
  assert.ok(
    existsSync(path.join(root, '.aiox-core', 'install-manifest.yaml')),
    '.aiox-core/install-manifest.yaml missing',
  );
});
