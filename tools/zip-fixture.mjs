import { gzipSync } from "node:zlib";

// Build synthetic ZIPs for both the browser and the Node tests.
export function archive(entries) {
  const data = [],
    directory = [];
  let offset = 0;
  for (const [path, text, stored = false] of entries) {
    const name = Buffer.from(path),
      raw = Buffer.from(text);
    const gzip = gzipSync(raw);
    const bytes = stored ? raw : gzip.subarray(10, -8);
    const head = Buffer.alloc(30),
      item = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50);
    head.writeUInt16LE(20, 4);
    head.writeUInt16LE(stored ? 0 : 8, 8);
    head.writeUInt32LE(gzip.readUInt32LE(gzip.length - 8), 14);
    head.writeUInt32LE(bytes.length, 18);
    head.writeUInt32LE(raw.length, 22);
    head.writeUInt16LE(name.length, 26);
    item.writeUInt32LE(0x02014b50);
    head.copy(item, 6, 4);
    item.writeUInt32LE(offset, 42);
    data.push(head, name, bytes);
    directory.push(item, name);
    offset += head.length + name.length + bytes.length;
  }
  const end = Buffer.alloc(22),
    index = Buffer.concat(directory);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(index.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...data, index, end]);
}
