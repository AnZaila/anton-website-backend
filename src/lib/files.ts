import { mkdirSync } from 'node:fs';
import { unlink } from 'node:fs/promises';
import path from 'node:path';

export const uploadDir = path.resolve(import.meta.dirname, '../../uploads');

mkdirSync(uploadDir, { recursive: true });

export function publicUploadUrl(filename: string): string {
  return `/uploads/${filename}`;
}

export function originalName(name: string): string {
  const decoded = Buffer.from(name, 'latin1').toString('utf8');
  const usable = decoded.includes('\uFFFD') ? name : decoded;
  return usable.replace(/[\\/]/g, '').slice(0, 200) || 'file';
}

export async function removeStored(url: string): Promise<void> {
  if (!url.startsWith('/uploads/')) return;
  const name = path.basename(url);
  if (!name || name === '.' || name === '..') return;
  await unlink(path.join(uploadDir, name)).catch(() => undefined);
}
