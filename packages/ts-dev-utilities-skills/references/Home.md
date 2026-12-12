<!-- Copied from wiki/Home.md by tools/sync-wiki.ts. Edit the wiki page, then run the sync. -->

# ts-dev-utilities

Workspace tooling for pnpm/TypeScript monorepos: project discovery, a dependency graph, a parallel
script runner ordered by that graph, JSONC helpers, artifact descriptors, dependency-version
pinning across several ecosystems, and a dev-link overlay for working against local checkouts —
together with the `devutil` CLI that exposes them.

These are general-purpose utilities. Nothing in this repository depends on releases, GitHub Actions
or git; that belongs to [`git-flow`](https://github.com/cpdevtools/git-flow), which is built on top
of them.

## Packages

| Package                            | What it is                                                         | Entry     |
| ---------------------------------- | ------------------------------------------------------------------ | --------- |
| `@cpdevtools/ts-dev-utilities`     | The library. Seven entry points — a root barrel plus six subpaths. | `import`  |
| `@cpdevtools/ts-dev-utilities-cli` | Ships the `devutil` binary — a thin CLI over the library.          | `devutil` |

Both are published to **GitHub Packages** under the `@cpdevtools` scope, so installing them needs
an `.npmrc` — see [Getting Started](Getting-Started.md).

A third project, `@cpdevtools/ts-dev-utilities-skills`, is not published to a registry: it is the
`cpdevtools-devutil` plugin for Claude Code, built from these pages. See
[Development](Development.md#skills-for-claude-code).

## What it does

| Subpath          | Capability                                                                                             |
| ---------------- | ------------------------------------------------------------------------------------------------------ |
| `./project`      | Find every workspace member from `pnpm-workspace.yaml`, build a dependency graph, detect cycles.       |
| `./runner`       | Run one or more npm scripts across the whole workspace, dependency-ordered, in parallel.               |
| `./dep-versions` | Pin one version of a dependency across `package.json`, `.csproj`, Dockerfiles and workflow files.      |
| `./dev-link`     | Repoint installed `node_modules` symlinks at local checkouts without touching the lockfile.            |
| `./artifacts`    | Types and writer for the `*.artifact.yml` descriptors git-flow's build-pack consumes.                  |
| `./json`         | Parse JSON with comments and trailing commas (`tsconfig.json`, etc.), and edit it without losing them. |
| `.`              | Convenience re-exports of `globby` and `change-case`.                                                  |

## Start here

- **[Getting Started](Getting-Started.md)** — install, authenticate, first commands.
- **[Architecture](Architecture.md)** — how the pieces fit, and where git-flow plugs in.
- **[Parallel Script Runner](Parallel-Script-Runner.md)** — the scheduler, its semantics and hooks.
- **[devutil CLI](devutil-CLI.md)** — every command and flag.
- **[API Reference](API-Reference.md)** — everything exported, in one table.

### Reference pages

- [Project Discovery & Dependency Graph](Project-Discovery.md)
- [Dependency Versions](Dependency-Versions.md)
- [Dev-Link](Dev-Link.md)
- [Artifacts](Artifacts.md)
- [JSON Utilities](JSON-Utilities.md)

### Working on the repo

- [Development](Development.md) — build, test, `DEV_LOCAL` and dev-link, the wireit task graph.
- [Releasing](Releasing.md) — the `0.0.0-MAIN` placeholder, release PRs, registries.
- [Gotchas](Gotchas.md) — behaviour that is correct by design but easy to misread.

## Relationship to git-flow

`ts-dev-utilities` and `git-flow` depend on each other and **move in lockstep**: git-flow consumes
the runner and the artifact types, and this repo consumes git-flow's release tooling to publish
itself. That mutual dependency is why `@cpdevtools/ts-dev-utilities` is listed in git-flow's
`minimumReleaseAgeExclude` — a fresh release has to be consumable the day it publishes.

Practically: git-flow's `test` action is a thin adapter that maps `mode` → script names, calls
`runScripts`, and renders GitHub annotations. The scheduling itself all happens here.
