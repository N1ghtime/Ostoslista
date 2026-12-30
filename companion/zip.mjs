import { check } from "./data.mjs";

async function bytes(blob, offset, length) {
  check(offset >= 0 && length >= 0 && offset + length <= blob.size);
  return new DataView(await blob.slice(offset, offset + length).arrayBuffer());
}
const decoder = new TextDecoder("utf-8", { fatal: true });
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let i = 0; i < 8; i++)
    value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  return value;
});
async function readEntry(file, entry, end, signal) {
  const { start, method, size, compressed, crc, name } = entry;
  signal?.throwIfAborted();
  const head = await bytes(file, start, 30);
  check(
    head.getUint32(0, true) === 0x04034b50 &&
      !(head.getUint16(6, true) & 1) &&
      head.getUint16(8, true) === method,
  );
  const length = head.getUint16(26, true);
  check(decoder.decode(await bytes(file, start + 30, length)) === name);
  const offset = start + 30 + length + head.getUint16(28, true);
  check(offset + compressed <= end);
  let stream = file.slice(offset, offset + compressed).stream();
  if (method === 8)
    stream = stream.pipeThrough(new DecompressionStream("deflate-raw"), {
      signal,
    });
  // Decode and verify each chunk without allocating another full entry
  // buffer. Preserve partial UTF-8 characters across chunk boundaries.
  const reader = stream.getReader();
  const utf8 = new TextDecoder("utf-8", { fatal: true });
  let n = 0,
    running = -1,
    text = "";
  try {
    while (true) {
      signal?.throwIfAborted();
      const { value, done } = await reader.read();
      if (done) break;
      n += value.length;
      check(n <= size, "Virheellinen koko.");
      for (let i = 0; i < value.length; i++)
        running = (running >>> 8) ^ crcTable[(running ^ value[i]) & 255];
      text += utf8.decode(value, { stream: true });
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  }
  check(n === size && ~running >>> 0 === crc, "Virheellinen ZIP-tiedosto.");
  return text + utf8.decode();
}
// Read the directory once. Each read opens only that entry, with a hard
// output limit checked while inflating, even for incorrect ZIP headers.
export async function zipEntries(file, select, limit = 32 * 1024 * 1024) {
  const offset = Math.max(0, file.size - 65557),
    tail = await bytes(file, offset, file.size - offset);
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--;
  check(
    end >= 0 &&
      tail.getUint32(end + 4, true) === 0 &&
      end + 22 + tail.getUint16(end + 20, true) === tail.byteLength &&
      tail.getUint16(end + 8, true) === tail.getUint16(end + 10, true),
    "ZIP-muotoa ei tueta.",
  );
  const count = tail.getUint16(end + 10, true),
    length = tail.getUint32(end + 12, true);
  check(count < 5000 && length < 4000000);
  const start = tail.getUint32(end + 16, true);
  check(start + length <= offset + end);
  const dir = await bytes(file, start, length),
    found = [];
  let i = 0;
  for (let j = 0; j < count; j++) {
    check(i + 46 <= length && dir.getUint32(i, true) === 0x02014b50);
    const n = dir.getUint16(i + 28, true),
      next =
        i + 46 + n + dir.getUint16(i + 30, true) + dir.getUint16(i + 32, true);
    check(next <= length);
    const name = new TextDecoder().decode(
      new Uint8Array(dir.buffer, i + 46, n),
    );
    if (select(name)) {
      check(
        !(dir.getUint16(i + 8, true) & 1),
        "Salattua ZIP-pakettia ei tueta.",
      );
      const entry = {
        name,
        start: dir.getUint32(i + 42, true),
        method: dir.getUint16(i + 10, true),
        size: dir.getUint32(i + 24, true),
        compressed: dir.getUint32(i + 20, true),
        crc: dir.getUint32(i + 16, true),
      };
      check([0, 8].includes(entry.method), "ZIP-pakkaustapaa ei tueta.");
      check(
        entry.size <= limit && entry.compressed <= limit,
        "ZIP-paketin osa on liian suuri.",
      );
      found.push({
        name,
        size: entry.size,
        read: (signal) => readEntry(file, entry, start, signal),
      });
    }
    i = next;
  }
  check(i === length);
  return found;
}
