/**
 * Packs PNG icon buffers (typically 16x16, 32x32, 48x48) into a standard Windows ICO binary.
 * Format: ICONDIR (6 bytes) + ICONDIRENTRY (16 bytes * count) + concatenated PNG payloads.
 */
export interface IcoEntryInput {
  width: number;
  height: number;
  pngBytes: Uint8Array;
}

export function encodePngsToIco(entries: IcoEntryInput[]): Uint8Array {
  if (entries.length === 0) {
    throw new Error('At least one PNG entry is required to build favicon.ico.');
  }

  const headerSize = 6 + entries.length * 16;
  const payloadSize = entries.reduce((sum, e) => sum + e.pngBytes.length, 0);
  const out = new Uint8Array(headerSize + payloadSize);
  const view = new DataView(out.buffer);

  // ICONDIR header
  view.setUint16(0, 0, true); // Reserved = 0
  view.setUint16(2, 1, true); // Type = 1 (ICO)
  view.setUint16(4, entries.length, true); // Image count

  let dataOffset = headerSize;
  entries.forEach((entry, idx) => {
    const entryOffset = 6 + idx * 16;
    out[entryOffset] = entry.width >= 256 ? 0 : entry.width;
    out[entryOffset + 1] = entry.height >= 256 ? 0 : entry.height;
    out[entryOffset + 2] = 0; // Color palette (0 = PNG / >256 colors)
    out[entryOffset + 3] = 0; // Reserved
    view.setUint16(entryOffset + 4, 1, true); // Color planes
    view.setUint16(entryOffset + 6, 32, true); // Bits per pixel
    view.setUint32(entryOffset + 8, entry.pngBytes.length, true); // Payload bytes
    view.setUint32(entryOffset + 12, dataOffset, true); // Offset from file start

    out.set(entry.pngBytes, dataOffset);
    dataOffset += entry.pngBytes.length;
  });

  return out;
}
