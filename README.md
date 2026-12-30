# dsh-companion-pet

[English](README.en.md) | 中文

灵感来自 Codex 的智能伙伴。

DeepSeek Harness（DSH）桌宠插件：在 DSH Web 窗口里悬浮一只伙伴宠物，随会话活动切换动画并显示气泡。

## 产品定位

与常见的宠物插件不同：其它宠物类插件通常以界面组件的形式**嵌在 DeepSeek Harness 内部**（slot、卡片或面板，受界面布局约束）；本插件的智能伙伴则以独立的顶层悬浮层**悬浮于 DSH 应用层之上**——不占用界面布局，可自由拖动、调整大小、隐藏/召唤，并随会话活动实时切换动作与气泡。

## 功能

- **随会话联动**：思考、等待、调用工具、审查、完成、失败等阶段自动切换到对应动作与气泡，悬停时切到跳跃动作；等待时会保持等待姿势并偶尔眨眼。空闲时保持呼吸与眨眼动画；鼠标移动时头部跟随视线，鼠标停下约 2 秒后回到 idle 动画。
- **展示思考过程**：模型思考时，宠物上方气泡实时滚动显示当前会话标题和模型的思考内容（推理过程）。
- **授权操作直达**：需要授权时，宠物下方直接出现「同意 / 拒绝」按钮，可在宠物上完成同意或拒绝，无需回到 DeepSeek Harness 页面操作。
- **10 只内置宠物**：9 只 Codex 原版宠物 + 豆奶 Dounai，可在设置页切换；支持拖动、调整大小、隐藏与召唤。
- **点击互动**：点击宠物摸头，增加亲密度。

## 包含内容

- Host 半区（`lib/index.js`）：`PetService`、会话事件投影、`/api/companion-pet/*` HTTP API、`/companion-pet-assets/*` 静态资源。
- Client 半区（`lib/client.js`）：悬浮宠物 `PetDockEntry`、`PetSprite` 帧播放器（Codex v2 播放语义）、设置页分区。
- 内置宠物：9 只 Codex 原版宠物（`assets/codex-pets/`，Codex 桌面端图集的逐字节拷贝；见该目录 `README.md`）加上 **豆奶 Dounai**（`dounai`，第 10 只内置宠物，使用 V1.4 图集 `dounai-spritesheet-v1.4.png`，已启用头部视线跟随）。

## 开发

```sh
pnpm install
pnpm typecheck
pnpm test
pnpm clean && pnpm build
pnpm check:dist
```

用 DSH 的插件管理器安装本 bundle（在插件页选择 **Add plugin**，或使用 `plugin_manager` 的 `install_bundle`，传入本目录的绝对路径）。

## API

- `GET /api/companion-pet/state[?current=<sessionId>]`
- `GET /api/companion-pet/pets`
- `POST /api/companion-pet/interact` `{kind: 'pet' | 'feed'}`
- `POST /api/companion-pet/set-visible` `{visible}`
- `POST /api/companion-pet/set-config` `{size?, right?, bottom?, bubbleScale?, visible?}`
- `POST /api/companion-pet/set-name` `{name}`
- `POST /api/companion-pet/set-pet` `{petId}`
- `POST /api/companion-pet/panel-action` `{id}`
- `POST /api/companion-pet/set-skin` `{skin?}`
- `GET /api/companion-pet/diagnostics`
- `GET /companion-pet-assets/<path>`

## 思考气泡

模型处于 `thinking` 阶段时，`state.thinking` 会携带 `agent/assistant-stream` 的实时 `reasoning-delta` 文本；宠物上方渲染一个三行滚动白色气泡（第 1 行为会话标题，下 2 行为思考文本，自动滚到最新一行）。

## 环境说明（DSH 0.3.0-rc.2 web profile）

本插件按实现文档开发，并针对 0.3.0-rc.2 的实际环境做了四处适配：

1. DSH 0.3.0-rc.2 没有 `activity/status` SessionEvent。状态变化改由官方会话事件（`turn/start`、`step/start`、`assistant/message`、`tool/call`、`tool/result`、`turn/end`）以及实时 `agent/assistant-stream` 投影得到；旧的 `activity/status` 输入仍做防御性兼容。
2. Web 部署以 `--host 192.168.1.4` 运行，页面请求来自局域网地址，手写 loopback-only 校验会把页面自己的请求 403 掉。路由改用 DSH `webServer` 的 auth 与 Connection trusted-host 准入（不做自定义 loopback 校验）。
3. 0.3.0-rc.2 这里没有 `webUiExtensions` 服务，设置页注册在 `settings.section` slot 上。
4. 本部署把 Web GUI 挂在路径前缀下（`https://<host>/app/fn-deepseek-harness/`），因此 client URL 以 `document.baseURI` 为基准解析（`src/client/urls.ts`），而不是从站点根开始的绝对路径——否则宠物图集请求会 404。

桌面悬浮壳部分（实现文档 §14）未实现，也无法在本机无显示环境的 Linux 上验证。
