# Changelog

## Unreleased

- Write installation metadata for new installs to `.skicli/metadata.json`. Existing `.skillcli/metadata.json` is preserved.

## 0.2.0

- Move local CLI state to `~/.skicli`.

- Add opt-in background updates for explicitly subscribed skills using the native user scheduler.

- Add local Codex/Promptfoo Eval configuration, paired run and report conversion commands.

- Rename `SKILLCLI_*` environment variables to `SKICLI_*`. Update shell and CI configuration when upgrading.

## 0.1.0

- Initial independent CLI derived from SkillHub.
