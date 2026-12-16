// Walks an MP4 (ISO BMFF) file into a tree of boxes.
//
// Every box starts with a 32-bit size and a four-character type. size 1 means a
// 64-bit size follows; size 0 means "to the end of the file"; type uuid adds a
// 16-byte extended type. Containers hold more boxes after their own fields.
//
// Only box headers are read for mdat and other payload-only boxes, so a large file opens
// quickly: everything else at the top level is read into memory and parsed from there.

const HEADER_PROBE = 32;
const MAX_IN_MEMORY = 256 * 1024 * 1024;
const MAX_DEPTH = 24;
// Top-level boxes whose payload is never needed to show the tree.
const PAYLOAD_ONLY = new Set(["mdat", "free", "skip", "wide", "idat"]);

// Boxes whose payload is only child boxes.
const CONTAINERS = new Set([
  "moov", "trak", "edts", "mdia", "minf", "dinf", "stbl", "mvex", "moof", "traf", "mfra",
  "udta", "tref", "sinf", "schi", "rinf", "trgr", "meco", "strk", "strd", "ilst", "sv3d", "proj"
]);
// Full boxes (version + flags) or entry lists whose children start after a fixed header.
const CHILDREN_AFTER = { stsd: 8, dref: 8 };
export const VISUAL_ENTRIES = new Set(["avc1", "avc3", "hvc1", "hev1", "dvh1", "dvhe", "vp08", "vp09", "av01", "encv", "mp4v", "s263"]);
export const AUDIO_ENTRIES = new Set(["mp4a", "enca", "ac-3", "ec-3", "ac-4", "Opus", "fLaC", "alac", "mha1", "mhm1", ".mp3"]);

export class Reader {
  constructor(bytes, start, end) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.pos = start;
    this.end = end;
  }

  need(n) {
    if (this.pos + n > this.end) throw new RangeError(`the box ends ${this.pos + n - this.end} byte(s) before this field`);
  }

  get remaining() {
    return this.end - this.pos;
  }

  skip(n) {
    this.need(n);
    this.pos += n;
  }

  u8() { this.need(1); return this.view.getUint8(this.pos++); }
  u16() { this.need(2); const v = this.view.getUint16(this.pos); this.pos += 2; return v; }
  i16() { this.need(2); const v = this.view.getInt16(this.pos); this.pos += 2; return v; }
  u24() { this.need(3); const v = (this.view.getUint16(this.pos) << 8) | this.view.getUint8(this.pos + 2); this.pos += 3; return v; }
  u32() { this.need(4); const v = this.view.getUint32(this.pos); this.pos += 4; return v; }
  i32() { this.need(4); const v = this.view.getInt32(this.pos); this.pos += 4; return v; }
  u64() { this.need(8); const v = this.view.getBigUint64(this.pos); this.pos += 8; return toNumber(v); }
  i64() { this.need(8); const v = this.view.getBigInt64(this.pos); this.pos += 8; return toNumber(v); }
  fixed16() { return this.u32() / 65536; }
  fixed8() { return this.u16() / 256; }
  fourcc() { this.need(4); const v = fourcc(this.bytes, this.pos); this.pos += 4; return v; }
  hex(n) { this.need(n); const v = hex(this.bytes.subarray(this.pos, this.pos + n)); this.pos += n; return v; }
  uuid() { const h = this.hex(16); return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`; }

  // A NUL-terminated UTF-8 string, or the rest of the box when there is no terminator.
  cstring() {
    let stop = this.pos;
    while (stop < this.end && this.bytes[stop] !== 0) stop += 1;
    const text = new TextDecoder().decode(this.bytes.subarray(this.pos, stop));
    this.pos = Math.min(this.end, stop + 1);
    return text;
  }

  string(n) {
    this.need(n);
    const text = new TextDecoder().decode(this.bytes.subarray(this.pos, this.pos + n));
    this.pos += n;
    return text;
  }
}

// Offsets and durations beyond 2^53 do not occur in real files; keep them exact when they fit.
function toNumber(big) {
  return big <= BigInt(Number.MAX_SAFE_INTEGER) && big >= BigInt(Number.MIN_SAFE_INTEGER) ? Number(big) : big;
}

export function fourcc(bytes, pos) {
  let out = "";
  for (let i = 0; i < 4; i += 1) out += String.fromCharCode(bytes[pos + i]);
  return out;
}

export function hex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

// Box types are printable ASCII; Apple metadata items also use the © sign (0xa9).
function plausibleType(bytes, pos) {
  for (let i = 0; i < 4; i += 1) {
    const c = bytes[pos + i];
    if (!(c >= 0x20 && c <= 0x7e) && c !== 0xa9) return false;
  }
  return true;
}

function showType(bytes, pos) {
  return Array.from(bytes.subarray(pos, pos + 4), (c) => (c >= 0x20 && c <= 0x7e ? String.fromCharCode(c) : ".")).join("");
}

// Reads one box header at bytes[pos]. `available` is how many bytes the box may occupy.
function readHeader(bytes, pos, available, readable = available) {
  if (available < 8) return { error: `${available} trailing byte(s), too few for a box header` };
  if (readable < 8) return { error: "the file ends inside a box header" };
  const view = new DataView(bytes.buffer, bytes.byteOffset + pos, 8);
  let size = view.getUint32(0);
  if (!plausibleType(bytes, pos + 4)) {
    return { error: `bytes at this position are not a box header (type would be "${showType(bytes, pos + 4)}")` };
  }
  const type = fourcc(bytes, pos + 4);
  let headerSize = 8;
  if (size === 1) {
    if (readable < 16) return { error: "the file ends inside a 64-bit box size" };
    const large = new DataView(bytes.buffer, bytes.byteOffset + pos + 8, 8).getBigUint64(0);
    size = toNumber(large);
    if (typeof size !== "number") return { error: `${type} claims a size larger than any file` };
    headerSize = 16;
  } else if (size === 0) {
    size = available;
  }
  let uuid;
  if (type === "uuid") {
    if (readable < headerSize + 16) return { error: "the file ends inside a uuid box header" };
    uuid = hex(bytes.subarray(pos + headerSize, pos + headerSize + 16));
    headerSize += 16;
  }
  if (size < headerSize) return { error: `${type} claims ${size} bytes, smaller than its own ${headerSize}-byte header` };
  return { type, size, headerSize, uuid, truncated: size > available };
}

function makeNode(header, offset, parent) {
  return {
    type: header.type,
    offset,
    size: header.size,
    headerSize: header.headerSize,
    uuid: header.uuid,
    parent,
    children: null,
    bytes: null,
    start: 0,
    error: null,
    depth: parent ? parent.depth + 1 : 0
  };
}

function errorNode(message, offset, parent, size = 0) {
  return { type: "!err", offset, size, headerSize: 0, parent, children: null, error: message, depth: parent.depth + 1 };
}

// Where a box's children begin, counted from the start of its payload, or null for a leaf.
function childOffset(node) {
  const { type } = node;
  if (CONTAINERS.has(type)) return 0;
  if (type in CHILDREN_AFTER) return CHILDREN_AFTER[type];
  // ilst items (©nam, covr, ...) hold data boxes.
  if (node.parent?.type === "ilst") return 0;
  if (type === "meta") {
    // ISO meta is a full box; QuickTime meta is not. Look for the hdlr that follows.
    const p = node.start + node.headerSize;
    return node.bytes[p] === 0 && fourcc(node.bytes, p + 8) === "hdlr" ? 4 : 0;
  }
  if (VISUAL_ENTRIES.has(type)) return 78;
  if (AUDIO_ENTRIES.has(type)) {
    // QuickTime sound sample descriptions version 1 and 2 add 16 and 36 bytes.
    const version = (node.bytes[node.start + node.headerSize + 8] << 8) | node.bytes[node.start + node.headerSize + 9];
    return 28 + (version === 1 ? 16 : version === 2 ? 36 : 0);
  }
  return null;
}

function parseChildren(node) {
  const offset = childOffset(node);
  if (offset === null) return;
  node.children = [];
  if (node.depth >= MAX_DEPTH) {
    node.error = "nested too deeply to show";
    return;
  }
  const end = node.start + node.size;
  let pos = node.start + node.headerSize + offset;
  if (pos > end) {
    node.error = "too short to hold its own fields";
    return;
  }
  while (pos < end) {
    const header = readHeader(node.bytes, pos, end - pos);
    const absolute = node.offset + (pos - node.start);
    if (header.error) {
      node.children.push(errorNode(header.error, absolute, node, end - pos));
      return;
    }
    const child = makeNode(header, absolute, node);
    child.bytes = node.bytes;
    child.start = pos;
    if (header.truncated) {
      child.error = `claims ${header.size} bytes but its parent has only ${end - pos} left`;
      child.size = end - pos;
    }
    node.children.push(child);
    parseChildren(child);
    pos += child.size;
  }
}

// Parses a File or Blob. Resolves to the root node: { type: "file", name, size, children }.
export async function parseFile(blob, name) {
  const root = { type: "file", name, size: blob.size, offset: 0, headerSize: 0, parent: null, children: [], depth: 0 };
  let offset = 0;
  while (offset < blob.size) {
    const available = blob.size - offset;
    const probe = new Uint8Array(await blob.slice(offset, offset + Math.min(available, HEADER_PROBE)).arrayBuffer());
    const header = readHeader(probe, 0, available, probe.length);
    if (header.error) {
      root.children.push(errorNode(header.error, offset, root, available));
      break;
    }
    const node = makeNode(header, offset, root);
    if (header.truncated) {
      node.error = `claims ${header.size} bytes but the file has only ${available} left: the file is cut short`;
      node.size = available;
    }
    if (PAYLOAD_ONLY.has(node.type)) {
      node.payloadNotRead = true;
    } else if (node.size > MAX_IN_MEMORY) {
      node.payloadNotRead = true;
      node.error ??= "too large to read into the inspector";
    } else {
      node.bytes = new Uint8Array(await blob.slice(offset, offset + node.size).arrayBuffer());
      node.start = 0;
      parseChildren(node);
    }
    root.children.push(node);
    offset += node.size;
  }
  if (!root.children.length || root.children[0].type === "!err") {
    const reason = root.children[0]?.error ?? "the file is empty";
    throw new Error(`This does not look like an MP4 file: ${reason}.`);
  }
  return root;
}

// Helpers used by the decoders and the UI.

export function find(node, type) {
  return node?.children?.find((child) => child.type === type) ?? null;
}

export function findPath(node, ...types) {
  let current = node;
  for (const type of types) current = find(current, type);
  return current;
}

export function ancestor(node, type) {
  let current = node?.parent;
  while (current && current.type !== type) current = current.parent;
  return current ?? null;
}

export function rootOf(node) {
  let current = node;
  while (current.parent) current = current.parent;
  return current;
}

export function* walk(node) {
  yield node;
  for (const child of node.children ?? []) yield* walk(child);
}

export function pathOf(node) {
  const path = [];
  for (let current = node; current; current = current.parent) path.unshift(current);
  return path;
}

export function payloadReader(node, skip = 0) {
  return new Reader(node.bytes, node.start + node.headerSize + skip, node.start + node.size);
}
