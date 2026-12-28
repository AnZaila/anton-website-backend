import { Router } from 'express';
import { z } from 'zod';

import { RouteError } from '#src/common/classes/route-errors.ts';
import HttpStatusCodes from '#src/common/constants/HttpStatusCodes.ts';
import type { PublicUser } from '#src/lib/access.ts';
import { readBody } from '#src/lib/http.ts';
import {
  countCachedAudioFiles,
  getOrCreatePinyinAudio,
  PINYIN_VOICES,
  type PinyinVoiceId,
} from '#src/lib/pinyin-tts.ts';
import { prisma } from '#src/lib/prisma.ts';
import { requireAuth } from '#src/middleware/require-auth.ts';

const lessonRecordSchema = z.object({
  lessonId: z.string().min(1).max(60),
  stars: z.number().int().min(1).max(3),
  bestScore: z.number().int().min(0).max(100),
  completedAt: z.string().max(40),
});

const mistakeRecordSchema = z.object({
  key: z.string().min(1).max(80),
  expected: z.string().min(1).max(60),
  hanzi: z.string().max(30).default(''),
  lastInput: z.string().max(60).default(''),
  category: z.string().max(30).default('tone'),
  wrongCount: z.number().int().min(1).max(999),
  correctStreak: z.number().int().min(0).max(99),
  updatedAt: z.string().max(40),
});

const progressPayloadSchema = z.object({
  completedLessons: z.array(lessonRecordSchema).max(100),
  masteredSymbols: z.array(z.string().max(30)).max(200),
  mistakes: z.array(mistakeRecordSchema).max(300),
  typingBestWpm: z.number().int().min(0).max(400),
  typingBestAcc: z.number().int().min(0).max(100),
  typingSessions: z.number().int().min(0).max(100000),
  listenTotal: z.number().int().min(0).max(1000000),
  listenCorrect: z.number().int().min(0).max(1000000),
  xp: z.number().int().min(0).max(10000000),
  streakDays: z.number().int().min(0).max(10000),
  lastStudyDate: z.string().max(20),
});

type ProgressData = z.infer<typeof progressPayloadSchema>;

function emptyProgress(): ProgressData {
  return {
    completedLessons: [],
    masteredSymbols: [],
    mistakes: [],
    typingBestWpm: 0,
    typingBestAcc: 0,
    typingSessions: 0,
    listenTotal: 0,
    listenCorrect: 0,
    xp: 0,
    streakDays: 0,
    lastStudyDate: '',
  };
}

function safeParseArray<T>(raw: string | undefined): T[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function fromRow(row: {
  completedLessons: string;
  masteredSymbols: string;
  mistakes: string;
  typingBestWpm: number;
  typingBestAcc: number;
  typingSessions: number;
  listenTotal: number;
  listenCorrect: number;
  xp: number;
  streakDays: number;
  lastStudyDate: string;
  updatedAt: Date;
}) {
  return {
    completedLessons: safeParseArray<ProgressData['completedLessons'][number]>(row.completedLessons),
    masteredSymbols: safeParseArray<string>(row.masteredSymbols),
    mistakes: safeParseArray<ProgressData['mistakes'][number]>(row.mistakes),
    typingBestWpm: row.typingBestWpm,
    typingBestAcc: row.typingBestAcc,
    typingSessions: row.typingSessions,
    listenTotal: row.listenTotal,
    listenCorrect: row.listenCorrect,
    xp: row.xp,
    streakDays: row.streakDays,
    lastStudyDate: row.lastStudyDate,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mergeProgress(base: ProgressData, incoming: ProgressData): ProgressData {
  const lessonMap = new Map<string, ProgressData['completedLessons'][number]>();
  for (const item of [...base.completedLessons, ...incoming.completedLessons]) {
    const prev = lessonMap.get(item.lessonId);
    if (!prev) {
      lessonMap.set(item.lessonId, item);
    } else {
      lessonMap.set(item.lessonId, {
        lessonId: item.lessonId,
        stars: Math.max(prev.stars, item.stars),
        bestScore: Math.max(prev.bestScore, item.bestScore),
        completedAt: prev.completedAt > item.completedAt ? prev.completedAt : item.completedAt,
      });
    }
  }

  const mastered = [...new Set([...base.masteredSymbols, ...incoming.masteredSymbols])].slice(0, 200);

  const mistakeMap = new Map<string, ProgressData['mistakes'][number]>();
  for (const m of base.mistakes) mistakeMap.set(m.key, m);
  for (const m of incoming.mistakes) {
    const prev = mistakeMap.get(m.key);
    if (!prev || m.updatedAt >= prev.updatedAt) {
      mistakeMap.set(m.key, {
        ...m,
        wrongCount: Math.max(prev?.wrongCount ?? 0, m.wrongCount),
      });
    }
  }

  return {
    completedLessons: [...lessonMap.values()],
    masteredSymbols: mastered,
    mistakes: [...mistakeMap.values()].slice(0, 300),
    typingBestWpm: Math.max(base.typingBestWpm, incoming.typingBestWpm),
    typingBestAcc: Math.max(base.typingBestAcc, incoming.typingBestAcc),
    typingSessions: Math.max(base.typingSessions, incoming.typingSessions),
    listenTotal: Math.max(base.listenTotal, incoming.listenTotal),
    listenCorrect: Math.max(base.listenCorrect, incoming.listenCorrect),
    xp: Math.max(base.xp, incoming.xp),
    streakDays: Math.max(base.streakDays, incoming.streakDays),
    lastStudyDate:
      base.lastStudyDate > incoming.lastStudyDate ? base.lastStudyDate : incoming.lastStudyDate,
  };
}

function toDbFields(data: ProgressData) {
  return {
    completedLessons: JSON.stringify(data.completedLessons),
    masteredSymbols: JSON.stringify(data.masteredSymbols),
    mistakes: JSON.stringify(data.mistakes),
    typingBestWpm: data.typingBestWpm,
    typingBestAcc: data.typingBestAcc,
    typingSessions: data.typingSessions,
    listenTotal: data.listenTotal,
    listenCorrect: data.listenCorrect,
    xp: data.xp,
    streakDays: data.streakDays,
    lastStudyDate: data.lastStudyDate,
  };
}

const router = Router();

const ttsWindow = new Map<string, { count: number; reset: number }>();
const TTS_WINDOW_MS = 5 * 60 * 1000;
const TTS_MAX_MISSES = 120;

function ttsRateLimited(ip: string): boolean {
  const now = Date.now();
  const slot = ttsWindow.get(ip);
  if (!slot || slot.reset < now) {
    ttsWindow.set(ip, { count: 1, reset: now + TTS_WINDOW_MS });
    return false;
  }
  slot.count += 1;
  return slot.count > TTS_MAX_MISSES;
}

router.get('/tts/voices', async (_req, res) => {
  res.status(HttpStatusCodes.OK).json({
    voices: Object.values(PINYIN_VOICES).map(({ id, labelZh, labelEn }) => ({
      id,
      labelZh,
      labelEn,
    })),
    cachedCount: await countCachedAudioFiles(),
  });
});

router.get('/tts', async (req, res) => {
  const rawText = typeof req.query.text === 'string' ? req.query.text.trim() : '';
  const rawVoice = typeof req.query.voice === 'string' ? req.query.voice.trim() : 'xiaoxiao';
  const slow = req.query.slow === '1' || req.query.slow === 'true';

  if (!rawText || rawText.length > 40) {
    throw new RouteError(HttpStatusCodes.BAD_REQUEST, '发音文本长度需在 1 到 40 字之间');
  }
  if (!/^[\u4e00-\u9fff\u3000-\u303fa-zA-Z0-9\s，。！？、·.,!?'-]+$/.test(rawText)) {
    throw new RouteError(HttpStatusCodes.BAD_REQUEST, '发音文本包含不支持的字符');
  }
  const voice: PinyinVoiceId = rawVoice === 'yunxi' ? 'yunxi' : 'xiaoxiao';

  const ip = req.ip ?? 'local';
  const result = await getOrCreatePinyinAudio({ text: rawText, voice, slow }).catch((err) => {
    if (ttsRateLimited(ip)) {
      throw new RouteError(HttpStatusCodes.TOO_MANY_REQUESTS, '语音生成过于频繁，请稍后再试');
    }
    throw new RouteError(
      HttpStatusCodes.BAD_GATEWAY,
      err instanceof Error ? err.message : '语音合成服务暂不可用',
    );
  });

  if (!result.cached && ttsRateLimited(ip)) {
    throw new RouteError(HttpStatusCodes.TOO_MANY_REQUESTS, '语音生成过于频繁，请稍后再试');
  }

  res.setHeader('Content-Type', 'audio/mpeg');
  res.setHeader('Content-Length', String(result.buffer.length));
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('X-Audio-Cache', result.cached ? 'HIT' : 'MISS');
  res.status(HttpStatusCodes.OK).send(result.buffer);
});

router.get('/progress', requireAuth, async (_req, res) => {
  const caller = res.locals.user as PublicUser;
  const row = await prisma.pinyinProgress.upsert({
    where: { userId: caller.id },
    update: {},
    create: { userId: caller.id, ...toDbFields(emptyProgress()) },
  });
  res.status(HttpStatusCodes.OK).json(fromRow(row));
});

router.put('/progress', requireAuth, async (req, res) => {
  const caller = res.locals.user as PublicUser;
  const input = readBody(progressPayloadSchema, req.body);
  const row = await prisma.pinyinProgress.upsert({
    where: { userId: caller.id },
    update: toDbFields(input),
    create: { userId: caller.id, ...toDbFields(input) },
  });
  res.status(HttpStatusCodes.OK).json(fromRow(row));
});

router.post('/progress/sync', requireAuth, async (req, res) => {
  const caller = res.locals.user as PublicUser;
  const incoming = readBody(progressPayloadSchema, req.body);
  const existing = await prisma.pinyinProgress.findUnique({ where: { userId: caller.id } });
  const base = existing ? fromRow(existing) : emptyProgress();
  const merged = mergeProgress(base, incoming);
  const saved = await prisma.pinyinProgress.upsert({
    where: { userId: caller.id },
    update: toDbFields(merged),
    create: { userId: caller.id, ...toDbFields(merged) },
  });
  res.status(HttpStatusCodes.OK).json(fromRow(saved));
});

export default router;
