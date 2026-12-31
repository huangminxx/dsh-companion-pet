# Changelog

## Unreleased

- **CI 修复**：新增 `pnpm-workspace.yaml` 的 `allowBuilds` 配置，明确跳过未使用的原生构建脚本（`@deepseek-ai/dsh-subprocess-local`、`koffi`、`node-pty`、`protobufjs`）；pnpm 11 默认因 `ERR_PNPM_IGNORED_BUILDS` 让 `pnpm install --frozen-lockfile` 失败，此前 GitHub Actions 的 `test` workflow 因此无法通过。

## 0.2.6 (2026-12-31)

- **桌面悬浮改为显式开启**：默认显示方式由 `auto` 改为 `inline`（窗口内，不下载任何运行时）；只有用户主动选择「桌面悬浮 / 同时显示」或点击设置页的「开启桌面悬浮」后，才下载 Electron 运行时并启动悬浮壳。
- 旧配置中保存的 `surface: "auto"` 自动迁移为 `inline`，不会触发下载；读取到 `auto` 时也按 `inline` 处理。
- **设置页**：移除「自动」选项；新增「开启桌面悬浮」按钮（DSH Desktop 宿主且当前为窗口内显示时出现）；更新显示方式与悬浮壳说明文案。
- **测试**：补充默认 `inline` 不触发安装、主动切换到 `desktop` 后才安装并启动悬浮壳的用例；更新 persist 迁移用例。
- **文档**：中英文 README 同步说明「默认不下载、主动开启才下载」的行为。

## 0.2.5 (2026-12-31)

- **豆奶 Dounai V1.7 图集**：新增 `dounai-spritesheet-v1.7.png` 及清单 / 预览；`running-right` / `running-left` 行替换为 V1.7 行走帧（`tool` 阶段使用），支持按宠物覆盖动画帧时长（`animationDurationsMs`）；look 帧仍按 V1.7 合成（未转头像素与 idle 单元格逐像素一致）。
- **解压安全与稳定性**：用自研 `src/zip-extract.ts`（基于 `yauzl`）替换 `extract-zip`；默认跳过 `.asar` 条目，并清理 Electron 自带的 `resources/app.asar` / `resources/default_app.asar`，避免 DSH Desktop（`ELECTRON_RUN_AS_NODE`）下写入 `.asar` 路径永久挂起；新增 120 秒无进展超时、条目路径校验与符号链接目标长度限制。
- **下载健壮性**：Electron 运行时下载在 120 秒无数据时中止并报错。
- **桌面悬浮壳控制通道**：Host→Shell 由 stdin 改为本机 IPC（Windows 命名管道 / 其它平台 Unix socket），Shell→Host 仍走 stdout；修复 Windows 上 Electron GUI 进程 stdin 在启动后立即关闭的问题；壳在页面与 IPC 都就绪后才发送 `ready`，IPC 断开时退出。
- **图标**：`icon.svg` 更换为 `icon.png`。
- **测试**：新增 `src/zip-extract.spec.ts`，补充 `shell-supervisor` 测试；共 15 个测试文件、61 个用例通过。
- **文档**：README 中英双份更新 Dounai V1.7、IPC 通道与解压说明；`assets/codex-pets/SOURCE.md` 与 `codex-pets.json` 同步来源信息。

## 0.2.0 (2026-12-30)

- **桌面悬浮壳（Windows DSH Desktop）**：新增 Host 侧 `ShellSupervisor` 与独立 Electron 壳（`shell/main.js`）；首次启用自动下载 Electron 45.8.3 win32-x64（npmmirror 优先、GitHub 兜底），SHA-256 校验后解压到 `$DSH_HOME/companion-pet-shell/win32-x64/`，并把 `shell/` 复制到 `resources/app`。
- 透明、无边框、始终置顶（screen-saver 级）、不占任务栏、不抢焦点的窗口；鼠标在宠物外穿透；拖动并记忆位置；支持 `display.surface`（auto / desktop / inline / both）；设置页新增显示方式、悬浮窗透明度、壳状态与「重试 / 重启悬浮壳」。
- **授权按钮桥接**：Client 把待审批项同步给 Host，壳上的同意 / 拒绝结果经长轮询交回客户端自己的 `PendingApproval.answer`，不抢占 DSH 自带授权流程。
- 下载 / 启动失败回退到窗口内宠物并把错误显示在设置页；壳崩溃自动重试（最多 3 次）。
- **其他**：等待状态宠物偶尔眨眼；指针停止约 2 秒后回到 idle 动画；豆奶等待帧去掉多余的竖尾巴、眨眼闭眼时长减半；多会话 `+N` 角标暂时隐藏。

## 0.1.0 (2026-12-30)

- 首个版本：DSH 双面 bundle（Host 服务与路由 + Client 悬浮宠物）。
- 10 只内置宠物（9 只 Codex 原版 + 原创豆奶 V1.4），可在设置页切换；随会话阶段（思考、等待、调用工具、审查、完成、失败）自动切换动作与气泡；思考时气泡实时滚动推理文本；点击互动与亲密度；内嵌授权「同意 / 拒绝」按钮。
- 提供 `/api/companion-pet/*` 与 `/companion-pet-assets/*` 接口；中英文 README、MIT LICENSE。
