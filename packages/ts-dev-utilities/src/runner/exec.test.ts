import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { execScript } from './exec.js';

// Runs a real `pnpm run`, the way the runner does, in a throwaway package.
//
// The scripts are written so that what arrives does not depend on timing:
//  - `noisy` prints to stdout only. stdout and stderr are separate pipes, and the
//    order their chunks reach the parent in is not fixed.
//  - Neither calls process.exit(): with stdout on a pipe it can drop output that
//    is still buffered.
//  - `noisy` ends with exit code 0, so pnpm adds no lines of its own after it.
describe('execScript: output capture', () => {
  let dir: string;
  const signal = (): AbortSignal => new AbortController().signal;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'exec-capture-'));
    await writeFile(
      join(dir, 'noisy.cjs'),
      [
        "for (let i = 0; i < 2000; i++) console.log('line ' + i);",
        "console.log('the last line');",
      ].join('\n'),
    );
    await writeFile(
      join(dir, 'failing.cjs'),
      ["console.error('only on stderr');", 'process.exitCode = 3;'].join('\n'),
    );
    await writeFile(
      join(dir, 'package.json'),
      JSON.stringify({
        name: 'exec-capture',
        private: true,
        scripts: { noisy: 'node noisy.cjs', failing: 'node failing.cjs' },
      }),
    );
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('keeps the end of the output when it is larger than the limit', async () => {
    const result = await execScript('noisy', dir, process.env, signal(), 500);

    expect(result.exitCode).toBe(0);
    expect(result.truncated).toBe(true);
    expect(result.output).toContain('the last line');
    expect(result.output).not.toContain('line 0\n');
    expect(Buffer.byteLength(result.output)).toBeLessThanOrEqual(500);
  }, 30_000);

  it('returns all of the output, not truncated, when it fits', async () => {
    const result = await execScript('noisy', dir, process.env, signal(), 1_000_000);

    expect(result.truncated).toBe(false);
    expect(result.output).toContain('line 0\n');
    expect(result.output).toContain('line 1999\n');
    expect(result.output).toContain('the last line');
  }, 30_000);

  it('still forwards every chunk to onChunk when the capture is truncated', async () => {
    let streamed = '';
    const result = await execScript('noisy', dir, process.env, signal(), 500, (chunk) => {
      streamed += chunk;
    });

    expect(result.truncated).toBe(true);
    expect(streamed).toContain('line 0\n');
    expect(streamed).toContain('the last line');
  }, 30_000);

  it('captures stderr and reports the exit code of a failing script', async () => {
    const result = await execScript('failing', dir, process.env, signal(), 1_000_000);

    expect(result.exitCode).not.toBe(0);
    expect(result.output).toContain('only on stderr');
  }, 30_000);
});
