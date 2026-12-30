import { describe, expect, it } from 'vitest'
import { affinityView, tryFeed, tryPet, PET_COOLDOWN_MS, FEED_COOLDOWN_MS } from './affinity.js'
import { defaultPersist } from './persist.js'
import { grantTreats, onTurnCompleted, spendTreat, MAX_TREATS, TURNS_PER_TREAT } from './treats.js'

describe('affinity and treats', () => {
  it('pet +1 with 10s cooldown; feed +5 with 30s cooldown', () => {
    const rec = defaultPersist().affinity
    expect(tryPet(rec, 1)).toBe('accepted')
    expect(rec.points).toBe(1)
    expect(tryPet(rec, 1 + PET_COOLDOWN_MS - 1)).toBe('cooldown')
    expect(rec.petRejects).toBe(1)
    expect(tryFeed(rec, 1)).toBe('accepted')
    expect(rec.points).toBe(6)
    expect(tryFeed(rec, 1 + FEED_COOLDOWN_MS - 1)).toBe('cooldown')
    expect(affinityView(rec, 1 + FEED_COOLDOWN_MS).feedCooldown).toBe(false)
  })

  it('treats: turn counter grants at 30, cap 20, spend', () => {
    const rec = defaultPersist().treats
    rec.lastTreatGrantAt = 1
    for (let i = 0; i < TURNS_PER_TREAT - 1; i += 1) onTurnCompleted(rec, 1000 + i)
    expect(rec.treats).toBe(0)
    onTurnCompleted(rec, 99999)
    expect(rec.treats).toBe(1)
    expect(grantTreats(rec, 99999).granted).toBe(0)
    rec.treats = MAX_TREATS
    expect(grantTreats(rec, 99999999).granted).toBe(0)
    expect(spendTreat(rec)).toBe(true)
    expect(rec.treats).toBe(MAX_TREATS - 1)
  })
})
