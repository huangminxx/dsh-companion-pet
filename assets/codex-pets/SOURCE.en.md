# Source / license

English | [中文](SOURCE.md)

## The 9 original Codex pets

The 9 built-in Codex pets under this directory are byte-identical copies of `webview/assets/*.webp` extracted from the OpenAI Codex desktop app (`OpenAI.Codex 26.1218.14179.0 (Windows x64)`, `app/resources/webview.asar`). Copyright belongs to OpenAI. They are bundled here for local personal / learning use as a 1:1 recreation; check the license before distributing the plugin publicly. See `README.md` and the `source` field of `codex-pets.json` for details.

## Dounai (10th built-in pet)

Dounai is an original character for this project, designed by the designer (reference `hero-dounai.png`, state concepts `states/*.png`, 2026-12-29). The current assets are the designer's V1.7 atlas, preview and metadata (`dounai-spritesheet-v1.7.png` / `dounai-spritesheet-preview-v1.7.png` / `dounai-spritesheet-v1.7.json`). Rows 1–2 (`running-right` / `running-left`) are the V1.7 walking frames; the other state rows are pixel-identical to V1.4; rows 9–10 (head-turn look frames) are composed by `scripts/prepare-dounai.mjs` so that pixels unchanged by the head turn match the atlas idle cell pixel-for-pixel (body fixed).
