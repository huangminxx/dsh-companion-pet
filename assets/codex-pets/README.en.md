# dsh-companion-pet built-in pet asset pack (9 original Codex pets + Dounai, the 10th)

English | [中文](README.md)

Source of the first 9 pets: Codex desktop `webview.asar` → `webview/assets/*.webp` (`OpenAI.Codex 26.1218.14179.0 x64`), extracted 2026-12-29. All WebP files are **byte-identical copies** — no re-compression, resizing or transcoding (VP8L lossless). The 10th pet, Dounai, uses the designer-provided V1.7 atlas and metadata.

## Contents

| Path | Description |
|---|---|
| `codex-pets.json` | Machine-readable manifest: metadata for 10 pets (id / displayName / description), files, sizes, SHA-256, atlas geometry, per-frame durations of the 9 animations, `idleSlow`, playback rules, look-direction follow, status mapping |
| `spritesheets/` | 10 full v2 atlases: 1536×2288, 8 columns × 11 rows, 192×208 cells (first 9 `.webp`, Dounai `.png`) |
| `previews/` | 10 thumbnail preview strips: 1536×208, a pixel-identical crop of row 0 (idle row) of each full atlas (8 columns; idle uses columns 0–5, column 6 duplicates frame 0, column 7 is transparent) |
| `dounai-spritesheet-v1.7.json` | Original Dounai V1.7 manifest (geometry / frame counts / durations / `lookMode: "head-turn"`) |

## The 10 pets (selector order)

| # | id | name | description (original English) |
|---|---|---|---|
| 1 | `codex` | Codex | The original Codex companion. |
| 2 | `dewey` | Dewey | A calm companion for focused workspace days |
| 3 | `fireball` | Fireball | Hot path energy for fast iteration. |
| 4 | `hoots` | Hoots | A sharp-eyed owl for polished work in a blink. |
| 5 | `rocky` | Rocky | A steady rock when the diff gets large. |
| 6 | `seedy` | Seedy | Small green shoots for new ideas. |
| 7 | `stacky` | Stacky | A balanced stack for deep work. |
| 8 | `bsod` | BSOD | A tiny blue-screen gremlin. |
| 9 | `null-signal` | Null Signal | Quiet signal from the void. |
| 10 | `dounai` | Dounai | A fluffy cream cloud with a plumelike tail. |

(The first item in the Codex selector is "None", which turns the pet off — it is not a pet.)

## The 10th pet: Dounai

Dounai uses the designer-provided **V1.7** atlas and metadata: `dounai-spritesheet-v1.7.png` (1536×2288), `dounai-spritesheet-preview-v1.7.png` and `dounai-spritesheet-v1.7.json`.

- Rows 1–2 (atlas slots `running-right` / `running-left`) are the designer's V1.7 8-frame walking animation; every other row is pixel-identical to V1.4. The host can override the per-frame durations for these rows on the Dounai entry via `animationDurationsMs` in `codex-pets.json` (v1.7: `[160,140,130,120,120,160,150,140]`), while other pets keep the global default durations.
- The legacy V1.4 atlas / preview / manifest remain in the directory only so pages already open before an upgrade (still requesting the old URLs) keep working; `codex-pets.json` references only V1.7 and mixes no old assets.
- Rows 9–10 are the 16-direction head-turn look frames (`lookMode: "head-turn"`, `dir 0 = up`, clockwise in 22.5° steps): the body stays still and only the head turns toward the pointer.
- The idle blink frames (1 and 2) have their closed-eye duration halved at the product's request: 330ms each instead of 660ms, via Dounai's `idleSlowDurationsMs` override in `codex-pets.json`.
- The designer's waiting row (row 6) contained two tails: the big upright tail behind the body plus a curled tail in front. `scripts/prepare-dounai.mjs` removes the upright tail pixels and keeps the curled front tail only (≈35k pixels across the six frames);
- Pixels not changed by the head turn are normalized to the atlas idle cell by `scripts/prepare-dounai.mjs`, so the body stays pixel-identical to the idle frame while the pointer moves.

## Files and SHA-256

`codex-pets.json` is authoritative; the tables below are for manual verification.

### Full atlases `spritesheets/`

| Pet | File | Bytes | SHA-256 |
|---|---|---:|---|
| Codex | `codex-spritesheet-v6.91d39be3b9.webp` | 1650416 | `bcbfcc762ee9305d16a7564b45e5957159df7bbf3758f4acfc029a59fbe22ab9` |
| Dewey | `dewey-spritesheet-v5.d2cb68dd15.webp` | 1408284 | `431e2568a59d2d8dbe279508510b3c1418e008e86b941d0332a34164df1a67b1` |
| Fireball | `fireball-spritesheet-v5.c73ff9bc1f.webp` | 1542854 | `50afd11bf10b56ee9e9f856fc0596c0d34f4ae487aefaba9df4af920bf244877` |
| Hoots | `hoots-spritesheet-v8.8626efc137.webp` | 2091942 | `6bf86eea89fea27b99abec493d1479b9cfee9f4a5660d5ecbe585e188fa0121a` |
| Rocky | `rocky-spritesheet-v5.45f3490fe4.webp` | 1453032 | `3cc6c3bbe7f6fd480c760546273788b6883a14505273773d2ef73f3dc29487c8` |
| Seedy | `seedy-spritesheet-v10.416b218140.webp` | 1385558 | `ef2c392b94eca3388b023a013ff0384bb1ea373a39e1eb657999633341ecc3f3` |
| Stacky | `stacky-spritesheet-v6.04c610be72.webp` | 1453062 | `58defe4f1247b4754548c6a937b82d7e0f004c410f5a207c0b0672f68ac0962a` |
| BSOD | `bsod-spritesheet-v5.6810cf2a22.webp` | 1419844 | `2b06ab102028b72a32aa3bc237818d175d5aa32eb6e9c3117671b47b9093f8d8` |
| Null Signal | `null-signal-spritesheet-v7.3639c7a2de.webp` | 1042730 | `bd10db8a330e91f5797a8a2993a86ede5beff06c4de21aa9c7b62297c58f5c8c` |
| Dounai | `dounai-spritesheet-v1.7.png` | 1864471 | `8938ab709dc4714bc85b88cb9b11fe2d9d9477fe431db83a8482d0c9b2cb4af7` |

### Preview strips `previews/`

| Pet | File | Bytes | SHA-256 |
|---|---|---:|---|
| Codex | `codex-spritesheet-v6.5880a09496.webp` | 136832 | `466fbebcbf98660bbda6e82e1c50b896b5b339cdbadcc4873d049817b81da8e8` |
| Dewey | `dewey-spritesheet-v5.6ff28af5c9.webp` | 119422 | `36cf95de95b4b81a2871f10a71465eabf449007d003f46de6ab2414336c94d98` |
| Fireball | `fireball-spritesheet-v5.4a66db7800.webp` | 114322 | `a8dc95a0d93c30a3531c8a35244096d8ec456efb1f540f83c1b91f8245c8faf9` |
| Hoots | `hoots-spritesheet-v8.9770bf02e2.webp` | 194892 | `28edb97d937fe963cb2c6648f4e07637d833e9c06fa2519397d81a9f1994885c` |
| Rocky | `rocky-spritesheet-v5.7b5143e639.webp` | 122334 | `6a94f04eb802182c471c88fe202654d9c323cc43e8e8f4a618a05f9f85a721d9` |
| Seedy | `seedy-spritesheet-v10.4a8b1b7fb1.webp` | 111014 | `9445a3541e3289fb6f2f1a45bff94f7e9bc6283b28dce572fb454f5ba1f6147c` |
| Stacky | `stacky-spritesheet-v6.67f6d29eef.webp` | 123782 | `bd2c4c286a89cef41d53cff69c7f1e776ec6c2e0d641fa49c2d9849101f67b28` |
| BSOD | `bsod-spritesheet-v5.19b749cde9.webp` | 115202 | `4e7de9149a62c68e3ece5f2dbfa851165db34f000fbc8d3dc5797e37d26fb1fb` |
| Null Signal | `null-signal-spritesheet-v7.2f18d7123c.webp` | 82078 | `6b93fe4fabaab886246c7c09469f9bba0783974e964f6cd546b47bcc72404471` |
| Dounai | `dounai-spritesheet-preview-v1.7.png` | 119525 | `88b6aed2677d0794d97c8bb2e12b7633b7e606a316d7616486172398b1443d1e` |

## Verification

```sh
cd assets/codex-pets && sha256sum spritesheets/* previews/* | sort
```

PowerShell:

```powershell
Get-ChildItem -Recurse -Include *.webp,*.png | ForEach-Object { "{0}  {1}" -f (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLower(), $_.Name }
```

## Usage

`codex-pets.json` is the authoritative specification. Key points:

- Copy the whole pack to the plugin's `assets/codex-pets/`; do not change the bytes of the first 9 pets.
- The atlases are v2 (`spriteVersionNumber: 2`, 11 rows). Per-frame durations of the 9 animations, `idleSlow` ×6, the "play 3 times then idleSlow" rule, and the 16-direction look follow all come from `codex-pets.json`.
- All 10 are built-in; the default pet is `codex`; selector order: None, Codex, Dewey, Fireball, Hoots, Rocky, Seedy, Stacky, BSOD, Null Signal, Dounai.

## Source and license

- The first 9 asset sets were extracted from OpenAI's Codex desktop app (`webview.asar`, files under `webview/assets/`); copyright belongs to OpenAI. This pack is a 1:1 recreation for local personal / learning use only; confirm authorization or replace the assets before distributing the plugin publicly.
- Dounai is an original character for this project (designer V1.7 handoff); see `SOURCE.md`.
