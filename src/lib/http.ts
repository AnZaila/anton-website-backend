import type { ZodType } from 'zod';

import { RouteError } from '#src/common/classes/route-errors.ts';
import HttpStatusCodes from '#src/common/constants/HttpStatusCodes.ts';

export function readBody<T>(schema: ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? '提交的内容不正确';
    throw new RouteError(HttpStatusCodes.BAD_REQUEST, message);
  }
  return parsed.data;
}

export function readId(value: unknown): number {
  const raw = Array.isArray(value) ? (value as unknown[])[0] : value;
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 1) {
    throw new RouteError(HttpStatusCodes.BAD_REQUEST, '编号不正确');
  }
  return id;
}

export function readPage(pageValue: unknown, sizeValue: unknown) {
  const pageRaw = Number(Array.isArray(pageValue) ? pageValue[0] : pageValue);
  const sizeRaw = Number(Array.isArray(sizeValue) ? sizeValue[0] : sizeValue);
  const page = Number.isInteger(pageRaw) && pageRaw > 0 ? pageRaw : 1;
  const pageSize =
    Number.isInteger(sizeRaw) && sizeRaw > 0 ? Math.min(sizeRaw, 50) : 10;
  return { page, pageSize, skip: (page - 1) * pageSize };
}
