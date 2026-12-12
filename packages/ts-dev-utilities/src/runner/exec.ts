import { spawn } from 'node:child_process';
import { createTailCapture } from './capture.js';

export interface ExecResult {
  exitCode: number;
  output: string;
  truncated: boolean;
}

/**
 * Run a single npm script in a project directory.
 * Captures combined stdout+stderr up to maxOutputBytes: when there is more, the last
 * maxOutputBytes are what is kept, and `truncated` is set.
 * Respects an AbortSignal for fail-fast cancellation.
 *
 * When `onChunk` is provided, every chunk of combined stdout+stderr is forwarded
 * to it as it arrives (unbounded — independent of the capture limit), enabling
 * live streaming of output.
 */
export async function execScript(
  script: string,
  cwd: string,
  env: NodeJS.ProcessEnv,
  signal: AbortSignal,
  maxOutputBytes: number,
  onChunk?: (chunk: string) => void,
): Promise<ExecResult> {
  if (signal.aborted) {
    return { exitCode: -1, output: '', truncated: false };
  }

  return new Promise((resolve, reject) => {
    let child: ReturnType<typeof spawn>;

    try {
      child = spawn('pnpm', ['run', script], {
        cwd,
        env,
        signal,
        stdio: ['ignore', 'pipe', 'pipe'],
        // On Windows pnpm is `pnpm.cmd`, which Node will only run through a
        // shell (a bare spawn reports ENOENT). Script names are plain
        // identifiers, so passing them through cmd.exe is safe.
        shell: process.platform === 'win32',
      });
    } catch {
      // Thrown synchronously when signal is already aborted (AbortError)
      resolve({ exitCode: -1, output: '', truncated: false });
      return;
    }

    const capture = createTailCapture(maxOutputBytes);

    function onData(chunk: Buffer): void {
      if (onChunk) onChunk(chunk.toString('utf8'));
      capture.write(chunk);
    }

    child.stdout!.on('data', onData);
    child.stderr!.on('data', onData);

    child.on('error', (err: NodeJS.ErrnoException) => {
      if (signal.aborted || (err as { name?: string }).name === 'AbortError') {
        resolve({ exitCode: -1, ...capture.result() });
      } else {
        reject(err);
      }
    });

    child.on('close', (code) => {
      resolve({ exitCode: code ?? -1, ...capture.result() });
    });
  });
}
