# dsh-companion-pet

[English](README.en.md) | 中文

灵感来自 Codex 的智能伙伴。

DeepSeek Harness（DSH）桌宠插件：宠物随会话活动切换动画并显示气泡；在 DSH Desktop 桌面端，它会以独立的透明置顶悬浮窗显示，**始终盖在其他应用之上**（DSH 最小化后也不会消失）。

![豆奶 Dounai 的 idle 图集预览](./assets/codex-pets/previews/dounai-spritesheet-preview-v1.7.png)

*内置宠物之一「豆奶 Dounai」的 idle 动画预览（8 帧）。*

## 产品定位

与常见的宠物插件不同：其它宠物类插件通常以界面组件的形式**嵌在 DeepSeek Harness 内部**（slot、卡片或面板，受界面布局约束）；本插件的智能伙伴在 DSH Desktop 上会拉起自己的**跨应用悬浮窗**（独立 Electron 进程），不占用 DSH 界面布局，DSH 最小化或被其他应用盖住时宠物仍然是桌面上最顶层的透明窗口；在网页/无桌面环境则继续以内嵌顶层悬浮层显示。两种形态都可自由拖动、调整大小、隐藏/召唤，并随会话活动实时切换动作与气泡。

## 功能

- **随会话联动**：思考、等待、调用工具、审查、完成、失败等阶段自动切换到对应动作与气泡，悬停时切到跳跃动作；等待时会保持等待姿势并偶尔眨眼。空闲时保持呼吸与眨眼动画；鼠标移动时头部跟随视线，鼠标停下约 2 秒后回到 idle 动画。
- **展示思考过程**：模型思考时，宠物上方气泡实时滚动显示当前会话标题和模型的思考内容（推理过程）。
- **授权操作直达**：需要授权时，宠物下方直接出现「同意 / 拒绝」按钮，可在宠物上完成同意或拒绝，无需回到 DeepSeek Harness 页面操作。
- **10 只内置宠物**：9 只 Codex 原版宠物 + 豆奶 Dounai，可在设置页切换；支持拖动、调整大小、隐藏与召唤。
- **点击互动**：点击宠物摸头，增加亲密度。
- **跨应用桌面悬浮（Windows DSH Desktop）**：宠物是透明、无边框、始终置顶的独立窗口，不占任务栏、不抢焦点；鼠标在宠物外可穿透到下方应用；DSH 最小化后仍悬浮在其他应用之上；支持拖动并记住位置、透明度、隐藏/召唤。

## 会话状态与宠物动作

插件把 DSH 的会话事件和实时流投影为以下状态，每个状态对应一个宠物动作（动画）：

| 会话状态 | 判定依据（DSH 会话事件 / 流） | 宠物动作 | 说明 |
|---|---|---|---|
| 空闲 `idle` | 没有进行中的活动；`turn/end` 原因为 `aborted`；完成 / 失败动画播完 | `idle` | 呼吸与眨眼 |
| 等待 `waiting` | `turn/start`、`step/start`；`turn/end` 原因为 `blocked` | `waiting` | 保持等待姿势，偶尔眨眼 |
| 思考 `thinking` | `agent/assistant-stream` 的 `reasoning-delta`；工具结束且无失败、无其他进行中的工具 | `running` | 宠物上方气泡实时滚动会话标题与思考文本 |
| 调用工具 `tool` | `tool/call`（存在未返回的工具调用时保持） | `running-right` | 工具阶段使用图集第 1–2 行行走帧（豆奶为 V1.7 行走帧） |
| 审查 `review` | `assistant/message`；`agent/assistant-stream` 的 `text-delta` | `review` | 模型输出文本阶段 |
| 完成 `done` | `turn/end` 原因为 `completed` | `jumping` | 持续约 2.4 秒后回到 `idle` |
| 失败 `failed` | 工具返回错误且没有其他进行中的工具；`turn/end` 原因为 `error`、`max-tokens` 或 `interrupted` | `failed` | 持续约 2.4 秒后回到 `idle` |

其他交互：

- **鼠标悬停在宠物上**：临时切换到 `jumping`，移开后恢复当前状态对应的动作。
- **鼠标移动**：带 look 帧的宠物（如豆奶 Dounai）在 `idle` / `running` / `waving` 状态下显示头部转向的 look 帧；指针停止移动约 2 秒后取消 look 帧，恢复当前动画。
- **点击宠物**：摸头并增加亲密度。

## 包含内容

- Host 半区（`lib/index.js`）：`PetService`、会话事件投影、`/api/companion-pet/*` HTTP API、`/companion-pet-assets/*` 静态资源。
- Client 半区（`lib/client.js`）：悬浮宠物 `PetDockEntry`、`PetSprite` 帧播放器（Codex v2 播放语义）、设置页分区、授权桥接。
- 桌面悬浮壳（`shell/` + `src/shell-supervisor.ts`）：独立的 Electron 窗口进程；用户主动开启桌面悬浮后才下载并校验 Electron 运行时，之后从 `$DSH_HOME/companion-pet-shell/win32-x64/` 启动。
- 内置宠物：9 只 Codex 原版宠物（`assets/codex-pets/`，Codex 桌面端图集的逐字节拷贝；见该目录 `README.md`）加上 **豆奶 Dounai**（`dounai`，第 10 只内置宠物，使用 V1.7 图集 `dounai-spritesheet-v1.7.png`，运行命令（`tool`）阶段使用的 `running-right` / `running-left` 行已替换为 V1.7 行走帧，并启用头部视线跟随）。

## 环境要求

- DeepSeek Harness `>=0.3.0-rc.2`
- Node.js `^24.22.3 || >=26.13.1`（与 DSH 一致）
- Windows DSH Desktop 的桌面悬浮（可选，默认不下载）：主动开启时需要联网下载 Electron 运行时，或按下方「手动离线安装」预先放置
- 从源码构建需要 pnpm

## 安装

安装到启动 DSH 时使用的 profile：

```sh
# 从 GitHub 安装（可在仓库地址后加 #<commit> 固定版本）
dsh plugin --profile <profile> add github:huangminxx/dsh-companion-pet

# 从本地目录安装（在仓库上一级目录执行）
dsh plugin --profile <profile> add ./dsh-companion-pet
```

安装后重启 DSH，在 Plugins → Installed 中确认插件已启用。打开 设置 → 伙伴宠物 可切换宠物与显示方式（窗口内（默认）/ 桌面悬浮 / 同时显示）并调整悬浮窗透明度。**默认以窗口内显示，不会下载任何运行时**；如需跨应用悬浮，请主动选择「桌面悬浮 / 同时显示」或点击「开启桌面悬浮」，此时才会下载 Electron 运行时。

## 数据与隐私

- 插件不发送遥测，不调用任何 LLM 服务，也不把会话内容写入磁盘。宠物状态与思考气泡文本由 DSH 会话事件和 `agent/assistant-stream` 实时投影得到，仅在内存中用于渲染。
- 本地数据：
  - `$DSH_HOME/companion-pet.json`：设置、宠物名称、亲密度等（写入时先写临时文件再 `rename` 原子替换）
  - `$DSH_HOME/companion-pet-shell/`：桌面悬浮壳的 Electron 运行时与 `shell/` 副本（仅启用桌面悬浮壳后）
  - `$DSH_HOME/companion-pet-shell-data/`：桌面悬浮壳的 Electron 用户数据（仅启用桌面悬浮壳后）
- 网络：默认不发起任何外部网络请求；只有用户主动开启桌面悬浮时，才会从 npmmirror（优先）/ GitHub（兜底）下载 Electron 45.8.3 win32-x64 运行时，并按固定 SHA-256 校验。
- API：所有接口注册在 DSH 自身 Web 服务的 `/api/companion-pet/*` 与 `/companion-pet-assets/*` 下，走 DSH `webServer` 默认准入（需要已认证的 DSH 会话，不额外监听端口）。
- 授权同步：待审批项的标题与工具名只在本机浏览器与插件 Host 进程之间通过上述接口传递（长轮询），不经过外部网络。
- 停用 / 卸载插件后不再监听新事件；已有本地文件保留，删除方法见常见问题。

## 素材与授权

- **豆奶 Dounai**：本项目原创角色（设计师提供），图集、预览条与元数据位于 `assets/codex-pets/`，随项目以 MIT 许可提供。
- **9 只 Codex 原版宠物**（`codex`、`dewey`、`fireball`、`hoots`、`rocky`、`seedy`、`stacky`、`bsod`、`null-signal`）：图集是 OpenAI Codex 桌面端应用内 `webview/assets/*.webp` 的逐字节拷贝，版权归 OpenAI 所有。本仓库仅为个人使用 / 学习目的以 1:1 复刻方式内置它们；**对外分发（公开仓库、发布 npm 包、再分发构建产物等）前请自行确认授权，或删除 / 替换这些素材**。来源版本与文件哈希见 [`assets/codex-pets/SOURCE.md`](./assets/codex-pets/SOURCE.md) 与 [`assets/codex-pets/README.md`](./assets/codex-pets/README.md)。
- 如果不想随仓库分发这些素材，可删除 `assets/codex-pets/` 下对应条目与文件并同步修改 `assets/codex-pets/codex-pets.json`（至少保留一只宠物）。

## 常见问题

### 安装后看不到宠物？

- 确认装到了启动 Web / Desktop 时使用的 profile，并在 Plugins → Installed 中确认插件已启用；
- 重启 DSH 后刷新页面；
- 检查 设置 → 伙伴宠物 中宠物是否被隐藏、显示方式是否与当前宿主匹配（桌面悬浮仅 DSH Desktop 可用，且需要悬浮壳运行时就绪，状态见设置页）；
- 确认 DSH 版本满足 `>=0.3.0-rc.2`。

### 桌面悬浮窗没有出现？

- 桌面悬浮仅支持 DSH Desktop，自动准备运行时目前只支持 Windows x64；
- 请确认已在 设置 → 伙伴宠物 中主动开启桌面悬浮（默认是窗口内显示，不会下载运行时）；
- 首次开启需要联网下载约 158 MB 的 Electron 运行时；失败时会回退到窗口内宠物并把错误显示在设置页，可点击「重试 / 重启悬浮壳」；
- 无网络环境可按「手动离线安装」预先放置运行时；
- macOS / Linux 需要自行放置对应平台的 Electron 运行时。

### 为什么审批按钮没有出现？

- 只有存在待审批项时，宠物下方才出现「同意 / 拒绝」按钮；待审批项由 DSH 客户端同步给插件；
- 使用桌面悬浮窗时，DSH 客户端进程需要保持运行（DSH 完全退出后悬浮壳也会退出）；窗口内宠物无此限制。

### 如何更换宠物或调整位置 / 大小？

- 在 设置 → 伙伴宠物 切换内置宠物、显示方式与透明度；拖动宠物即可移动。

### 如何清除本地数据？

- 关闭 DSH 后删除 `$DSH_HOME/companion-pet.json`（设置与亲密度）、`$DSH_HOME/companion-pet-shell/`（Electron 运行时与壳副本）、`$DSH_HOME/companion-pet-shell-data/`（壳的 Electron 用户数据）；下次启动会重新生成。默认 `$DSH_HOME` 为 `~/.dsh`。

## 开发

```sh
pnpm install
pnpm typecheck
pnpm test
pnpm clean && pnpm build
pnpm check:dist
```

用 DSH 的插件管理器安装本 bundle（在插件页选择 **Add plugin**，或使用 `plugin_manager` 的 `install_bundle`，传入本目录的绝对路径）。默认以窗口内宠物运行，不会下载 Electron；用户主动开启桌面悬浮后才会准备桌面悬浮壳（需要网络下载 Electron 运行时）。

问题或建议请通过 [Issues](https://github.com/huangminxx/dsh-companion-pet/issues) 反馈；提交 PR 前请先运行 `pnpm typecheck && pnpm test`。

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

- **触发**：默认 `display.surface` 为 `inline`（窗口内显示，不下载运行时、不启动悬浮壳）；只有用户主动把显示方式切到 `desktop`（桌面悬浮）或 `both`（同时显示）后，才会开始准备并启动桌面悬浮壳。旧版本保存的 `auto` 会迁移为 `inline`，不会自动下载。
- **首次开启**：用户主动选择桌面悬浮后，才自动下载 Electron 45.8.3 win32-x64 运行时（约 158MB；npmmirror 优先，GitHub 兜底），SHA-256 校验后解压到 `$DSH_HOME/companion-pet-shell/win32-x64/`，并把 `shell/` 复制到 `resources/app`。随后启动 `companion-pet-shell.exe`：Shell→Host 走 stdout，Host→Shell 走本机 IPC（Windows 命名管道 / 其它平台 Unix socket），均为 JSON Lines。不使用 stdin 作为控制通道，因为 Windows 上 Electron GUI 进程的 stdin 会在启动后立即关闭。解压时会跳过 Electron 自带的 `resources/default_app.asar`：壳使用 `resources/app`，而 Electron 的 asar 文件系统会拦截 `.asar` 路径，在 DSH Desktop 的 `ELECTRON_RUN_AS_NODE` 宿主里写入该文件可能永久挂起。
- **为什么需要独立运行时**：DSH Desktop 运行的 Electron 是打包过的 DSH 应用（`resources/app.asar`），再次启动只会打开 DSH 本身，不能作为通用 Electron 运行时加载插件自己的窗口；DSH 插件宿主也没有创建原生窗口的 API。因此沿用独立悬浮壳方案时，壳需要自己的 Electron 运行时；可以自动下载，也可以按下方“手动离线安装”预先放置。
- **窗口行为**：透明、无边框、置顶（screen-saver 级）、不占任务栏、不抢焦点；鼠标在宠物外穿透到下方窗口，在宠物上可悬停、点击、拖动；位置/透明度持久化。DSH 最小化或切到其他应用后仍显示，禁用插件或退出 DSH 后壳退出。
- **与窗口内一致**：动作/等待/空闲眨眼、视线跟随、思考气泡、点击互动、授权按钮。授权按钮由 DSH 客户端把待审批项同步给 Host，再经长轮询把桌面壳上的「同意/拒绝」结果交回客户端自己的 `PendingApproval.answer`，不会抢占 DSH 自带的授权流程。
- **设置 → 伙伴宠物**：显示方式（窗口内（默认）/ 桌面悬浮 / 同时显示）、「开启桌面悬浮」按钮、悬浮窗透明度、桌面悬浮壳状态与“重试 / 重启悬浮壳”。
- **容错**：下载或启动失败时回退到窗口内宠物，错误显示在设置页；壳崩溃自动重试（最多 3 次）；Host 退出时壳通过 IPC 通道关闭/watchdog 退出。
- **已知限制**：独占全屏应用（全屏游戏、部分视频播放器）会盖住悬浮窗；自动安装目前只支持 Windows x64（macOS/Linux 可用手动放置的 Electron 运行时）；首次开启桌面悬浮需要网络（或手动放置运行时）；DSH 完全退出后悬浮壳也会退出，所以授权点击仍需要 DSH 客户端进程在运行。
- **手动离线安装**：把 Electron win32-x64 运行时解压到 `$DSH_HOME/companion-pet-shell/win32-x64/`，将 `electron.exe` 重命名为 `companion-pet-shell.exe`，删掉 `resources/default_app.asar`；插件启动时会自动把 `shell/` 复制到 `resources/app`。

## 思考气泡

模型处于 `thinking` 阶段时，`state.thinking` 会携带 `agent/assistant-stream` 的实时 `reasoning-delta` 文本；宠物上方渲染一个三行滚动白色气泡（第 1 行为会话标题，下 2 行为思考文本，自动滚到最新一行）。

## 环境说明（DSH 0.3.0-rc.2 web profile）

本插件针对 0.3.0-rc.2 的实际环境做了以下适配：

1. DSH 0.3.0-rc.2 没有 `activity/status` SessionEvent。状态变化改由官方会话事件（`turn/start`、`step/start`、`assistant/message`、`tool/call`、`tool/result`、`turn/end`）以及实时 `agent/assistant-stream` 投影得到；旧的 `activity/status` 输入仍做防御性兼容。
2. Web 部署可能以 `--host <局域网地址>` 在局域网中访问，页面请求来自局域网地址，手写 loopback-only 校验会把页面自己的请求 403 掉。路由改用 DSH `webServer` 的 auth 与 Connection trusted-host 准入（不做自定义 loopback 校验）。
3. 0.3.0-rc.2 这里没有 `webUiExtensions` 服务，设置页注册在 `settings.section` slot 上。
4. 当 Web GUI 挂在路径前缀下（例如反向代理子路径）时，client URL 以 `document.baseURI` 为基准解析（`src/client/urls.ts`），而不是从站点根开始的绝对路径——否则宠物图集请求会 404。

桌面悬浮壳已实现：Host 侧 `ShellSupervisor` + 自带 Electron 悬浮壳，用户主动开启桌面悬浮时下载 Electron 运行时（默认窗口内显示，不下载）。壳的页面渲染、协议、授权桥接已在 Linux Electron 下验证；Windows 的透明/置顶/穿透/不抢焦点仍需在 Windows DSH Desktop 真机上做最终确认。

## 变更记录

见 [CHANGELOG.md](./CHANGELOG.md)。

## License

代码与原创素材以 MIT 许可发布，见 [LICENSE](./LICENSE)；内置的 9 只 Codex 原版宠物素材版权归 OpenAI 所有，分发前请阅读[素材与授权](#素材与授权)。
