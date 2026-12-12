---
name: dep-versions
description: Keeping one version of a dependency across a repository with `devutil dep-versions` and `.publish/deps.yml` from @cpdevtools/ts-dev-utilities. Covers the deps file (npm, dotnet, docker and github-actions sections), `check` and `fix`, what is never rewritten (workspace: and other protocol specifiers, interpolated Docker tags), npm versions pinned inside Dockerfiles, and how the work is shared with syncpack in `pnpm check` and `pnpm fix`. Use in a repository that has .publish/deps.yml when adding, upgrading or aligning a dependency version, when `pnpm check` or `check.deps` reports drift, when two projects disagree on a version, when a base image or a GitHub Action ref is bumped, or before editing deps.yml.
---

# devutil dep-versions

One file says which version a dependency has; the tool finds every place that dependency is written
and reports or rewrites it. The page under `references/` is the tool's own wiki, copied in.

## 0. Applies when

The repository has `.publish/deps.yml` (the path is a convention: the file is an argument). If it
has none, versions are managed some other way; don't add the file unless asked.

## The model

- **`deps.yml` is the pin.** Sections are `npm`, `dotnet`, `docker` and `github-actions`; each maps
  an exact name to a version, tag or ref.
- **`check` reports and exits 1 on drift. `fix` rewrites.** Neither installs anything.
- **Only what is listed is pinned.** A dependency missing from `deps.yml` is left alone.
- **syncpack does the other half**: the same range in every manifest, `workspace:*` between
  workspace projects, sorted keys. `pnpm check` runs both read-only; `pnpm fix` applies the pins and
  then lets syncpack reconcile.

| Section          | Rewrites                                                                                           |
| ---------------- | -------------------------------------------------------------------------------------------------- |
| `npm`            | the four dependency fields of every `package.json`, root included; pins in Dockerfiles             |
| `dotnet`         | `Version="…"` on `PackageVersion` / `PackageReference` in `.csproj` and `Directory.Packages.props` |
| `docker`         | the tag in `FROM image:tag` and compose `image: image:tag`                                         |
| `github-actions` | the ref in `uses: owner/repo@ref`                                                                  |

## Changing a version

1. Edit the entry in `.publish/deps.yml` (add it if the dependency should be pinned).
2. `pnpm fix` at the root, or `pnpm exec devutil dep-versions fix .publish/deps.yml` to apply the
   pins alone. Read the root `package.json` first: in some repositories `pnpm fix` also formats
   every file and deletes local git tags.
3. `pnpm install`, so the lockfile follows the manifests.
4. `pnpm check`.

Everything else is in [Dependency-Versions.md](../../references/Dependency-Versions.md): the full
rules per section, the Dockerfile forms, results from code, custom handlers. Surprises are also in
[Gotchas.md](../../references/Gotchas.md).

## Mistakes to avoid

- Fixing a `pnpm check` failure by editing one `package.json`. The pin is in `deps.yml`: change it
  there, or the next `fix` puts the old version back.
- Listing a workspace package to move its dependents off `workspace:*`. Specifiers with a protocol
  (`workspace:`, `link:`, `file:`, `catalog:`, `npm:`, URLs) are never rewritten, on purpose.
- A misspelt section (`npms:`): it is skipped with a warning and `check` passes.
- Expecting `image: repo:${TAG}` or an `ARG` whose value contains `${` to change: interpolated
  values are supplied at build or deploy time and are left alone.
- An npm version held in a Dockerfile `ARG` with no `# dep-version: <package>` line directly above
  it: without the annotation the tool cannot tell which package the argument belongs to.
- Comments in a `package.json` of a repository that uses the `npm` section: that handler reads
  manifests as strict JSON and the run fails.

## Check it

```bash
pnpm exec devutil dep-versions check .publish/deps.yml   # exit 0, "All dep versions are up to date"
pnpm check                                               # the pins and syncpack together
```
