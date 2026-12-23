// Reads the markdown files out of a gzipped tar archive while it streams in,
// so a Worker never holds the archive itself in memory: only the `.md` files
// are kept, everything else is skipped as it passes. Handles ustar prefixes,
// GNU long names ('L') and pax headers ('x', which git-archive writes for
// long or non-ASCII paths). Throws on a broken archive or when a cap is
// passed; the caller then keeps what it already had.

const BLOCK = 512;
const MAX_PACKED_BYTES = 32 * 1024 * 1024;
const MAX_UNPACKED_BYTES = 128 * 1024 * 1024;
const MAX_MARKDOWN_FILE_BYTES = 1024 * 1024;
const MAX_MARKDOWN_TOTAL_BYTES = 10 * 1024 * 1024;

const decoder = new TextDecoder();

/** Lets `limit` bytes through, then fails the stream. */
function capBytes(limit: number) {
  let total = 0;
  return new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
    transform(chunk, controller) {
      total += chunk.byteLength;
      if (total > limit) controller.error(new Error("Archive is too large"));
      else controller.enqueue(chunk);
    },
  });
}

/** Pulls exact byte counts out of a stream. */
class ByteReader {
  private chunk = new Uint8Array(0);
  constructor(private reader: ReadableStreamDefaultReader<Uint8Array>) {}

  /** Next `length` bytes; null when the stream ended before any arrived. */
  async read(length: number): Promise<Uint8Array | null> {
    const out = new Uint8Array(length);
    const got = await this.consume(length, (part, at) => out.set(part, at));
    if (got === 0 && length > 0) return null;
    if (got < length) throw new Error("Archive ends early");
    return out;
  }

  async skip(length: number): Promise<void> {
    if ((await this.consume(length, () => {})) < length)
      throw new Error("Archive ends early");
  }

  private async consume(
    length: number,
    onPart: (part: Uint8Array, at: number) => void,
  ): Promise<number> {
    let done = 0;
    while (done < length) {
      if (this.chunk.length === 0) {
        const next = await this.reader.read();
        if (next.done) break;
        this.chunk = new Uint8Array(next.value);
        continue;
      }
      const part = this.chunk.subarray(0, length - done);
      onPart(part, done);
      done += part.length;
      this.chunk = this.chunk.subarray(part.length);
    }
    return done;
  }
}

/** NUL-terminated header field → trimmed string. */
function readField(buf: Uint8Array, start: number, end: number): string {
  const nul = buf.subarray(start, end).indexOf(0);
  return decoder
    .decode(buf.subarray(start, nul === -1 ? end : start + nul))
    .trim();
}

/** The `path=` record of a pax header body (`len key=value\n`, len in bytes). */
function readPaxPath(body: Uint8Array): string | null {
  let i = 0;
  while (i < body.length) {
    const space = body.indexOf(0x20, i);
    if (space === -1) break;
    const length = Number.parseInt(decoder.decode(body.subarray(i, space)), 10);
    if (!Number.isFinite(length) || length <= 0) break;
    const record = decoder.decode(body.subarray(space + 1, i + length - 1));
    if (record.startsWith("path=")) return record.slice(5);
    i += length;
  }
  return null;
}

/**
 * All `.md` files of the archive, keyed by path relative to its single
 * top-level folder (`<repo>-<ref>/`).
 */
export async function readMarkdownArchive(
  archive: ReadableStream<Uint8Array<ArrayBuffer>>,
): Promise<Map<string, string>> {
  const reader = archive
    .pipeThrough(capBytes(MAX_PACKED_BYTES))
    .pipeThrough(new DecompressionStream("gzip"))
    .pipeThrough(capBytes(MAX_UNPACKED_BYTES))
    .getReader();
  const bytes = new ByteReader(reader);

  const files = new Map<string, string>();
  let total = 0;
  let longName: string | null = null;

  try {
    for (;;) {
      const header = await bytes.read(BLOCK);
      if (header === null || header.every((b) => b === 0)) break;

      const size = Number.parseInt(readField(header, 124, 136), 8);
      if (!Number.isFinite(size) || size < 0)
        throw new Error("Archive header is broken");
      const padding = Math.ceil(size / BLOCK) * BLOCK - size;
      const type = String.fromCharCode(header[156]);

      if (type === "x" || type === "L") {
        if (size > MAX_MARKDOWN_FILE_BYTES)
          throw new Error("Archive header is too large");
        const body = (await bytes.read(size)) ?? new Uint8Array(0);
        longName = type === "x" ? readPaxPath(body) : readField(body, 0, size);
        await bytes.skip(padding);
        continue;
      }

      let name = readField(header, 0, 100);
      const prefix =
        readField(header, 257, 262) === "ustar"
          ? readField(header, 345, 500)
          : "";
      if (prefix) name = `${prefix}/${name}`;
      if (type !== "g") {
        name = longName ?? name;
        longName = null;
      }

      const path = name.includes("/") ? name.slice(name.indexOf("/") + 1) : "";
      const wanted =
        (type === "0" || type === "\0") &&
        path.toLowerCase().endsWith(".md") &&
        size <= MAX_MARKDOWN_FILE_BYTES;
      if (!wanted) {
        await bytes.skip(size + padding);
        continue;
      }
      total += size;
      if (total > MAX_MARKDOWN_TOTAL_BYTES)
        throw new Error("Archive holds too much text");
      const body = size === 0 ? new Uint8Array(0) : await bytes.read(size);
      if (body === null) throw new Error("Archive ends early");
      files.set(path, decoder.decode(body));
      await bytes.skip(padding);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return files;
}
