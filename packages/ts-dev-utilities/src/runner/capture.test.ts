import { describe, expect, it } from 'vitest';
import { createTailCapture, keepTail } from './capture.js';

function capture(maxBytes: number, ...chunks: string[]): { output: string; truncated: boolean } {
  const tail = createTailCapture(maxBytes);
  for (const chunk of chunks) tail.write(Buffer.from(chunk, 'utf8'));
  return tail.result();
}

describe('createTailCapture', () => {
  it('returns everything when the output fits', () => {
    expect(capture(10, 'abc', 'def')).toEqual({ output: 'abcdef', truncated: false });
  });

  it('is not truncated when the output is exactly the limit', () => {
    expect(capture(6, 'abc', 'def')).toEqual({ output: 'abcdef', truncated: false });
  });

  it('keeps the end when one chunk is larger than the limit', () => {
    expect(capture(4, '0123456789')).toEqual({ output: '6789', truncated: true });
  });

  it('keeps the end across many chunks', () => {
    expect(capture(5, 'aaa', 'bbb', 'ccc', 'ddd')).toEqual({ output: 'ccddd', truncated: true });
  });

  it('keeps the last line of a long failing log', () => {
    const lines = Array.from({ length: 1000 }, (_, i) => `line ${i}\n`);
    const { output, truncated } = capture(200, ...lines, 'Error: the real cause\n');
    expect(truncated).toBe(true);
    expect(output.endsWith('Error: the real cause\n')).toBe(true);
    expect(output).not.toContain('line 0\n');
    expect(Buffer.byteLength(output)).toBeLessThanOrEqual(200);
  });

  it('does not hold more than the limit plus the chunk that straddles it', () => {
    const tail = createTailCapture(10);
    for (let i = 0; i < 10_000; i++) tail.write(Buffer.from('0123456789'));
    expect(tail.result()).toEqual({ output: '0123456789', truncated: true });
  });

  it('starts on a character boundary when the cut falls inside a character', () => {
    // 'é' is two bytes: a 3-byte limit would otherwise begin on its second byte.
    const { output, truncated } = capture(3, 'aéé');
    expect(truncated).toBe(true);
    expect(output).toBe('é');
  });

  it('returns an empty string for no output', () => {
    expect(capture(10)).toEqual({ output: '', truncated: false });
  });
});

describe('keepTail', () => {
  it('leaves text within the limit alone', () => {
    expect(keepTail('abcdef', 6)).toEqual({ text: 'abcdef', truncated: false });
  });

  it('cuts longer text back to its end', () => {
    expect(keepTail('abcdefgh', 3)).toEqual({ text: 'fgh', truncated: true });
  });

  it('counts bytes, not characters', () => {
    expect(keepTail('ééé', 4)).toEqual({ text: 'éé', truncated: true });
  });
});
