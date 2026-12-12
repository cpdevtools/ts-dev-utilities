---
name: run
description: Running package scripts across a pnpm workspace with `devutil run` from @cpdevtools/ts-dev-utilities, and inspecting the workspace with `devutil discover` and `devutil graph`. Covers dependency order and parallelism, a project that lacks the script counting as a pass, output styles, exit codes, the environment each script gets, why the workspace root is not a project, and calling `runScripts` from code. Use when a root script is `devutil run …`, before trusting a green build or test run, when a project seems skipped or missing from a run, when a run fails or is hard to read, when choosing --concurrency, --fail-fast, --missing-script or --output-style, or when CI passes without having run the tests.
---

# devutil run

`devutil` is the binary of `@cpdevtools/ts-dev-utilities-cli`. `devutil run` runs package scripts in
every project of a pnpm workspace. The pages under `references/` are the tool's own wiki, copied in:
they are the detail, this is the index.

## 0. Applies when

`@cpdevtools/ts-dev-utilities-cli` is a devDependency of the workspace root, or a root script calls
`devutil`. Run it as `pnpm exec devutil …`, or through the root scripts that wrap it
(`pnpm build`, `pnpm test`). If it is not installed, don't add it unless asked.

## The model

- **Projects are the members of `pnpm-workspace.yaml`.** The workspace root is not one: a script
  defined only at the root is never run by `devutil run`.
- **A project starts when its own workspace dependencies have passed**, not when a whole level has.
  Several scripts given together run in that order inside each project.
- **A project that defines none of the scripts is `no-script`, and that counts as a pass.** It
  unblocks its dependents and the run stays green.
- **A failure skips that project's dependents and nothing else.** Unrelated projects still finish,
  unless `--fail-fast` is given.
- **Exit code 1 means a task failed.** `skipped` and `cancelled` only follow a failure.

## Commands

| Command                   | Use it to                                                           |
| ------------------------- | ------------------------------------------------------------------- |
| `devutil run <script...>` | run the scripts in every project that has them, in dependency order |
| `devutil discover`        | see each project, its folder and the scripts it defines             |
| `devutil graph`           | see each project's workspace dependencies                           |

| Flag of `run`                    | Default                   | Note                                          |
| -------------------------------- | ------------------------- | --------------------------------------------- |
| `--missing-script <skip\|error>` | `skip`                    | `error` fails a project that lacks the script |
| `--fail-fast`                    | off                       | stop at the first failure                     |
| `--concurrency <n>`              | unlimited                 | integer, 1 or more                            |
| `--output-style <style>`         | `stream`; `task` under CI | `stream`, `task`, `summary`, `silent`         |
| `--max-output <bytes>`           | `1000000`                 | how much of each script's output is captured  |
| `--cwd <path>`                   | current folder            | the workspace root; every command takes it    |

An unknown flag, or a value flag with no value, is an error before anything runs.

## Which page answers what

| Question                                                                    | Page                                                                                                                                                  |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Every command and flag, output styles, the summary, exit codes              | [devutil-CLI.md](../../references/devutil-CLI.md)                                                                                                     |
| Scheduling, task states, hooks, the environment a script gets, `runScripts` | [Parallel-Script-Runner.md](../../references/Parallel-Script-Runner.md)                                                                               |
| What counts as a project, how the globs are derived, the graph API          | [Project-Discovery.md](../../references/Project-Discovery.md)                                                                                         |
| Behaviour that is right but easy to misread                                 | [Gotchas.md](../../references/Gotchas.md)                                                                                                             |
| Everything the library exports, by entry point                              | [API-Reference.md](../../references/API-Reference.md)                                                                                                 |
| Reading and editing JSON with comments                                      | [JSON-Utilities.md](../../references/JSON-Utilities.md)                                                                                               |
| The artifact descriptor types git-flow consumes                             | [Artifacts.md](../../references/Artifacts.md)                                                                                                         |
| Installing the packages from GitHub Packages                                | [Getting-Started.md](../../references/Getting-Started.md)                                                                                             |
| Working on ts-dev-utilities itself                                          | [Development.md](../../references/Development.md), [Architecture.md](../../references/Architecture.md), [Releasing.md](../../references/Releasing.md) |

Dependency pins and local checkouts are the `dep-versions` and `dev-link` skills.

## Mistakes to avoid

- **Reading a green run as "it ran".** Check that the project defines the script:
  `pnpm exec devutil discover`. git-flow's `test` action runs `github.actions.build` then
  `github.actions.test`; tests that live only under a plain `test` script are never run by CI.
- Expecting a root-only script to run, or the root to show in `discover` or `graph`.
- Running one project with `pnpm --filter` when its dependencies have not been built: `devutil run`
  builds them first, a filter does not.
- Treating `skipped` in a summary as the failure. Look at `Failed projects:`.
- Looking for the end of a very long log in a captured block: capture keeps the start of each
  script's output. Use `--output-style stream` to see all of it.
- Using it in a workspace driven by npm or yarn: it spawns `pnpm run <script>`.

## Check it

```bash
pnpm exec devutil discover                       # the script is defined where you expect
pnpm exec devutil graph                          # the order makes sense
pnpm exec devutil run <script> --missing-script error   # fail instead of skipping
```
