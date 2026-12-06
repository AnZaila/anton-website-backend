import multer from 'multer';
import { randomUUID } from 'node:crypto';
import path from 'node:path';

import { uploadDir } from '#src/lib/files.ts';

const imageTypes: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const pdfTypes: Record<string, string> = {
  'application/pdf': '.pdf',
};

function storageFor(types: Record<string, string>) {
  return multer.diskStorage({
    destination: (_req, _file, cb) => {
      cb(null, uploadDir);
    },
    filename: (_req, file, cb) => {
      const ext = types[file.mimetype] ?? path.extname(file.originalname);
      cb(null, `${randomUUID()}${ext}`);
    },
  });
}

function uploader(
  types: Record<string, string>,
  message: string,
  bytes: number,
) {
  return multer({
    storage: storageFor(types),
    limits: { fileSize: bytes, files: 1 },
    fileFilter: (_req, file, cb) => {
      if (!types[file.mimetype]) {
        cb(new Error(message));
        return;
      }
      cb(null, true);
    },
  });
}

export const imageUpload = uploader(
  imageTypes,
  '只接收 jpg、png、webp、gif',
  8 * 1024 * 1024,
);

export const pdfUpload = uploader(pdfTypes, '只接收 PDF', 15 * 1024 * 1024);
