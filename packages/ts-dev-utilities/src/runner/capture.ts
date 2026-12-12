/**
 * Bounded capture of a task's output: the **end** is what is kept.
 *
 * A failing script says why in its last lines, so when the output is larger
 * than the limit it is the start that is dropped.
 */

/** The last `maxBytes` bytes of `buffer`, starting on a UTF-8 character boundary. */
function tailOf(buffer: Buffer, maxBytes: number): Buffer {
  let start = Math.max(0, buffer.length - maxBytes);
  // A cut inside a multi-byte character would decode as U+FFFD; step past the
  // continuation bytes (10xxxxxx) to the next character.
  while (start < buffer.length && (buffer[start]! & 0xc0) === 0x80) start++;
  return buffer.subarray(start);
}

export interface TailCapture {
  /** Add a chunk of output. */
  write(chunk: Buffer): void;
  /** What was kept, and whether anything had to be dropped. */
  result(): { output: string; truncated: boolean };
}

/**
 * Collects chunks while holding at most the last `maxBytes` bytes (plus the
 * chunk that straddles the limit), so a runaway task cannot grow the buffer
 * without bound.
 */
export function createTailCapture(maxBytes: number): TailCapture {
  const chunks: Buffer[] = [];
  let held = 0;
  let dropped = false;

  return {
    write(chunk) {
      chunks.push(chunk);
      held += chunk.length;
      // A leading chunk can go once everything after it already fills the limit.
      while (chunks.length > 1 && held - chunks[0]!.length >= maxBytes) {
        held -= chunks.shift()!.length;
        dropped = true;
      }
    },
    result() {
      const all = Buffer.concat(chunks);
      const truncated = dropped || all.length > maxBytes;
      return { output: (truncated ? tailOf(all, maxBytes) : all).toString('utf8'), truncated };
    },
  };
}

/** `text` cut down to its last `maxBytes` bytes when it is longer than that. */
export function keepTail(text: string, maxBytes: number): { text: string; truncated: boolean } {
  if (Buffer.byteLength(text, 'utf8') <= maxBytes) return { text, truncated: false };
  return { text: tailOf(Buffer.from(text, 'utf8'), maxBytes).toString('utf8'), truncated: true };
}
