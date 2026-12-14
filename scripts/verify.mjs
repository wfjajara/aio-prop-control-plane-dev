#!/usr/bin/env node
// Local gate for aio-prop-control-plane-dev: structure + Fase 0 guard + smoke tests.
// Mirrors what the CI workflow runs (build stays a separate step). Zero deps.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
let failed = 0;

function ok(name, cond, detail = "") {
  console.log(`${cond ? "OK" : "FAIL"}  ${name}${detail ? ` - ${detail}` : ""}`);
  if (!cond) failed++;
}

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: "utf8", ...opts });
  return { status: r.status ?? 1, stdout: r.stdout || "", stderr: r.stderr || "" };
}

// 1) required files (P1 standard surface). Workflows wave2-* ficam FORA do
//    required: dormentes em main (disparam so em pc-wave2-frontend-cutover-v1).
const required = [
  "README.md",
  "package.json",
  "package-lock.json",
  ".nvmrc",
  ".editorconfig",
  "CHANGELOG.md",
  "CONTRIBUTING.md",
  "SECURITY.md",
  "LICENSE",
  ".env.example",
  "app/page.js",
  "app/layout.js",
  "app/api/health/live/route.js",
  "scripts/verify.mjs",
  "scripts/README.md",
  "tests/smoke.test.mjs",
  "docs/README.md",
  "docs/operations/backlog.md",
  "docs/operations/verification.md",
  "docs/operations/env-baseline.md",
  "docs/operations/aiox-runtime.md",
  "docs/architecture/ARCHITECTURE.md",
  "docs/security/README.md",
  ".github/workflows/ci.yml",
  ".github/workflows/prc-wave1-browser-e2e.yml",
  ".github/dependabot.yml",
];
for (const rel of required) ok(`exists ${rel}`, fs.existsSync(path.join(root, rel)));

// 2) Fase 0 guard: scaffold closure endpoint must stay out of shipped code
ok(
  "scaffold route absent (app/api/wave2-auth-closure)",
  !fs.existsSync(path.join(root, "app", "api", "wave2-auth-closure", "route.js")),
);
const pageSrc = fs.existsSync(path.join(root, "app", "page.js"))
  ? fs.readFileSync(path.join(root, "app", "page.js"), "utf8")
  : "";
ok("page.js has no wave2-auth-closure reference", !pageSrc.includes("wave2-auth-closure"));

// 3) encoding guard: living docs must not contain literal '?' where an accented
// char was lost (the 2026-12-12 mojibake class seen in sibling repos).
const livingDocs = [
  "README.md",
  "CONTRIBUTING.md",
  "SECURITY.md",
  "docs/README.md",
  "docs/operations/backlog.md",
  "docs/operations/verification.md",
  "docs/operations/env-baseline.md",
  "docs/operations/aiox-runtime.md",
  "docs/architecture/ARCHITECTURE.md",
  "docs/security/README.md",
  "scripts/README.md",
  "CHANGELOG.md",
];

// 3b) docs index links must resolve (2026-12-13: gate passed ALL OK while
// docs/README.md linked a deliberately removed internal report).
{
  const indexPath = path.join(root, "docs", "README.md");
  const text = fs.existsSync(indexPath) ? fs.readFileSync(indexPath, "utf8") : "";
  const links = [...text.matchAll(/\]\((?!https?:|#)([^)]+)\)/g)].map((m) => m[1].split("#")[0]);
  const dead = links.filter((rel) => rel && !fs.existsSync(path.join(root, "docs", rel)));
  ok("docs/README.md local links resolve", text.length > 0 && dead.length === 0, dead.join(", "));
}
for (const rel of livingDocs) {
  const p = path.join(root, rel);
  if (!fs.existsSync(p)) continue;
  const text = fs.readFileSync(p, "utf8");
  ok(`no lost-accent mojibake in ${rel}`, !/[A-Za-z]\?[a-z]/.test(text));
}

// 4) .env must exist only as an untracked local file, never in git
const trackedEnv = run("git", ["ls-files", "--", ".env"], { cwd: root });
ok(".env not tracked by git", trackedEnv.status === 0 && trackedEnv.stdout.trim() === "");

// 5) smoke tests (structure/existence; behavioral tests are Fase 2)
const test = run(process.execPath, ["--test", "tests/smoke.test.mjs"], { cwd: root });
ok("node --test tests/smoke.test.mjs", test.status === 0, test.status === 0 ? "pass" : `exit ${test.status}`);
for (const line of String(test.stdout || "").split(/\r?\n/)) {
  if (/(tests|pass|fail|skipped|cancelled)\s+\d+/.test(line)) console.log(`  ${line.trim()}`);
}

console.log(failed === 0 ? "\nALL OK" : `\n${failed} CHECK(S) FAILED`);
process.exit(failed === 0 ? 0 : 1);
