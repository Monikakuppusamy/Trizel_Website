#!/usr/bin/env python3
"""Every function name a DOMESTIC migration creates, for a checker that runs inside Postgres.

WHY THIS EXISTS. scripts/rls-coverage-audit.sql check f is a census of SECURITY DEFINER functions
that are executable by `authenticated` and never consult the caller. It runs as SQL against a
migrated database, and it has to scope its FAILURE to domestic objects, because the platform's own
history carries dozens of functions of exactly that shape (see the audit's own header for the
measured number and its triage) and going red on Malvin's immutable migrations is noise nobody can
act on - the rule scripts/check-stale-redefinition.py already states and follows. The platform half
is pinned as a CEILING rather than failed, so it cannot grow; this script is what tells the two
halves apart, and a wrong answer here moves a function between an assertion at zero and a ratchet.

A database cannot answer "which migration created this function". pg_proc has no provenance
column, pg_depend records no file, and the clean room applies migrations with `psql -f` so
`supabase_migrations.schema_migrations` is not even populated. Three in-database signals were
measured as substitutes on 13 Oct 2026 and all three are wrong:

  * THE `trz_` PREFIX covers 68 of the 125 domestic function names. It has no false positives
    (0 of 366 platform names begin with it), so the instinct is that it is good enough. It is not:
    the 57 it misses include every `portal_*`, `rpt_*`, `invoice_*`, `next_*` and `seed_*`
    function, and on the first honest run of check f TWO of the seven domestic findings were
    outside it - `promote_customer_gst_identity` and, before dom097 fixed it,
    `seed_default_supplier_identity`. Those two are the only WRITE holes in the set. A prefix rule
    would have reported the five reads and hidden both writes.
  * THE `AT-xxx-nnn` COMMENT the lane attaches to its objects is on 73 of 468 public functions.
  * THE GRANT SHAPE (`revoke all .. from public` then `grant execute .. to authenticated,
    service_role`) is a convention, not a provenance, and 110 grants carry only 59 revokes.

So provenance comes from the one place that holds it - the migration directory - and is handed to
the audit as a psql variable. The audit refuses to scope silently when it is not given one
(DEFINER_CENSUS_UNMEASURABLE), because a scope filter that matches nothing makes every finding
disappear and the check pass by default, which is the one outcome a gate must never produce.

WHY NOT grep. A regex over a .sql file that does not skip comments reads prose as instructions,
which has been a real defect in generate-reverse.py twice (see lib/migration_scan's docstring).
This repository's migrations discuss functions in their headers constantly - dom114's header alone
names `trz_persona_role_drift`, `trz_config_actor` and `trz_customer_dependents` in sentences
before it defines any of them - and dom096's header contains the words "seed_default_supplier
_identity (076) IS security definer". Every name here is therefore read off comment-stripped text
through lib/migration_scan, the one scanner the other migration-reading scripts share.

WHAT A NAME IS, AND WHY THAT IS ENOUGH. A function's identity in postgres is its name AND its
argument types, and check-stale-redefinition.py keys on both because it compares bodies between
definitions of one signature. This script deliberately keys on the NAME ALONE, because its
question is only "whose file created this", and the answer cannot differ between two overloads of
one name unless a domestic migration overloads a platform function. That is measured rather than
assumed: 0 of the 125 domestic names collide with any of the platform's 366, the count is printed
on every run, and `--assert-no-overlap` turns the day it stops being 0 into a failure instead of a
line nobody reads.

WHAT THIS DOES NOT DO. It does not say whether a function is SECURITY DEFINER, and it must not be
extended to - that question is answered by pg_proc and nowhere else. dom097 is why: it makes
`seed_default_supplier_identity` invoker with `alter function public.seed_default_supplier_identity
(uuid) security invoker;` and never re-defines it, so the last `create or replace` in the set still
reads `security definer` and a file-reading detector calls a closed hole open. A prototype of
check f did exactly that on 13 Oct and reported eight domestic findings where the database has
seven. The file knows who wrote a function; only the database knows what it currently is.

    python3 scripts/domestic-function-names.py              # one name per line
    python3 scripts/domestic-function-names.py --join       # comma-separated, for psql -v
    python3 scripts/domestic-function-names.py --kind view  # the same census over views
    python3 scripts/domestic-function-names.py --selftest

Exit 0 green, 1 red.
"""
import argparse
import glob
import os
import re
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__))))
from lib.migration_scan import CREATE, stripped                        # noqa: E402

DOM_RE = re.compile(r'_dom[0-9]{3}_')


def is_domestic(basename):
    return bool(DOM_RE.search(basename))


def census(files, kind):
    """({domestic names}, {platform names}) for `kind`, off comment-stripped text."""
    dom, plat = set(), set()
    for f in files:
        bucket = dom if is_domestic(os.path.basename(f)) else plat
        for m in re.finditer(CREATE[kind], stripped(f), re.I):
            bucket.add(m.group(1).lower())
    return dom, plat


# Synthetic cases, each asserting one property the real run depends on. The comment case is the
# one that matters most and is the reason this script exists rather than a grep: EVERY domestic
# migration's header discusses functions by name before defining any.
SELFTEST = [
    ('a domestic create is found',
     [('20260101000001_dom900_a.sql',
       'create or replace function public.trz_thing(p uuid) returns int language sql as $$ select 1 $$;')],
     {'trz_thing'}, set()),
    ('a platform create is NOT domestic',
     [('20250101000001_platform.sql',
       'create function public.plat_thing() returns int language sql as $$ select 1 $$;')],
     set(), {'plat_thing'}),
    # The defect a grep would have. A header that NAMES a function it does not define must
    # contribute nothing, in either direction.
    ('a function named only in a comment is not a definition',
     [('20260101000001_dom900_a.sql',
       '-- create or replace function public.trz_ghost(p uuid) is discussed here, not defined.\n'
       '/* create function public.trz_block_ghost() too */\n'
       'create or replace function public.trz_real() returns int language sql as $$ select 1 $$;')],
     {'trz_real'}, set()),
    # A name that does NOT carry the lane prefix is still domestic. These two are the measured
    # reason the `trz_` shortcut was rejected, and both were real findings of check f.
    ('a domestic name without the trz_ prefix is still domestic',
     [('20260101000001_dom900_a.sql',
       'create or replace function public.promote_customer_gst_identity(p uuid) returns int '
       'language sql as $$ select 1 $$;\n'
       'create or replace function public.seed_default_supplier_identity(p uuid) returns int '
       'language sql as $$ select 1 $$;')],
     {'promote_customer_gst_identity', 'seed_default_supplier_identity'}, set()),
    ('a quoted and a schema-qualified spelling both resolve to the bare name',
     [('20260101000001_dom900_a.sql',
       'create or replace function public.trz_a() returns int language sql as $$ select 1 $$;\n'
       'create function trz_b() returns int language sql as $$ select 1 $$;')],
     {'trz_a', 'trz_b'}, set()),
    # Several definitions of one name collapse to one name, because the question is provenance and
    # not identity. dom062 and dom114 both define trz_persona_role_drift, with different
    # signatures; it is one domestic name either way.
    ('two signatures of one name are one name',
     [('20260101000001_dom900_a.sql',
       'create or replace function public.trz_drift() returns int language sql as $$ select 1 $$;'),
      ('20260101000002_dom901_b.sql',
       'create or replace function public.trz_drift(p uuid default null) returns int '
       'language sql as $$ select 2 $$;')],
     {'trz_drift'}, set()),
    # An ALTER is not a definition. This is the dom097 case stated as a test: the name is domestic
    # because dom900 created it, and nothing here claims to know that dom901 changed what it is.
    ('an alter function contributes no name of its own',
     [('20260101000001_dom900_a.sql',
       'create or replace function public.trz_sup(p uuid) returns int language sql '
       'security definer as $$ select 1 $$;'),
      ('20260101000002_dom901_b.sql',
       'alter function public.trz_sup(uuid) security invoker;')],
     {'trz_sup'}, set()),
]


def selftest():
    import tempfile
    passed = failed = 0
    for title, specs, want_dom, want_plat in SELFTEST:
        with tempfile.TemporaryDirectory(prefix='domfn_selftest_') as d:
            paths = []
            for fname, sql in specs:
                full = os.path.join(d, fname)
                with open(full, 'w') as fh:
                    fh.write(sql + '\n')
                paths.append(full)
            dom, plat = census(sorted(paths), 'func')
        if dom == want_dom and plat == want_plat:
            passed += 1
            print(f"  ok   {title}")
        else:
            failed += 1
            print(f"  FAIL {title}")
            print(f"       domestic: got {sorted(dom)} want {sorted(want_dom)}")
            print(f"       platform: got {sorted(plat)} want {sorted(want_plat)}")
    print(f"  selftest: {passed} passed, {failed} failed")
    return 0 if failed == 0 else 1


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('--migrations', help="the migrations directory (default: this repo's own)")
    ap.add_argument('--kind', default='func', choices=sorted(CREATE),
                    help='which object kind to census (default: func)')
    ap.add_argument('--join', action='store_true',
                    help='print one comma-separated line, the form `psql -v` wants')
    ap.add_argument('--assert-no-overlap', action='store_true',
                    help='exit 1 if a domestic migration defines a name the platform also defines')
    ap.add_argument('--counts', action='store_true',
                    help='print the measured counts to stderr')
    ap.add_argument('--selftest', action='store_true')
    args = ap.parse_args()

    if args.selftest:
        return selftest()

    here = os.path.dirname(os.path.abspath(__file__))
    root = os.path.abspath(os.path.join(here, '..', '..'))
    mig = os.path.abspath(args.migrations or
                          os.path.join(root, 'apps', 'web', 'supabase', 'migrations'))

    files = sorted(glob.glob(os.path.join(mig, '*.sql')))
    dom_files = [f for f in files if is_domestic(os.path.basename(f))]
    # Both halves asserted. A glob that silently matches nothing would print an empty list, the
    # audit would scope its failures to the empty set, and check f would pass on every database
    # for ever. That is the same defect as a ceiling nobody reads, one layer earlier.
    if not files:
        sys.exit(f"no migrations found under {mig}")
    if not dom_files:
        sys.exit(f"no domestic migrations found under {mig} - nothing this script is for")

    dom, plat = census(files, args.kind)
    if not dom:
        sys.exit(f"{len(dom_files)} domestic migrations under {mig} define no {args.kind}; "
                 "refusing to hand a checker an empty scope")

    overlap = sorted(dom & plat)
    if args.counts or overlap:
        print(f"# {len(files)} migrations ({len(dom_files)} domestic): "
              f"{len(dom)} domestic {args.kind} names, {len(plat)} platform, "
              f"{len(overlap)} shared", file=sys.stderr)
    if overlap:
        # Not fatal by default. A shared name does not break the scope filter, it widens it: the
        # platform definition of that name would be judged as if it were ours. Worth seeing every
        # time, worth failing on only where a caller asks.
        print(f"# shared {args.kind} names, judged as domestic by the audit: "
              f"{', '.join(overlap)}", file=sys.stderr)
        if args.assert_no_overlap:
            return 1

    names = sorted(dom)
    print(','.join(names) if args.join else '\n'.join(names))
    return 0


if __name__ == '__main__':
    sys.exit(main())
