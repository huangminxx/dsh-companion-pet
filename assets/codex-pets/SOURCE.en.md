# Source / license

English | [中文](SOURCE.md)

## The 9 original Codex pets

The 9 built-in Codex pets under this directory are byte-identical copies of `webview/assets/*.webp` extracted from the OpenAI Codex desktop app (`OpenAI.Codex 26.1218.14179.0 (Windows x64)`, `app/resources/webview.asar`). Copyright belongs to OpenAI. They are bundled here for local personal / learning use as a 1:1 recreation; check the license before distributing the plugin publicly. See `README.md` and the `source` field of `codex-pets.json` for details.

## Dounai (10th built-in pet)

Dounai is an original character for this project, designed by the designer (reference `hero-dounai.png`, state concepts `states/*.png`, 2026-12-29). The current assets are the designer's V1.4 atlas, preview and metadata (`dounai-spritesheet-v1.4.png` / `dounai-spritesheet-preview-v1.4.png` / `dounai-spritesheet-v1.4.json`). Rows 0–8 are used verbatim; rows 9–10 (head-turn look frames) are composed by `scripts/prepare-dounai.mjs` so that pixels unchanged by the head turn match the atlas idle cell pixel-for-pixel (body fixed).
