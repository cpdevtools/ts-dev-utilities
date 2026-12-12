<!-- Copied from wiki/Artifacts.md by tools/sync-wiki.ts. Edit the wiki page, then run the sync. -->

# Artifacts

An **artifact descriptor** is the handoff between a project's pack script and git-flow's release
pipeline. The project declares what it produced; `build-pack` collects the descriptors, uploads the
files to the draft GitHub Release, and `publish-release` pushes them to registries.

This module is the shared vocabulary — the types and the writer. The pipeline that consumes them
lives in [git-flow](https://github.com/cpdevtools/git-flow).

```ts
import { writeArtifact } from '@cpdevtools/ts-dev-utilities/artifacts';
import type { Artifact, ProjectArtifactDescriptor } from '@cpdevtools/ts-dev-utilities/artifacts';
```

## `writeArtifact(descriptor)`

Writes `{PROJECT_NAME}.artifact.yml` into the artifact output directory.

```ts
await writeArtifact({
  project: '@myorg/my-package',
  artifacts: [
    {
      type: 'npm',
      name: '@myorg/my-package',
      path: 'dist/myorg-my-package-1.2.3.tgz',
      registries: ['github-npm'],
    },
  ],
});
```

It reads two environment variables, both set by the workflow, and **throws if either is missing**:

| Variable              | Meaning                                                    |
| --------------------- | ---------------------------------------------------------- |
| `ARTIFACT_OUTPUT_DIR` | Directory the descriptor is written to. Created if absent. |
| `PROJECT_NAME`        | Becomes the descriptor filename.                           |

`gitflow pack` calls it once the artifact handlers have run, so a project whose
`github.actions.pack` script is `gitflow pack` never calls it itself. It is exported for a pack
script that does its own packing.

## Artifact types

```ts
interface ProjectArtifactDescriptor {
  project: string;
  artifacts: Artifact[];
}
```

The sections below are the types this package declares. git-flow has more built-in types
(`dotnet-lib`, `ng-lib`, `docker-service`, `static-site`, `executable`); it declares those itself,
and to the types here they are a `CustomArtifact`. git-flow's
[Artifacts](https://github.com/cpdevtools/git-flow/wiki/Artifacts) page lists every type with its
fields.

### `npm`

| Field           | Notes                                                                                             |
| --------------- | ------------------------------------------------------------------------------------------------- |
| `name`          | Package name, e.g. `@myorg/pkg`                                                                   |
| `path?`         | Path to the `.tgz`. Populated by `gitflow pack` — omit when declaring in `release-artifacts.yml`. |
| `registries?`   | Registry IDs from `.publish/registries.yml`                                                       |
| `floatingTags?` | `false` to publish the version only — no `latest` / `next` / channel dist-tags. See below.        |

### `docker-image`

| Field                                                    | Notes                                                                                                                                                  |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `name`                                                   | The bare repository name, e.g. `my-service`, with no `/`. Host and namespace come from each registry entry, so one image can go to several registries. |
| `localTag?`                                              | Local tag to push. Defaults to `name:latest`.                                                                                                          |
| `tempTag?` `finalTag?` `digest?` `registry?` `pushedAt?` | All populated by `gitflow pack` — do not set by hand.                                                                                                  |
| `registries?`                                            | Registry IDs                                                                                                                                           |
| `floatingTags?`                                          | `false` to push the version tag only — no `latest` / `next` / channel tags. See below.                                                                 |

#### Floating tags

By default, publishing an `npm` or `docker-image` artifact also moves the pointers the version
earns — the `latest` dist-tag or image tag for a release, `next` or the channel name for a
pre-release. `floatingTags: false` opts a single artifact out of that: only the version itself is
published, and every floating tag stays where it was. The field admits only `false`; leave it out
for the default. Available since 1.1.9.

### `nuget`

| Field         | Notes                                              |
| ------------- | -------------------------------------------------- |
| `name`        | Package name                                       |
| `path`        | Path to the `.nupkg`, relative to the project root |
| `registries?` | Registry IDs                                       |

### `release-attachment`

Arbitrary files attached to the GitHub Release.

| Field         | Notes                           |
| ------------- | ------------------------------- |
| `name`        | Display name                    |
| `path`        | Relative to the project root    |
| `contentType` | e.g. `application/octet-stream` |

### `deploy`

A zip bundle produced by `gitflow pack-deploy` and uploaded to the draft release for a deploy
gateway to fetch.

| Field   | Notes                                                                                   |
| ------- | --------------------------------------------------------------------------------------- |
| `name`  | **Unique within the project.** Drives every generated name. Typically the package name. |
| `path?` | Absolute path to the produced zip — populated by `gitflow pack-deploy`.                 |

`name` determines:

```
DEPLOY_OUTPUT_DIR = <projectCwd>/.deploy-output/<safeName(name)>
zip               = ARTIFACT_OUTPUT_DIR/<safeName(name)>-deploy.zip
```

A project may declare several deploy artifacts (separate staging/prod bundles, say) as long as each
name is distinct.

### Custom / plugin types

Any `type` string that is not built in is a `CustomArtifact`: `type`, `name`, an optional `path`,
and any additional plugin-specific fields. The type has to come from a git-flow plugin installed in
the repository, otherwise packing fails with `Unknown artifact type`.

A plugin exports a manifest and git-flow registers its types for it. A plugin must not call
`registerArtifactType` itself: it would register into its own copy of git-flow, which the running
process never reads, and the type would simply appear not to exist. See git-flow's
[Plugins](https://github.com/cpdevtools/git-flow/wiki/Plugins) page.

## Declaring vs producing

Two files with similar content, different roles:

- **`release-artifacts.yml`** (committed, per publishable project) declares what the project
  _will_ produce. Values may be templated:

  ```yaml
  artifacts:
    - type: npm
      name: '${PACKAGE_NAME}'
      path: '${TARBALL_PATH}'
      registries:
        - github-npm
  ```

- **`{PROJECT_NAME}.artifact.yml`** (generated at pack time by `writeArtifact`) records what was
  _actually_ produced, with paths, tags and digests filled in.

Fields marked "populated by `gitflow pack`" are exactly the ones that only exist in the second
file.

Source:
[`src/artifacts/types.ts`](https://github.com/cpdevtools/ts-dev-utilities/blob/main/packages/ts-dev-utilities/src/artifacts/types.ts) ·
[`src/artifacts/writeArtifact.ts`](https://github.com/cpdevtools/ts-dev-utilities/blob/main/packages/ts-dev-utilities/src/artifacts/writeArtifact.ts)
