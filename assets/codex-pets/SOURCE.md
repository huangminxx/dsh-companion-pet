# 来源与许可

[English](SOURCE.en.md) | 中文

## Codex 原版 9 只宠物

本目录下的 9 只内置 Codex 宠物是 `webview/assets/*.webp` 的逐字节拷贝，取自 OpenAI Codex 桌面端（`OpenAI.Codex 26.1218.14179.0 (Windows x64)`，`app/resources/webview.asar`）。版权归 OpenAI 所有。这里打包它们仅用于本机个人使用 / 学习目的的 1:1 复刻；对外分发插件前请确认授权或替换素材。详细清单与哈希见 `README.md` 与 `codex-pets.json` 的 `source` 字段。

## 豆奶 Dounai（第 10 只内置宠物）

豆奶是本项目的原创角色，设计稿由设计师提供（角色设定图 `hero-dounai.png`、各状态概念图 `states/*.png`，2026-12-29）。当前素材为设计师交付的 V1.7 图集、预览条与元数据（`dounai-spritesheet-v1.7.png` / `dounai-spritesheet-preview-v1.7.png` / `dounai-spritesheet-v1.7.json`）。第 1–2 行（`running-right` / `running-left`）为 V1.7 的行走帧，其余状态行与 V1.4 逐像素一致；第 9–10 行（头部转向 look 帧）由 `scripts/prepare-dounai.mjs` 合成，使未被头部转动改变的像素与图集 idle 单元格逐像素一致（身体固定）。
