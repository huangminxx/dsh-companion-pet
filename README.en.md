# dsh-companion-pet

English | [中文](README.md)

Inspired by the Codex companion.

A DeepSeek Harness (DSH) desktop-pet plugin: the companion reacts to session activity with sprite animations and bubbles. In DSH Desktop it appears in its own transparent always-on-top window **above other applications** and stays visible when DSH is minimized.

## Positioning

Unlike typical pet plugins — which are embedded inside DeepSeek Harness as UI components (slots, cards or panels, constrained by the interface layout) — the companion here launches its own **cross-application floating window** (a separate Electron process) on DSH Desktop: it does not occupy the DSH layout and remains the topmost transparent window even when DSH is minimized or covered by other apps. On web / headless hosts it keeps the inline top-level overlay. Both forms can be dragged, resized, hidden and summoned freely, and react to session activity in real time with animations and bubbles.

## Features

- **Session-aware**: automatically switches animation and bubble for thinking, waiting, tool calls, review, done and failed phases; hovering the pet triggers the jumping pose; while waiting the pet holds the waiting pose and blinks occasionally. When idle it keeps breathing and blinking; the head follows the pointer while it moves and returns to the idle animation about 2 seconds after the pointer stops.
- **Live thinking display**: while the model thinks, the bubble above the pet shows the session title and streams the model's reasoning text in real time.
- **Inline approvals**: when approval is required, Agree / Reject buttons appear directly below the pet, so you can approve or reject on the pet without switching back to the DeepSeek Harness page.
- **10 built-in pets**: the nine original Codex companions plus Dounai, switchable in settings; the pet can be dragged, resized, hidden and summoned.
- **Click interaction**: click the pet to pat it and raise affinity.
- **Cross-application desktop overlay (Windows DSH Desktop)**: a transparent, frameless, always-on-top window that stays out of the taskbar and never steals focus; clicks pass through outside the pet; it stays above other apps when DSH is minimized; drag to move with persisted position, opacity, hide/summon.

## What is in this package

- Host half (`lib/index.js`): `PetService`, session-event projection, the `/api/companion-pet/*` HTTP API, and static assets under `/companion-pet-assets/*`.
- Client half (`lib/client.js`): the floating `PetDockEntry`, the `PetSprite` frame player (Codex v2 playback semantics), the settings page section, and the approval bridge.
- Desktop shell (`shell/` + `src/shell-supervisor.ts`): a separate Electron process; on Windows x64 the runtime is downloaded, verified and installed on first use into `$DSH_HOME/companion-pet-shell/win32-x64/`.
- Built-in pets: the nine original Codex companions (`assets/codex-pets/`, byte-identical copies of the Codex desktop spritesheets; see that directory's `README.md`) plus **Dounai** (`dounai`, the 10th built-in pet, using the V1.7 atlas `dounai-spritesheet-v1.7.png`; the `running-right` / `running-left` rows used during the command (`tool`) phase now carry the V1.7 walking frames, with head-turn look frames enabled).

## Development

```sh
pnpm install
pnpm typecheck
pnpm test
pnpm clean && pnpm build
pnpm check:dist
```

Install the bundle with DSH's plugin manager (Plugins → Add plugin, or `plugin_manager` `install_bundle` with this directory's absolute path). On Windows DSH Desktop the first enable prepares the desktop shell (Electron runtime download requires network).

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
- `POST /api/companion-pet/approvals` `{approvals: [{id, toolName?, reason?}]}` (client → host)
- `GET /api/companion-pet/approvals/answers?wait=<seconds>` (host → client, long-poll)
- `GET /api/companion-pet/diagnostics`
- `GET /companion-pet-assets/<path>`

## Desktop overlay (Windows DSH Desktop)

- **When**: DSH Desktop host (an Electron host is detected) with `display.surface` set to `auto` (default) or `desktop`. `both` keeps the in-window pet and the desktop overlay; `inline` uses the in-window pet only.
- **First enable**: downloads the Electron 45.8.3 win32-x64 runtime (~158 MB; npmmirror first, GitHub fallback), verifies its SHA-256, extracts it to `$DSH_HOME/companion-pet-shell/win32-x64/`, and copies `shell/` into `resources/app`. It then starts `companion-pet-shell.exe`: Shell→Host uses stdout, while Host→Shell uses a local IPC endpoint (Windows named pipe / Unix socket elsewhere), both carrying JSON Lines. stdin is not used as the control channel because Electron GUI processes on Windows see it close immediately after launch. Extraction skips Electron's bundled `resources/default_app.asar`: the shell uses `resources/app`, and Electron's asar-aware fs intercepts paths ending in `.asar`, which can hang indefinitely when the DSH Desktop host runs under `ELECTRON_RUN_AS_NODE`.
- **Why a separate runtime is needed**: the Electron that runs DSH Desktop is a packaged DSH application (`resources/app.asar`); launching it again only opens DSH itself and cannot act as a generic Electron runtime for a plugin-owned window. The DSH plugin host also exposes no native-window API. With the independent-shell design, the shell therefore needs its own Electron runtime; it can be downloaded or placed in advance using the offline instructions below.
- **Window behaviour**: transparent, frameless, always on top (screen-saver level), no taskbar entry, never steals focus; clicks pass through outside the pet and interact on the pet; drag with persisted position/opacity. It stays visible when DSH is minimized or covered; disabling the plugin or quitting DSH stops the shell.
- **Parity with the inline pet**: animations, idle/waiting blinks, look-direction, thinking bubble, click interaction and approval buttons. Approval buttons are fed from the DSH client's pending approvals to the Host; the desktop shell's Agree/Reject result is long-polled back to the client's own `PendingApproval.answer`, so the normal DSH approval flow is not intercepted.
- **Settings → Companion pet**: display mode (auto / desktop / inline / both), overlay opacity, shell status and **Retry / restart shell**.
- **Fault tolerance**: install/start failures fall back to the inline pet and show the error in settings; shell crashes retry up to 3 times; the shell exits on Host IPC closure / watchdog.
- **Limits**: exclusive-fullscreen apps (games, some video players) can cover the overlay; auto-install currently targets Windows x64 only (macOS/Linux can use a manually placed Electron runtime); the first install needs network (or a manually placed runtime); if DSH quits completely the shell exits too, so approval clicks still require the DSH client process.
- **Offline/manual install**: extract an Electron win32-x64 runtime into `$DSH_HOME/companion-pet-shell/win32-x64/`, rename `electron.exe` to `companion-pet-shell.exe`, remove `resources/default_app.asar`; the plugin copies `shell/` into `resources/app` when it starts.

## Thinking bubble

While the model is in the `thinking` phase, `state.thinking` carries the live `reasoning-delta` text from `agent/assistant-stream`. Above the pet the dock renders a scrolling white three-line bubble (line 1 is the session title, the next two lines are thinking text that auto-scroll to the newest line).

## Environment notes (DSH 0.3.0-rc.2 web profile)

This build follows the implementation document and adapts four findings from the running 0.3.0-rc.2 installation:

1. DSH 0.3.0-rc.2 has no `activity/status` SessionEvent. State transitions are projected from the official session events (`turn/start`, `step/start`, `assistant/message`, `tool/call`, `tool/result`, `turn/end`) and the live `agent/assistant-stream`; the legacy `activity/status` input is still accepted defensively.
2. The web deployment runs with `--host 192.168.1.4` and requests come from the LAN address, so a hand-written loopback-only check would 403 the page's own fetches. Routes instead use DSH `webServer` auth and the Connection trusted-host admission (no custom loopback check).
3. `webUiExtensions` does not exist in 0.3.0-rc.2 here; the settings page is registered on the `settings.section` slot.
4. This deployment serves the Web GUI under a path prefix (`https://<host>/app/fn-deepseek-harness/`), so client URLs are resolved against `document.baseURI` (`src/client/urls.ts`) rather than origin-root absolute paths — otherwise spritesheet requests 404.

The desktop floating-shell part (implementation document §14) is now implemented: a Host-side `ShellSupervisor` plus a bundled Electron shell; on Windows x64 the Electron runtime is downloaded on first use. Shell rendering, protocol and the approval bridge were verified with Linux Electron; Windows transparency/topmost/click-through/focus behaviour still needs final verification on a real Windows DSH Desktop.
