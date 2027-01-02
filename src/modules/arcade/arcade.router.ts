import { Router } from 'express';
import { z } from 'zod';

import { RouteError } from '#src/common/classes/route-errors.ts';
import HttpStatusCodes from '#src/common/constants/HttpStatusCodes.ts';
import { hasPermission, type PublicUser } from '#src/lib/access.ts';
import { readBody, readId, readPage, readQueryText } from '#src/lib/http.ts';
import { prisma } from '#src/lib/prisma.ts';
import { requireAuth } from '#src/middleware/require-auth.ts';
import { requirePermission } from '#src/middleware/require-permission.ts';

const matchPlayerSchema = z.object({
  id: z.string().trim().max(40).default(''),
  name: z.string().trim().min(1).max(40),
  username: z.string().trim().max(40).optional(),
  avatarConfig: z.string().max(2000).optional(),
  score: z.number().int().min(0).max(1_000_000).optional(),
  rank: z.number().int().min(1).max(16).optional(),
  slot: z.number().int().min(0).max(16).optional(),
  stone: z.union([z.literal(1), z.literal(2)]).optional(),
  isWinner: z.boolean().optional(),
});

const chatEntrySchema = z.object({
  kind: z.enum(['chat', 'system', 'correct', 'hint']).default('chat'),
  author: z.string().trim().max(40).optional(),
  text: z.string().trim().min(1).max(240),
  at: z.string().max(40).optional(),
});

const createMatchSchema = z.object({
  game: z.enum(['draw-guess', 'gomoku', 'dawn-bay', 'zombie-survivor']),
  roomCode: z.string().trim().max(16).default(''),
  winnerName: z.string().trim().max(80).default(''),
  summary: z.string().trim().max(240).default(''),
  players: z.array(matchPlayerSchema).min(1).max(16),
  chatLogs: z.array(chatEntrySchema).max(200).default([]),
  result: z.record(z.string(), z.unknown()).default({}),
  startedAt: z.string().max(40).optional(),
  endedAt: z.string().max(40).optional(),
});

const tacticalChipSchema = z.object({
  id: z.string().max(48),
  rarity: z.enum(['common', 'rare', 'epic', 'legendary']),
  stat: z.enum(['damage', 'crit', 'ult', 'gadget', 'hp', 'vamp']),
  value: z.number().int().min(1).max(10_000),
  perk: z.enum(['dodge_heal', 'start_shield', 'auto_bolt', 'boss_slayer']).optional(),
});

const dailyChallengeRecordSchema = z.object({
  score: z.number().int().min(0).max(100_000_000).default(0),
  kills: z.number().int().min(0).max(10_000_000).default(0),
  timeSec: z.number().int().min(0).max(86_400).default(0),
  cleared: z.boolean().default(false),
});

const dailyBountyItemSchema = z.object({
  id: z.string().max(40),
  kind: z.enum(['kills', 'bosses', 'dodges', 'combo', 'stages', 'ult']),
  titleZh: z.string().max(80),
  titleEn: z.string().max(80),
  target: z.number().int().min(1).max(100_000),
  progress: z.number().int().min(0).max(1_000_000),
  rewardGold: z.number().int().min(0).max(100_000),
  claimed: z.boolean(),
});

const dailyBountyStateSchema = z.object({
  dateKey: z.string().max(20),
  items: z.array(dailyBountyItemSchema).max(6),
});

const loadoutPresetSchema = z.object({
  id: z.string().max(16),
  name: z.string().max(24),
  weapon: z.string().max(24),
  outfit: z.string().max(24),
  aura: z.string().max(24),
  starPower: z.string().max(32).optional(),
  chipIds: z.array(z.string().max(48)).max(3).default([]),
});

const zombieBuildSnapshotSchema = z.object({
  weapon: z.string().max(24),
  secondaryWeapon: z.string().max(24).optional(),
  outfit: z.string().max(24),
  aura: z.string().max(24).optional(),
  starPower: z.string().max(32).optional(),
  skills: z.record(z.string().max(32), z.number().int().min(0).max(99)).default({}),
  chips: z
    .array(
      z.object({
        rarity: z.string().max(20),
        stat: z.string().max(24),
        value: z.number().min(0).max(999),
        perk: z.string().max(24).optional(),
      }),
    )
    .max(3)
    .default([]),
  mode: z.string().max(24).default('endless'),
  difficulty: z.string().max(24).default('normal'),
  timeSec: z.number().int().min(0).max(86_400).default(0),
  kills: z.number().int().min(0).max(10_000_000).default(0),
  wave: z.number().int().min(0).max(1000).default(1),
});

const zombieRunHistoryItemSchema = z.object({
  at: z.string().max(40),
  mode: z.string().max(24),
  difficulty: z.string().max(24),
  mapId: z.string().max(24).optional(),
  weapon: z.string().max(24),
  outfit: z.string().max(24),
  timeSec: z.number().int().min(0).max(86_400),
  kills: z.number().int().min(0).max(10_000_000),
  wave: z.number().int().min(0).max(1000),
  gold: z.number().int().min(0).max(10_000_000),
  victory: z.boolean().default(false),
  peakDps: z.number().int().min(0).max(100_000_000).optional(),
});

const zombieStatsSchema = z.object({
  totalKills: z.number().int().min(0).max(100_000_000).default(0),
  bossesKilled: z.number().int().min(0).max(1_000_000).default(0),
  stagesCleared: z.number().int().min(0).max(1_000_000).default(0),
  campaignsWon: z.number().int().min(0).max(1_000_000).default(0),
  coopRevives: z.number().int().min(0).max(1_000_000).default(0),
  evolutionsUnlocked: z.number().int().min(0).max(1_000_000).default(0),
  totalGoldEarned: z.number().int().min(0).max(1_000_000_000).default(0),
  weaponsMaxed: z.number().int().min(0).max(100).default(0),
  perfectDodges: z.number().int().min(0).max(1_000_000).default(0),
  bestCombo: z.number().int().min(0).max(1_000_000).default(0),
});

const saveRecordsSchema = z.object({
  bestScores: z.record(z.string(), z.number().min(0).max(10_000_000)).default({}),
  bestTimes: z.record(z.string(), z.number().min(0).max(1_000_000)).default({}),
  bestMemoryMoves: z.record(z.string(), z.number().min(0).max(10_000)).default({}),
  bestReactionMs: z.number().min(1).max(60_000).nullable().optional(),
  gomokuWins: z.number().int().min(0).max(1_000_000).default(0),
  drawGuessWins: z.number().int().min(0).max(1_000_000).default(0),
  sokobanCleared: z.array(z.number().int().min(0).max(200)).max(200).default([]),
  screwBestLevel: z.number().int().min(0).max(10_000).default(0),
  arrowBestLevel: z.number().int().min(0).max(10_000).default(0),
  zombieProgress: z
    .object({
      gold: z.number().int().min(0).max(10_000_000).default(0),
      unlockedWeapons: z.array(z.string().max(24)).max(24).default(['rifle']),
      unlockedOutfits: z.array(z.string().max(24)).max(24).default(['agent']),
      selectedWeapon: z.string().max(24).default('rifle'),
      secondaryWeapon: z.string().max(24).optional(),
      selectedOutfit: z.string().max(24).default('agent'),
      weaponLevels: z.record(z.string().max(24), z.number().int().min(0).max(5)).default({}),
      weaponKills: z.record(z.string().max(24), z.number().int().min(0).max(100_000_000)).default({}),
      unlockedWeaponSkins: z.array(z.string().max(24)).max(32).default(['default']),
      selectedWeaponSkins: z.record(z.string().max(24), z.string().max(24)).default({}),
      seasonXp: z.number().int().min(0).max(100_000_000).default(0),
      claimedPassLevels: z.array(z.number().int().min(1).max(60)).max(60).default([]),
      equippedTitle: z.string().max(32).default(''),
      bestBuildSnapshot: zombieBuildSnapshotSchema.optional(),
      runHistory: z.array(zombieRunHistoryItemSchema).max(25).default([]),
      defenseClears: z.number().int().min(0).max(1_000_000).default(0),
      unlockedAuras: z.array(z.string().max(24)).max(24).default(['none']),
      selectedAura: z.string().max(24).default('none'),
      unlockedStarPowers: z.array(z.string().max(32)).max(40).default([]),
      selectedStarPowers: z.record(z.string().max(24), z.string().max(32)).default({}),
      dailyBounties: dailyBountyStateSchema.optional(),
      stageStars: z.record(z.string().max(24), z.number().int().min(0).max(3)).default({}),
      chips: z.array(tacticalChipSchema).max(60).default([]),
      equippedChipIds: z.array(z.string().max(48)).max(3).default([]),
      claimedAchievements: z.array(z.string().max(40)).max(60).default([]),
      loadoutPresets: z.array(loadoutPresetSchema).max(4).default([]),
      bestStage: z.number().int().min(0).max(50).default(0),
      stats: zombieStatsSchema.default({
        totalKills: 0,
        bossesKilled: 0,
        stagesCleared: 0,
        campaignsWon: 0,
        coopRevives: 0,
        evolutionsUnlocked: 0,
        totalGoldEarned: 0,
        weaponsMaxed: 0,
        perfectDodges: 0,
        bestCombo: 0,
      }),
      metaLevels: z
        .object({
          attack: z.number().int().min(0).max(10).default(0),
          armor: z.number().int().min(0).max(10).default(0),
          agility: z.number().int().min(0).max(10).default(0),
          greed: z.number().int().min(0).max(10).default(0),
          crit_dmg: z.number().int().min(0).max(10).default(0),
          ult_charge: z.number().int().min(0).max(10).default(0),
          gadget_cd: z.number().int().min(0).max(10).default(0),
          medic: z.number().int().min(0).max(10).default(0),
        })
        .default({
          attack: 0,
          armor: 0,
          agility: 0,
          greed: 0,
          crit_dmg: 0,
          ult_charge: 0,
          gadget_cd: 0,
          medic: 0,
        }),
      bestTimeSec: z.number().int().min(0).max(86_400).default(0),
      bestKills: z.number().int().min(0).max(10_000_000).default(0),
      bestWave: z.number().int().min(0).max(1000).default(0),
      bestiaryKills: z.record(z.string().max(32), z.number().int().min(0).max(100_000_000)).default({}),
      bestiaryClaimedTier: z.record(z.string().max(32), z.number().int().min(0).max(3)).default({}),
      bossRushBestSec: z.number().int().min(0).max(86_400).default(0),
      bossRushClears: z.number().int().min(0).max(1_000_000).default(0),
      dailyChallengeBest: z.record(z.string().max(20), dailyChallengeRecordSchema).default({}),
    })
    .optional(),
  dawnBayBestLap: z.number().min(0.1).max(86_400).nullable().optional(),
  playCounts: z.record(z.string(), z.number().int().min(0).max(1_000_000)).default({}),
  recentPlays: z
    .array(
      z.object({
        id: z.string().max(64),
        game: z.string().max(32),
        metric: z.string().max(80),
        detail: z.string().max(120).optional(),
        playedAt: z.string().max(40),
      }),
    )
    .max(50)
    .default([]),
  lastPlayed: z.string().max(32).nullable().optional(),
});

type RecordsBlob = z.infer<typeof saveRecordsSchema>;

const WINDOW_MS = 60_000;
const MAX_MATCH_SAVES = 15;
const saveAttempts = new Map<string, { count: number; reset: number }>();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const slot = saveAttempts.get(ip);
  if (!slot || slot.reset < now) {
    saveAttempts.set(ip, { count: 1, reset: now + WINDOW_MS });
    return false;
  }
  slot.count += 1;
  return slot.count > MAX_MATCH_SAVES;
}

function safeJsonParse<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeDate(iso?: string): Date {
  if (!iso) return new Date();
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

function mergeRecords(prev: Partial<RecordsBlob>, incoming: RecordsBlob): RecordsBlob {
  const bestScores: Record<string, number> = { ...(prev.bestScores ?? {}) };
  for (const [k, v] of Object.entries(incoming.bestScores)) {
    bestScores[k] = Math.max(bestScores[k] ?? 0, v);
  }

  const bestTimes: Record<string, number> = { ...(prev.bestTimes ?? {}) };
  for (const [k, v] of Object.entries(incoming.bestTimes)) {
    if (v > 0) bestTimes[k] = bestTimes[k] ? Math.min(bestTimes[k], v) : v;
  }

  const bestMemoryMoves: Record<string, number> = { ...(prev.bestMemoryMoves ?? {}) };
  for (const [k, v] of Object.entries(incoming.bestMemoryMoves)) {
    if (v > 0) bestMemoryMoves[k] = bestMemoryMoves[k] ? Math.min(bestMemoryMoves[k], v) : v;
  }

  const bestReactionMs =
    prev.bestReactionMs && incoming.bestReactionMs
      ? Math.min(prev.bestReactionMs, incoming.bestReactionMs)
      : incoming.bestReactionMs ?? prev.bestReactionMs ?? null;

  const dawnBayBestLap =
    prev.dawnBayBestLap && incoming.dawnBayBestLap
      ? Math.min(prev.dawnBayBestLap, incoming.dawnBayBestLap)
      : incoming.dawnBayBestLap ?? prev.dawnBayBestLap ?? null;

  const sokobanCleared = [
    ...new Set([...(prev.sokobanCleared ?? []), ...incoming.sokobanCleared]),
  ].sort((a, b) => a - b);

  const playCounts: Record<string, number> = { ...(prev.playCounts ?? {}) };
  for (const [k, v] of Object.entries(incoming.playCounts)) {
    playCounts[k] = Math.max(playCounts[k] ?? 0, v);
  }

  const seenPlayIds = new Set<string>();
  const recentPlays = [...incoming.recentPlays, ...(prev.recentPlays ?? [])]
    .filter((entry) => {
      if (seenPlayIds.has(entry.id)) return false;
      seenPlayIds.add(entry.id);
      return true;
    })
    .sort((a, b) => b.playedAt.localeCompare(a.playedAt))
    .slice(0, 40);

  const prevZ = prev.zombieProgress;
  const incZ = incoming.zombieProgress;
  const zombieProgress = incZ
    ? (() => {
        const weaponLevels: Record<string, number> = { ...(prevZ?.weaponLevels ?? {}) };
        for (const [k, v] of Object.entries(incZ.weaponLevels ?? {})) {
          weaponLevels[k] = Math.max(weaponLevels[k] ?? 0, v);
        }
        const weaponKills: Record<string, number> = { ...(prevZ?.weaponKills ?? {}) };
        for (const [k, v] of Object.entries(incZ.weaponKills ?? {})) {
          weaponKills[k] = Math.max(weaponKills[k] ?? 0, v);
        }
        const unlockedWeaponSkins = [
          ...new Set(['default', ...(prevZ?.unlockedWeaponSkins ?? []), ...(incZ.unlockedWeaponSkins ?? [])]),
        ];
        const selectedWeaponSkins: Record<string, string> = {
          ...(prevZ?.selectedWeaponSkins ?? {}),
          ...(incZ.selectedWeaponSkins ?? {}),
        };
        const claimedPassLevels = [
          ...new Set([...(prevZ?.claimedPassLevels ?? []), ...(incZ.claimedPassLevels ?? [])]),
        ].sort((a, b) => a - b);
        const seenRunAt = new Set<string>();
        const runHistory = [...(incZ.runHistory ?? []), ...(prevZ?.runHistory ?? [])]
          .filter((item) => {
            const key = `${item.at}-${item.kills}-${item.timeSec}`;
            if (seenRunAt.has(key)) return false;
            seenRunAt.add(key);
            return true;
          })
          .sort((a, b) => b.at.localeCompare(a.at))
          .slice(0, 20);
        const prevSnap = prevZ?.bestBuildSnapshot;
        const incSnap = incZ.bestBuildSnapshot;
        const bestBuildSnapshot =
          incSnap && (!prevSnap || incSnap.kills >= prevSnap.kills || incSnap.timeSec >= prevSnap.timeSec)
            ? incSnap
            : prevSnap;
        const stageStars: Record<string, number> = { ...(prevZ?.stageStars ?? {}) };
        for (const [k, v] of Object.entries(incZ.stageStars ?? {})) {
          stageStars[k] = Math.max(stageStars[k] ?? 0, v);
        }
        const bestiaryKills: Record<string, number> = { ...(prevZ?.bestiaryKills ?? {}) };
        for (const [k, v] of Object.entries(incZ.bestiaryKills ?? {})) {
          bestiaryKills[k] = Math.max(bestiaryKills[k] ?? 0, v);
        }
        const bestiaryClaimedTier: Record<string, number> = { ...(prevZ?.bestiaryClaimedTier ?? {}) };
        for (const [k, v] of Object.entries(incZ.bestiaryClaimedTier ?? {})) {
          bestiaryClaimedTier[k] = Math.max(bestiaryClaimedTier[k] ?? 0, v);
        }
        const dailyChallengeBest: Record<string, z.infer<typeof dailyChallengeRecordSchema>> = {
          ...(prevZ?.dailyChallengeBest ?? {}),
        };
        for (const [k, v] of Object.entries(incZ.dailyChallengeBest ?? {})) {
          const prevDay = dailyChallengeBest[k];
          if (!prevDay || v.score > prevDay.score || (v.cleared && !prevDay.cleared)) {
            dailyChallengeBest[k] = {
              score: Math.max(prevDay?.score ?? 0, v.score),
              kills: Math.max(prevDay?.kills ?? 0, v.kills),
              timeSec: Math.max(prevDay?.timeSec ?? 0, v.timeSec),
              cleared: Boolean(prevDay?.cleared || v.cleared),
            };
          }
        }
        const prevRush = prevZ?.bossRushBestSec ?? 0;
        const incRush = incZ.bossRushBestSec ?? 0;
        const bossRushBestSec =
          prevRush > 0 && incRush > 0 ? Math.min(prevRush, incRush) : Math.max(prevRush, incRush);
        const prevSt = prevZ?.stats;
        const incSt = incZ.stats;
        const unlockedStarPowers = [
          ...new Set([...(prevZ?.unlockedStarPowers ?? []), ...(incZ.unlockedStarPowers ?? [])]),
        ];
        const selectedStarPowers: Record<string, string> = {
          ...(prevZ?.selectedStarPowers ?? {}),
          ...(incZ.selectedStarPowers ?? {}),
        };
        return {
          gold: incZ.gold,
          unlockedWeapons: [...new Set(['rifle', ...(prevZ?.unlockedWeapons ?? []), ...incZ.unlockedWeapons])],
          unlockedOutfits: [...new Set(['agent', ...(prevZ?.unlockedOutfits ?? []), ...incZ.unlockedOutfits])],
          selectedWeapon: incZ.selectedWeapon,
          ...(incZ.secondaryWeapon
            ? { secondaryWeapon: incZ.secondaryWeapon }
            : prevZ?.secondaryWeapon
              ? { secondaryWeapon: prevZ.secondaryWeapon }
              : {}),
          selectedOutfit: incZ.selectedOutfit,
          weaponLevels,
          weaponKills,
          unlockedWeaponSkins,
          selectedWeaponSkins,
          seasonXp: Math.max(prevZ?.seasonXp ?? 0, incZ.seasonXp ?? 0),
          claimedPassLevels,
          equippedTitle: incZ.equippedTitle ?? prevZ?.equippedTitle ?? '',
          ...(bestBuildSnapshot ? { bestBuildSnapshot } : {}),
          runHistory,
          defenseClears: Math.max(prevZ?.defenseClears ?? 0, incZ.defenseClears ?? 0),
          unlockedAuras: [...new Set(['none', ...(prevZ?.unlockedAuras ?? []), ...(incZ.unlockedAuras ?? [])])],
          selectedAura: incZ.selectedAura ?? prevZ?.selectedAura ?? 'none',
          unlockedStarPowers,
          selectedStarPowers,
          ...(incZ.dailyBounties
            ? { dailyBounties: incZ.dailyBounties }
            : prevZ?.dailyBounties
              ? { dailyBounties: prevZ.dailyBounties }
              : {}),
          stageStars,
          chips: incZ.chips,
          equippedChipIds: incZ.equippedChipIds,
          claimedAchievements: [
            ...new Set([...(prevZ?.claimedAchievements ?? []), ...(incZ.claimedAchievements ?? [])]),
          ],
          loadoutPresets: incZ.loadoutPresets ?? prevZ?.loadoutPresets ?? [],
          bestStage: Math.max(prevZ?.bestStage ?? 0, incZ.bestStage ?? 0),
          stats: {
            totalKills: Math.max(prevSt?.totalKills ?? 0, incSt?.totalKills ?? 0),
            bossesKilled: Math.max(prevSt?.bossesKilled ?? 0, incSt?.bossesKilled ?? 0),
            stagesCleared: Math.max(prevSt?.stagesCleared ?? 0, incSt?.stagesCleared ?? 0),
            campaignsWon: Math.max(prevSt?.campaignsWon ?? 0, incSt?.campaignsWon ?? 0),
            coopRevives: Math.max(prevSt?.coopRevives ?? 0, incSt?.coopRevives ?? 0),
            evolutionsUnlocked: Math.max(prevSt?.evolutionsUnlocked ?? 0, incSt?.evolutionsUnlocked ?? 0),
            totalGoldEarned: Math.max(prevSt?.totalGoldEarned ?? 0, incSt?.totalGoldEarned ?? 0),
            weaponsMaxed: Math.max(prevSt?.weaponsMaxed ?? 0, incSt?.weaponsMaxed ?? 0),
            perfectDodges: Math.max(prevSt?.perfectDodges ?? 0, incSt?.perfectDodges ?? 0),
            bestCombo: Math.max(prevSt?.bestCombo ?? 0, incSt?.bestCombo ?? 0),
          },
          metaLevels: {
            attack: Math.max(prevZ?.metaLevels?.attack ?? 0, incZ.metaLevels.attack),
            armor: Math.max(prevZ?.metaLevels?.armor ?? 0, incZ.metaLevels.armor),
            agility: Math.max(prevZ?.metaLevels?.agility ?? 0, incZ.metaLevels.agility),
            greed: Math.max(prevZ?.metaLevels?.greed ?? 0, incZ.metaLevels.greed),
            crit_dmg: Math.max(prevZ?.metaLevels?.crit_dmg ?? 0, incZ.metaLevels.crit_dmg ?? 0),
            ult_charge: Math.max(prevZ?.metaLevels?.ult_charge ?? 0, incZ.metaLevels.ult_charge ?? 0),
            gadget_cd: Math.max(prevZ?.metaLevels?.gadget_cd ?? 0, incZ.metaLevels.gadget_cd ?? 0),
            medic: Math.max(prevZ?.metaLevels?.medic ?? 0, incZ.metaLevels.medic ?? 0),
          },
          bestTimeSec: Math.max(prevZ?.bestTimeSec ?? 0, incZ.bestTimeSec),
          bestKills: Math.max(prevZ?.bestKills ?? 0, incZ.bestKills),
          bestWave: Math.max(prevZ?.bestWave ?? 0, incZ.bestWave),
          bestiaryKills,
          bestiaryClaimedTier,
          bossRushBestSec,
          bossRushClears: Math.max(prevZ?.bossRushClears ?? 0, incZ.bossRushClears ?? 0),
          dailyChallengeBest,
        };
      })()
    : prevZ;

  return {
    bestScores,
    bestTimes,
    bestMemoryMoves,
    bestReactionMs,
    gomokuWins: Math.max(prev.gomokuWins ?? 0, incoming.gomokuWins),
    drawGuessWins: Math.max(prev.drawGuessWins ?? 0, incoming.drawGuessWins),
    sokobanCleared,
    screwBestLevel: Math.max(prev.screwBestLevel ?? 0, incoming.screwBestLevel),
    arrowBestLevel: Math.max(prev.arrowBestLevel ?? 0, incoming.arrowBestLevel),
    ...(zombieProgress ? { zombieProgress } : {}),
    dawnBayBestLap,
    playCounts,
    recentPlays,
    lastPlayed: incoming.lastPlayed ?? prev.lastPlayed ?? null,
  };
}

function isParticipant(
  row: { hostUserId: string | null; playersJson: string },
  user: PublicUser,
): boolean {
  if (row.hostUserId === user.id) return true;
  const players = safeJsonParse<{ username?: string }[]>(row.playersJson, []);
  return players.some(
    (p) => typeof p.username === 'string' && p.username.toLowerCase() === user.username.toLowerCase(),
  );
}

const router = Router();

// List persisted online match records (requires auth: own matches only, or all for admins with ?scope=all)
router.get('/matches', requireAuth, async (req, res) => {
  const caller = res.locals.user as PublicUser;
  const { page, pageSize, skip } = readPage(req.query.page, req.query.pageSize);
  const game = typeof req.query.game === 'string' ? req.query.game : 'all';
  const scope = typeof req.query.scope === 'string' ? req.query.scope : 'mine';
  const q = readQueryText(req.query.q);
  const header = req.header('authorization');
  const [canViewAll, canManage] = await Promise.all([
    hasPermission(header, 'arcade:view', 'arcade:write'),
    hasPermission(header, 'arcade:write'),
  ]);
  const isAdmin = caller.roleCode === 'admin';
  const viewingAll = scope === 'all' && (isAdmin || canViewAll);

  const filters: Record<string, unknown>[] = [];
  if (game === 'draw-guess' || game === 'gomoku' || game === 'dawn-bay' || game === 'zombie-survivor') {
    filters.push({ game });
  }
  if (q) {
    filters.push({
      OR: [
        { roomCode: { contains: q } },
        { winnerName: { contains: q } },
        { summary: { contains: q } },
        { playersJson: { contains: q } },
        { chatLogsJson: { contains: q } },
      ],
    });
  }
  if (!viewingAll) {
    filters.push({
      OR: [
        { hostUserId: caller.id },
        { playersJson: { contains: `"username":"${caller.username}"` } },
      ],
    });
  }
  const where = filters.length > 0 ? { AND: filters } : {};

  const [rows, total] = await Promise.all([
    prisma.arcadeMatch.findMany({
      where,
      orderBy: [{ endedAt: 'desc' }, { id: 'desc' }],
      skip,
      take: pageSize,
    }),
    prisma.arcadeMatch.count({ where }),
  ]);

  res.status(HttpStatusCodes.OK).json({
    items: rows.map((row) => {
      const players = safeJsonParse<unknown[]>(row.playersJson, []);
      const chatLogs = safeJsonParse<unknown[]>(row.chatLogsJson, []);
      const result = safeJsonParse<Record<string, unknown>>(row.resultJson, {});
      return {
        id: row.id,
        game: row.game,
        roomCode: row.roomCode,
        winnerName: row.winnerName,
        summary: row.summary,
        players,
        chatCount: chatLogs.length,
        result,
        startedAt: row.startedAt.toISOString(),
        endedAt: row.endedAt.toISOString(),
        canDelete: isAdmin || canManage || row.hostUserId === caller.id,
      };
    }),
    total,
    page,
    pageSize,
  });
});

// Get full online match record including chat logs (strictly participant or admin/arcade:view)
router.get('/matches/:id', requireAuth, async (req, res) => {
  const caller = res.locals.user as PublicUser;
  const id = readId(req.params.id);
  const header = req.header('authorization');
  const [canViewAll, canManage] = await Promise.all([
    hasPermission(header, 'arcade:view', 'arcade:write'),
    hasPermission(header, 'arcade:write'),
  ]);
  const isAdmin = caller.roleCode === 'admin';
  const row = await prisma.arcadeMatch.findUnique({ where: { id } });
  if (!row) {
    throw new RouteError(HttpStatusCodes.NOT_FOUND, '对局记录不存在');
  }
  if (!isAdmin && !canViewAll && !isParticipant(row, caller)) {
    throw new RouteError(HttpStatusCodes.FORBIDDEN, '没有权限');
  }
  res.status(HttpStatusCodes.OK).json({
    id: row.id,
    game: row.game,
    roomCode: row.roomCode,
    winnerName: row.winnerName,
    summary: row.summary,
    players: safeJsonParse<unknown[]>(row.playersJson, []),
    chatLogs: safeJsonParse<unknown[]>(row.chatLogsJson, []),
    result: safeJsonParse<Record<string, unknown>>(row.resultJson, {}),
    startedAt: row.startedAt.toISOString(),
    endedAt: row.endedAt.toISOString(),
    canDelete: isAdmin || canManage || row.hostUserId === caller.id,
  });
});

// Save a finished online match (authenticated users only; guests keep matches in browser localStorage)
router.post('/matches', requireAuth, async (req, res) => {
  const caller = res.locals.user as PublicUser;
  const ip = req.ip ?? 'local';
  if (rateLimited(ip)) {
    throw new RouteError(HttpStatusCodes.TOO_MANY_REQUESTS, '操作太频繁，请稍后再试');
  }
  const input = readBody(createMatchSchema, req.body);

  const resultJson = JSON.stringify(input.result);
  if (resultJson.length > 100_000) {
    throw new RouteError(HttpStatusCodes.BAD_REQUEST, '对局结果数据过大');
  }

  const created = await prisma.arcadeMatch.create({
    data: {
      game: input.game,
      roomCode: input.roomCode,
      hostUserId: caller.id,
      winnerName: input.winnerName,
      summary: input.summary,
      playersJson: JSON.stringify(input.players),
      chatLogsJson: JSON.stringify(input.chatLogs),
      resultJson,
      startedAt: safeDate(input.startedAt),
      endedAt: safeDate(input.endedAt),
    },
  });

  res.status(HttpStatusCodes.CREATED).json({
    id: created.id,
    game: created.game,
    roomCode: created.roomCode,
    endedAt: created.endedAt.toISOString(),
  });
});

// Delete a match record (admin, arcade:write, or room host)
router.delete('/matches/:id', requireAuth, async (req, res) => {
  const id = readId(req.params.id);
  const caller = res.locals.user as PublicUser;
  const row = await prisma.arcadeMatch.findUnique({ where: { id } });
  if (!row) {
    throw new RouteError(HttpStatusCodes.NOT_FOUND, '对局记录不存在');
  }
  const canManage =
    caller.roleCode === 'admin' ||
    (await hasPermission(req.header('authorization'), 'arcade:write'));
  if (!canManage && row.hostUserId !== caller.id) {
    throw new RouteError(HttpStatusCodes.FORBIDDEN, '没有权限');
  }
  await prisma.arcadeMatch.delete({ where: { id } });
  res.status(HttpStatusCodes.OK).json({ id, deleted: true });
});

// Admin: list all users' cloud-synced play records
router.get(
  '/manage/records',
  requireAuth,
  requirePermission('arcade:view', 'arcade:write'),
  async (req, res) => {
    const { page, pageSize, skip } = readPage(req.query.page, req.query.pageSize);
    const q = readQueryText(req.query.q);
    const where = q
      ? {
          user: {
            OR: [
              { username: { contains: q } },
              { displayName: { contains: q } },
            ],
          },
        }
      : {};

    const [rows, total] = await Promise.all([
      prisma.arcadeRecord.findMany({
        where,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        skip,
        take: pageSize,
        include: {
          user: {
            select: {
              id: true,
              username: true,
              displayName: true,
              avatarConfig: true,
              roleCode: true,
            },
          },
        },
      }),
      prisma.arcadeRecord.count({ where }),
    ]);

    res.status(HttpStatusCodes.OK).json({
      items: rows.map((row) => ({
        id: row.id,
        userId: row.userId,
        user: {
          id: row.user.id,
          username: row.user.username,
          displayName: row.user.displayName || row.user.username,
          avatarConfig: row.user.avatarConfig ?? '',
          roleCode: row.user.roleCode,
        },
        totalPlays: row.totalPlays,
        records: safeJsonParse<Record<string, unknown>>(row.recordsJson, {}),
        updatedAt: row.updatedAt.toISOString(),
      })),
      total,
      page,
      pageSize,
    });
  },
);

// Admin: reset/delete a user's cloud-synced play records
router.delete(
  '/manage/records/:userId',
  requireAuth,
  requirePermission('arcade:write'),
  async (req, res) => {
    const userId = readId(req.params.userId);
    await prisma.arcadeRecord.deleteMany({ where: { userId } });
    res.status(HttpStatusCodes.OK).json({ userId, deleted: true });
  },
);

const announcementItemSchema = z.object({
  tag: z.enum(['feature', 'combat', 'content', 'ui', 'coop', 'balance']).default('feature'),
  titleZh: z.string().trim().min(1).max(120),
  titleEn: z.string().trim().max(120).default(''),
  descZh: z.string().trim().min(1).max(600),
  descEn: z.string().trim().max(600).default(''),
});

const upsertAnnouncementSchema = z.object({
  game: z.string().trim().min(1).max(32).default('zombie-survivor'),
  version: z.string().trim().min(1).max(24),
  titleZh: z.string().trim().min(1).max(120),
  titleEn: z.string().trim().max(120).default(''),
  summaryZh: z.string().trim().max(240).default(''),
  summaryEn: z.string().trim().max(240).default(''),
  badgeZh: z.string().trim().max(24).default(''),
  badgeEn: z.string().trim().max(24).default(''),
  items: z.array(announcementItemSchema).min(1).max(30),
  published: z.boolean().default(true),
  pinned: z.boolean().default(false),
  publishedAt: z.string().max(40).optional(),
});

function serializeAnnouncement(row: {
  id: string;
  game: string;
  version: string;
  titleZh: string;
  titleEn: string;
  summaryZh: string;
  summaryEn: string;
  badgeZh: string;
  badgeEn: string;
  itemsJson: string;
  published: boolean;
  pinned: boolean;
  publishedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: row.id,
    game: row.game,
    version: row.version,
    titleZh: row.titleZh,
    titleEn: row.titleEn || row.titleZh,
    summaryZh: row.summaryZh,
    summaryEn: row.summaryEn || row.summaryZh,
    badgeZh: row.badgeZh,
    badgeEn: row.badgeEn || row.badgeZh,
    items: safeJsonParse<z.infer<typeof announcementItemSchema>[]>(row.itemsJson, []),
    published: row.published,
    pinned: row.pinned,
    publishedAt: row.publishedAt.toISOString(),
    date: row.publishedAt.toISOString().slice(0, 10),
  };
}

// Public: list published update announcements / patch notes for an arcade game
router.get('/announcements', async (req, res) => {
  const game = typeof req.query.game === 'string' && req.query.game.trim() ? req.query.game.trim().slice(0, 32) : 'zombie-survivor';
  const rows = await prisma.arcadeAnnouncement.findMany({
    where: { game, published: true },
    orderBy: [{ pinned: 'desc' }, { publishedAt: 'desc' }, { createdAt: 'desc' }],
    take: 50,
  });
  const items = rows.map(serializeAnnouncement);
  res.status(HttpStatusCodes.OK).json({
    game,
    latestVersion: items[0]?.version ?? '',
    items,
  });
});

// Admin: create a new update announcement
router.post(
  '/announcements',
  requireAuth,
  requirePermission('arcade:write'),
  async (req, res) => {
    const input = readBody(upsertAnnouncementSchema, req.body);
    const created = await prisma.arcadeAnnouncement.create({
      data: {
        game: input.game,
        version: input.version,
        titleZh: input.titleZh,
        titleEn: input.titleEn || input.titleZh,
        summaryZh: input.summaryZh,
        summaryEn: input.summaryEn || input.summaryZh,
        badgeZh: input.badgeZh,
        badgeEn: input.badgeEn || input.badgeZh,
        itemsJson: JSON.stringify(input.items),
        published: input.published,
        pinned: input.pinned,
        publishedAt: safeDate(input.publishedAt),
      },
    });
    res.status(HttpStatusCodes.CREATED).json(serializeAnnouncement(created));
  },
);

// Admin: update an existing announcement
router.put(
  '/announcements/:id',
  requireAuth,
  requirePermission('arcade:write'),
  async (req, res) => {
    const id = readId(req.params.id);
    const input = readBody(upsertAnnouncementSchema, req.body);
    const existing = await prisma.arcadeAnnouncement.findUnique({ where: { id } });
    if (!existing) {
      throw new RouteError(HttpStatusCodes.NOT_FOUND, '更新公告不存在');
    }
    const updated = await prisma.arcadeAnnouncement.update({
      where: { id },
      data: {
        game: input.game,
        version: input.version,
        titleZh: input.titleZh,
        titleEn: input.titleEn || input.titleZh,
        summaryZh: input.summaryZh,
        summaryEn: input.summaryEn || input.summaryZh,
        badgeZh: input.badgeZh,
        badgeEn: input.badgeEn || input.badgeZh,
        itemsJson: JSON.stringify(input.items),
        published: input.published,
        pinned: input.pinned,
        publishedAt: input.publishedAt ? safeDate(input.publishedAt) : existing.publishedAt,
      },
    });
    res.status(HttpStatusCodes.OK).json(serializeAnnouncement(updated));
  },
);

// Admin: delete an announcement
router.delete(
  '/announcements/:id',
  requireAuth,
  requirePermission('arcade:write'),
  async (req, res) => {
    const id = readId(req.params.id);
    const existing = await prisma.arcadeAnnouncement.findUnique({ where: { id } });
    if (!existing) {
      throw new RouteError(HttpStatusCodes.NOT_FOUND, '更新公告不存在');
    }
    await prisma.arcadeAnnouncement.delete({ where: { id } });
    res.status(HttpStatusCodes.OK).json({ id, deleted: true });
  },
);

// Public Global Leaderboard for Zombie Survivor 3D (Time / Kills / Stage / Boss Rush / Daily Challenge!)
router.get('/leaderboard/zombie', async (req, res) => {
  const sort = typeof req.query.sort === 'string' ? req.query.sort : 'time';
  const dateKey =
    typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
      ? req.query.date
      : new Date().toISOString().slice(0, 10);
  const rows = await prisma.arcadeRecord.findMany({
    take: 250,
    orderBy: { updatedAt: 'desc' },
    include: {
      user: {
        select: {
          id: true,
          username: true,
          displayName: true,
          avatarConfig: true,
        },
      },
    },
  });

  type LbRow = {
    userId: string;
    username: string;
    displayName: string;
    avatarConfig: string;
    bestTimeSec: number;
    bestKills: number;
    bestWave: number;
    bestStage: number;
    bossRushBestSec: number;
    bossRushClears: number;
    dailyScore: number;
    dailyCleared: boolean;
    selectedWeapon: string;
    secondaryWeapon?: string;
    selectedOutfit: string;
    equippedTitle: string;
    seasonXp: number;
    bestBuildSnapshot?: z.infer<typeof zombieBuildSnapshotSchema>;
    campaignsWon: number;
  };

  const entries: LbRow[] = [];
  for (const row of rows) {
    const parsed = safeJsonParse<Partial<RecordsBlob>>(row.recordsJson, {});
    const zp = parsed.zombieProgress;
    if (!zp) continue;
    const bestTimeSec = Number(zp.bestTimeSec ?? 0);
    const bestKills = Number(zp.bestKills ?? 0);
    const bestStage = Number(zp.bestStage ?? 0);
    const bossRushBestSec = Number(zp.bossRushBestSec ?? 0);
    const bossRushClears = Number(zp.bossRushClears ?? 0);
    const dailyRec = zp.dailyChallengeBest?.[dateKey];
    const dailyScore = Number(dailyRec?.score ?? 0);
    const dailyCleared = Boolean(dailyRec?.cleared);

    if (sort === 'boss_rush' && bossRushBestSec <= 0) continue;
    if (sort === 'daily' && dailyScore <= 0) continue;
    if (sort !== 'boss_rush' && sort !== 'daily' && bestTimeSec <= 0 && bestKills <= 0 && bestStage <= 0) continue;

    entries.push({
      userId: row.userId,
      username: row.user.username,
      displayName: row.user.displayName || row.user.username,
      avatarConfig: row.user.avatarConfig ?? '',
      bestTimeSec,
      bestKills,
      bestWave: Number(zp.bestWave ?? 0),
      bestStage,
      bossRushBestSec,
      bossRushClears,
      dailyScore,
      dailyCleared,
      selectedWeapon: typeof zp.selectedWeapon === 'string' ? zp.selectedWeapon : 'rifle',
      ...(typeof zp.secondaryWeapon === 'string' ? { secondaryWeapon: zp.secondaryWeapon } : {}),
      selectedOutfit: typeof zp.selectedOutfit === 'string' ? zp.selectedOutfit : 'agent',
      equippedTitle: typeof zp.equippedTitle === 'string' ? zp.equippedTitle : '',
      seasonXp: Number(zp.seasonXp ?? 0),
      ...(zp.bestBuildSnapshot ? { bestBuildSnapshot: zp.bestBuildSnapshot } : {}),
      campaignsWon: Number(zp.stats?.campaignsWon ?? 0),
    });
  }

  entries.sort((a, b) => {
    if (sort === 'kills') {
      return b.bestKills - a.bestKills || b.bestTimeSec - a.bestTimeSec;
    }
    if (sort === 'stage') {
      return (
        b.bestStage - a.bestStage ||
        b.campaignsWon - a.campaignsWon ||
        b.bestKills - a.bestKills
      );
    }
    if (sort === 'boss_rush') {
      return a.bossRushBestSec - b.bossRushBestSec || b.bossRushClears - a.bossRushClears;
    }
    if (sort === 'daily') {
      return Number(b.dailyCleared) - Number(a.dailyCleared) || b.dailyScore - a.dailyScore;
    }
    return b.bestTimeSec - a.bestTimeSec || b.bestKills - a.bestKills;
  });

  res.status(HttpStatusCodes.OK).json({
    sort,
    dateKey,
    totalPlayers: entries.length,
    items: entries.slice(0, 25),
  });
});

// Get current user's cloud-synced single-player / arcade records
router.get('/records', requireAuth, async (_req, res) => {
  const caller = res.locals.user as PublicUser;
  const row = await prisma.arcadeRecord.findUnique({
    where: { userId: caller.id },
  });
  if (!row) {
    res.status(HttpStatusCodes.OK).json({
      records: null,
      totalPlays: 0,
      updatedAt: null,
    });
    return;
  }
  res.status(HttpStatusCodes.OK).json({
    records: safeJsonParse<Record<string, unknown>>(row.recordsJson, {}),
    totalPlays: row.totalPlays,
    updatedAt: row.updatedAt.toISOString(),
  });
});

// Save & merge current user's single-player / arcade records
router.put('/records', requireAuth, async (req, res) => {
  const caller = res.locals.user as PublicUser;
  const incoming = readBody(saveRecordsSchema, req.body);
  const existing = await prisma.arcadeRecord.findUnique({
    where: { userId: caller.id },
  });
  const prev = existing ? safeJsonParse<Partial<RecordsBlob>>(existing.recordsJson, {}) : {};
  const merged = mergeRecords(prev, incoming);
  const totalPlays = Object.values(merged.playCounts).reduce((sum, n) => sum + n, 0);

  const saved = await prisma.arcadeRecord.upsert({
    where: { userId: caller.id },
    create: {
      userId: caller.id,
      recordsJson: JSON.stringify(merged),
      totalPlays,
    },
    update: {
      recordsJson: JSON.stringify(merged),
      totalPlays,
    },
  });

  res.status(HttpStatusCodes.OK).json({
    records: merged,
    totalPlays: saved.totalPlays,
    updatedAt: saved.updatedAt.toISOString(),
  });
});

export default router;
