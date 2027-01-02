# Hand-written CRC-32 in the icon script

Severity: low. Source: `.planning/audits/drift-2026-12-29.md` D13, checked at `9231583`.

## Evidence
`scripts/build-icons.mjs:33-37`.

## Do
Use `crc32` from `node:zlib`, after confirming it exists on CI's Node 22. The icon file must stay byte-identical.
