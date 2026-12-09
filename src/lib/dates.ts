import { z } from 'zod';

export const dayPattern = /^(\d{4})-(\d{2})-(\d{2})$/;

export const dayField = z.string().trim().regex(dayPattern, { error: '日期不正确' }).nullable();

export function readDay(value: string | null): Date | null {
  if (!value) return null;
  const match = dayPattern.exec(value);
  if (!match) return null;
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}
