# SkillCLI

Independent Agent Skills CLI for [skillhub.minapp.xin](https://skillhub.minapp.xin).

## Status

Initial import from [tans/skillhub](https://github.com/tans/skillhub/tree/596f0a704fff018c27f5c149915ab7c26d23c8d9/cli) is prepared in the one-time import workflow. Review the import branch and build/test results before merging or publishing. npm package name availability is not yet verified.

## Intended usage after publication

```sh
npm install -g skillcli
skillcli login
skillcli search pdf
skillcli install pdf --agent codex
skillcli list
skillcli outdated
skillcli upgrade pdf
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

Confirm the npm name with `npm view skillcli`, log in as tans, and publish the first verified package locally with `npm publish --access public`. Configure npm Trusted Publishing for repository tans/skillcli and workflow publish.yml before pushing a version tag. Do not publish until the tests and isolation review pass.

## Isolation contract

- Command: skillcli; npm package: skillcli; default registry: https://skillhub.minapp.xin.
- State: ~/.skillcli; environment: SKILLCLI_*; installation metadata: .skillcli/metadata.json.
- Preserve the existing SkillHub server REST contract, source identity, and .skillhub/examples.json package convention.
- Keep cross-client target locks shared. Never overwrite an unmanaged or foreign installation.
- Test coexistence with upstream SkillHub, including install/upgrade/remove, concurrent access, and credential isolation before release.

## Attribution

Derived from iFLYTEK SkillHub via tans/skillhub, Apache-2.0. Upstream source and notices retained; changes are limited to independent CLI branding and state isolation in this initial import.
