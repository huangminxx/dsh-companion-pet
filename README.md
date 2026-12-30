# dsh-companion-pet

DSH companion pet plugin — a registry-driven floating pet inside the DSH Web
window that reacts to session activity with sprite animations and bubbles.

## What is in this package

- Host half (`lib/index.js`): `PetService`, session-event projection, HTTP API
  under `/api/companion-pet/*`, static pet assets under `/companion-pet-assets/*`.
- Client half (`lib/client.js`): the floating `PetDockEntry`, the `PetSprite`
  frame player (Codex v2 playback semantics), the settings page section.
- Built-in pets: the nine original Codex companions (`assets/codex-pets/`,
  byte-identical copies of the Codex webview assets; see its `README.md`) plus
  **Dounai** (`dounai`, the 10th built-in pet, using the V1.4 atlas
  `dounai-spritesheet-v1.4.png` with head-turn look frames enabled).

## Development

```sh
pnpm install
pnpm typecheck
pnpm test
pnpm clean && pnpm build
pnpm check:dist
```

Install the bundle with DSH's plugin manager (Plugins → Add plugin, or
`plugin_manager` `install_bundle` with this directory's absolute path).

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

While the model is in the `thinking` phase, `state.thinking` carries the live
`reasoning-delta` text from `agent/assistant-stream`; the dock renders it in a
scrolling white bubble above the pet (auto-scrolls to the latest line).

## Environment notes (DSH 0.3.0-rc.2 web profile)

This build follows the implementation document but adapts three
env-specific findings from the live 0.3.0-rc.2 install:

1. DSH 0.3.0-rc.2 has no `activity/status` SessionEvent. State transitions
   are projected from the official session events (`turn/start`, `step/start`,
   `assistant/message`, `tool/call`, `tool/result`, `turn/end`) and the live
   `agent/assistant-stream`; the legacy `activity/status` input is still
   accepted defensively if a host ever sends it.
2. The web deployment runs with `--host 192.168.1.4` and requests come from
   the LAN address, so a hand-written loopback-only check would 403 the
   page's own fetches. Routes instead use DSH `webServer` auth and the
   Connection trusted-host admission (no custom loopback check).
3. `webUiExtensions` does not exist in 0.3.0-rc.2 here; the settings page is
   registered on the `settings.section` slot.
4. This deployment serves the Web GUI under a path prefix
   (`https://<host>/app/fn-deepseek-harness/`), so client URLs are resolved
   against `document.baseURI` (`src/client/urls.ts`) rather than as
   origin-root absolute paths — otherwise the pet spritesheet requests 404.

The desktop floating-shell part (§14) is not implemented/verifyable on this
display-less Linux host.
