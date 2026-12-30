import type { PetAffinityView } from './types.js'
import type { PetAffinityRecord } from './persist.js'

export const AFFINITY_MAX = 999_999_999
export const PET_COOLDOWN_MS = 10_000
export const FEED_COOLDOWN_MS = 30_000

export const AFFINITY_RANKS = [
  '幼鲸', '伙伴', '挚友', '深海羁绊', '心有灵犀', '传说羁绊', '神话羁绊', '永恒之契', '鲸生共渡',
] as const
export const AFFINITY_THRESHOLDS = [0, 10, 30, 60, 100, 200, 400, 800, 1600]

export function rankOf(points: number): { rank: string; rankIndex: number; nextThreshold: number } {
  let idx = 0
  for (let i = 0; i < AFFINITY_THRESHOLDS.length; i += 1) {
    if (points >= (AFFINITY_THRESHOLDS[i] as number)) idx = i
  }
  const next = AFFINITY_THRESHOLDS[idx + 1] ?? AFFINITY_MAX
  return { rank: AFFINITY_RANKS[idx] as string, rankIndex: idx, nextThreshold: next }
}

export function affinityView(rec: PetAffinityRecord, now: number = Date.now()): PetAffinityView {
  const r = rankOf(rec.points)
  return {
    points: rec.points,
    rank: r.rank,
    rankIndex: r.rankIndex,
    nextThreshold: r.nextThreshold,
    petCooldown: rec.lastPetAt > 0 && now - rec.lastPetAt < PET_COOLDOWN_MS,
    feedCooldown: rec.lastFeedAt > 0 && now - rec.lastFeedAt < FEED_COOLDOWN_MS,
  }
}

export function tryPet(rec: PetAffinityRecord, now: number = Date.now()): 'accepted' | 'cooldown' {
  if (rec.lastPetAt > 0 && now - rec.lastPetAt < PET_COOLDOWN_MS) {
    rec.petRejects += 1
    return 'cooldown'
  }
  rec.points = Math.min(AFFINITY_MAX, rec.points + 1)
  rec.pets += 1
  rec.lastPetAt = now
  return 'accepted'
}

export function tryFeed(rec: PetAffinityRecord, now: number = Date.now()): 'accepted' | 'cooldown' {
  if (rec.lastFeedAt > 0 && now - rec.lastFeedAt < FEED_COOLDOWN_MS) {
    rec.feedRejects += 1
    return 'cooldown'
  }
  rec.points = Math.min(AFFINITY_MAX, rec.points + 5)
  rec.feeds += 1
  rec.lastFeedAt = now
  return 'accepted'
}
