import { getOrCreatePinyinAudio, type PinyinVoiceId } from '../src/lib/pinyin-tts.ts';

// Core 63 Pinyin symbols + high-frequency starter words to prewarm disk cache
const CORE_TEXTS = [
  // 23 Initials (Mandarin pronunciation syllables)
  '波', '坡', '摸', '佛', '得', '特', '呢', '勒',
  '哥', '科', '喝', '机', '七', '西',
  '知', '吃', '诗', '日', '资', '雌', '思', '衣', '乌',
  // 24 Finals
  '啊', '喔', '鹅', '鱼',
  '爱', '诶', '威', '熬', '欧', '优', '耶', '约', '儿',
  '安', '恩', '音', '温', '晕', '昂', '哼', '英', '轰',
  // 16 Whole syllables
  '远', '云',
  // Core 4-tone contrasts & high-freq words
  '妈', '麻', '马', '骂',
  '八', '拔', '把', '爸',
  '区', '渠', '取', '去',
  '绿', '女', '旅', '路', '蓝', '南',
  '四', '十', '早', '找', '三', '山',
  '今', '京', '新', '星', '分', '风', '饭', '放', '班', '帮',
  '你好', '谢谢', '拼音', '打字', '学习', '旅游', '绿茶', '女生',
  '北京', '新闻', '开会', '工作', '帮忙', '时间', '分钟', '风景',
];

const voices: PinyinVoiceId[] = ['xiaoxiao'];
const uniqueTexts = [...new Set(CORE_TEXTS)];
const concurrency = 4;

async function run() {
  let done = 0;
  let hits = 0;
  let generated = 0;
  let failed = 0;

  const queue = voices.flatMap((voice) => uniqueTexts.map((text) => ({ voice, text })));

  async function worker() {
    while (queue.length > 0) {
      const job = queue.shift();
      if (!job) break;
      try {
        const res = await getOrCreatePinyinAudio({
          text: job.text,
          voice: job.voice,
          slow: false,
        });
        if (res.cached) hits += 1;
        else generated += 1;
      } catch (err) {
        failed += 1;
        console.error(`[FAIL] ${job.voice}/${job.text}:`, (err as Error).message);
      }
      done += 1;
      if (done % 20 === 0 || done === uniqueTexts.length * voices.length) {
        console.log(`Progress: ${done}/${uniqueTexts.length * voices.length} (cached=${hits}, generated=${generated}, failed=${failed})`);
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  console.log(`Prewarm finished: cached=${hits}, generated=${generated}, failed=${failed}`);
}

void run();
