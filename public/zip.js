// Reading and writing .zip files: written without compression, read with or without it (a folder that was zipped
// by the system is usually compressed). No encryption, no files over 4 GB.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HeliumZip = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const LOCAL = 0x04034b50;
  const CENTRAL = 0x02014b50;
  const END = 0x06054b50;
  const UTF8 = 0x0800;

  const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n;
  });
  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) crc = TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }

  // `files`: [{ name, data }] with text or bytes, to the bytes of the .zip
  function create(files, date = new Date()) {
    const encoder = new TextEncoder();
    const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
    const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
    const parts = [];
    const central = [];
    let offset = 0;
    for (const { name, data } of files) {
      const path = encoder.encode(name);
      const bytes = typeof data === "string" ? encoder.encode(data) : data;
      // what the two headers of a file have in common
      const common = new DataView(new ArrayBuffer(26));
      common.setUint16(0, 20, true); // version needed
      common.setUint16(2, UTF8, true);
      common.setUint16(4, 0, true); // stored
      common.setUint16(6, time, true);
      common.setUint16(8, day, true);
      common.setUint32(10, crc32(bytes), true);
      common.setUint32(14, bytes.length, true);
      common.setUint32(18, bytes.length, true);
      common.setUint16(22, path.length, true);
      const shared = new Uint8Array(common.buffer);

      const local = new Uint8Array(30 + path.length);
      new DataView(local.buffer).setUint32(0, LOCAL, true);
      local.set(shared, 4);
      local.set(path, 30);

      const entry = new Uint8Array(46 + path.length);
      const view = new DataView(entry.buffer);
      view.setUint32(0, CENTRAL, true);
      view.setUint16(4, 20, true); // made by
      entry.set(shared, 6);
      view.setUint32(42, offset, true);
      entry.set(path, 46);

      parts.push(local, bytes);
      central.push(entry);
      offset += local.length + bytes.length;
    }
    const size = central.reduce((sum, entry) => sum + entry.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, END, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, size, true);
    end.setUint32(16, offset, true);
    const all = [...parts, ...central, new Uint8Array(end.buffer)];
    const out = new Uint8Array(offset + size + 22);
    let at = 0;
    for (const part of all) {
      out.set(part, at);
      at += part.length;
    }
    return out;
  }

  const inflate = async (bytes) =>
    new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());

  // the files of a .zip: [{ name, data }] with bytes, without the entries of folders
  async function read(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const damaged = () => new Error("The .zip file is damaged or not a .zip file.");
    try {
      // the end record is the last thing, except for a comment of up to 64 KB
      let end = bytes.length - 22;
      while (end >= 0 && view.getUint32(end, true) !== END) end--;
      if (end < 0) throw damaged();
      const files = [];
      let at = view.getUint32(end + 16, true);
      for (let left = view.getUint16(end + 10, true); left; left--) {
        if (view.getUint32(at, true) !== CENTRAL) throw damaged();
        const flags = view.getUint16(at + 8, true);
        const method = view.getUint16(at + 10, true);
        const crc = view.getUint32(at + 16, true);
        const size = view.getUint32(at + 20, true);
        const nameLength = view.getUint16(at + 28, true);
        const local = view.getUint32(at + 42, true);
        const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
        at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
        if (name.endsWith("/")) continue;
        if (flags & 1) throw new Error(`${name} is encrypted.`);
        if (method !== 0 && method !== 8) throw new Error(`${name} is compressed in a way that cannot be read here.`);
        if (view.getUint32(local, true) !== LOCAL) throw damaged();
        const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
        const packed = bytes.subarray(start, start + size);
        const data = method ? await inflate(packed).catch(() => { throw damaged(); }) : packed;
        if (crc32(data) !== crc) throw damaged();
        files.push({ name, data });
      }
      return files;
    } catch (error) {
      throw error instanceof RangeError ? damaged() : error;
    }
  }

  return { create, read };
});
