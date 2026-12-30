# Source / license

The 9 built-in Codex pets under this directory are byte-identical copies of
`webview/assets/*.webp` extracted from the OpenAI Codex desktop app
(`OpenAI.Codex 26.1218.14179.0 (Windows x64)`, `app/resources/webview.asar`).
Copyright belongs to OpenAI. They are bundled here for local personal /
learning use as a 1:1 recreation; check the license before distributing the
plugin publicly. See `README.md` and `codex-pets.json` `source` for details.


## Dounai (10th built-in)

Dounai is an original character from the design pack in `docs/pet10-dounai/`
(references: `hero-dounai.png`, `states/*.png`, made 2026-12-29). The current assets are the designer-provided V1.4 atlas, preview and metadata
(`docs/pet10-dounai/dounai-spritesheet-v1.4.png`, preview, `.json`). Rows 0-8
are copied unchanged; rows 9-10 (head-turn look frames) are composed by
`scripts/prepare-dounai.mjs` so that pixels unchanged by the head turn match
the atlas idle cell exactly (body fixed).
