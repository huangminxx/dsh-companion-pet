import { useEffect, useState, useSyncExternalStore } from 'react'
import type { ReactElement } from 'react'
import type { PetDefinitionView } from '../types.js'
import { petStore, type PetStore } from './pet-store.js'
import { STYLES } from './styles.js'
import { en, zh } from './locales.js'
import { assetUrl } from './urls.js'

export interface PetSettingsCardProps {
  store?: PetStore
}

function dict(): Record<string, string> {
  if (typeof navigator !== 'undefined' && String(navigator.language || '').toLowerCase().startsWith('zh')) return zh
  return typeof navigator !== 'undefined' ? en : zh
}

function PreviewThumb({ def }: { def: PetDefinitionView }): ReactElement {
  const [idx, setIdx] = useState(0)
  useEffect(() => {
    const durations = def.idleSlowDurationsMs
    const t = setTimeout(() => setIdx((i) => (i + 1) % Math.max(1, def.animations.idle?.frameCount ?? 1)),
      durations[idx] ?? 1000)
    return () => clearTimeout(t)
  }, [idx, def])
  return (
    <div
      className="cp-thumb"
      style={{ backgroundImage: `url("${assetUrl(def.previewUrl ?? def.spritesheetUrl)}")`, backgroundPosition: `${(idx / 7) * 100}% 0%` }}
    />
  )
}

export function PetSettingsCard({ store = petStore }: PetSettingsCardProps): ReactElement {
  const snap = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const t = dict()
  const state = snap.state
  const pets = snap.pets
  const [size, setSize] = useState(state?.display.size ?? 160)
  const [opacity, setOpacity] = useState(state?.display.opacity ?? 1)

  useEffect(() => { if (state) setSize(state.display.size) }, [state?.display.size])
  useEffect(() => { if (state) setOpacity(state.display.opacity ?? 1) }, [state?.display.opacity])
  const shell = state?.shell
  const shellLabel = !shell ? ''
    : shell.state === 'running' ? t['settings.shell.running']
      : shell.state === 'installing' ? t['settings.shell.installing']
        : shell.state === 'starting' ? t['settings.shell.starting']
          : shell.state === 'failed' ? t['settings.shell.failed']
            : t['settings.shell.disabled']
  useEffect(() => { if (pets.length === 0) void store.loadPets() }, [pets.length, store])

  const noneSelected = !!state && !state.display.visible

  return (
    <div className="cp-settings">
      <style data-companion-pet>{STYLES}</style>
      <div>
        <h3>{t['settings.title']}</h3>
        <div className="cp-muted">{t['settings.desc']}</div>
      </div>
      <div className="cp-muted">{t['settings.picker.title']}</div>
      <div className="cp-grid">
        <button
          type="button"
          className={`cp-card${noneSelected ? ' sel' : ''}`}
          onClick={() => { void store.post('/api/companion-pet/set-visible', { visible: false }).then(() => store.poll()) }}
        >
          <div className="cp-thumb" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>∅</div>
          <div className="cp-cname">{t['settings.none']}</div>
          <div className="cp-cdesc">{t['settings.none.desc']}</div>
        </button>
        {pets.map((p) => (
          <button
            key={p.id}
            type="button"
            className={`cp-card${state?.pet.id === p.id && state.display.visible ? ' sel' : ''}`}
            onClick={() => {
              void store.post('/api/companion-pet/set-pet', { petId: p.id })
                .then(() => store.post('/api/companion-pet/set-visible', { visible: true }))
                .then(() => store.poll())
            }}
          >
            <PreviewThumb def={p} />
            <div className="cp-cname">{p.displayName}</div>
            <div className="cp-cdesc">{p.description}</div>
            {p.damaged ? <div className="cp-cdesc">{t['settings.damaged']}</div> : null}
          </button>
        ))}
      </div>
      {state ? (
        <>
          <div className="cp-row">
            <span>{t['settings.size']}</span>
            <input
              type="range" min={32} max={1024} step={8} value={size}
              onChange={(e) => setSize(Number(e.target.value))}
              onMouseUp={() => { void store.post('/api/companion-pet/set-config', { size }).then(() => store.poll()) }}
              onTouchEnd={() => { void store.post('/api/companion-pet/set-config', { size }).then(() => store.poll()) }}
            />
            <span>{size}px</span>
          </div>
          <div className="cp-row">
            <label>
              <input
                type="checkbox" checked={state.display.visible}
                onChange={(e) => { void store.post('/api/companion-pet/set-visible', { visible: e.target.checked }).then(() => store.poll()) }}
              />{' '}{t['settings.visible']}
            </label>
            <button type="button" className="cp-btn" onClick={() => { void store.post('/api/companion-pet/set-visible', { visible: true }).then(() => store.poll()) }}>{t['settings.summon']}</button>
            <button type="button" className="cp-btn" onClick={() => { void store.post('/api/companion-pet/set-config', { right: 24, bottom: 120 }).then(() => store.poll()) }}>{t['settings.reset']}</button>
          </div>
          <div className="cp-row">
            <span>{t['settings.surface']}</span>
            <select
              className="cp-select"
              value={state.display.surface ?? 'inline'}
              onChange={(e) => { void store.post('/api/companion-pet/set-config', { surface: e.target.value }).then(() => store.poll()) }}
            >
              <option value="desktop">{t['settings.surface.desktop']}</option>
              <option value="inline">{t['settings.surface.inline']}</option>
              <option value="both">{t['settings.surface.both']}</option>
            </select>
          </div>
          <div className="cp-row">
            <span>{t['settings.opacity']}</span>
            <input
              type="range" min={0.3} max={1} step={0.05} value={opacity}
              onChange={(e) => setOpacity(Number(e.target.value))}
              onMouseUp={() => { void store.post('/api/companion-pet/set-config', { opacity }).then(() => store.poll()) }}
              onTouchEnd={() => { void store.post('/api/companion-pet/set-config', { opacity }).then(() => store.poll()) }}
            />
            <span>{Math.round(opacity * 100)}%</span>
          </div>
          {shell ? (
            <div className="cp-row" style={{ alignItems: 'flex-start', flexDirection: 'column', gap: 6 }}>
              <div><strong>{t['settings.shell']}</strong>：{shellLabel}</div>
              {shell.message ? <div className="cp-muted">{shell.message}</div> : null}
              <div>
                {shell.desktopHost && state.display.surface === 'inline' ? (
                  <button
                    type="button"
                    className="cp-btn"
                    onClick={() => { void store.post('/api/companion-pet/set-config', { surface: 'desktop' }).then(() => store.poll()) }}
                  >{t['settings.shell.enable']}</button>
                ) : null}{' '}
                <button
                  type="button"
                  className="cp-btn"
                  onClick={() => { void store.post('/api/companion-pet/shell/restart', {}).then(() => store.poll()) }}
                >{t['settings.shell.restart']}</button>
              </div>
              <div className="cp-muted">{t['settings.shell.note']}</div>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  )
}
