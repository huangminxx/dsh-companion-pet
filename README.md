# dsh-companion-pet

[English](README.en.md) | 中文

灵感来自 Codex 的智能伙伴。

DeepSeek Harness（DSH）桌宠插件：宠物随会话活动切换动画并显示气泡；在 DSH Desktop 桌面端，它会以独立的透明置顶悬浮窗显示，**始终盖在其他应用之上**（DSH 最小化后也不会消失）。

## 产品定位

与常见的宠物插件不同：其它宠物类插件通常以界面组件的形式**嵌在 DeepSeek Harness 内部**（slot、卡片或面板，受界面布局约束）；本插件的智能伙伴在 DSH Desktop 上会拉起自己的**跨应用悬浮窗**（独立 Electron 进程），不占用 DSH 界面布局，DSH 最小化或被其他应用盖住时宠物仍然是桌面上最顶层的透明窗口；在网页/无桌面环境则继续以内嵌顶层悬浮层显示。两种形态都可自由拖动、调整大小、隐藏/召唤，并随会话活动实时切换动作与气泡。

## 功能

- **随会话联动**：思考、等待、调用工具、审查、完成、失败等阶段自动切换到对应动作与气泡，悬停时切到跳跃动作；等待时会保持等待姿势并偶尔眨眼。空闲时保持呼吸与眨眼动画；鼠标移动时头部跟随视线，鼠标停下约 2 秒后回到 idle 动画。
- **展示思考过程**：模型思考时，宠物上方气泡实时滚动显示当前会话标题和模型的思考内容（推理过程）。
- **授权操作直达**：需要授权时，宠物下方直接出现「同意 / 拒绝」按钮，可在宠物上完成同意或拒绝，无需回到 DeepSeek Harness 页面操作。
- **10 只内置宠物**：9 只 Codex 原版宠物 + 豆奶 Dounai，可在设置页切换；支持拖动、调整大小、隐藏与召唤。
- **点击互动**：点击宠物摸头，增加亲密度。
- **跨应用桌面悬浮（Windows DSH Desktop）**：宠物是透明、无边框、始终置顶的独立窗口，不占任务栏、不抢焦点；鼠标在宠物外可穿透到下方应用；DSH 最小化后仍悬浮在其他应用之上；支持拖动并记住位置、透明度、隐藏/召唤。

## 包含内容

- Host 半区（`lib/index.js`）：`PetService`、会话事件投影、`/api/companion-pet/*` HTTP API、`/companion-pet-assets/*` 静态资源。
- Client 半区（`lib/client.js`）：悬浮宠物 `PetDockEntry`、`PetSprite` 帧播放器（Codex v2 播放语义）、设置页分区、授权桥接。
- 桌面悬浮壳（`shell/` + `src/shell-supervisor.ts`）：独立的 Electron 窗口进程；Windows x64 首次使用时自动下载并校验 Electron 运行时，之后从 `$DSH_HOME/companion-pet-shell/win32-x64/` 启动。
- 内置宠物：9 只 Codex 原版宠物（`assets/codex-pets/`，Codex 桌面端图集的逐字节拷贝；见该目录 `README.md`）加上 **豆奶 Dounai**（`dounai`，第 10 只内置宠物，使用 V1.7 图集 `dounai-spritesheet-v1.7.png`，运行命令（`tool`）阶段使用的 `running-right` / `running-left` 行已替换为 V1.7 行走帧，并启用头部视线跟随）。

## 开发

```sh
pnpm install
pnpm typecheck
pnpm test
pnpm clean && pnpm build
pnpm check:dist
```

用 DSH 的插件管理器安装本 bundle（在插件页选择 **Add plugin**，或使用 `plugin_manager` 的 `install_bundle`，传入本目录的绝对路径）。在 Windows DSH Desktop 上启用后，首次会自动准备桌面悬浮壳（需要网络下载 Electron 运行时）。

## API

- `GET /api/companion-pet/state[?current=<sessionId>]`
- `GET /api/companion-pet/pets`
- `POST /api/companion-pet/interact` `{kind: 'pet' | 'feed'}`
- `POST /api/companion-pet/set-visible` `{visible}`
- `POST /api/companion-pet/set-config` `{size?, right?, bottom?, bubbleScale?, visible?, surface?, position?, opacity?, hideOnFullscreen?}`
- `POST /api/companion-pet/set-name` `{name}`
- `POST /api/companion-pet/set-pet` `{petId}`
- `POST /api/companion-pet/panel-action` `{id}`
- `POST /api/companion-pet/set-skin` `{skin?}`
- `GET /api/companion-pet/shell/status`
- `POST /api/companion-pet/shell/restart`
- `POST /api/companion-pet/approvals` `{approvals: [{id, toolName?, reason?}]}`（client → host）
- `GET /api/companion-pet/approvals/answers?wait=<秒>`（host → client，长轮询）
- `GET /api/companion-pet/diagnostics`
- `GET /companion-pet-assets/<path>`

## 桌面悬浮（Windows DSH Desktop）

- **触发**：DSH Desktop 宿主（检测到 Electron 宿主环境）且 `display.surface` 为 `auto`（默认）或 `desktop`。`both` 同时显示窗口内和桌面悬浮；`inline` 只用窗口内。
- **首次启用**：自动下载 Electron 45.8.3 win32-x64 运行时（约 158MB；npmmirror 优先，GitHub 兜底），SHA-256 校验后解压到 `$DSH_HOME/companion-pet-shell/win32-x64/`，并把 `shell/` 复制到 `resources/app`。随后启动 `companion-pet-shell.exe`：Shell→Host 走 stdout，Host→Shell 走本机 IPC（Windows 命名管道 / 其它平台 Unix socket），均为 JSON Lines。不使用 stdin 作为控制通道，因为 Windows 上 Electron GUI 进程的 stdin 会在启动后立即关闭。解压时会跳过 Electron 自带的 `resources/default_app.asar`：壳使用 `resources/app`，而 Electron 的 asar 文件系统会拦截 `.asar` 路径，在 DSH Desktop 的 `ELECTRON_RUN_AS_NODE` 宿主里写入该文件可能永久挂起。
- **为什么需要独立运行时**：DSH Desktop 运行的 Electron 是打包过的 DSH 应用（`resources/app.asar`），再次启动只会打开 DSH 本身，不能作为通用 Electron 运行时加载插件自己的窗口；DSH 插件宿主也没有创建原生窗口的 API。因此沿用独立悬浮壳方案时，壳需要自己的 Electron 运行时；可以自动下载，也可以按下方“手动离线安装”预先放置。
- **窗口行为**：透明、无边框、置顶（screen-saver 级）、不占任务栏、不抢焦点；鼠标在宠物外穿透到下方窗口，在宠物上可悬停、点击、拖动；位置/透明度持久化。DSH 最小化或切到其他应用后仍显示，禁用插件或退出 DSH 后壳退出。
- **与窗口内一致**：动作/等待/空闲眨眼、视线跟随、思考气泡、点击互动、授权按钮。授权按钮由 DSH 客户端把待审批项同步给 Host，再经长轮询把桌面壳上的「同意/拒绝」结果交回客户端自己的 `PendingApproval.answer`，不会抢占 DSH 自带的授权流程。
- **设置 → 伙伴宠物**：显示方式（自动 / 桌面悬浮 / 窗口内 / 同时显示）、悬浮窗透明度、桌面悬浮壳状态与“重试 / 重启悬浮壳”。
- **容错**：下载或启动失败时回退到窗口内宠物，错误显示在设置页；壳崩溃自动重试（最多 3 次）；Host 退出时壳通过 IPC 通道关闭/watchdog 退出。
- **已知限制**：独占全屏应用（全屏游戏、部分视频播放器）会盖住悬浮窗；自动安装目前只支持 Windows x64（macOS/Linux 可用手动放置的 Electron 运行时）；首次安装需要网络（或手动放置运行时）；DSH 完全退出后悬浮壳也会退出，所以授权点击仍需要 DSH 客户端进程在运行。
- **手动离线安装**：把 Electron win32-x64 运行时解压到 `$DSH_HOME/companion-pet-shell/win32-x64/`，将 `electron.exe` 重命名为 `companion-pet-shell.exe`，删掉 `resources/default_app.asar`；插件启动时会自动把 `shell/` 复制到 `resources/app`。

## 思考气泡

模型处于 `thinking` 阶段时，`state.thinking` 会携带 `agent/assistant-stream` 的实时 `reasoning-delta` 文本；宠物上方渲染一个三行滚动白色气泡（第 1 行为会话标题，下 2 行为思考文本，自动滚到最新一行）。

## 环境说明（DSH 0.3.0-rc.2 web profile）

本插件按实现文档开发，并针对 0.3.0-rc.2 的实际环境做了四处适配：

1. DSH 0.3.0-rc.2 没有 `activity/status` SessionEvent。状态变化改由官方会话事件（`turn/start`、`step/start`、`assistant/message`、`tool/call`、`tool/result`、`turn/end`）以及实时 `agent/assistant-stream` 投影得到；旧的 `activity/status` 输入仍做防御性兼容。
2. Web 部署以 `--host 192.168.1.4` 运行，页面请求来自局域网地址，手写 loopback-only 校验会把页面自己的请求 403 掉。路由改用 DSH `webServer` 的 auth 与 Connection trusted-host 准入（不做自定义 loopback 校验）。
3. 0.3.0-rc.2 这里没有 `webUiExtensions` 服务，设置页注册在 `settings.section` slot 上。
4. 本部署把 Web GUI 挂在路径前缀下（`https://<host>/app/fn-deepseek-harness/`），因此 client URL 以 `document.baseURI` 为基准解析（`src/client/urls.ts`），而不是从站点根开始的绝对路径——否则宠物图集请求会 404。

桌面悬浮壳（实现文档 §14）现已实现：Host 侧 `ShellSupervisor` + 自带 Electron 悬浮壳，Windows x64 首次使用时自动下载 Electron 运行时。壳的页面渲染、协议、授权桥接已在 Linux Electron 下验证；Windows 的透明/置顶/穿透/不抢焦点仍需在 Windows DSH Desktop 真机上做最终确认。
