# Changelog

All notable changes to EnvLens are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [0.1.0] - 2026-12-30

First release.

### Added

- Single-file web app (`index.html`): paste 2–4 `.env` files, see the drift
  matrix (present / missing / empty / placeholder), grouped issues, and export
  a synced `.env.example` or a Markdown report. Zero external references,
  `default-src 'none'` CSP, works fully offline from `file://`.
- Masked editor: values render as dots; only key names and short FNV-1a
  fingerprints are ever shown. `localStorage` persists only the theme.
- **Load demo** with fictional example/staging/production files containing
  planted drift of every issue type.
- Core library (`src/core.mjs`, pure logic, zero dependencies): `parseEnv`
  (comments, `export` prefix, single/double quotes, inline comments, duplicate
  and invalid-key detection), `fingerprint`, `inferType` (url / port /
  boolean / number / email / path / string / empty), `auditEnvSets`
  (missing-key, extra-key, empty-value, placeholder-value, duplicate-key,
  type-mismatch, whitespace-value, invalid-key), `buildExample` (union of
  keys, type-derived placeholders, reference comments preserved, never real
  values), and `renderReport` (keys, statuses, fingerprints only).
- CLI (`tools/envlens.mjs`, Node >= 18, zero dependencies):
  `audit` prints a Markdown report and exits 1 when errors are found (0 when
  clean, 2 on bad usage), `example` prints a synced `.env.example`,
  `--help` prints usage.
- Light / dark / auto theme, responsive layout, keyboard-accessible UI.
- Test suite (`node --test`) covering parser edge cases, duplicates,
  fingerprint stability, type inference, every audit issue code, example /
  report value-leak checks, web-page/core sync, and CLI exit codes.
- Fictional demo files under `examples/` and English + Simplified Chinese
  READMEs.
