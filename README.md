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

## Automatic skill updates (preview)

Log in and install the skills you trust before subscribing. Autosync periodically upgrades only the explicitly selected installed coordinates from one registry, using the existing upgrade planner and integrity checks.

```sh
skicli autosync enable @team/code-review @team/java-guide --interval 15
skicli autosync status
skicli autosync run
skicli autosync disable
```

The default interval is 15 minutes (5–1440 accepted). Re-running enable replaces the subscription list and schedule. All directly managed targets of the selected coordinate in that registry are in scope, including project installations. Review every target before enabling. A missing, modified, disabled, unverified, Suite-owned or conflicting target blocks that coordinate; other subscriptions continue. No forced overwrite, downgrade, new installation, removal, CLI self-update or automatic rollback to older releases. Individual upgrades use the existing installation transaction and its recovery checks. Only stored registry credentials are used; run login rather than relying on a shell token.

Scheduling uses macOS LaunchAgents, Linux systemd user timers or Windows Task Scheduler with the current user's interactive identity. No administrator privileges or resident Node daemon required. A logged-in user session and working scheduler are required; Linux unattended operation after logout depends on system configuration. The installed Node and CLI entry paths must remain available; re-enable after moving or reinstalling them. The schedule cannot guarantee updates during sleep or offline periods. Use status to inspect the configured subscription, scheduler registration/activity probe and last completed run. Failed checks are retried on subsequent intervals. A per-user gate prevents overlapping runs; disabling may need retry if a run is active. Manual run is available even after disabling the schedule.

State is stored under `~/.skicli/autosync/`, including the last completed report (no raw errors or credentials). Native scheduler registration must be verified on each supported OS before release. Agent hot reload is not guaranteed; restart affected Agent sessions if necessary. This is opt-in client subscription, not server-side enterprise policy assignment or push.

## Skill evaluation (preview)

The matching SkillHub Eval tab lets a maintainer define a suite for a specific skill version and copy its JSON. Save it as suite.json. Install a reviewed Promptfoo CLI and the Codex SDK/provider dependencies separately; skicli never downloads or installs them automatically.

Prepare two separate disposable fixture directories with identical test materials and permissions, one without the skill, one with the exact version under .agents/skills/<slug>/SKILL.md. Use a third, dedicated clean Codex home with authorized model credentials and no other skills or project instructions. Verify that parent directories do not leak skills into the baseline. Run in an isolated container or VM with restricted network and only necessary synthetic/approved test data. The read-only Codex sandbox and privacy settings are not a network firewall.

```sh
skicli eval init --suite suite.json --baseline ./baseline --with-skill ./candidate --codex-home ./codex-home --model MODEL --judge openai:JUDGE --out promptfooconfig.json
skicli eval run --suite suite.json --baseline ./baseline --with-skill ./candidate --codex-home ./codex-home --model MODEL --judge openai:JUDGE --repeat 3 --trusted --out report.json
```

Replace MODEL and JUDGE with approved model/provider identifiers. The init command writes a reviewable Promptfoo configuration, while run regenerates it and explicitly requires --trusted. Promptfoo sends task inputs and outputs to the selected model and judge; do not use confidential data without permission. The first implementation uses LLM rubrics, not deterministic artifact checks. Assertion failures are counted; infrastructure/grade errors and incomplete A/B matrices are rejected. Run is supported on POSIX; on Windows, or to use custom assertions, run the reviewed config with Promptfoo separately:

```sh
promptfoo eval -c promptfooconfig.json --repeat 3 --no-cache --no-share -o results.json
skicli eval compare --suite suite.json --results results.json --model MODEL --repeat 3 --out report.json
```

Use exactly the same suite, model and two provider labels (baseline, with-skill). Compare is a self-reported import converter, not independent verification of the model, skill contents or fixture parity. Import report.json manually in the selected version's SkillHub Eval tab. Only counts and model/runner identifiers are exported by skicli; raw Promptfoo results are sensitive. No direct token upload or automatic publishing in this preview.

## Eval transfer and cross-agent comparison (preview)

With a compatible SkillHub server and a skill-owner token holding `skill:manage`:

```sh
skicli eval pull --coordinate @team/demo --version 1.0.0 --out suite.json
# Run the existing eval run command for Codex, then:
skicli eval upload --coordinate @team/demo --version 1.0.0 --report report.json
# For externally executed Promptfoo-compatible paired results:
skicli eval compare --suite suite.json --results claude-results.json --agent claude-code --model MODEL --repeat 3 --out claude-report.json
skicli eval upload --coordinate @team/demo --version 1.0.0 --report claude-report.json
```

Alternatively use `--skill-id ID --version-id ID` for both transfer commands, including versions not resolvable by coordinate. Pull never overwrites an existing file. Upload accepts summary counts only, checks the current suite and verifies the returned report ID. Native run remains Codex-only; external results must genuinely come from the named Agent, use the same suite, exact skill version, equivalent isolated fixtures/tools/permissions, judge/rubric and repetitions. Compare accepts the existing Promptfoo paired result format (baseline, with-skill). Other harnesses can produce the same summary schema directly; no built-in Claude Code, OpenCode or DSH runner yet. Reports are self-reported, not certified. Different model identifiers must remain separate. No raw traces or outputs are uploaded. Use HTTPS outside loopback. Existing manual import remains available.

## Pi evaluation and Docker sandbox (experimental)

The existing Codex/Promptfoo commands remain unchanged. Pi uses a single
OpenAI-compatible HTTPS endpoint configuration for local review, runtime and
grading. The key is supplied via the environment, not stored in config.

```sh
export SKICLI_EVAL_API_KEY=YOUR_DEDICATED_LIMITED_TOKEN
skicli eval config --base-url https://gateway.example/v1 --model MODEL --judge-model JUDGE
skicli eval static --skill-dir ./skill --trusted --out review.md
skicli eval sandbox init
skicli eval sandbox status
skicli eval run --agent pi --sandbox docker --network eval-restricted --suite suite.json --baseline ./fixtures --skill-dir ./skill --repeat 3 --trusted --out report.json
```

Static review requires a separately installed Pi CLI and uses only SKILL.md as
untrusted data, with tools disabled. It does not execute code, resolve
references, certify a version or upload a report.

Runtime requires Docker on a POSIX host and an administrator-provisioned
restricted network named by --network. The CLI does not configure an egress
firewall. Do not use this preview for untrusted public submissions. Use only
reviewed skills and synthetic fixtures on a dedicated test machine. The
runner token is readable by code inside the container: use a limited,
revocable token, never a production key. Do not put credentials or host
project instructions in fixtures. The base image and apt packages are not
digest-pinned in this preview. Local image ID is fixed for each run.

Each case/arm/repetition runs sequentially in a fresh container; only the
candidate arm mounts the skill. The local Pi judge grades observable text
against the suite, not tool traces or artifact contents. No runtime security,
trigger or artifact certification is implied. The summary uses the existing
report format; review exact version, fixture parity and model identity before
uploading. No automatic upload, remote package retrieval, persistent trace
collection, Codex Docker runner or untrusted-code isolation is included yet.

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
- State: `~/.skicli`. Installation metadata in the published 0.2.0: `.skillcli/metadata.json`. This development version writes `.skicli/metadata.json` for new installs.
- Environment: `SKICLI_REGISTRY` and `SKICLI_TOKEN` configure access to SkillHub. `SKICLI_NPM_REGISTRY` controls where the CLI checks for updates. Starting with the next release, replace the old `SKILLCLI_` prefix with `SKICLI_` in shell and CI configuration.
- Preserve the existing SkillHub server REST contract, source identity, and .skillhub/examples.json package convention.
- Keep cross-client target locks shared. Never overwrite an unmanaged or foreign installation.
- Test coexistence with upstream SkillHub, including install/upgrade/remove, concurrent access, and credential isolation before release.

### Moving state from an earlier build

Finish any active CLI operations and disable autosync with the earlier CLI before moving its state. If only `~/.skillcli` exists, rename it to `~/.skicli` to keep your registry configuration, login and inventory. If both directories exist, back them up and identify which state to keep before replacing either one. Re-enable autosync with the upgraded CLI and the original subscription list to register the current executable path.

### Installation metadata transition

The planned metadata change leaves existing skill files and `.skillcli/metadata.json` in place. Finish pending operations with the version that created the installation. To switch an existing target, review local changes and remove that specific managed installation with its original CLI before reinstalling. Preserve upstream SkillHub installations and state.

## Attribution

Derived from iFLYTEK SkillHub via tans/skillhub, Apache-2.0. Upstream source and notices retained; changes are limited to independent CLI branding and state isolation in this initial import.
