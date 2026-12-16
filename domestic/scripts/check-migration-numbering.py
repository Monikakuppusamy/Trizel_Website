#!/usr/bin/env python3
"""No two migrations share a `dom###`, and no two share a timestamp.

THE DEFECT, 13 Oct 2026, and it is this gate's own near-miss rather than a hypothetical. PR #69
sat open carrying `20260823200008_dom116_revoke_unreferenced_platform_writes.sql` while PR #73
merged `20260823200008_dom116_name_the_ticket_reader_grantee.sql`. Same timestamp, same dom number,
different slug.

GIT REPORTS NO CONFLICT. The filenames differ, so the two files are unrelated additions as far as
the merge is concerned: both land, cleanly, and the tree carries two dom116 migrations. Nothing
caught it. cleanroom-verify.sh step 3 reads every migration filename and asserts the shape of the
sequence - one run of platform files, then one run of domestic - which says nothing about whether
a number appears twice inside the domestic run. Step 2 applies them in filename order and both
apply. The reverse generator writes one per-file reverse per FILE, so it produces two happily. It
was found by a human reading `ls` output, which is the detector this file replaces.

WHY A DUPLICATE NUMBER MATTERS, since the files still apply. The `dom###` is the lane range a file
was written under (nerv/SESSIONS.md rule 5) and it is the handle everything else uses: the clean
room's own logs, every migration header that says "dom114 closed the other three", every finding
doc, and `scripts/generate-reverse.py`'s per-file reverses. Two files answering to one number make
every one of those references ambiguous, and the ambiguity is silent and permanent - a migration
cannot be renamed once applied anywhere.

A DUPLICATE TIMESTAMP IS THE SAME HAZARD ONE STEP EARLIER. Two files sharing `20260823200008`
apply in an order decided by the rest of the filename, which is alphabetical and therefore
accidental: `name_the_ticket...` before `revoke_unreferenced...` for no reason anybody chose. When
one depends on the other that is a coin flip, and it is the defect ADR-016 and step 3 exist to
prevent at the platform/domestic boundary, unguarded inside the domestic block.

── WHAT THIS DELIBERATELY DOES NOT ASSERT, measured rather than waved away ───────────────────

NOT MONOTONICITY. A later timestamp carrying a LOWER dom number is not a defect here, because the
number is a lane range and not a sequence: lanes were worked in parallel and a file written under
lane 85 can land after one written under lane 96. Measured on the 87 domestic migrations on
13 Oct, there are THREE such places and all three are correct:

    20260823161003 dom095  ->  20260823163001 dom089
    20260823170001 dom096  ->  20260823170101 dom085
    20260823191003 dom104  ->  20260823192001 dom098

So an assertion that dom numbers rise with timestamps would be red on arrival, on three files
nobody may renumber, which is how a gate gets switched off in a week.

NOT GAP-FREENESS. 31 of the numbers from dom000 to dom117 are unused, because the ranges are
reserved per lane. A gap is a lane that did not need the file it had reserved.

── SCOPE: FAILURE IS DOMESTIC, THE PLATFORM IS CONTEXT ───────────────────────────────────────
The same rule and the same reason as scripts/check-stale-redefinition.py. A duplicate timestamp
between two PLATFORM files is Malvin's, immutable and already applied, so it is reported and fails
nothing. A duplicate involving a domestic file is ours: we chose that timestamp, and we can change
it before the file is applied anywhere. Measured 13 Oct: 0 duplicate timestamps in either history,
so both are asserted at zero today and the platform half is reported rather than pinned.

    python3 scripts/check-migration-numbering.py
    python3 scripts/check-migration-numbering.py --migrations DIR
    python3 scripts/check-migration-numbering.py --selftest

Exit 0 green, 1 red.
"""
import argparse
import collections
import glob
import os
import re
import sys

DOM_RE = re.compile(r'_dom(\d{3})_')
TS_RE = re.compile(r'^(\d{14})_')


def scan(files):
    """(dom_numbers, timestamps) as {value: [basenames]}, domestic flagged per file."""
    dom = collections.defaultdict(list)
    ts = collections.defaultdict(list)
    for path in files:
        base = os.path.basename(path)
        m = DOM_RE.search(base)
        if m:
            dom[m.group(1)].append(base)
        t = TS_RE.match(base)
        if t:
            ts[t.group(1)].append(base)
    return dom, ts


def analyse(files):
    """(dom_dups, ts_dups_ours, ts_dups_platform, counts). A finding is a (value, [files]) pair."""
    dom, ts = scan(files)
    dom_dups = sorted((n, sorted(v)) for n, v in dom.items() if len(v) > 1)

    ts_ours, ts_plat = [], []
    for stamp, group in sorted(ts.items()):
        if len(group) < 2:
            continue
        # OURS if any member is domestic: we chose that timestamp and can still change it.
        if any(DOM_RE.search(b) for b in group):
            ts_ours.append((stamp, sorted(group)))
        else:
            ts_plat.append((stamp, sorted(group)))

    counts = {
        'files': len(files),
        'domestic': sum(len(v) for v in dom.values()),
        'numbers': len(dom),
    }
    return dom_dups, ts_ours, ts_plat, counts


# Each case is (title, expect_fail, [filenames]). The RED ones are the point: a detector whose red
# branch is never exercised is a detector that has quietly stopped detecting (step 3c's rule).
SELFTEST = [
    ('a clean domestic sequence', False, [
        '20260101000001_dom900_a.sql', '20260101000002_dom901_b.sql']),
    # The real defect, in the exact shape it arrived in.
    ('the same dom number twice, on the same timestamp', True, [
        '20260101000001_dom900_name_the_thing.sql',
        '20260101000001_dom900_revoke_the_thing.sql']),
    ('the same dom number twice, on DIFFERENT timestamps', True, [
        '20260101000001_dom900_a.sql', '20260101000002_dom900_b.sql']),
    ('the same timestamp twice with different dom numbers', True, [
        '20260101000001_dom900_a.sql', '20260101000001_dom901_b.sql']),
    # A domestic file colliding with a platform one is OURS: we picked the timestamp.
    ('a domestic file sharing a timestamp with a platform file', True, [
        '20250101000001_platform_thing.sql', '20250101000001_dom900_a.sql']),
    # Two platform files colliding is Malvin's and fails nothing.
    ('two PLATFORM files sharing a timestamp, reported and not failed', False, [
        '20250101000001_platform_one.sql', '20250101000001_platform_two.sql',
        '20260101000001_dom900_a.sql']),
    # The two properties measured as legitimately present in the real set.
    ('a later timestamp carrying a LOWER dom number', False, [
        '20260101000001_dom096_a.sql', '20260101000002_dom085_b.sql']),
    ('gaps in the dom range', False, [
        '20260101000001_dom900_a.sql', '20260101000009_dom999_b.sql']),
    ('a platform-only set, which this gate has nothing to say about', False, [
        '20250101000001_platform_one.sql', '20250101000002_platform_two.sql']),
]


def selftest():
    import tempfile
    passed = failed = 0
    for title, expect_fail, names in SELFTEST:
        with tempfile.TemporaryDirectory(prefix='mignum_selftest_') as d:
            for n in names:
                open(os.path.join(d, n), 'w').write('-- selftest\n')
            dom_dups, ts_ours, _, _ = analyse(sorted(glob.glob(os.path.join(d, '*.sql'))))
        red = bool(dom_dups or ts_ours)
        if red == expect_fail:
            passed += 1
            print(f"  ok   expected {'RED ' if expect_fail else 'GREEN'}  {title}")
        else:
            failed += 1
            print(f"  FAIL expected {'RED ' if expect_fail else 'GREEN'}  {title}")
            print(f"       got dom_dups={dom_dups} ts_ours={ts_ours}")
    print(f"  selftest: {passed} passed, {failed} failed")
    return 0 if failed == 0 else 1


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('--migrations', help="the migrations directory (default: this repo's own)")
    ap.add_argument('--selftest', action='store_true')
    args = ap.parse_args()

    if args.selftest:
        return selftest()

    here = os.path.dirname(os.path.abspath(__file__))
    root = os.path.abspath(os.path.join(here, '..', '..'))
    mig = os.path.abspath(args.migrations or
                          os.path.join(root, 'apps', 'web', 'supabase', 'migrations'))
    files = sorted(glob.glob(os.path.join(mig, '*.sql')))
    # Both halves asserted, for the reason every other detector here asserts them: a glob that
    # silently matches nothing makes the check pass by default, which is the one outcome a gate
    # must never produce.
    if not files:
        sys.exit(f"no migrations found under {mig}")

    dom_dups, ts_ours, ts_plat, counts = analyse(files)
    if counts['domestic'] == 0:
        sys.exit(f"no domestic migrations under {mig} - nothing this gate is for")

    print(f"scanned {counts['files']} migrations ({counts['domestic']} domestic) "
          f"carrying {counts['numbers']} distinct dom numbers")
    for stamp, group in ts_plat:
        print(f"  platform history, not actionable here: {len(group)} files share timestamp "
              f"{stamp} ({', '.join(group)})")

    if not dom_dups and not ts_ours:
        print(f"  OK: {counts['numbers']} dom numbers, each used once; no two migrations share a "
              f"timestamp. Monotonicity and gaps are NOT checked - see this script's header.")
        return 0

    print()
    for num, group in dom_dups:
        print(f"FAIL duplicate dom number: dom{num} is used by {len(group)} migrations")
        for b in group:
            print(f"     {b}")
        print("     The dom### is the handle every log line, migration header and finding doc uses,")
        print("     and git does NOT catch this: the filenames differ, so both merge cleanly.")
        print("     fix: renumber the one that has NOT been applied anywhere to the next free dom###,")
        print("     regenerate its per-file reverse, and grep the tree for references to the number.")
    for stamp, group in ts_ours:
        print(f"FAIL duplicate timestamp: {len(group)} migrations share {stamp}")
        for b in group:
            print(f"     {b}")
        print("     Their apply order is then decided alphabetically by the rest of the filename,")
        print("     which is nobody's decision. If either depends on the other it is a coin flip.")
        print("     fix: move the domestic one to the next free timestamp.")
    return 1


if __name__ == '__main__':
    sys.exit(main())
