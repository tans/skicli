#!/usr/bin/env python3
"""Import the pinned upstream CLI, keeping server protocol and package formats compatible."""
import json
import re
import shutil
import sys
from pathlib import Path

source = Path(sys.argv[1])
root = Path(sys.argv[2]).resolve()
if (root / "package.json").exists():
    raise SystemExit("Refusing to overwrite an existing CLI")
for item in (source / "cli").iterdir():
    target = root / item.name
    if item.name == "README.md":
        target = root / "UPSTREAM-CLI.md"
    if item.is_dir():
        shutil.copytree(item, target, dirs_exist_ok=True)
    else:
        shutil.copy2(item, target)

pkg = json.loads((root / "package.json").read_text())
pkg.update(name="skicli", version="0.1.0",
           description="CLI for managing Agent Skills on skillhub.minapp.xin",
           homepage="https://skillhub.minapp.xin",
           repository={"type":"git","url":"git+https://github.com/tans/skicli.git"},
           bugs={"url":"https://github.com/tans/skicli/issues"},
           bin={"skicli":"dist/index.js"})
# Preserve upstream authorship and license.
pkg["contributors"] = ["tans"]
(root / "package.json").write_text(json.dumps(pkg, indent=2) + "\n")
for path in [*root.glob("src/**/*"), *root.glob("test/**/*"), root / ".env.example", root / "bun.lock"]:
    if not path.is_file() or path.suffix not in (".ts", ".js", ".json", ".example", ".lock"):
        continue
    s = path.read_text()
    s = s.replace("@astron-team/skillhub", "skicli")
    s = s.replace("https://skill.xfyun.cn", "https://skillhub.minapp.xin")
    s = s.replace("SKILLHUB_", "SKICLI_")
    # Keep the common target lock and server protocol identifiers unchanged.
    # Keep the package's .skillhub/examples.json format unchanged.
    lines = []
    for line in s.splitlines(keepends=True):
        if "examples.json" not in line and path.name != "skill-examples.ts":
            line = line.replace(".skillhub", ".skicli")
        lines.append(line)
    s = "".join(lines)
    # CLI user-facing names only; do not rename the SkillHubClient class,
    # HTTP API routes, source='skillhub', or shared lock identifiers.
    s = re.sub(r"\bskillhub (?=(?:help|login|logout|whoami|search|install|list|remove|upgrade|outdated|update|publish|sync|suite|repository|doctor|version|<command>)\b)", "skicli ", s)
    s = s.replace("cac('skillhub')", "cac('skicli')")
    s = s.replace('for "skillhub"', 'for "skicli"')
    s = s.replace("SkillHub CLI", "skicli")
    s = s.replace("skillhub --version", "skicli --version").replace("skillhub -v", "skicli -v")
    s = s.replace("Updated skillhub ", "Updated skicli ")
    if path.name == "bun.lock":
        s = s.replace('"name": "skillhub"', '"name": "skicli"')
    if path == root / "src/generated/pkg-info.ts":
        s = re.sub(r'export const PKG_VERSION = "[^"]+"', 'export const PKG_VERSION = "0.1.0"', s)
    path.write_text(s)

# Keep examples package semantics and disallow both installers' metadata on download.
p = root / "src/platform/archive.ts"
s = p.read_text()
needle = "if (rejectInternalMetadata && ((!directory && destination === '.skicli')"
if needle not in s:
    raise SystemExit("Archive contract changed; inspect before import")
s = s.replace(needle, "if (rejectInternalMetadata && ((!directory && destination === '.skillhub') || destination === '.skillhub/metadata.json' || destination.startsWith('.skillhub/metadata.json/'))) {\n      throw new Error('Foreign installer metadata cannot be supplied by a skill package')\n    }\n    if (rejectInternalMetadata && ((!directory && destination === '.skillcli') || destination === '.skillcli/metadata.json' || destination.startsWith('.skillcli/metadata.json/'))) {\n      throw new Error('Legacy installer metadata cannot be supplied by a skill package')\n    }\n    " + needle)
p.write_text(s)
# Do not leak foreign installation metadata when publishing.
for p in (root / "src/commands/publish.ts", root / "src/services/sync-service.ts"):
    s = p.read_text().replace("relativePath.toLowerCase() === '.skicli/metadata.json'", "['.skicli/metadata.json', '.skillcli/metadata.json', '.skillhub/metadata.json'].includes(relativePath.toLowerCase())")
    p.write_text(s)

# Preserve upstream documentation as reference, without replacing current instructions.
for name in ("RELEASE.md", "CHANGELOG.md"):
    (root / name).rename(root / ("UPSTREAM-" + name))
(root / "CHANGELOG.md").write_text("# Changelog\n\n## 0.1.0\n\n- Initial independent CLI derived from SkillHub.\n")
