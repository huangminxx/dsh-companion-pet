# dsh-companion-pet 内置宠物素材包（Codex 原版 9 只 + 豆奶 Dounai 第 10 只）

[English](README.en.md) | 中文

前 9 只的来源：Codex 桌面端 `webview.asar` → `webview/assets/*.webp`（`OpenAI.Codex 26.1218.14179.0 x64`），提取日期 2026-12-29。所有 WebP 均为**逐字节复制**，未重新压缩、缩放或转码（VP8L 无损）。第 10 只豆奶使用设计师提供的 V1.7 图集与元数据。

## 目录

| 路径 | 内容 |
|---|---|
| `codex-pets.json` | 机器可读清单：10 只宠物的元数据（id / displayName / description）、文件、字节数、SHA-256、图集几何、9 个动画的逐帧时长、`idleSlow`、播放规则、视线跟随、状态映射 |
| `spritesheets/` | 10 张全量 v2 图集：1536×2288，8 列 × 11 行，单元格 192×208（前 9 只 `.webp`，豆奶 `.png`） |
| `previews/` | 10 张缩略预览条：1536×208，即全量图集第 0 行（idle 行）的像素级裁剪（8 列；idle 动画只用 0–5 列，第 6 列是第 0 帧的重复备用帧，第 7 列透明） |
| `dounai-spritesheet-v1.7.json` | 豆奶 V1.7 图集的原始清单（几何 / 帧数 / 时长 / `lookMode: "head-turn"`） |

## 10 只宠物（选择器顺序）

| # | id | 名称 | description（英文原文） |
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

（Codex 选择器第一项是“无”，表示关闭宠物，不是宠物。）

## 第 10 只：豆奶 Dounai

豆奶使用设计师提供的 **V1.7** 图集与元数据：`dounai-spritesheet-v1.7.png`（1536×2288）、`dounai-spritesheet-preview-v1.7.png` 与 `dounai-spritesheet-v1.7.json`。

- 第 1–2 行（图集槽位 `running-right` / `running-left`）为设计师 V1.7 的 8 帧行走动画；其余行与 V1.4 逐像素一致。宿主可在 `codex-pets.json` 的豆奶条目用 `animationDurationsMs` 覆盖这两行的逐帧时长（v1.7：`[160,140,130,120,120,160,150,140]`），其他宠物仍用全局默认时长；
- 旧版 V1.4 图集 / 预览 / 清单仍保留在目录中，仅用于兼容升级前已打开、仍按旧 URL 取图的页面；`codex-pets.json` 只引用 V1.7，不混用旧素材；
- 第 9–10 行为 16 方向头部转向 look 帧（`lookMode: "head-turn"`，`dir 0 = 正上`，顺时针每 22.5° 一档）：身体保持不动，只有头部转向鼠标；
- idle 眨眼帧（第 1、2 帧）的闭眼时长按产品要求减半：每帧 330ms（原 660ms），通过 `codex-pets.json` 里豆奶的 `idleSlowDurationsMs` 覆盖；
- 等待行（第 6 行）原画里同时画了背后竖起的大尾巴和身前盘起的尾巴（两个尾巴）；已由 `scripts/prepare-dounai.mjs` 去掉背后竖起的尾巴，只保留身前盘起的尾巴（共移除约 3.5 万像素，6 帧一致）；
- 未随头部转动改变的像素已由 `scripts/prepare-dounai.mjs` 对齐到图集 idle 单元格，确保鼠标转动时身体与 idle 逐像素一致。

## 文件与 SHA-256

完整数据以 `codex-pets.json` 为准，下面便于人工核对。

### 全量图集 `spritesheets/`

| 宠物 | 文件 | 字节 | SHA-256 |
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

### 预览条 `previews/`

| 宠物 | 文件 | 字节 | SHA-256 |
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

## 校验

```sh
cd assets/codex-pets && sha256sum spritesheets/* previews/* | sort
```

PowerShell：

```powershell
Get-ChildItem -Recurse -Include *.webp,*.png | ForEach-Object { "{0}  {1}" -f (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLower(), $_.Name }
```

## 使用

完整规格以 `codex-pets.json` 为准。要点：

- 整包拷到插件 `assets/codex-pets/`，前 9 只字节不要改；
- 图集是 v2（`spriteVersionNumber: 2`、11 行），9 个动画的逐帧时长、idleSlow ×6、播 3 遍接 idleSlow、16 方向视线跟随都以 `codex-pets.json` 为准；
- 10 只全部内置，默认宠物 `codex`，选择器顺序：无、Codex、Dewey、Fireball、Hoots、Rocky、Seedy、Stacky、BSOD、Null Signal、Dounai。

## 来源与许可

- 前 9 套素材取自 OpenAI Codex 桌面端自带的 `webview.asar`（`webview/assets/` 下对应文件），版权归 OpenAI。本素材包仅用于本机个人使用 / 学习目的的 1:1 复刻；对外分发插件前请确认授权或替换素材。
- 豆奶 Dounai 为本项目原创角色（设计师 V1.7 交接素材），详见 `SOURCE.md`。
