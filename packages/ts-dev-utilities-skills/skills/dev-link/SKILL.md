---
name: dev-link
description: Working against a local checkout of a package, in place of its published version, with `devutil dev-link` and `.publish/dev-local.yml` from @cpdevtools/ts-dev-utilities. Covers status, link, unlink and the postinstall `auto` step gated by DEV_LOCAL=true, unbuilt checkouts, links reset by an install, peer dependencies and `shared:` (the cure for two copies of Angular or rxjs), and why a checkout serves one consumer at a time. Use when a change in another repository has to be tried here before it is published, when `dev-link status` shows published, not-built or reset links, when a linked package brings duplicate-instance errors (NG0203 "inject() must be called from an injection context", a failing instanceof), when the pre-commit hook reports a file: path, or before editing dev-local.yml. Use it in place of file: or link: specifiers, pnpm overrides, `npm link` or a pnpmfile.
---

# devutil dev-link

`pnpm install` always installs the published packages from the committed lockfile. `dev-link` then
repoints the installed `node_modules/<package>` symlinks at local checkouts. The lockfile and the
manifests never change. The page under `references/` is the tool's own wiki, copied in.

## 0. Applies when

The repository has `.publish/dev-local.yml` with a `packages` map, and
`@cpdevtools/ts-dev-utilities-cli` installed. With no map every command prints a notice and exits 0. Adding a package to the map is an ordinary edit; adding the mechanism to a repository that has
none is not: ask first.

## The model

- **The map names package → the checkout's package folder**, relative to the workspace root. An
  entry is a path, or `{ path, peers?, shared? }`.
- **Only what pnpm installed, and only symlinks.** A package that is not installed is skipped; a
  real directory is never replaced. It links at the root and in every member project that has its
  own copy.
- **The checkout has to be built.** Every `bin` and `exports` file of its manifest must exist, or
  the link is `refused`.
- **Never under CI.** `link` is an error there; `auto` does nothing.
- **An install resets links.** The `postinstall` script `devutil dev-link auto` puts them back when
  `DEV_LOCAL=true`. `status` names any link an install has reset.
- **Peers come from this repository.** Each peer dependency of the checkout is pointed at this
  repository's copy, so there is one instance. `shared: [...]` does the same for a library the
  checkout declares as an ordinary dependency.
- **Layered, not transitive.** The checkout's other dependencies come from the checkout's own
  `node_modules`, published versions included, unless that checkout is dev-linked itself.
- **A checkout's peers point at one consumer at a time.** Linking it from a second repository or
  worktree takes the peers away from the first.

## Commands

| Command                            | Does                                             | Exits 1 when                                                                       |
| ---------------------------------- | ------------------------------------------------ | ---------------------------------------------------------------------------------- |
| `devutil dev-link status [pkg...]` | one row per package per place it is installed    | never                                                                              |
| `devutil dev-link status --check`  | the same                                         | anything is not linked, was reset, or a required peer is `missing` or `not-linked` |
| `devutil dev-link link [pkg...]`   | repoints the packages, then the checkout's peers | a checkout is not built; or under CI                                               |
| `devutil dev-link unlink [pkg...]` | restores the installed symlinks                  | an original is gone: run `pnpm install`                                            |
| `devutil dev-link auto`            | `link`, only when `DEV_LOCAL=true` and not CI    | never                                                                              |

## Trying a local change here

1. Build the package in its own checkout.
2. Make sure it is in `.publish/dev-local.yml`.
3. `pnpm exec devutil dev-link link`
4. `pnpm exec devutil dev-link status --check`
5. After rebuilding the checkout, run `link` again: a rebuild that clears `dist/` clears the peer
   links inside it.
6. To go back: `pnpm exec devutil dev-link unlink`.

Everything else is in [Dev-Link.md](../../references/Dev-Link.md): the result of every action, the
record kept in `node_modules/.dev-link.json`, the built-ness check, install roots, the library API.

## Mistakes to avoid

- Changing a dependency to a `file:` or `link:` path, adding a pnpm override, or using `npm link`.
  Those change resolution and the lockfile; the pre-commit hook rejects an absolute `file:` path.
- Committing a manifest or lockfile change made to "get the local version". dev-link needs none.
- Calling it linked without `status --check`.
- Linking an unbuilt checkout and reading `refused` as a tool fault. Build it.
- Linking one checkout from two consumers (a second worktree of the same repository counts) and
  expecting both to work. Rerun `link` in the one you are working in, or use a second checkout.
- Curing a duplicate-instance error (`NG0203`, a failing `instanceof`) with bundler aliases or
  dedupe settings. Declare the library as a peer in the package, or list it under `shared:`.
- Expecting the checkout's own dependencies to follow. Each repository controls only its overlay.
- Expecting links in CI, or adding `DEV_LOCAL` to a workflow.

## Check it

```bash
pnpm exec devutil dev-link status --check    # exit 0: every mapped package linked, peers shared
git status --short                           # no manifest or lockfile change
```
