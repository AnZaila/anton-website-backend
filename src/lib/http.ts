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

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function readId(value: unknown): string {
  const raw = Array.isArray(value) ? (value as unknown[])[0] : value;
  const id = typeof raw === 'string' ? raw.trim() : '';
  if (!uuidPattern.test(id)) {
    throw new RouteError(HttpStatusCodes.BAD_REQUEST, '编号不正确');
  }
  return id;
}

export function readQueryText(value: unknown) {
  const raw = Array.isArray(value) ? (value as unknown[])[0] : value;
  return (typeof raw === 'string' ? raw.trim() : '').slice(0, 80);
}

export function readPage(pageValue: unknown, sizeValue: unknown) {
  const pageRaw = Number(Array.isArray(pageValue) ? pageValue[0] : pageValue);
  const sizeRaw = Number(Array.isArray(sizeValue) ? sizeValue[0] : sizeValue);
  const page = Number.isInteger(pageRaw) && pageRaw > 0 ? pageRaw : 1;
  const pageSize =
    Number.isInteger(sizeRaw) && sizeRaw > 0 ? Math.min(sizeRaw, 50) : 10;
  return { page, pageSize, skip: (page - 1) * pageSize };
}
