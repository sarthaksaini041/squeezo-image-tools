// Bounded read of HEIF ImageSpatialExtents properties (meta/iprp/ipco/ispe).
// Check declared sizes before decoding, then verify real decoded sizes in the worker.
const META_PROBE_BYTES = 1024 * 1024;

interface Box { type: string; data: number; end: number }

function boxAt(view: DataView, offset: number, limit: number): Box | null {
  if (offset + 8 > view.byteLength || offset + 8 > limit) return null;
  let length = view.getUint32(offset);
  const type = String.fromCharCode(...new Uint8Array(view.buffer, view.byteOffset + offset + 4, 4));
  let header = 8;
  if (length === 1) {
    if (offset + 16 > view.byteLength || offset + 16 > limit) return null;
    const wide = view.getBigUint64(offset + 8);
    if (wide > BigInt(Number.MAX_SAFE_INTEGER)) return null;
    length = Number(wide);
    header = 16;
  } else if (length === 0) length = limit - offset;
  const end = offset + length;
  if (length < header || !Number.isSafeInteger(end) || end > limit) return null;
  return { type, data: offset + header, end };
}

function findBox(view: DataView, from: number, end: number, type: string) {
  for (let offset = from; offset < end;) {
    const box = boxAt(view, offset, end);
    if (!box) return null;
    if (box.type === type) return box;
    offset = box.end;
  }
  return null;
}

export async function readHeifSpatialExtents(blob: Blob): Promise<{ width: number; height: number }[]> {
  let offset = 0;
  for (let scanned = 0; offset < blob.size && scanned < 128; scanned++) {
    const head = new DataView(await blob.slice(offset, offset + 16).arrayBuffer());
    const box = boxAt(head, 0, blob.size - offset);
    if (!box) break;
    if (box.type === 'meta') {
      const start = offset + box.data + 4; // FullBox version and flags
      const limit = offset + box.end;
      if (start >= limit) break;
      const contents = new DataView(await blob.slice(start, Math.min(limit, start + META_PROBE_BYTES)).arrayBuffer());
      const props = findBox(contents, 0, limit - start, 'iprp');
      const container = props && findBox(contents, props.data, props.end, 'ipco');
      if (!container || container.end > contents.byteLength) break;
      const result: { width: number; height: number }[] = [];
      for (let cursor = container.data; cursor < container.end;) {
        const property = boxAt(contents, cursor, container.end);
        if (!property) return [];
        if (property.type === 'ispe') {
          if (property.data + 12 > property.end) return [];
          result.push({ width: contents.getUint32(property.data + 4), height: contents.getUint32(property.data + 8) });
        }
        cursor = property.end;
      }
      return result;
    }
    offset += box.end;
  }
  return [];
}
