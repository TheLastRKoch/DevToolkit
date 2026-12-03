#!/usr/bin/env python3
"""Bump the project VERSION file and keep package.json in sync.

Version format is MAJOR.MINOR.PATCH.

    major  -> MAJOR+1, MINOR=0, PATCH=0   (breaking or major change)
    fix    -> PATCH+1                     (bug fix)
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

VERSION_RE = re.compile(r"^(\d+)\.(\d+)\.(\d+)$")


def read_version(root: Path) -> tuple[int, int, int] | None:
    path = root / "VERSION"
    if not path.exists():
        return None
    raw = path.read_text(encoding="utf-8").strip()
    match = VERSION_RE.match(raw)
    if not match:
        raise SystemExit(
            f"error: {path} contains {raw!r}; expected MAJOR.MINOR.PATCH"
        )
    return tuple(int(part) for part in match.groups())


def bump(version: tuple[int, int, int], kind: str) -> tuple[int, int, int]:
    major, minor, patch = version
    if kind == "major":
        return major + 1, 0, 0
    return major, minor, patch + 1


def load_json(path: Path) -> dict:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise SystemExit(f"error: cannot parse {path}: {exc}") from exc


def write_json(path: Path, data: dict) -> None:
    path.write_text(
        json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )


def sync_package_json(root: Path, version: str) -> bool:
    """Update the top-level version when package.json declares one."""
    path = root / "package.json"
    if not path.is_file():
        return False
    data = load_json(path)
    if not isinstance(data, dict) or not isinstance(data.get("version"), str):
        return False
    if data["version"] == version:
        return True
    data["version"] = version
    write_json(path, data)
    return True


def sync_package_lock(root: Path, version: str) -> bool:
    """Update the root version fields recorded in package-lock.json."""
    path = root / "package-lock.json"
    if not path.is_file():
        return False
    data = load_json(path)
    if not isinstance(data, dict):
        return False
    changed = False
    if isinstance(data.get("version"), str):
        data["version"] = version
        changed = True
    packages = data.get("packages")
    if isinstance(packages, dict):
        root_package = packages.get("")
        if isinstance(root_package, dict) and isinstance(
            root_package.get("version"), str
        ):
            root_package["version"] = version
            changed = True
    if changed:
        write_json(path, data)
    return changed


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("kind", choices=("major", "fix"), help="bump kind")
    parser.add_argument(
        "--root",
        default=".",
        help="project root containing VERSION (default: current directory)",
    )
    args = parser.parse_args(argv)

    root = Path(args.root).resolve()
    if not root.is_dir():
        raise SystemExit(f"error: {root} is not a directory")

    current = read_version(root)
    base = current if current is not None else (0, 0, 0)
    new = bump(base, args.kind)
    new_version = ".".join(str(part) for part in new)

    (root / "VERSION").write_text(new_version + "\n", encoding="utf-8")
    synced = sync_package_json(root, new_version)
    lock_synced = sync_package_lock(root, new_version)

    old_display = ".".join(str(part) for part in base)
    action = "initialized" if current is None else "bumped"
    print(f"VERSION {action}: {old_display} -> {new_version} ({args.kind})")
    if synced:
        print(f"package.json version -> {new_version}")
    elif (root / "package.json").is_file():
        print("package.json version not changed (missing or not a string)")
    if lock_synced:
        print(f"package-lock.json version -> {new_version}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
