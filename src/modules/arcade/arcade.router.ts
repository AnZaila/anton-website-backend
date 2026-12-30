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
      unlockedWeapons: z.array(z.string().max(24)).max(20).default(['rifle']),
      unlockedOutfits: z.array(z.string().max(24)).max(20).default(['agent']),
      selectedWeapon: z.string().max(24).default('rifle'),
      selectedOutfit: z.string().max(24).default('agent'),
      metaLevels: z
        .object({
          attack: z.number().int().min(0).max(10).default(0),
          armor: z.number().int().min(0).max(10).default(0),
          agility: z.number().int().min(0).max(10).default(0),
          greed: z.number().int().min(0).max(10).default(0),
        })
        .default({ attack: 0, armor: 0, agility: 0, greed: 0 }),
      bestTimeSec: z.number().int().min(0).max(86_400).default(0),
      bestKills: z.number().int().min(0).max(10_000_000).default(0),
      bestWave: z.number().int().min(0).max(1000).default(0),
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
    ? {
        gold: incZ.gold,
        unlockedWeapons: [...new Set(['rifle', ...(prevZ?.unlockedWeapons ?? []), ...incZ.unlockedWeapons])],
        unlockedOutfits: [...new Set(['agent', ...(prevZ?.unlockedOutfits ?? []), ...incZ.unlockedOutfits])],
        selectedWeapon: incZ.selectedWeapon,
        selectedOutfit: incZ.selectedOutfit,
        metaLevels: {
          attack: Math.max(prevZ?.metaLevels?.attack ?? 0, incZ.metaLevels.attack),
          armor: Math.max(prevZ?.metaLevels?.armor ?? 0, incZ.metaLevels.armor),
          agility: Math.max(prevZ?.metaLevels?.agility ?? 0, incZ.metaLevels.agility),
          greed: Math.max(prevZ?.metaLevels?.greed ?? 0, incZ.metaLevels.greed),
        },
        bestTimeSec: Math.max(prevZ?.bestTimeSec ?? 0, incZ.bestTimeSec),
        bestKills: Math.max(prevZ?.bestKills ?? 0, incZ.bestKills),
        bestWave: Math.max(prevZ?.bestWave ?? 0, incZ.bestWave),
      }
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
  if (game === 'draw-guess' || game === 'gomoku' || game === 'dawn-bay') {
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
