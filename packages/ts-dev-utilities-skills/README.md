# @cpdevtools/ts-dev-utilities-skills

Skills for [Claude Code](https://claude.com/claude-code), shipped as the `cpdevtools-devutil` plugin.

| Skill          | What it is                                                                                    |
| -------------- | --------------------------------------------------------------------------------------------- |
| `run`          | `devutil run`, `discover` and `graph`: scripts across a workspace, and what a green run means |
| `dep-versions` | `devutil dep-versions` and `.publish/deps.yml`: one version of a dependency everywhere        |
| `dev-link`     | `devutil dev-link` and `.publish/dev-local.yml`: working against a local checkout             |

Each skill is a short index. The detail is the wiki (`wiki/` at the repository root), the one place
ts-dev-utilities is documented: `references/` holds a copy of every page, shared by the three
skills, and nothing there is edited by hand.

```bash
pnpm sync.skills    # from the repository root: copy the wiki pages in
pnpm test           # in this project: fail if the copies differ from the wiki
```

See the wiki's
[Development](https://github.com/cpdevtools/ts-dev-utilities/wiki/Development#skills-for-claude-code)
page for how the plugin is installed and why it has no version.
