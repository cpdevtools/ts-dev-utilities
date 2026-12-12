<!-- Copied from wiki/API-Reference.md by tools/sync-wiki.ts. Edit the wiki page, then run the sync. -->

# API Reference

Everything exported by `@cpdevtools/ts-dev-utilities`, by entry point. Each section links to the
page that explains the behaviour.

## Entry points

| Import path                                 | Contents                                         |
| ------------------------------------------- | ------------------------------------------------ |
| `@cpdevtools/ts-dev-utilities`              | `globby`, `changeCase` re-exports                |
| `@cpdevtools/ts-dev-utilities/project`      | Discovery and dependency graph                   |
| `@cpdevtools/ts-dev-utilities/runner`       | The parallel script runner                       |
| `@cpdevtools/ts-dev-utilities/dep-versions` | Cross-ecosystem version pinning                  |
| `@cpdevtools/ts-dev-utilities/dev-link`     | Local-checkout symlink overlay                   |
| `@cpdevtools/ts-dev-utilities/artifacts`    | Artifact descriptor types and writer             |
| `@cpdevtools/ts-dev-utilities/json`         | JSONC parse, stringify, comment-preserving edits |

There is no all-in-one barrel; the root entry is only the re-exports.

---

## `.` — root

| Export          | Kind      | Notes                                                                                   |
| --------------- | --------- | --------------------------------------------------------------------------------------- |
| `globby`        | function  | Re-export of [globby](https://github.com/sindresorhus/globby).                          |
| `GlobbyOptions` | type      | globby's `Options`.                                                                     |
| `changeCase`    | namespace | `import * as changeCase from 'change-case'` — `camelCase`, `pascalCase`, `kebabCase`, … |

```ts
import { globby, changeCase } from '@cpdevtools/ts-dev-utilities';

const files = await globby(['src/**/*.ts']);
changeCase.pascalCase('my-service'); // 'MyService'
```

---

## `./project` → [Project Discovery](Project-Discovery.md)

| Export                    | Kind     | Signature / type                                                                                                      |
| ------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------- |
| `discoverProjects`        | function | `(options?: ProjectDiscoveryOptions) => Promise<Project[]>`                                                           |
| `parseWorkspacePatterns`  | function | `(yamlText: string) => { patterns: string[]; ignore: string[] } \| undefined` — pure `pnpm-workspace.yaml` → globs    |
| `buildDependencyGraph`    | function | `(projects: ProjectInfo[], workspaceProjects?: Set<string>) => DependencyGraph`                                       |
| `DependencyGraph`         | class    | `addProject`, `addDependency`, `getNode`, `getAllNodes`, `getAllProjectNames`, `detectCycle`, `getTopologicalBatches` |
| `Project`                 | type     | `packageJsonPath`, `directory`, `packageJson`, `name`, `dependencies?`, `devDependencies?`                            |
| `ProjectInfo`             | type     | Alias of `Project`                                                                                                    |
| `ProjectDiscoveryOptions` | type     | `cwd?`, `patterns?`, `ignore?`                                                                                        |
| `PackageJson`             | type     | Common fields typed, index signature for the rest                                                                     |
| `DependencyNode`          | type     | `name`, `project`, `dependencies: Set`, `dependents: Set`                                                             |

---

## `./runner` → [Parallel Script Runner](Parallel-Script-Runner.md)

| Export       | Kind     | Signature / type                                                                                                                      |
| ------------ | -------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `runScripts` | function | `(options: RunOptions) => Promise<RunSummary>`                                                                                        |
| `RunOptions` | type     | `scripts`, `concurrency?`, `failFast?`, `cwd?`, `env?`, `missingScript?`, `maxOutputBytes?`, `onOutput?`, `beforeTask?`, `afterTask?` |
| `RunSummary` | type     | `passed`, `failed`, `skipped`, `cancelled`, `noScript` — all `TaskResult[]`                                                           |
| `TaskResult` | type     | `project`, `projectDir`, `scripts`, `state`, `durationMs`, `output?`, `truncated?`                                                    |
| `TaskState`  | type     | `'pending' \| 'running' \| 'passed' \| 'failed' \| 'skipped' \| 'cancelled' \| 'no-script'`                                           |

Defaults: `concurrency: Infinity`, `failFast: false`, `cwd: process.cwd()`,
`missingScript: 'skip'`, `maxOutputBytes: 1_000_000`.

---

## `./dep-versions` → [Dependency Versions](Dependency-Versions.md)

| Export              | Kind     | Signature / type                                                                       |
| ------------------- | -------- | -------------------------------------------------------------------------------------- |
| `checkDepVersions`  | function | `(filePath: string, cwd?: string, registry?: HandlerRegistry) => Promise<DepChange[]>` |
| `fixDepVersions`    | function | Same signature; writes.                                                                |
| `HandlerRegistry`   | class    | `register(handler)` (chainable), `get(name)`, `getAll()`                               |
| `defaultRegistry`   | const    | Pre-built with `npm`, `dotnet`, `docker`, `github-actions`                             |
| `registerHandler`   | function | `(handler: DepVersionHandler) => void` — registers on `defaultRegistry`                |
| `DepChange`         | type     | `file`, `name`, `from`, `to`                                                           |
| `DepVersionHandler` | type     | `name`, `check(cwd, deps)`, `fix(cwd, deps)`                                           |
| `DepsFile`          | type     | `npm?`, `dotnet?`, `docker?`, `github-actions?`, plus an index signature               |

---

## `./dev-link` → [Dev-Link](Dev-Link.md)

| Export                  | Kind     | Signature / type                                                                                                                                                                         |
| ----------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DEFAULT_CONFIG_PATH`   | const    | `'.publish/dev-local.yml'`                                                                                                                                                               |
| `loadDevLinkConfig`     | function | `(cwd: string, configPath?: string) => Promise<DevLinkConfig \| null>` — `null` when absent or empty                                                                                     |
| `linkPackages`          | function | `(config: DevLinkConfig, options?: DevLinkOptions) => Promise<DevLinkOpResult[]>` — throws under CI                                                                                      |
| `unlinkPackages`        | function | `(config: DevLinkConfig, options?: DevLinkOptions) => Promise<DevLinkOpResult[]>`                                                                                                        |
| `getDevLinkStatus`      | function | `(config: DevLinkConfig, options?: DevLinkOptions) => Promise<DevLinkStatusReport>`                                                                                                      |
| `autoLink`              | function | `(options?: DevLinkOptions & { configPath?: string }) => Promise<AutoLinkResult>`                                                                                                        |
| `isCIEnvironment`       | function | `() => boolean`                                                                                                                                                                          |
| `collectPeers`          | function | `(pkg: string, manifest: PeerManifest, config: DevLinkConfig) => PeerSpec[]` — declared peers plus `shared` names                                                                        |
| `DevLinkConfig`         | type     | `packages: Record<string, string>`, `peers?: boolean`, `packageOptions?: Record<string, DevLinkPackageOptions>`                                                                          |
| `DevLinkPackageOptions` | type     | `peers?: boolean`, `shared?: string[]`                                                                                                                                                   |
| `DevLinkOptions`        | type     | `cwd?`, `packages?`                                                                                                                                                                      |
| `DevLinkOpResult`       | type     | `pkg`, `location?`, `action: DevLinkAction`, `message`, `peer?` (for the `peer-*` actions)                                                                                               |
| `DevLinkAction`         | type     | `'linked' \| 'already-linked' \| 'skipped' \| 'refused' \| 'restored' \| 'removed' \| 'noop' \| 'peer-linked' \| 'peer-mismatch' \| 'peer-missing' \| 'peer-skipped' \| 'peer-restored'` |
| `DevLinkStatusReport`   | type     | `entries: DevLinkStatusEntry[]`, `resetByInstall: string[]`                                                                                                                              |
| `DevLinkStatusEntry`    | type     | `pkg`, `location?`, `localPath`, `install: InstallState`, `checkout: CheckoutState`, `installedVersion?`, `localVersion?`, `peers?: DevLinkPeerStatus[]` (linked entries only)           |
| `DevLinkPeerStatus`     | type     | `peer`, `state: PeerState`, `range?`, `hostVersion?`, `satisfies?`                                                                                                                       |
| `PeerState`             | type     | `'linked' \| 'not-linked' \| 'missing' \| 'optional-missing'`                                                                                                                            |
| `PeerSpec`              | type     | `name`, `range?`, `optional`                                                                                                                                                             |
| `InstallState`          | type     | `'linked' \| 'published' \| 'not-installed' \| 'not-symlink'`                                                                                                                            |
| `CheckoutState`         | type     | `'ready' \| 'missing' \| 'not-built'`                                                                                                                                                    |
| `AutoLinkResult`        | type     | `ran: boolean`, `results: DevLinkOpResult[]`                                                                                                                                             |

Defaults: `cwd: process.cwd()`, `packages`: every mapped package. `linkPackages` and
`unlinkPackages` operate on every install root (workspace root plus each member project);
`location` names the member for nested entries. `linkPackages` also links each checkout's peer
dependencies to the consumer's copies unless `peers` is `false`.

---

## `./artifacts` → [Artifacts](Artifacts.md)

| Export                      | Kind     | Notes                                                                                                          |
| --------------------------- | -------- | -------------------------------------------------------------------------------------------------------------- |
| `writeArtifact`             | function | `(descriptor: ProjectArtifactDescriptor) => Promise<void>`. Requires `ARTIFACT_OUTPUT_DIR` and `PROJECT_NAME`. |
| `ProjectArtifactDescriptor` | type     | `project`, `artifacts: Artifact[]`                                                                             |
| `Artifact`                  | type     | Union of the six below                                                                                         |
| `NpmArtifact`               | type     | `type: 'npm'`; `floatingTags?: false` opts out of `latest`/`next`/channel dist-tags                            |
| `DockerArtifact`            | type     | `type: 'docker-image'`; `floatingTags?: false` opts out of `latest`/`next`/channel image tags                  |
| `NuGetArtifact`             | type     | `type: 'nuget'`                                                                                                |
| `ReleaseAttachment`         | type     | `type: 'release-attachment'`                                                                                   |
| `DeployArtifact`            | type     | `type: 'deploy'`                                                                                               |
| `CustomArtifact`            | type     | Any other `type` string, for plugin-defined artifacts                                                          |

---

## `./json` → [JSON Utilities](JSON-Utilities.md)

| Export             | Kind     | Signature                                                                                                               |
| ------------------ | -------- | ----------------------------------------------------------------------------------------------------------------------- |
| `parseJson`        | function | `(text: string) => unknown` — comments and trailing commas allowed                                                      |
| `stringifyJson`    | function | `(value: unknown, options?: StringifyOptions) => string`                                                                |
| `StringifyOptions` | type     | `spaces?` (default `2`), `insertFinalNewline?` (default `true`)                                                         |
| `updateJsonText`   | function | `(text: string, update: (value: any) => unknown, options?: JsonEditOptions) => string` — diff-based, keeps comments     |
| `setJsonValue`     | function | `(text: string, path: (string \| number)[], value: unknown, options?: JsonEditOptions) => string` — `undefined` removes |
| `JsonEditOptions`  | type     | `spaces?` (default: detected from the text, else `2`)                                                                   |

---

## Not public API

`RunOptions._discover` and `RunOptions._exec` exist to inject fakes in the scheduler's unit tests.
They are typed and reachable, but they are not part of the contract and may change without a
version bump.
