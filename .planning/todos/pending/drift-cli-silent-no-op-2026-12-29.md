# `sync.mjs` and `build.mjs` can do nothing and exit 0

Severity: low. Source: `.planning/audits/drift-2026-12-29.md` D11, checked at `9231583`.

## Evidence
`tools/sync.mjs:53` and `build.mjs:297` compare `import.meta.url` with the raw `argv[1]`, which differ on a symlinked path or one with a space. `test/pipeline.test.mjs:22-23` works around it.

## Do
Compare real paths: `realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)`. Test it through a symlink. `scripts/build-icons.mjs:54` handles spaces but not symlinks.
