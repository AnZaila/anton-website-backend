import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

import { uploadDir } from './files.ts';

export type PinyinVoiceId = 'xiaoxiao' | 'yunxi';

export const PINYIN_VOICES: Record<
  PinyinVoiceId,
  { id: PinyinVoiceId; neuralName: string; labelZh: string; labelEn: string }
> = {
  xiaoxiao: {
    id: 'xiaoxiao',
    neuralName: 'zh-CN-XiaoxiaoNeural',
    labelZh: '晓晓（女声）',
    labelEn: 'Xiaoxiao (Female)',
  },
  yunxi: {
    id: 'yunxi',
    neuralName: 'zh-CN-YunxiNeural',
    labelZh: '云希（男声）',
    labelEn: 'Yunxi (Male)',
  },
};

export const pinyinAudioDir = path.join(uploadDir, 'pinyin-audio');

const inflight = new Map<string, Promise<Buffer>>();

function cachePathOf(voice: PinyinVoiceId, slow: boolean, text: string): {
  dir: string;
  filePath: string;
  cacheKey: string;
} {
  const speedTag = slow ? 'slow' : 'norm';
  const hash = crypto
    .createHash('sha1')
    .update(`${voice}|${speedTag}|${text}`)
    .digest('hex')
    .slice(0, 24);
  const dir = path.join(pinyinAudioDir, voice);
  return {
    dir,
    filePath: path.join(dir, `${speedTag}_${hash}.mp3`),
    cacheKey: `${voice}:${speedTag}:${hash}`,
  };
}

async function generateMp3Buffer(
  voice: PinyinVoiceId,
  slow: boolean,
  text: string,
): Promise<Buffer> {
  const tts = new MsEdgeTTS();
  const neuralName = PINYIN_VOICES[voice].neuralName;
  const timeoutMs = 12_000;

  const task = (async () => {
    await tts.setMetadata(neuralName, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(text, slow ? { rate: '-28%' } : undefined);
    const chunks: Buffer[] = [];
    for await (const chunk of audioStream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
    }
    const buf = Buffer.concat(chunks);
    if (buf.length === 0) {
      throw new Error('语音生成结果为空');
    }
    return buf;
  })();

  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('语音合成超时')), timeoutMs);
  });

  try {
    return await Promise.race([task, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
    try {
      tts.close();
    } catch {
      // ignore close errors
    }
  }
}

export async function getOrCreatePinyinAudio(params: {
  text: string;
  voice: PinyinVoiceId;
  slow: boolean;
}): Promise<{ buffer: Buffer; cached: boolean }> {
  const cleanText = params.text.trim();
  const { dir, filePath, cacheKey } = cachePathOf(params.voice, params.slow, cleanText);

  try {
    const existing = await fs.readFile(filePath);
    if (existing.length > 0) {
      return { buffer: existing, cached: true };
    }
  } catch {
    // cache miss -> synthesize below
  }

  let pending = inflight.get(cacheKey);
  if (!pending) {
    pending = (async () => {
      const buf = await generateMp3Buffer(params.voice, params.slow, cleanText);
      await fs.mkdir(dir, { recursive: true });
      const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
      await fs.writeFile(tmp, buf);
      await fs.rename(tmp, filePath).catch(async () => {
        await fs.unlink(tmp).catch(() => {});
      });
      return buf;
    })().finally(() => {
      inflight.delete(cacheKey);
    });
    inflight.set(cacheKey, pending);
  }

  const buffer = await pending;
  return { buffer, cached: false };
}

export async function countCachedAudioFiles(): Promise<number> {
  let total = 0;
  for (const voice of Object.keys(PINYIN_VOICES)) {
    try {
      const files = await fs.readdir(path.join(pinyinAudioDir, voice));
      total += files.filter((f) => f.endsWith('.mp3')).length;
    } catch {
      // directory not created yet
    }
  }
  return total;
}
