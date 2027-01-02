# EnvLens

![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)
![Node >= 18](https://img.shields.io/badge/node-%3E%3D18-brightgreen.svg)
![Zero dependencies](https://img.shields.io/badge/dependencies-zero-brightgreen.svg)
![Tests: node --test](https://img.shields.io/badge/tests-node%20--test-brightgreen.svg)

**Paste your .env files. See the drift. Your secrets never leave the tab.**

EnvLens is a local-first `.env` drift auditor. Paste 2–4 environment files
(`.env.example`, `.env.staging`, `.env.production`, …) and it shows a drift
matrix — which keys are present, missing, empty, or still placeholders in each
environment — plus a grouped issue list and a regenerated, synced
`.env.example`. Values are never displayed, stored, or sent anywhere: you only
ever see key names, statuses, and short fingerprints.

[Live demo](https://day7post.github.io/envlens/) · [中文说明](README.zh-CN.md) · [CI](https://github.com/day7post/envlens/actions/workflows/ci.yml)

![EnvLens demonstration matrix using synthetic example data](docs/screenshot.png)

## The pain

Every team with more than one environment knows these three scenes:

- **The new hire.** Day one, they copy `.env.example`, run the app, and it
  crashes on a variable that was added to production three months ago but never
  made it into the example. They spend the afternoon asking around for values
  nobody wants to paste into chat.
- **The silent rotation.** Someone rotates a secret in production. Staging
  still has the old one, the example still says `changeme`, and nobody finds
  out until a deploy fails — or worse, until staging quietly talks to the
  wrong service.
- **The drifting example.** `.env.example` is documentation that nobody
  maintains, because checking it against reality means opening three files
  full of secrets side by side and eyeballing them. So it rots, and every
  onboarding pays for it.

The fix sounds trivial — diff the files — until you remember the files are
full of production secrets.

## Why has this stayed unsolved for years?

- **You can't paste secrets into a random online tool.** Any "env diff"
  website asks you to hand over the exact thing you're trying to protect.
  Security-conscious teams rightly refuse, so the tool never gets used where
  it matters most.
- **SaaS secret managers want custody.** Vaults and hosted config services
  solve a bigger problem by taking ownership of your secrets — accounts,
  sync, access control, billing. That's a migration, not an audit. If all you
  want is "do my four files still agree?", it's massive overkill, and it still
  requires trusting a third party with production values.
- **Existing tools sync; they don't just audit.** Most `.env` utilities copy,
  encrypt, or deploy values between environments. Almost none answer the
  read-only question — *where have these files drifted apart?* — without
  moving the secrets somewhere.
- **`.env` has no standard format.** Quotes, `export` prefixes, inline
  comments, duplicate keys, whitespace that sneaks into a value — every parser
  makes slightly different choices, so naive line-by-line diffs produce noise
  instead of answers.

EnvLens takes the opposite approach: **audit only, locally, and never show a
value.** One HTML file you can open from disk, or a zero-dependency CLI for
scripts and CI. Nothing to install, nothing to trust with your secrets,
because the secrets never leave your machine.

## Features

- **Drift matrix** — every key × every environment, with `present` / `missing`
  / `empty` / `placeholder` status chips and a short fingerprint per value, so
  you can tell "same value" from "different value" without seeing either.
- **Issue detection**, grouped by severity:
  - `missing-key` (error) — in the reference set, absent elsewhere
  - `invalid-key` (error) — malformed lines, keys with dots/dashes, bad quotes
  - `empty-value`, `placeholder-value` (`changeme`, `TODO`, `your-…`, `xxx`, …)
  - `duplicate-key` — assigned twice; last one wins, but you should know
  - `type-mismatch` — e.g. `APP_PORT=8080` here, `APP_PORT=auto` there
    (types inferred: url, port, boolean, number, email, path, string)
  - `whitespace-value` — leading/trailing spaces hiding inside quotes
  - `extra-key` (info) — present somewhere, absent from the reference
- **Synced `.env.example` export** — union of all keys, type-appropriate
  placeholder values (`DATABASE_URL=postgres://user:password@localhost:5432/dbname`,
  `TOKEN=changeme`, …), comments omitted by default (opt in if needed). Assigned values
  are never copied into the export.
- **Markdown report export** — keys, statuses, and per-key comparison groups. Matching groups mean equal values without exposing value-derived digests. Review keys and environment names before sharing.
- **Masked editor** — pasted values are rendered as dots; the preview column
  shows only key names and fingerprints.
- **2–4 environments**, first set is the reference; add/remove sets freely.
- **Load demo** — fictional example/staging/production files with planted
  drift (missing, empty, duplicate, placeholder, type mismatch, whitespace,
  extra key) so you can see every issue type immediately.
- **Light / dark / auto theme**, responsive, keyboard accessible, works fully
  offline from a single file.
- **CLI** with CI-friendly exit codes (see below).

## How it works

```mermaid
flowchart LR
    subgraph Browser["index.html (single file, offline)"]
        UI["Audit / Matrix / Issues / Export UI"]
    end
    subgraph CLI["tools/envlens.mjs (Node >= 18)"]
        CMD["audit / example commands"]
    end
    subgraph Core["src/core.mjs (pure logic, no DOM, zero deps)"]
        P["parseEnv"]
        A["auditEnvSets"]
        B["buildExample"]
        R["renderReport"]
        F["fingerprint (FNV-1a)"]
    end
    UI --> P --> A
    CMD --> P
    A --> B
    A --> R
    A -.-> F
    B --> OUT1["synced .env.example<br/>(placeholders only)"]
    R --> OUT2["Markdown report<br/>(comparison groups)"]
```

The web page embeds the same core logic as `src/core.mjs` (a test verifies
they stay in sync), so the browser and the CLI always agree.

## Quick start

### In the browser (no install)

Open `index.html` in any modern browser — double-click it, serve it, or keep
it on a USB stick. It works from `file://`, fully offline. Click **Load demo**
to see planted drift, or paste your own 2–4 `.env` files (first one is the
reference) and hit **Run audit**.

### On the command line (Node >= 18, zero dependencies)

```sh
# Audit: prints a Markdown report; exit 1 if any errors (drift), else 0
node tools/envlens.mjs audit examples/.env.example examples/.env.staging examples/.env.production

# Generate a synced .env.example (placeholders only, never real values)
node tools/envlens.mjs example examples/.env.example examples/.env.staging examples/.env.production

node tools/envlens.mjs --help
```

Exit codes: `0` clean, `1` audit found errors, `2` bad usage or unreadable
input — so `audit` drops straight into CI as a drift gate.

### Run the tests

```sh
node --test
```

## Privacy model

EnvLens is built so that using it never requires trusting it:

- **Values are never displayed.** The editor masks input as dots; the matrix
  shows key names, statuses and local 8-hex-digit fingerprints (FNV-1a).
  Reports use per-key comparison groups instead of fingerprints.
- **Values are never stored.** The only thing persisted in `localStorage` is
  your theme choice. Pasted text lives in memory for the tab session only.
- **Values are never sent.** `index.html` has zero external references — no
  scripts, fonts, images, or analytics — and ships a Content-Security-Policy
  of `default-src 'none'`, so the page cannot make network requests even if
  it wanted to. Open it offline; audit your air-gapped production file.
- **Exports contain no real values.** The generated `.env.example` uses
  generic placeholders derived from inferred types; the Markdown report uses
  per-key equality groups. Comments are omitted by default because they may
  contain secrets. Opt in explicitly in the Export tab or with
  `example --include-comments`, and review the result.
- **Fingerprints are for comparison, not secrecy.** FNV-1a is fast and
  non-cryptographic; a short or guessable value could in principle be
  brute-forced from its fingerprint. Local screenshots of fingerprints can leak information. Do not share them;
  the report omits fingerprints, but key names and environment labels may
  still be sensitive. Review all exports before sharing.

## Project layout

```
index.html            single-file web app (embeds the core, zero external refs)
src/core.mjs          parser, auditor, example builder, report renderer
tools/envlens.mjs     zero-dependency Node CLI
tests/core.test.mjs   node --test suite
examples/             fictional demo env files with planted drift
```

## Roadmap

- [ ] `--json` output for the CLI (machine-readable audit for tooling)
- [ ] GitHub Action wrapper: fail PRs that drift from `.env.example`
- [ ] More placeholder patterns and per-key ignore rules (`.envlensignore`)
- [ ] Audit `docker-compose.yml` / Kubernetes `env:` blocks alongside `.env`
- [x] Screenshot + hosted demo page
- [ ] UI localization

Ideas and issues welcome — especially new drift patterns you've been bitten by.

## License

[MIT](LICENSE)
