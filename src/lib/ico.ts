export function pngToIco(png: Buffer): Buffer {
  if (png.length < 24 || png.toString('ascii', 12, 16) !== 'IHDR') {
    throw new Error('不是 PNG');
  }
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  const entry = Buffer.alloc(16);
  entry.writeUInt8(width > 0 && width < 256 ? width : 0, 0);
  entry.writeUInt8(height > 0 && height < 256 ? height : 0, 1);
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(png.length, 8);
  entry.writeUInt32LE(22, 12);
  return Buffer.concat([header, entry, png]);
}
