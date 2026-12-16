#!/usr/bin/env python3
"""A migration that grants UPDATE on named columns only also withdraws table-level UPDATE from `authenticated` in the same file.

THE DEFECT THIS GUARDS. A hosted Supabase project hands every table a role creates in `public` ALL privileges for anon,
authenticated and service_role (default privileges). A migration that says `grant update (status, ...) on public.t to
authenticated` and never revokes first therefore leaves `authenticated` holding table-level UPDATE on such a project, and the
column list restricts nothing: the row policies then decide alone, and for an uploader they pass on its own rows. A clean room
that lacks the default privileges cannot show it (cleanroom-verify.sh builds without them unless CLEANROOM_STOCK_DEFAULT_ACL=1),
which is how 20261116130000_rate_card_uploads.sql shipped with the grant and no revoke in its first version (TRZ-356).

WHAT IT ASSERTS. For every non-comment `grant update (<columns>) on [table] [public.]<t> to <roles>` where the roles include
authenticated, anon or public, the same file has a `revoke <privileges> on [table] [public.]<t> from <roles>` whose privileges
include ALL or a table-level UPDATE and whose roles include authenticated. A revoke that lists UPDATE at column level only
(`revoke update (c) ...`) does not count. Reading is textual: comments are blanked, statements split on `;`. It does not follow a
revoke made in another file (a later file revoking is too late for a fresh build in between, and the rule keeps a file honest on
its own) and it cannot see a grant made inside a DO block or a format() string.

Usage: python3 scripts/check-column-grant-revoke.py [--migrations DIR]   exit 1 on any finding
       python3 scripts/check-column-grant-revoke.py --selftest
"""
import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
DEFAULT_DIR = REPO / "apps" / "web" / "supabase" / "migrations"

GRANT = re.compile(
    r"^\s*grant\s+update\s*\(([^)]*)\)\s+on\s+(?:table\s+)?(?:public\.)?\"?(\w+)\"?\s+to\s+(.+?)\s*$",
    re.I | re.S,
)
REVOKE = re.compile(
    r"^\s*revoke\s+(?:grant\s+option\s+for\s+)?(.+?)\s+on\s+(?:table\s+)?(.+?)\s+from\s+(.+?)(?:\s+(?:cascade|restrict))?\s*$",
    re.I | re.S,
)


def blank_comments(sql: str) -> str:
    sql = re.sub(r"/\*.*?\*/", " ", sql, flags=re.S)
    return re.sub(r"--[^\n]*", " ", sql)


def roles(text: str) -> set:
    return {r.strip().strip('"').lower() for r in text.split(",")}


def table_level_update(privs: str) -> bool:
    """ALL, or UPDATE not followed by a column list."""
    # drop column-qualified privileges: `update (a, b)`, `select (a)`
    stripped = re.sub(r"\b(select|insert|update|references)\s*\([^)]*\)", " ", privs, flags=re.I)
    words = {w.strip().lower() for w in re.split(r"[,\s]+", stripped) if w.strip()}
    return "all" in words or "update" in words


def check_text(sql: str) -> list:
    """Return the tables granted column-only UPDATE in this text that the same text never revokes table-level UPDATE on."""
    statements = [s for s in blank_comments(sql).split(";") if s.strip()]
    granted = {}
    revoked = set()
    for st in statements:
        m = GRANT.match(st)
        if m and roles(m.group(3)) & {"authenticated", "anon", "public"}:
            granted.setdefault(m.group(2).lower(), m.group(1).strip())
            continue
        r = REVOKE.match(st)
        if r and table_level_update(r.group(1)) and "authenticated" in roles(r.group(3)):
            for t in r.group(2).split(","):
                revoked.add(re.sub(r'^(?:public\.)?"?(\w+)"?$', r"\1", t.strip(), flags=re.I).lower())
    return sorted(t for t in granted if t not in revoked)


def check_dir(directory: Path) -> list:
    findings = []
    for f in sorted(directory.glob("*.sql")):
        for t in check_text(f.read_text(encoding="utf-8", errors="replace")):
            findings.append((f.name, t))
    return findings


def selftest() -> int:
    cases = [
        ("grant, no revoke", "grant update (a, b) on table public.t to authenticated;", ["t"]),
        ("grant, revoke all anon only", "revoke all on table public.t from anon;\ngrant update (a) on table public.t to authenticated;", ["t"]),
        ("grant, revoke all authenticated first", "revoke all on table public.t from anon, authenticated;\ngrant update (a) on table public.t to authenticated;", []),
        ("grant, revoke all incl public", "revoke all on table public.t from public, anon, authenticated;\ngrant update (a) on public.t to authenticated;", []),
        ("revoke select, update at table level", "revoke select, update on table public.t from authenticated;\ngrant update (a) on table public.t to authenticated;", []),
        ("revoke select only", "revoke select on table public.t from authenticated;\ngrant update (a) on table public.t to authenticated;", ["t"]),
        ("revoke of a column privilege only", "revoke update (a) on table public.t from authenticated;\ngrant update (a) on table public.t to authenticated;", ["t"]),
        ("revoke on another table", "revoke all on table public.u from authenticated;\ngrant update (a) on table public.t to authenticated;", ["t"]),
        ("grant in a comment", "-- grant update (a) on table public.t to authenticated;\nselect 1;", []),
        ("grant to service_role only", "grant update (a) on table public.t to service_role;", []),
        ("two tables, one revoked", "revoke all on table public.t from authenticated;\ngrant update (a) on table public.t to authenticated;\ngrant update (b) on table public.u to authenticated;", ["u"]),
        ("one revoke naming two tables", "revoke all on table public.t, public.u from anon, authenticated;\ngrant update (a) on table public.t to authenticated;\ngrant update (b) on public.u to authenticated;", []),
    ]
    bad = 0
    for name, sql, want in cases:
        got = check_text(sql)
        if got != want:
            bad += 1
            print(f"  SELFTEST FAIL {name}: wanted {want}, got {got}")
    if bad:
        return 1
    print(f"check-column-grant-revoke selftest: {len(cases)} cases, {sum(1 for c in cases if c[2])} red, all as expected")
    return 0


def main(argv) -> int:
    if "--selftest" in argv:
        return selftest()
    directory = DEFAULT_DIR
    if "--migrations" in argv:
        directory = Path(argv[argv.index("--migrations") + 1])
    if not directory.is_dir():
        print(f"check-column-grant-revoke: {directory} is not a directory")
        return 2
    n_files = len(list(directory.glob("*.sql")))
    n_grants = sum(
        1 for f in directory.glob("*.sql")
        for st in blank_comments(f.read_text(encoding="utf-8", errors="replace")).split(";") if GRANT.match(st)
    )
    findings = check_dir(directory)
    print(f"check-column-grant-revoke: {n_files} migrations read, {n_grants} column-only UPDATE grant(s) found")
    for name, table in findings:
        print(f"  FAIL {name}: column-only UPDATE grant on public.{table} with no revoke of table-level UPDATE (or ALL) from authenticated in the same file")
    if findings:
        print("  Add `revoke all on table public.<t> from public, anon, authenticated;` before the grant (stock Supabase hands authenticated ALL by default).")
        return 1
    if n_grants == 0:
        print("  FAIL: no column-only UPDATE grant was found at all, which means the detector is blind (the tree carries at least one)")
        return 1
    print("  PASS: every column-only UPDATE grant is preceded by a revoke in its own file")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
