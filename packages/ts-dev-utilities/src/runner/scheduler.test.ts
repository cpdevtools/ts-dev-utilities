import { describe, it, expect, vi } from 'vitest';
import { runScripts } from './scheduler.js';
import type { RunOptions } from './types.js';
import type { Project } from '../project/types.js';

// ----------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------

function makeProject(
  name: string,
  deps: string[] = [],
  scripts: Record<string, string> = { test: 'ok' },
): Project {
  return {
    name,
    packageJsonPath: `/fake/${name}/package.json`,
    directory: `/fake/${name}`,
    packageJson: {
      name,
      scripts,
      dependencies: Object.fromEntries(deps.map((d) => [d, 'workspace:*'])),
    },
  };
}

type MockExecResult = { exitCode: number; output: string; truncated: boolean };
type MockExecFn = (
  script: string,
  cwd: string,
  env: NodeJS.ProcessEnv,
  signal: AbortSignal,
  maxOutputBytes: number,
) => Promise<MockExecResult>;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function baseOptions(
  projects: Project[],
  execFn: MockExecFn,
  overrides: Partial<RunOptions> = {},
): RunOptions {
  return {
    scripts: ['test'],
    _discover: async () => projects,
    _exec: execFn,
    ...overrides,
  };
}

// ----------------------------------------------------------------
// Diamond dependency ordering
// ----------------------------------------------------------------

describe('runScripts: diamond ordering', () => {
  it('D starts only after both B and C have completed', async () => {
    // Graph: A → B → D
    //              ↗
    //        A → C
    const projects = [
      makeProject('pkg-a'),
      makeProject('pkg-b', ['pkg-a']),
      makeProject('pkg-c', ['pkg-a']),
      makeProject('pkg-d', ['pkg-b', 'pkg-c']),
    ];

    const completions: string[] = [];
    const execFn: MockExecFn = async (_script, _cwd, env) => {
      await delay(5);
      completions.push(env.PROJECT_NAME!);
      return { exitCode: 0, output: '', truncated: false };
    };

    const summary = await runScripts(baseOptions(projects, execFn));

    expect(summary.failed).toHaveLength(0);
    expect(summary.passed).toHaveLength(4);

    const dPos = completions.indexOf('pkg-d');
    const bPos = completions.indexOf('pkg-b');
    const cPos = completions.indexOf('pkg-c');
    const aPos = completions.indexOf('pkg-a');

    expect(aPos).toBeLessThan(bPos);
    expect(aPos).toBeLessThan(cPos);
    expect(bPos).toBeLessThan(dPos);
    expect(cPos).toBeLessThan(dPos);
  });
});

// ----------------------------------------------------------------
// Failure → dependent skip propagation
// ----------------------------------------------------------------

describe('runScripts: failure propagation', () => {
  it('skips direct dependents when a task fails', async () => {
    const projects = [makeProject('pkg-a'), makeProject('pkg-b', ['pkg-a'])];

    const execFn: MockExecFn = async (_script, _cwd, env) => {
      if (env.PROJECT_NAME === 'pkg-a')
        return { exitCode: 1, output: 'a failed', truncated: false };
      return { exitCode: 0, output: '', truncated: false };
    };

    const summary = await runScripts(baseOptions(projects, execFn));

    expect(summary.failed.map((t) => t.project)).toEqual(['pkg-a']);
    expect(summary.skipped.map((t) => t.project)).toEqual(['pkg-b']);
    expect(summary.passed).toHaveLength(0);
  });

  it('skips transitive dependents (A→B→C, A fails)', async () => {
    const projects = [
      makeProject('pkg-a'),
      makeProject('pkg-b', ['pkg-a']),
      makeProject('pkg-c', ['pkg-b']),
    ];

    const execFn: MockExecFn = async (_script, _cwd, env) => {
      if (env.PROJECT_NAME === 'pkg-a')
        return { exitCode: 1, output: 'a failed', truncated: false };
      return { exitCode: 0, output: '', truncated: false };
    };

    const summary = await runScripts(baseOptions(projects, execFn));

    expect(summary.failed.map((t) => t.project)).toEqual(['pkg-a']);
    expect(summary.skipped.map((t) => t.project)).toContain('pkg-b');
    expect(summary.skipped.map((t) => t.project)).toContain('pkg-c');
  });

  it('continues running independent tasks after a failure', async () => {
    // A and B are independent. A fails. B should still run.
    const projects = [makeProject('pkg-a'), makeProject('pkg-b')];

    const execFn: MockExecFn = async (_script, _cwd, env) => {
      if (env.PROJECT_NAME === 'pkg-a') return { exitCode: 1, output: '', truncated: false };
      return { exitCode: 0, output: '', truncated: false };
    };

    const summary = await runScripts(baseOptions(projects, execFn));

    expect(summary.failed.map((t) => t.project)).toEqual(['pkg-a']);
    expect(summary.passed.map((t) => t.project)).toEqual(['pkg-b']);
  });
});

// ----------------------------------------------------------------
// Fail-fast
// ----------------------------------------------------------------

describe('runScripts: fail-fast', () => {
  it('cancels in-flight tasks and skips pending when a task fails', async () => {
    // A: fails immediately
    // B: depends on A → pending, should be skipped
    // C: no deps, running alongside A, should be cancelled
    const projects = [makeProject('pkg-a'), makeProject('pkg-b', ['pkg-a']), makeProject('pkg-c')];

    const execFn: MockExecFn = async (_script, _cwd, env, signal) => {
      if (env.PROJECT_NAME === 'pkg-a') {
        return { exitCode: 1, output: 'a failed', truncated: false };
      }
      // pkg-c: long-running, respects abort
      return new Promise((resolve) => {
        const t = setTimeout(() => resolve({ exitCode: 0, output: '', truncated: false }), 500);
        signal.addEventListener(
          'abort',
          () => {
            clearTimeout(t);
            resolve({ exitCode: -1, output: '', truncated: false });
          },
          { once: true },
        );
      });
    };

    const summary = await runScripts(baseOptions(projects, execFn, { failFast: true }));

    expect(summary.failed.map((t) => t.project)).toEqual(['pkg-a']);
    expect(summary.skipped.map((t) => t.project)).toContain('pkg-b');
    expect(summary.cancelled.map((t) => t.project)).toContain('pkg-c');
    expect(summary.passed).toHaveLength(0);
  });
});

// ----------------------------------------------------------------
// Concurrency cap
// ----------------------------------------------------------------

describe('runScripts: concurrency', () => {
  it('never exceeds the concurrency limit', async () => {
    const projects = [
      makeProject('pkg-a'),
      makeProject('pkg-b'),
      makeProject('pkg-c'),
      makeProject('pkg-d'),
    ];

    let currentlyRunning = 0;
    let maxObserved = 0;

    const execFn: MockExecFn = async () => {
      currentlyRunning++;
      maxObserved = Math.max(maxObserved, currentlyRunning);
      await delay(20);
      currentlyRunning--;
      return { exitCode: 0, output: '', truncated: false };
    };

    await runScripts(baseOptions(projects, execFn, { concurrency: 2 }));

    expect(maxObserved).toBeLessThanOrEqual(2);
  });

  it('runs all tasks simultaneously when concurrency is unlimited', async () => {
    const projects = [makeProject('pkg-a'), makeProject('pkg-b'), makeProject('pkg-c')];

    let maxObserved = 0;
    let currentlyRunning = 0;

    const execFn: MockExecFn = async () => {
      currentlyRunning++;
      maxObserved = Math.max(maxObserved, currentlyRunning);
      await delay(20);
      currentlyRunning--;
      return { exitCode: 0, output: '', truncated: false };
    };

    await runScripts(baseOptions(projects, execFn));

    expect(maxObserved).toBe(3);
  });
});

// ----------------------------------------------------------------
// missingScript
// ----------------------------------------------------------------

describe('runScripts: missingScript', () => {
  it('skip (default): projects without the script get no-script state', async () => {
    const projects = [
      makeProject('pkg-a', [], { test: 'ok' }),
      makeProject('pkg-b', [], {}), // no scripts
    ];

    const execFn: MockExecFn = async () => ({ exitCode: 0, output: '', truncated: false });

    const summary = await runScripts(baseOptions(projects, execFn));

    expect(summary.passed.map((t) => t.project)).toContain('pkg-a');
    expect(summary.noScript.map((t) => t.project)).toContain('pkg-b');
    expect(summary.failed).toHaveLength(0);
  });

  it('skip: no-script tasks unblock their dependents', async () => {
    // B depends on A. A has no script → no-script (pass). B should run.
    const projects = [
      makeProject('pkg-a', [], {}), // no script
      makeProject('pkg-b', ['pkg-a']), // has script
    ];

    const execFn: MockExecFn = async () => ({ exitCode: 0, output: '', truncated: false });

    const summary = await runScripts(baseOptions(projects, execFn));

    expect(summary.noScript.map((t) => t.project)).toContain('pkg-a');
    expect(summary.passed.map((t) => t.project)).toContain('pkg-b');
  });

  it('error: projects without the script are marked failed', async () => {
    const projects = [
      makeProject('pkg-a', [], { test: 'ok' }),
      makeProject('pkg-b', [], {}), // no scripts
    ];

    const execFn: MockExecFn = async () => ({ exitCode: 0, output: '', truncated: false });

    const summary = await runScripts(baseOptions(projects, execFn, { missingScript: 'error' }));

    expect(summary.failed.map((t) => t.project)).toContain('pkg-b');
    expect(summary.passed.map((t) => t.project)).toContain('pkg-a');
  });
});

// ----------------------------------------------------------------
// Output truncation flag propagation
// ----------------------------------------------------------------

describe('runScripts: output truncation', () => {
  it('propagates truncated=true from exec into TaskResult', async () => {
    const projects = [makeProject('pkg-a')];

    const execFn: MockExecFn = async () => ({
      exitCode: 1,
      output: 'x'.repeat(100),
      truncated: true,
    });

    const summary = await runScripts(baseOptions(projects, execFn));

    expect(summary.failed).toHaveLength(1);
    expect(summary.failed[0].truncated).toBe(true);
    expect(summary.failed[0].output).toBe('x'.repeat(100));
  });

  it('caps the combined output of several scripts at the limit, keeping the end', async () => {
    const projects = [makeProject('pkg-a', [], { build: 'x', test: 'x' })];

    const execFn: MockExecFn = async (script) =>
      script === 'build'
        ? { exitCode: 0, output: 'b'.repeat(80), truncated: false }
        : { exitCode: 1, output: 't'.repeat(60) + 'Error: the real cause', truncated: false };

    const summary = await runScripts(
      baseOptions(projects, execFn, { scripts: ['build', 'test'], maxOutputBytes: 100 }),
    );

    expect(summary.failed).toHaveLength(1);
    expect(summary.failed[0].truncated).toBe(true);
    expect(summary.failed[0].output).toHaveLength(100);
    expect(summary.failed[0].output!.endsWith('Error: the real cause')).toBe(true);
  });

  it('does not mark the combined output truncated when it fits', async () => {
    const projects = [makeProject('pkg-a', [], { build: 'x', test: 'x' })];

    const execFn: MockExecFn = async (script) => ({
      exitCode: 0,
      output: `${script} ok\n`,
      truncated: false,
    });

    const summary = await runScripts(
      baseOptions(projects, execFn, { scripts: ['build', 'test'], maxOutputBytes: 100 }),
    );

    expect(summary.passed[0].truncated).toBeUndefined();
    expect(summary.passed[0].output).toBe('build ok\ntest ok\n');
  });

  it('does not set truncated on passed tasks (no output captured)', async () => {
    const projects = [makeProject('pkg-a')];

    const execFn: MockExecFn = async () => ({
      exitCode: 0,
      output: '',
      truncated: false,
    });

    const summary = await runScripts(baseOptions(projects, execFn));

    expect(summary.passed).toHaveLength(1);
    expect(summary.passed[0].truncated).toBeUndefined();
    expect(summary.passed[0].output).toBeUndefined();
  });
});

// ----------------------------------------------------------------
// Empty workspace
// ----------------------------------------------------------------

describe('runScripts: empty workspace', () => {
  it('returns empty summary when no projects are found', async () => {
    const summary = await runScripts({
      scripts: ['test'],
      _discover: async () => [],
      _exec: async () => ({ exitCode: 0, output: '', truncated: false }),
    });

    expect(summary.passed).toHaveLength(0);
    expect(summary.failed).toHaveLength(0);
    expect(summary.skipped).toHaveLength(0);
    expect(summary.cancelled).toHaveLength(0);
    expect(summary.noScript).toHaveLength(0);
  });
});

// ----------------------------------------------------------------
// spawn env defaults
// ----------------------------------------------------------------

describe('runScripts: spawn env', () => {
  it('defaults WIREIT_LOGGER=simple so wireit does not quiet-ci itself under the capture pipe', async () => {
    const projects = [makeProject('pkg-a')];
    let seen: string | undefined;

    const execFn: MockExecFn = async (_s, _c, env) => {
      seen = env.WIREIT_LOGGER;
      return { exitCode: 0, output: '', truncated: false };
    };

    await runScripts(baseOptions(projects, execFn));
    expect(seen).toBe('simple');
  });

  it('an ambient WIREIT_LOGGER wins over the default', async () => {
    vi.stubEnv('WIREIT_LOGGER', 'metrics');
    const projects = [makeProject('pkg-a')];
    let seen: string | undefined;

    const execFn: MockExecFn = async (_s, _c, env) => {
      seen = env.WIREIT_LOGGER;
      return { exitCode: 0, output: '', truncated: false };
    };

    await runScripts(baseOptions(projects, execFn));
    vi.unstubAllEnvs();
    expect(seen).toBe('metrics');
  });
});

// ----------------------------------------------------------------
// beforeTask / afterTask hooks
// ----------------------------------------------------------------

describe('runScripts: beforeTask hook', () => {
  it('calls beforeTask with the project before the script runs', async () => {
    const projects = [makeProject('pkg-a')];
    const calls: string[] = [];

    const execFn: MockExecFn = async (_s, _c, env) => {
      calls.push(`exec:${env.PROJECT_NAME}`);
      return { exitCode: 0, output: '', truncated: false };
    };

    const summary = await runScripts(
      baseOptions(projects, execFn, {
        beforeTask: (p) => {
          calls.push(`before:${p.name}`);
        },
      }),
    );

    expect(summary.passed).toHaveLength(1);
    expect(calls).toEqual(['before:pkg-a', 'exec:pkg-a']);
  });

  it('merges env returned by beforeTask, per project', async () => {
    const projects = [makeProject('pkg-a'), makeProject('pkg-b')];
    const seen: Record<string, string | undefined> = {};

    const execFn: MockExecFn = async (_s, _c, env) => {
      seen[env.PROJECT_NAME!] = env.PROJECT_VERSION;
      return { exitCode: 0, output: '', truncated: false };
    };

    const summary = await runScripts(
      baseOptions(projects, execFn, {
        beforeTask: (p) => ({ PROJECT_VERSION: p.name === 'pkg-a' ? '1.2.3' : '4.5.6' }),
      }),
    );

    expect(summary.passed).toHaveLength(2);
    expect(seen).toEqual({ 'pkg-a': '1.2.3', 'pkg-b': '4.5.6' });
  });

  it('beforeTask env overrides the static env', async () => {
    const projects = [makeProject('pkg-a')];
    let seen: string | undefined;

    const execFn: MockExecFn = async (_s, _c, env) => {
      seen = env.SHARED;
      return { exitCode: 0, output: '', truncated: false };
    };

    await runScripts(
      baseOptions(projects, execFn, {
        env: { SHARED: 'static' },
        beforeTask: () => ({ SHARED: 'per-task' }),
      }),
    );

    expect(seen).toBe('per-task');
  });

  it('beforeTask failure marks project failed without running scripts', async () => {
    const projects = [makeProject('pkg-a')];
    let scriptRan = false;

    const execFn: MockExecFn = async () => {
      scriptRan = true;
      return { exitCode: 0, output: '', truncated: false };
    };

    const summary = await runScripts(
      baseOptions(projects, execFn, {
        beforeTask: () => {
          throw new Error('setup failed');
        },
      }),
    );

    expect(summary.failed).toHaveLength(1);
    expect(summary.failed[0].project).toBe('pkg-a');
    expect(summary.failed[0].output).toBe('setup failed');
    expect(scriptRan).toBe(false);
  });

  it('beforeTask failure skips dependents', async () => {
    const projects = [makeProject('pkg-a'), makeProject('pkg-b', ['pkg-a'])];

    const execFn: MockExecFn = async () => ({ exitCode: 0, output: '', truncated: false });

    const summary = await runScripts(
      baseOptions(projects, execFn, {
        beforeTask: (p) => {
          if (p.name === 'pkg-a') throw new Error('before failed');
        },
      }),
    );

    expect(summary.failed.map((t) => t.project)).toContain('pkg-a');
    expect(summary.skipped.map((t) => t.project)).toContain('pkg-b');
  });
});

describe('runScripts: afterTask hook', () => {
  it('calls afterTask with project and passed result on success', async () => {
    const projects = [makeProject('pkg-a')];
    let hookProject: string | undefined;
    let hookState: string | undefined;

    const execFn: MockExecFn = async () => ({ exitCode: 0, output: '', truncated: false });

    const summary = await runScripts(
      baseOptions(projects, execFn, {
        afterTask: (p, r) => {
          hookProject = p.name;
          hookState = r.state;
        },
      }),
    );

    expect(summary.passed).toHaveLength(1);
    expect(hookProject).toBe('pkg-a');
    expect(hookState).toBe('passed');
  });

  it('calls afterTask with failed result when script fails', async () => {
    const projects = [makeProject('pkg-a')];
    let hookState: string | undefined;

    const execFn: MockExecFn = async () => ({ exitCode: 1, output: 'oops', truncated: false });

    const summary = await runScripts(
      baseOptions(projects, execFn, {
        afterTask: (_p, r) => {
          hookState = r.state;
        },
      }),
    );

    expect(summary.failed).toHaveLength(1);
    expect(hookState).toBe('failed');
  });

  it('afterTask throwing overrides result to failed', async () => {
    const projects = [makeProject('pkg-a')];

    const execFn: MockExecFn = async () => ({ exitCode: 0, output: '', truncated: false });

    const summary = await runScripts(
      baseOptions(projects, execFn, {
        afterTask: () => {
          throw new Error('post failed');
        },
      }),
    );

    expect(summary.failed).toHaveLength(1);
    expect(summary.failed[0].project).toBe('pkg-a');
    expect(summary.failed[0].output).toBe('post failed');
  });

  it('afterTask throwing preserves the prior task output', async () => {
    const projects = [makeProject('pkg-a')];

    // Script fails (output is captured for failed tasks), then afterTask also throws.
    const execFn: MockExecFn = async () => ({ exitCode: 1, output: 'build log', truncated: false });

    const summary = await runScripts(
      baseOptions(projects, execFn, {
        afterTask: () => {
          throw new Error('post failed');
        },
      }),
    );

    expect(summary.failed).toHaveLength(1);
    expect(summary.failed[0].output).toBe('build log\npost failed');
  });

  it('afterTask throwing skips dependents', async () => {
    const projects = [makeProject('pkg-a'), makeProject('pkg-b', ['pkg-a'])];

    const execFn: MockExecFn = async () => ({ exitCode: 0, output: '', truncated: false });

    const summary = await runScripts(
      baseOptions(projects, execFn, {
        afterTask: (p) => {
          if (p.name === 'pkg-a') throw new Error('post failed');
        },
      }),
    );

    expect(summary.failed.map((t) => t.project)).toContain('pkg-a');
    expect(summary.skipped.map((t) => t.project)).toContain('pkg-b');
  });

  it('afterTask is NOT called when beforeTask throws', async () => {
    const projects = [makeProject('pkg-a')];
    let afterCalled = false;

    const execFn: MockExecFn = async () => ({ exitCode: 0, output: '', truncated: false });

    await runScripts(
      baseOptions(projects, execFn, {
        beforeTask: () => {
          throw new Error('before failed');
        },
        afterTask: () => {
          afterCalled = true;
        },
      }),
    );

    expect(afterCalled).toBe(false);
  });

  it('hooks ARE called for no-script tasks, with state no-script', async () => {
    const projects = [makeProject('pkg-a', [], {})]; // no scripts
    const before: string[] = [];
    const after: [string, string][] = [];

    const execFn: MockExecFn = async () => ({ exitCode: 0, output: '', truncated: false });

    const summary = await runScripts(
      baseOptions(projects, execFn, {
        beforeTask: (p) => {
          before.push(p.name);
        },
        afterTask: (p, result) => {
          after.push([p.name, result.state]);
        },
      }),
    );

    expect(before).toEqual(['pkg-a']);
    expect(after).toEqual([['pkg-a', 'no-script']]);
    expect(summary.noScript.map((t) => t.project)).toEqual(['pkg-a']);
  });

  it('no-script hooks run in dependency order', async () => {
    // B depends on A; neither defines the script. A's hooks must still complete
    // before B's, so per-project work around the script keeps graph ordering.
    const projects = [makeProject('pkg-a', [], {}), makeProject('pkg-b', ['pkg-a'], {})];
    const order: string[] = [];

    const execFn: MockExecFn = async () => ({ exitCode: 0, output: '', truncated: false });

    await runScripts(
      baseOptions(projects, execFn, {
        beforeTask: async (p) => {
          await delay(p.name === 'pkg-a' ? 20 : 0);
          order.push(`before:${p.name}`);
        },
        afterTask: (p) => {
          order.push(`after:${p.name}`);
        },
      }),
    );

    expect(order).toEqual(['before:pkg-a', 'after:pkg-a', 'before:pkg-b', 'after:pkg-b']);
  });

  it('afterTask throwing on a no-script task fails it and skips dependents', async () => {
    const projects = [makeProject('pkg-a', [], {}), makeProject('pkg-b', ['pkg-a'])];

    const execFn: MockExecFn = async () => ({ exitCode: 0, output: '', truncated: false });

    const summary = await runScripts(
      baseOptions(projects, execFn, {
        afterTask: (p) => {
          if (p.name === 'pkg-a') throw new Error('pack failed');
        },
      }),
    );

    expect(summary.noScript).toHaveLength(0);
    expect(summary.failed.map((t) => t.project)).toEqual(['pkg-a']);
    expect(summary.failed[0].output).toContain('pack failed');
    expect(summary.skipped.map((t) => t.project)).toEqual(['pkg-b']);
  });

  it('beforeTask throwing on a no-script task fails it without calling afterTask', async () => {
    const projects = [makeProject('pkg-a', [], {})];
    let afterCalled = false;

    const execFn: MockExecFn = async () => ({ exitCode: 0, output: '', truncated: false });

    const summary = await runScripts(
      baseOptions(projects, execFn, {
        beforeTask: () => {
          throw new Error('version stamp failed');
        },
        afterTask: () => {
          afterCalled = true;
        },
      }),
    );

    expect(afterCalled).toBe(false);
    expect(summary.failed.map((t) => t.project)).toEqual(['pkg-a']);
    expect(summary.failed[0].output).toBe('version stamp failed');
  });

  it('hooks are NOT called for tasks skipped before they start', async () => {
    // A fails, so B never becomes ready — even though B has no script.
    const projects = [makeProject('pkg-a'), makeProject('pkg-b', ['pkg-a'], {})];
    const seen: string[] = [];

    const execFn: MockExecFn = async () => ({ exitCode: 1, output: 'boom', truncated: false });

    const summary = await runScripts(
      baseOptions(projects, execFn, {
        beforeTask: (p) => {
          seen.push(p.name);
        },
      }),
    );

    expect(seen).toEqual(['pkg-a']);
    expect(summary.skipped.map((t) => t.project)).toEqual(['pkg-b']);
  });
});
