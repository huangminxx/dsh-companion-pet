# dsh-companion-pet

English | [中文](README.md)

Inspired by the Codex companion.

A DeepSeek Harness (DSH) desktop-pet plugin: a floating companion inside the DSH Web window that reacts to session activity with sprite animations and bubbles.

## Positioning

Unlike typical pet plugins — which are embedded inside DeepSeek Harness as UI components (slots, cards or panels, constrained by the interface layout) — the companion here is an independent top-level floating layer **above the DSH application layer**: it does not occupy layout, can be dragged, resized, hidden and summoned freely, and reacts to session activity in real time with animations and bubbles.

## Features

- **Session-aware**: automatically switches animation and bubble for thinking, waiting, tool calls, review, done and failed phases; hovering the pet triggers the jumping pose; while waiting the pet holds the waiting pose and blinks occasionally. When idle it keeps breathing and blinking; the head follows the pointer while it moves and returns to the idle animation about 2 seconds after the pointer stops.
- **Live thinking display**: while the model thinks, the bubble above the pet shows the session title and streams the model's reasoning text in real time.
- **Inline approvals**: when approval is required, Agree / Reject buttons appear directly below the pet, so you can approve or reject on the pet without switching back to the DeepSeek Harness page.
- **10 built-in pets**: the nine original Codex companions plus Dounai, switchable in settings; the pet can be dragged, resized, hidden and summoned.
- **Click interaction**: click the pet to pat it and raise affinity.

## What is in this package

- Host half (`lib/index.js`): `PetService`, session-event projection, the `/api/companion-pet/*` HTTP API, and static assets under `/companion-pet-assets/*`.
- Client half (`lib/client.js`): the floating `PetDockEntry`, the `PetSprite` frame player (Codex v2 playback semantics), and the settings page section.
- Built-in pets: the nine original Codex companions (`assets/codex-pets/`, byte-identical copies of the Codex desktop spritesheets; see that directory's `README.md`) plus **Dounai** (`dounai`, the 10th built-in pet, using the V1.4 atlas `dounai-spritesheet-v1.4.png` with head-turn look frames enabled).

## Development

```sh
pnpm install
pnpm typecheck
pnpm test
pnpm clean && pnpm build
pnpm check:dist
```

Install the bundle with DSH's plugin manager (Plugins → Add plugin, or `plugin_manager` `install_bundle` with this directory's absolute path).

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

## Thinking bubble

While the model is in the `thinking` phase, `state.thinking` carries the live `reasoning-delta` text from `agent/assistant-stream`. Above the pet the dock renders a scrolling white three-line bubble (line 1 is the session title, the next two lines are thinking text that auto-scroll to the newest line).

## Environment notes (DSH 0.3.0-rc.2 web profile)

This build follows the implementation document and adapts four findings from the running 0.3.0-rc.2 installation:

1. DSH 0.3.0-rc.2 has no `activity/status` SessionEvent. State transitions are projected from the official session events (`turn/start`, `step/start`, `assistant/message`, `tool/call`, `tool/result`, `turn/end`) and the live `agent/assistant-stream`; the legacy `activity/status` input is still accepted defensively.
2. The web deployment runs with `--host 192.168.1.4` and requests come from the LAN address, so a hand-written loopback-only check would 403 the page's own fetches. Routes instead use DSH `webServer` auth and the Connection trusted-host admission (no custom loopback check).
3. `webUiExtensions` does not exist in 0.3.0-rc.2 here; the settings page is registered on the `settings.section` slot.
4. This deployment serves the Web GUI under a path prefix (`https://<host>/app/fn-deepseek-harness/`), so client URLs are resolved against `document.baseURI` (`src/client/urls.ts`) rather than origin-root absolute paths — otherwise spritesheet requests 404.

The desktop floating-shell part (implementation document §14) is not implemented and is not verifiable on this display-less Linux host.
