import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { execScript } from './exec.js';

// Runs a real `pnpm run`, the way the runner does, in a throwaway package.
describe('execScript: output capture', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'exec-capture-'));
    await writeFile(
      join(dir, 'noisy.cjs'),
      [
        "for (let i = 0; i < 2000; i++) console.log('line ' + i);",
        "console.error('Error: the real cause');",
        // Not process.exit(): with stdout on a pipe it drops whatever is still buffered.
        'process.exitCode = 3;',
      ].join('\n'),
    );
    await writeFile(
      join(dir, 'package.json'),
      JSON.stringify({ name: 'exec-capture', private: true, scripts: { noisy: 'node noisy.cjs' } }),
    );
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('keeps the end of the output when it is larger than the limit', async () => {
    const result = await execScript('noisy', dir, process.env, new AbortController().signal, 500);

    expect(result.exitCode).not.toBe(0);
    expect(result.truncated).toBe(true);
    expect(result.output).toContain('Error: the real cause');
    expect(result.output).not.toContain('line 0\n');
    expect(Buffer.byteLength(result.output)).toBeLessThanOrEqual(500);
  }, 30_000);

  it('returns all of the output, not truncated, when it fits', async () => {
    const result = await execScript(
      'noisy',
      dir,
      process.env,
      new AbortController().signal,
      1_000_000,
    );

    expect(result.truncated).toBe(false);
    expect(result.output).toContain('line 0\n');
    expect(result.output).toContain('line 1999\n');
    expect(result.output).toContain('Error: the real cause');
  }, 30_000);

  it('still forwards every chunk to onChunk when the capture is truncated', async () => {
    let streamed = '';
    await execScript('noisy', dir, process.env, new AbortController().signal, 500, (chunk) => {
      streamed += chunk;
    });

    expect(streamed).toContain('line 0\n');
    expect(streamed).toContain('Error: the real cause');
  }, 30_000);
});
