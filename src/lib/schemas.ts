import { z } from 'zod';

export const httpUrl = z
  .string()
  .trim()
  .max(300, { error: '链接太长' })
  .refine((value) => value === '' || /^https?:\/\/\S+$/.test(value), {
    error: '链接要以 http:// 或 https:// 开头',
  });

export const mediaUrl = z
  .string()
  .trim()
  .max(300, { error: '地址太长' })
  .refine(
    (value) =>
      value === '' ||
      value.startsWith('/uploads/') ||
      /^https?:\/\/\S+$/.test(value),
    { error: '图片地址不正确' },
  );

export const sortOrder = z
  .number({ error: '排序需要是数字' })
  .int()
  .min(0)
  .max(9999);

function keepsTwoDecimals(value: number): boolean {
  return Math.abs(Math.round(value * 100) - value * 100) < 1e-6;
}

export const optionalScore = z
  .number({ error: '评分需要是数字' })
  .min(1, { error: '评分从 1 开始' })
  .max(10, { error: '评分最高 10' })
  .refine(keepsTwoDecimals, { error: '评分最多保留两位小数' })
  .nullable();

export function plainScore(value: { toString(): string } | null): number | null {
  if (value === null) return null;
  const score = Number(value.toString());
  return Number.isFinite(score) ? score : null;
}
