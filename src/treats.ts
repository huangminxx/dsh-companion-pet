import type { PetTreatsRecord } from './persist.js'

export const MAX_TREATS = 20
export const TURNS_PER_TREAT = 30
export const TIME_TREAT_MS = 300 * 60_000

export interface TreatGrant {
  granted: number
  record: PetTreatsRecord
}

/** Award stored treats from the two reference rules (every 30 turns; every 300 min). */
export function grantTreats(rec: PetTreatsRecord, now: number = Date.now()): TreatGrant {
  let granted = 0
  if (rec.treats >= MAX_TREATS) return { granted, record: rec }
  const byTime = rec.lastTreatGrantAt === 0 ? false : now - rec.lastTreatGrantAt >= TIME_TREAT_MS
  const byTurns = rec.turnsAtLastTreatGrant >= TURNS_PER_TREAT
  if (byTime || byTurns) {
    granted = 1
    rec.treats = Math.min(MAX_TREATS, rec.treats + 1)
    rec.lastTreatGrantAt = now
    rec.turnsAtLastTreatGrant = 0
  }
  return { granted, record: rec }
}

/** Count one completed turn, then apply the turn-based treat rule. */
export function onTurnCompleted(rec: PetTreatsRecord, now: number = Date.now()): TreatGrant {
  rec.turnsAtLastTreatGrant += 1
  return grantTreats(rec, now)
}

export function spendTreat(rec: PetTreatsRecord): boolean {
  if (rec.treats <= 0) return false
  rec.treats -= 1
  return true
}
