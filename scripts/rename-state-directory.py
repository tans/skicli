#!/usr/bin/env python3
"""One-time source rename. Never touches users' home directories."""
from pathlib import Path

root = Path(__file__).resolve().parent.parent
files = [*root.glob("src/**/*"), *root.glob("test/**/*"),
         root / "README.md", root / "scripts/import-upstream.py"]
for p in files:
    if not p.is_file():
        continue
    old = p.read_text(encoding="utf-8")
    new = old.replace(".skillcli", ".skicli")
    if new != old:
        p.write_text(new, encoding="utf-8")

# Continue rejecting previous installer metadata supplied by an archive.
p = root / "src/platform/archive.ts"
s = p.read_text()
needle = "if (rejectInternalMetadata && ((!directory && destination === '.skicli')"
assert needle in s
legacy = "if (rejectInternalMetadata && ((!directory && destination === '.skillcli') || destination === '.skillcli/metadata.json' || destination.startsWith('.skillcli/metadata.json/'))) {\n      throw new Error('Legacy installer metadata cannot be supplied by a skill package')\n    }\n    "
p.write_text(s.replace(needle, legacy + needle), encoding="utf-8")
for p in (root / "src/commands/publish.ts", root / "src/services/sync-service.ts"):
    s = p.read_text()
    assert "['.skicli/metadata.json', '.skillhub/metadata.json']" in s
    p.write_text(s.replace("['.skicli/metadata.json', '.skillhub/metadata.json']", "['.skicli/metadata.json', '.skillcli/metadata.json', '.skillhub/metadata.json']"), encoding="utf-8")

p = root / "scripts/import-upstream.py"
s = p.read_text()
s = s.replace("['.skicli/metadata.json', '.skillhub/metadata.json']", "['.skicli/metadata.json', '.skillcli/metadata.json', '.skillhub/metadata.json']")
p.write_text(s, encoding="utf-8")

# Old paths may contain in-flight transaction journals, so no implicit migration.
p = root / "README.md"
s = p.read_text()
s = s.replace("## Attribution", """## Existing installations from 0.1.0

The new version uses ~/.skicli/ and per-skill .skicli/metadata.json. Earlier versions used ~/.skillcli/ and .skillcli/metadata.json. The new CLI does not silently rename or adopt old state or installed directories. Back up old state, finish pending operations using the previous version, and sign in again with the new CLI. Existing skill files remain on disk. To reinstall an old managed skill at the same location, first use the previous CLI to inspect and safely remove that exact installation (preserve local edits); then install with the new CLI. Do not use --force to take over old installations. The upstream SkillHub CLI's ~/.skillhub/ is never migrated.

## Attribution""")
p.write_text(s, encoding="utf-8")
p = root / "CHANGELOG.md"
s = p.read_text()
p.write_text(s.replace("# Changelog\n", "# Changelog\n\n## Unreleased\n\n- Rename local state and installer metadata to .skicli; keep old state untouched. Reject legacy installer metadata from incoming packages and exclude it on publication.\n", 1), encoding="utf-8")
