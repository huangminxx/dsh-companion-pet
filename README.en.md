# dsh-companion-pet

English | [中文](README.md)

Inspired by the Codex companion.

A DeepSeek Harness (DSH) desktop-pet plugin: the companion reacts to session activity with sprite animations and bubbles. In DSH Desktop it appears in its own transparent always-on-top window **above other applications** and stays visible when DSH is minimized.

![Idle animation preview of Dounai](./assets/codex-pets/previews/dounai-spritesheet-preview-v1.7.png)

*Idle animation preview of Dounai, one of the built-in pets (8 frames).*

## Positioning

Unlike typical pet plugins — which are embedded inside DeepSeek Harness as UI components (slots, cards or panels, constrained by the interface layout) — the companion here launches its own **cross-application floating window** (a separate Electron process) on DSH Desktop: it does not occupy the DSH layout and remains the topmost transparent window even when DSH is minimized or covered by other apps. On web / headless hosts it keeps the inline top-level overlay. Both forms can be dragged, resized, hidden and summoned freely, and react to session activity in real time with animations and bubbles.

## Features

- **Session-aware**: automatically switches animation and bubble for thinking, waiting, tool calls, review, done and failed phases; hovering the pet triggers the jumping pose; while waiting the pet holds the waiting pose and blinks occasionally. When idle it keeps breathing and blinking; the head follows the pointer while it moves and returns to the idle animation about 2 seconds after the pointer stops.
- **Live thinking display**: while the model thinks, the bubble above the pet shows the session title and streams the model's reasoning text in real time.
- **Inline approvals**: when approval is required, Agree / Reject buttons appear directly below the pet, so you can approve or reject on the pet without switching back to the DeepSeek Harness page.
- **10 built-in pets**: the nine original Codex companions plus Dounai, switchable in settings; the pet can be dragged, resized, hidden and summoned.
- **Click interaction**: click the pet to pat it and raise affinity.
- **Cross-application desktop overlay (Windows DSH Desktop)**: a transparent, frameless, always-on-top window that stays out of the taskbar and never steals focus; clicks pass through outside the pet; it stays above other apps when DSH is minimized; drag to move with persisted position, opacity, hide/summon.

## Session states and pet animations

The plugin projects DSH session events and live streams into these states, each mapped to a pet animation:

| Session state | Determined by (DSH session event / stream) | Pet animation | Notes |
|---|---|---|---|
| Idle `idle` | Nothing in progress; `turn/end` reason `aborted`; done / failed animation has finished | `idle` | Breathing and blinking |
| Waiting `waiting` | `turn/start`, `step/start`; `turn/end` reason `blocked` | `waiting` | Holds the waiting pose and blinks occasionally |
| Thinking `thinking` | `reasoning-delta` on `agent/assistant-stream`; a tool finished with no failure and no other active tools | `running` | The bubble above the pet streams the session title and reasoning text |
| Tool call `tool` | `tool/call` (kept while any tool call is still outstanding) | `running-right` | The tool phase uses the walking frames in atlas rows 1–2 (Dounai uses its V1.7 walking frames) |
| Review `review` | `assistant/message`; `text-delta` on `agent/assistant-stream` | `review` | While the model is outputting text |
| Done `done` | `turn/end` reason `completed` | `jumping` | Lasts about 2.4 seconds, then returns to `idle` |
| Failed `failed` | A tool returned an error and no other tool is active; `turn/end` reason `error`, `max-tokens` or `interrupted` | `failed` | Lasts about 2.4 seconds, then returns to `idle` |

Other interactions:

- **Hovering the pet**: temporarily switches to `jumping`; moving the pointer away restores the animation for the current state.
- **Pointer movement**: pets with look frames (such as Dounai) show head-turn look frames in the `idle` / `running` / `waving` states; about 2 seconds after the pointer stops moving, the look frame is cleared and the current animation resumes.
- **Clicking the pet**: pats it and raises affinity.

## What is in this package

- Host half (`lib/index.js`): `PetService`, session-event projection, the `/api/companion-pet/*` HTTP API, and static assets under `/companion-pet-assets/*`.
- Client half (`lib/client.js`): the floating `PetDockEntry`, the `PetSprite` frame player (Codex v2 playback semantics), the settings page section, and the approval bridge.
- Desktop shell (`shell/` + `src/shell-supervisor.ts`): a separate Electron process; the runtime is downloaded and verified only after the user explicitly enables the desktop overlay, then installed into `$DSH_HOME/companion-pet-shell/win32-x64/`.
- Built-in pets: the nine original Codex companions (`assets/codex-pets/`, byte-identical copies of the Codex desktop spritesheets; see that directory's `README.md`) plus **Dounai** (`dounai`, the 10th built-in pet, using the V1.7 atlas `dounai-spritesheet-v1.7.png`; the `running-right` / `running-left` rows used during the command (`tool`) phase now carry the V1.7 walking frames, with head-turn look frames enabled).

## Requirements

- DeepSeek Harness `>=0.3.0-rc.2`
- Node.js `^24.22.3 || >=26.13.1` (same as DSH)
- Desktop overlay on Windows DSH Desktop (optional, nothing is downloaded by default): enabling it downloads the Electron runtime (network required), or place it in advance following "Offline/manual install" below
- Building from source requires pnpm

## Installation

Install into the profile used to start DSH:

```sh
# From GitHub (append #<commit> to the repo URL to pin a revision)
dsh plugin --profile <profile> add github:huangminxx/dsh-companion-pet

# From a local directory (run from the directory above the repo)
dsh plugin --profile <profile> add ./dsh-companion-pet
```

Restart DSH and confirm the plugin is enabled under Plugins → Installed. Settings → Companion pet lets you switch pets and display mode (inline (default) / desktop / both) and adjust overlay opacity. **By default the pet stays inline and no runtime is downloaded**; for the cross-application overlay, choose Desktop overlay / Show both or click Enable desktop overlay — only then is the Electron runtime downloaded.

## Data and privacy

- The plugin sends no telemetry, calls no LLM service and writes no session content to disk. Pet state and thinking-bubble text are projected in real time from DSH session events and `agent/assistant-stream` and are used for rendering only, in memory.
- Local data:
  - `$DSH_HOME/companion-pet.json`: settings, pet names, affinity, etc. (written to a temp file and atomically swapped in with `rename`)
  - `$DSH_HOME/companion-pet-shell/`: the desktop shell's Electron runtime and a copy of `shell/` (only after the desktop shell is enabled)
  - `$DSH_HOME/companion-pet-shell-data/`: Electron user data of the desktop shell (only after the desktop shell is enabled)
- Network: no external network requests are made by default; only when the user explicitly enables the desktop overlay is the Electron 45.8.3 win32-x64 runtime downloaded from npmmirror (preferred) or GitHub (fallback), verified against a fixed SHA-256.
- API: all endpoints are registered on DSH's own web server under `/api/companion-pet/*` and `/companion-pet-assets/*`, using the default `webServer` admission (an authenticated DSH session is required; no extra port is opened).
- Approval relay: pending approval titles and tool names are exchanged only between the local browser and the plugin's Host process over those endpoints (long-polling); nothing is sent externally.
- After the plugin is disabled or uninstalled it stops listening for new events; existing local files remain. See the FAQ for how to delete them.

## Assets and licensing

- **Dounai**: an original character of this project (designed by the designer); its atlas, preview and metadata live under `assets/codex-pets/` and are provided under the MIT license.
- **The nine original Codex pets** (`codex`, `dewey`, `fireball`, `hoots`, `rocky`, `seedy`, `stacky`, `bsod`, `null-signal`): their spritesheets are byte-identical copies of `webview/assets/*.webp` from the OpenAI Codex desktop app, and copyright belongs to OpenAI. They are bundled here only as a 1:1 recreation for local personal / learning use; **before distributing externally (public repo, npm package, redistributed builds, etc.), confirm the license yourself or remove / replace these assets**. See [`assets/codex-pets/SOURCE.en.md`](./assets/codex-pets/SOURCE.en.md) and [`assets/codex-pets/README.en.md`](./assets/codex-pets/README.en.md) for the source version and file hashes.
- To avoid distributing these assets, delete the corresponding entries and files under `assets/codex-pets/` and update `assets/codex-pets/codex-pets.json` accordingly (keep at least one pet).

## FAQ

### I don't see the pet after installing

- Make sure it was installed into the profile used to start the web / desktop UI, and check it is enabled under Plugins → Installed;
- Restart DSH and refresh the page;
- Check Settings → Companion pet: the pet may be hidden, or the display mode may not match the current host (desktop overlay requires DSH Desktop and a ready shell runtime — see the status in settings);
- Make sure DSH satisfies `>=0.3.0-rc.2`.

### The desktop overlay window does not appear

- The desktop overlay is supported on DSH Desktop only, and automatic runtime preparation currently targets Windows x64 only;
- Make sure the desktop overlay is explicitly enabled under Settings → Companion pet (the default is inline, which downloads nothing);
- The first enable downloads the Electron runtime (~158 MB); if it fails, the plugin falls back to the inline pet and shows the error in settings — use Retry / restart shell;
- Without network, place the runtime in advance using "Offline/manual install";
- On macOS / Linux you need to place an Electron runtime for that platform yourself.

### Why are there no approval buttons?

- The Agree / Reject buttons appear below the pet only while an approval is pending; pending items are synced from the DSH client to the plugin;
- With the desktop overlay, the DSH client process must keep running (the shell exits when DSH quits completely); the inline pet has no such limitation.

### How do I change the pet or adjust its position / size?

- Switch built-in pets, display mode and opacity under Settings → Companion pet; drag the pet to move it.

### How do I delete local data?

- Quit DSH, then delete `$DSH_HOME/companion-pet.json` (settings and affinity), `$DSH_HOME/companion-pet-shell/` (Electron runtime and shell copy) and `$DSH_HOME/companion-pet-shell-data/` (the shell's Electron user data); they are recreated on the next start. The default `$DSH_HOME` is `~/.dsh`.

## Development

```sh
pnpm install
pnpm typecheck
pnpm test
pnpm clean && pnpm build
pnpm check:dist
```

Install the bundle with DSH's plugin manager (Plugins → Add plugin, or `plugin_manager` `install_bundle` with this directory's absolute path). By default the pet runs inline and no Electron runtime is downloaded; the desktop shell is prepared only after the user explicitly enables the desktop overlay (network required for the Electron runtime download).

Questions and suggestions are welcome via [Issues](https://github.com/huangminxx/dsh-companion-pet/issues); please run `pnpm typecheck && pnpm test` before opening a PR.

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

- **When**: `display.surface` defaults to `inline` (pet in the window; no runtime download, no desktop shell). The shell is only prepared and started after the user explicitly switches to `desktop` or `both`. Legacy `auto` values saved by older versions are migrated to `inline`, so they do not trigger a download.
- **First enable**: only after the user explicitly opts into the desktop overlay is the Electron 45.8.3 win32-x64 runtime (~158 MB; npmmirror first, GitHub fallback) downloaded, verified by SHA-256, extracted to `$DSH_HOME/companion-pet-shell/win32-x64/`, and `shell/` copied into `resources/app`. It then starts `companion-pet-shell.exe`: Shell→Host uses stdout, while Host→Shell uses a local IPC endpoint (Windows named pipe / Unix socket elsewhere), both carrying JSON Lines. stdin is not used as the control channel because Electron GUI processes on Windows see it close immediately after launch. Extraction skips Electron's bundled `resources/default_app.asar`: the shell uses `resources/app`, and Electron's asar-aware fs intercepts paths ending in `.asar`, which can hang indefinitely when the DSH Desktop host runs under `ELECTRON_RUN_AS_NODE`.
- **Why a separate runtime is needed**: the Electron that runs DSH Desktop is a packaged DSH application (`resources/app.asar`); launching it again only opens DSH itself and cannot act as a generic Electron runtime for a plugin-owned window. The DSH plugin host also exposes no native-window API. With the independent-shell design, the shell therefore needs its own Electron runtime; it can be downloaded or placed in advance using the offline instructions below.
- **Window behaviour**: transparent, frameless, always on top (screen-saver level), no taskbar entry, never steals focus; clicks pass through outside the pet and interact on the pet; drag with persisted position/opacity. It stays visible when DSH is minimized or covered; disabling the plugin or quitting DSH stops the shell.
- **Parity with the inline pet**: animations, idle/waiting blinks, look-direction, thinking bubble, click interaction and approval buttons. Approval buttons are fed from the DSH client's pending approvals to the Host; the desktop shell's Agree/Reject result is long-polled back to the client's own `PendingApproval.answer`, so the normal DSH approval flow is not intercepted.
- **Settings → Companion pet**: display mode (inline (default) / desktop / both), an **Enable desktop overlay** button, overlay opacity, shell status and **Retry / restart shell**.
- **Fault tolerance**: install/start failures fall back to the inline pet and show the error in settings; shell crashes retry up to 3 times; the shell exits on Host IPC closure / watchdog.
- **Limits**: exclusive-fullscreen apps (games, some video players) can cover the overlay; auto-install currently targets Windows x64 only (macOS/Linux can use a manually placed Electron runtime); enabling the desktop overlay for the first time needs network (or a manually placed runtime); if DSH quits completely the shell exits too, so approval clicks still require the DSH client process.
- **Offline/manual install**: extract an Electron win32-x64 runtime into `$DSH_HOME/companion-pet-shell/win32-x64/`, rename `electron.exe` to `companion-pet-shell.exe`, remove `resources/default_app.asar`; the plugin copies `shell/` into `resources/app` when it starts.

## Thinking bubble

While the model is in the `thinking` phase, `state.thinking` carries the live `reasoning-delta` text from `agent/assistant-stream`. Above the pet the dock renders a scrolling white three-line bubble (line 1 is the session title, the next two lines are thinking text that auto-scroll to the newest line).

## Environment notes (DSH 0.3.0-rc.2 web profile)

This build adapts to the following findings from the running 0.3.0-rc.2 installation:

1. DSH 0.3.0-rc.2 has no `activity/status` SessionEvent. State transitions are projected from the official session events (`turn/start`, `step/start`, `assistant/message`, `tool/call`, `tool/result`, `turn/end`) and the live `agent/assistant-stream`; the legacy `activity/status` input is still accepted defensively.
2. A web deployment may be reachable over the LAN (for example started with `--host <lan-address>`) and requests come from the LAN address, so a hand-written loopback-only check would 403 the page's own fetches. Routes instead use DSH `webServer` auth and the Connection trusted-host admission (no custom loopback check).
3. `webUiExtensions` does not exist in 0.3.0-rc.2 here; the settings page is registered on the `settings.section` slot.
4. When the Web GUI is served under a path prefix (for example a reverse-proxy subpath), client URLs are resolved against `document.baseURI` (`src/client/urls.ts`) rather than origin-root absolute paths — otherwise spritesheet requests 404.

The desktop floating shell is implemented: a Host-side `ShellSupervisor` plus a bundled Electron shell; the Electron runtime is downloaded when the user explicitly enables the desktop overlay (the default is inline, with no download). Shell rendering, protocol and the approval bridge were verified with Linux Electron; Windows transparency/topmost/click-through/focus behaviour still needs final verification on a real Windows DSH Desktop.

## Changelog

See [CHANGELOG.md](./CHANGELOG.md).

## License

Code and original assets are released under the MIT license, see [LICENSE](./LICENSE); the bundled nine original Codex pets are copyright OpenAI — read [Assets and licensing](#assets-and-licensing) before distributing.
