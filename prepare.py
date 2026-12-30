"""Apply only the desktop sidebar delta to the exact installed release."""
import json
from pathlib import Path
import subprocess

root = Path(__file__).resolve().parent
for name in ("current", "stable"):
    patch = root / (name + ".patch")
    if subprocess.run(["git", "apply", "--check", patch]).returncode == 0:
        subprocess.run(["git", "apply", patch], check=True)
        break
else:
    raise SystemExit("Neither sidebar patch applies cleanly. Review upstream changes before updating.")

for file, additions in json.loads((root / "strings.json").read_text()).items():
    path = Path(file)
    strings = json.loads(path.read_text())
    for key, value in additions.items():
        strings.setdefault(key, value)
    path.write_text(json.dumps(strings, ensure_ascii=False, indent=2) + "\n")
