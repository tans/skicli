# skicli

Independent Agent Skills CLI for [skillhub.minapp.xin](https://skillhub.minapp.xin).

## Status

The initial independent CLI is derived from [tans/skillhub](https://github.com/tans/skillhub/tree/596f0a704fff018c27f5c149915ab7c26d23c8d9/cli) and is isolated under the `skicli` command and state paths.

## Intended usage after publication

```sh
npm install -g skicli
skicli login
skicli search pdf
skicli install pdf --agent codex
skicli list
skicli outdated
skicli upgrade pdf
```

The original commands are preserved initially: `update` updates the CLI; `upgrade` updates installed skills. `sync` remains the upstream namespace workspace synchronization command, not an enterprise assignment service.

## Development

After importing source:

```sh
bun install --frozen-lockfile
bun run lint
bun run typecheck
bun test
bun run build
npm pack --dry-run
```

## Release

Confirm the npm name with `npm view skicli`, log in as tans, and publish the first verified package locally with `npm publish --access public`. Configure npm Trusted Publishing for repository tans/skicli and workflow publish.yml before pushing a version tag. Do not publish until the tests and isolation review pass.

## Isolation contract

- Command: skicli; npm package: skicli; default registry: https://skillhub.minapp.xin.
- State: `~/.skicli`. Installation metadata: `.skicli/metadata.json`.
- Environment: `SKICLI_REGISTRY` and `SKICLI_TOKEN` configure access to SkillHub. `SKICLI_NPM_REGISTRY` controls where the CLI checks for updates. Starting with the next release, replace the old `SKILLCLI_` prefix with `SKICLI_` in shell and CI configuration.
- Preserve the existing SkillHub server REST contract, source identity, and .skillhub/examples.json package convention.
- Keep cross-client target locks shared. Never overwrite an unmanaged or foreign installation.
- Test coexistence with upstream SkillHub, including install/upgrade/remove, concurrent access, and credential isolation before release.

## Upgrading from earlier versions

New state is written to `~/.skicli/` and new installations use `.skicli/metadata.json`. Previous `~/.skillcli/` and `.skillcli/metadata.json` are not automatically adopted or removed. Finish pending operations using your previous CLI version, back up your old state, and sign in again. Existing skill files stay in place; to reinstall at the same target, first inspect and safely remove the exact old managed installation using the previous CLI, preserving local edits. Never use --force to take over foreign or legacy installations. The upstream `~/.skillhub/` is not migrated.

## Attribution

Derived from iFLYTEK SkillHub via tans/skillhub, Apache-2.0. Upstream source and notices retained; changes are limited to independent CLI branding and state isolation in this initial import.
