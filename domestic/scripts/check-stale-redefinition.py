#!/usr/bin/env python3
"""Catch a migration that re-defines a view or function from a STALE copy of an older body.

THE FAILURE, observed 9 Oct 2026 on PR #15. dom042 creates public.rpt_gross_profit_report with
26 output columns. dom098 appends four period columns to it. PR #15 then re-defines the same view
from a body derived from dom042's, with two columns of its own appended and dom098's four
missing. Renumbering put #15 after dom098, so postgres sees a replacement that would remove four
existing output columns and refuses:

    ERROR:  cannot drop columns from view

Nothing textually conflicts, so a rebase is clean and GitHub reports MERGEABLE. The defect is
invisible until something applies the migrations in order.

WHY NOT SIMPLY FLAG RE-DEFINITION. It is normal here and it is not a smell. On the 78-migration
domestic set there are six re-defined names carrying seven re-definitions, every one a deliberate
extension: views trz_vendor_detail (dom065, again at dom078 and dom079) and
rpt_gross_profit_report (dom042, dom098); functions trz_notification_settings (dom065, dom066,
dom108), next_lr_number (dom032, dom096), seed_default_finance_config (dom011, dom096) and
rpt_project_shipment (dom041, dom098). A gate that went red on re-definition would be red on all
seven and would be switched off within a week.

WHAT ACTUALLY DISCRIMINATES. Three different properties, because the hazard has a loud half and a
silent half and neither one catches the other's case, and because a third defect of the same
family hides in the very grouping these two rest on.

  1 COLUMN REGRESSION (views, loud). CREATE OR REPLACE VIEW may only APPEND output columns; it
    may not drop, rename or reorder the ones already there. So within a chain of definitions,
    each one's column list must have its predecessor's list as a PREFIX. This is the check that
    catches PR #15, and it is postgres's own rule rather than a heuristic about authorship.

    The first instinct - and the shape this gate was first specified as - was to compare bodies
    and call a verbatim copy of an older body a stale copy. Measured against the real #15, that
    rule flags NOTHING: #15's body is not a copy of dom042's, it is dom042's body with two
    columns appended, so it matches no earlier definition exactly. The signal had to be the
    output column list, not the body.

  2 BODY REVERSION (views and functions, silent). A function re-defined with an older body
    APPLIES CLEANLY. Its signature is unchanged, postgres replaces it without complaint, and the
    behaviour quietly goes back to what it was. No apply, no clean room and no schema fingerprint
    can see it, which is why this half is checked by reading rather than by running. It has
    happened twice in this repository's platform history already
    (20250717000001_fix_vendor_invitation_search_path.sql re-applies
    20250108142000_vendor_team_invitation_hook.sql's body for check_and_create_vendor_relationship,
    and 20251126003852_allow_any_vendor_account_on_invoices.sql re-applies
    20251126002610's body for find_lsp_by_tax_id).

    A definition identical to the one IMMEDIATELY BEFORE it is not a reversion, it is a no-op,
    and it cannot fail to apply. Only a match with a definition further back is a reversion. That
    distinction is what keeps a chain of three identical definitions from reading as a defect.

  3 OVERLOAD AMBIGUITY (functions, silent, and invisible to both checks above). Adding a trailing
    DEFAULTED parameter with `create or replace function f(a, b, c default x)` does not re-define
    f(a, b). Postgres identifies a function by its argument types, so this creates a SECOND
    function beside the first, and every call with the old argument count then fails with
    `function f(...) is not unique`.

    Both checks above are blind to it BY CONSTRUCTION, and that is the point worth stating
    plainly: they are keyed on the signature, correctly, so the new signature starts its own
    chain with one definition in it, and a one-definition chain is exactly what they have nothing
    to say about. The apply in cleanroom-verify.sh step 2 is blind too, because both functions
    create without complaint and nothing breaks until something CALLS one. Measured on this
    repository on 12 Oct 2026: take dom112, delete its
    `drop function if exists public.emit_domain_event(uuid, text, uuid, text, jsonb, text, text,
    uuid);` line, and the gate as it stood printed "OK: no stale re-definition. 103 chains
    checked, 287 definitions" while calls with 4, 6 and 8 arguments all came back
    `is not unique` on a clone of the clean-room database.

    The discriminating property is the one that makes a call ambiguous and nothing wider: one
    signature's input types are a strict PREFIX of another's, and every extra trailing parameter
    of the longer one carries a DEFAULT. A genuine overload whose extra parameter is REQUIRED is
    not flagged, nor is one that differs in a type rather than in length, and both of those were
    measured resolving cleanly rather than assumed to. See ambiguous_overloads() for the three
    times this has already happened here, all in platform history and all found in production.

WHAT IDENTIFIES THE OBJECT, which is what decides who is in whose chain. A view's identity is
its name. A FUNCTION's identity is its name AND its input argument types, which is postgres's own
rule and not a refinement of it: f(uuid) and f(text) are two different functions, each replaced
only by a later definition of its own signature. Group by name alone and every alternation
between two overloads reads as a replacement, so this shape reports a body reversion for a
migration that is correct:

    create or replace function f(uuid)   -- body A
    create or replace function f(text)   -- body B, a DIFFERENT function
    create or replace function f(uuid)   -- body A again, legitimately idempotent

The third matches the first two steps back, and the benign no-op exclusion does not save it
because its immediate predecessor is the f(text) definition. Measured over the 579-migration set
on 9 Oct 2026: 756 function definitions carry 491 distinct names, 6 of them true overloads, and
none of those 6 is domestic. So this was a latent false positive rather than a live defect, found
by review and not by a failure, and the cost of leaving it was that the first overloaded domestic
function would have turned the clean room spuriously red with a fix instruction pointing at a
staleness that does not exist.

Parameter names, DEFAULT clauses, OUT parameters and type modifiers are normalised away, because
none of them is part of the identity. That is load-bearing in the other direction: domestic
next_lr_number is re-defined by dom096 with the same four argument types and a different default
for p_format, as are seed_default_finance_config, rpt_project_shipment and
trz_notification_settings, and keying on the parameter text would split all four real chains into
singletons that nothing can check. Both directions are pinned by selftest cases.

A DROP CUTS THE CHAIN. `drop view x` between two definitions means the second does not replace
the first: the object is gone and the create makes it fresh, so nothing the first did constrains
the second. Not hypothetical - dom078 drops public.trz_vendor_detail at its line 81 in order to
change a column's enum type at all, then re-creates it with a body byte-identical to dom065's.
Without the cut, that legitimate pair reads as a body reversion.

A drop of a function says which overload it cuts when it carries an argument list, and 133 of the
137 drop-function statements in the set do. One that carries none cuts EVERY chain for the name:
that is postgres's own reading, since `DROP FUNCTION f` without arguments is legal only when f is
the one function of that name, and it is also the conservative direction. Over-cutting can only
cost a finding, where under-cutting would invent one, and an invented finding is how a gate gets
switched off.

SCOPE IS THE WHOLE MIGRATION SET, FAILURE IS DOMESTIC ONLY. The scan reads all migrations in
filename order, because the product has one migration history and a domestic file could re-define
a platform object (none does today: 0 of 19 domestic view names and 0 of 125 domestic function
names collide with the platform's, and that number is printed so the day it stops being 0 is
visible). Only a finding whose offending definition is a DOMESTIC migration fails the run.
Malvin's history is immutable and already applied; going red on it would be noise nobody can act
on, so those are reported as context instead.

WHAT THIS DOES NOT CATCH. The column check compares names and order, not types: a replacement
that keeps a column's name and position but changes its expression to a different type is a real
`cannot change type of view column` and this will pass it. The body check needs an exact match of
a normalised body, so a stale copy that was lightly edited after copying is invisible to it. Both
of those still fail at apply time in cleanroom-verify.sh step 2, which stays the backstop; this
gate exists to move the common case earlier, to authoring and renumbering time, before a PR is
opened.

The overload check is narrower than postgres's own resolution in two known ways, both deliberate.
It does not model IMPLICIT CASTS, so f(bigint) beside f(integer) could be ambiguous for a call
postgres has to widen, and it says nothing about VARIADIC, which varies its own argument count.
Both would need postgres's type lattice and its preferred-type rules rather than a prefix test, and
a gate that guessed at those would invent findings on the genuine overloads this set already has.

Measured 12 Oct 2026 rather than waved at. VARIADIC: 0 of the 756 function definitions use it. The
cast gap has exactly one candidate, process_rate_card_approval, which was live as BOTH
(uuid, character varying, text) and (uuid, text, text) for one migration before the varchar form
was dropped, so only the text form reaches the end of the set and the clean-room database carries
one signature for that name. Even during that window it was not ambiguous: postgres resolves an
unknown string literal to text as the preferred type in its category, and an explicit cast picks
either form deliberately, both checked on PostgreSQL 15.17. Five function names in the set have
ever carried two live signatures at once, and that COUNT is printed on every run, so the day a
sixth appears it is visible even though this gate would not judge it.

    python3 scripts/check-stale-redefinition.py            # the repo's own migrations
    python3 scripts/check-stale-redefinition.py --migrations DIR

Exit 0 green, 1 red.
"""
import argparse
import glob
import os
import re
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__))))
from lib.migration_scan import (                                    # noqa: E402
    CREATE, REPLACEABLE, UNREADABLE, body_at, chains, definitions, function_events,
    normalised_body, stripped, view_columns,
)

DOM_GLOB = '*_dom[0-9][0-9][0-9]_*.sql'
DOM_RE = re.compile(r'_dom[0-9]{3}_')


def is_domestic(basename):
    return bool(DOM_RE.search(basename))


def label(kind, name, sig):
    """How a chain's object is named in a finding.

    A function carries its argument types, because a report that says only `public.f` is ambiguous
    on exactly the names where this gate's grouping matters: create_lsp_account alone is defined
    eleven times across three signatures, and the reader has to know which one is meant."""
    return f"{name}({', '.join(sig)})" if kind == 'func' else name


def call_ambiguous(short_sig, long_sig, long_defaults):
    """Whether a call written for `short_sig` would ALSO match `long_sig`.

    The shape, and the only shape, that makes two signatures of one name unusable together: the
    shorter one's types are a strict PREFIX of the longer one's, and every extra trailing
    parameter of the longer one carries a DEFAULT. A call with the shorter one's argument count
    then matches both exactly, postgres cannot choose, and it refuses the call.

    Measured on PostgreSQL 15.17 on 12 Oct 2026, with f(int, int default 0) and
    f(int, int default 0, int default 0) both live: `f(1,2)` and `f(1)` BOTH fail with
    `function f(integer, integer) is not unique`, and it makes no difference which of the two was
    created first. The two near shapes resolve cleanly and are deliberately NOT flagged:

      * a genuine overload whose extra trailing parameter is REQUIRED. f(int,int) beside
        f(int,int,int) answers 2-argument and 3-argument calls respectively, with no overlap.
      * an overload that differs in a type rather than in length. f(int,int) beside
        f(int,text,int default 0) is not a prefix, and each call shape picks one.

    Both were measured in the same session, both resolved, and both are pinned by a GREEN
    selftest case."""
    if len(long_sig) <= len(short_sig):
        return False
    if long_sig[:len(short_sig)] != short_sig:
        return False
    return all(long_defaults[len(short_sig):])


def ambiguous_overloads(files):
    """Function names left with two signatures that cannot both be called.

    WHY THIS IS A SEPARATE CHECK AND NOT PART OF THE CHAINS ABOVE. A chain is keyed on name AND
    argument types, because that is what postgres replaces in place. Adding a trailing parameter
    therefore starts a BRAND NEW chain with one definition in it, and a one-definition chain is
    exactly what the staleness checks have nothing to say about. Both checks are right about their
    own question and neither can see this one.

    Measured 12 Oct 2026, which is what makes that concrete rather than argued. dom112 adds a
    ninth, defaulted p_version to public.emit_domain_event. Delete its
    `drop function if exists public.emit_domain_event(uuid, text, uuid, text, jsonb, text, text,
    uuid);` line and the gate as it stood printed "OK: no stale re-definition. 103 chains
    checked" while every one of the 8-argument calls the application already makes would fail. On
    a clone of the clean-room database, calls with 4, 6 and 8 arguments all came back
    `is not unique`. Only an ad hoc assertion in dom112's own pgTAP suite held that function to a
    single overload, which is one function's worth of cover for a repository-wide hazard.

    IT HAS HAPPENED THREE TIMES ALREADY, all in platform history, all found in production and
    closed by a later migration rather than before the merge:

      create_team_account   (text) beside (text, text)   open 20250708120001 .. 20260108114816
      get_matching_charge_template  7 args beside 8      open 20251128213412 .. 20251128214355
      create_lsp_account    (text) beside (text, text)   open 20260219005945 .. 20260315120000

    One of those closing migrations is named fix_create_lsp_account_overload and does nothing but
    drop the two signatures and re-create one. Another landed the day after the window opened.
    That is the cost this check is meant to remove.

    WHAT FAILS AND WHAT ONLY REPORTS. A pair still live at the END of the set is the hazard: it is
    what the shipped schema has, and every call with the shorter argument count fails against it.
    A pair that a later migration CLOSED is reported with its window and does not fail, for the
    same reason a platform body reversion does not: the schema the set produces is correct, and a
    gate that goes red on history nobody can change is a gate that gets switched off. The three
    above are all of that second kind, which is why this check is green on the set today.

    Returns (live pairs, closed windows, (names ever carrying two live signatures, cut-all drops)).
    """
    live = {}                       # name -> {signature: (apply order, create event)}
    opened, closed = {}, []         # (name, short, long) -> opener;  and the ones later cut
    multi_ever, cut_all = set(), 0

    for order, ev in enumerate(function_events(files)):
        sigs = live.setdefault(ev['name'], {})

        if ev['what'] == 'drop':
            # A drop that names a signature cuts that one. One that names none cuts every
            # signature of the name, which is postgres's own reading of `DROP FUNCTION f`. So does
            # one whose argument list could not be read, by the same rule this module applies
            # everywhere: over-cutting can only cost a finding, under-cutting would invent one.
            if ev['spelled'] and ev['sig'] is not None:
                doomed = [ev['sig']]
            else:
                doomed = list(sigs)
                cut_all += 1
            for sig in doomed:
                sigs.pop(sig, None)
            for key in [k for k in opened if k[0] == ev['name']
                        and (k[1] in doomed or k[2] in doomed)]:
                win = opened.pop(key)
                win['closed'] = ev['basename']
                closed.append(win)
            continue

        if ev['sig'] is None:
            continue                # unreadable; main() reports these on their own account

        for other, (other_order, other_ev) in sigs.items():
            if other == ev['sig']:
                continue            # an idempotent re-definition of a live signature
            if call_ambiguous(other, ev['sig'], ev['defaults']):
                short, longer = other, ev['sig']
            elif call_ambiguous(ev['sig'], other, other_ev['defaults']):
                short, longer = ev['sig'], other
            else:
                continue
            opened.setdefault((ev['name'], short, longer), {
                'name': ev['name'], 'short': short, 'long': longer,
                'earlier': other_ev['basename'], 'later': ev['basename'],
                'opened': ev['basename'],
            })

        sigs[ev['sig']] = (order, ev)
        if len(sigs) > 1:
            multi_ever.add(ev['name'])

    # Read the live pairs off the FINAL state rather than off `opened`, so that the definition a
    # finding names is the one a reader would have to edit: the later of the two most recent
    # creates, not whichever create first happened to open the window.
    pairs = []
    for name, sigs in sorted(live.items()):
        for a, (a_order, a_ev) in sorted(sigs.items()):
            for b, (b_order, b_ev) in sorted(sigs.items()):
                if a >= b:
                    continue        # each unordered pair once
                if call_ambiguous(a, b, b_ev['defaults']):
                    short, longer = a, b
                elif call_ambiguous(b, a, a_ev['defaults']):
                    short, longer = b, a
                else:
                    continue
                first, second = sorted([(a_order, a_ev), (b_order, b_ev)])
                pairs.append({
                    'kind': 'func', 'name': label('func', name, short),
                    'earlier': first[1]['basename'], 'later': second[1]['basename'],
                    'why': 'ambiguous overload',
                    'detail': (f"({', '.join(longer)}) stands beside ({', '.join(short)}); "
                               f"the {len(longer) - len(short)} extra trailing parameter"
                               f"{'s' if len(longer) - len(short) > 1 else ''} "
                               f"{'all carry' if len(longer) - len(short) > 1 else 'carries'} a "
                               f"DEFAULT, so a call with {len(short)} argument"
                               f"{'s' if len(short) != 1 else ''} matches both"),
                })
    return pairs, closed, (len(multi_ever), cut_all)


def analyse(files):
    """Every finding across `files`, which the caller passes in apply order.

    Split out from main() so --selftest can drive it on synthetic migration sets without
    re-executing the process. That is not tidiness: it is what makes the RED path of this gate
    run on every clean-room invocation rather than on the day somebody remembers to test it. A
    detector whose failure branch is never exercised is a detector that has stopped detecting,
    and this repository has already paid for that lesson twice over."""
    events = definitions(files, REPLACEABLE)
    failures, context, blind, unreadable = [], [], [], []
    chain_count = def_count = resolved = 0

    for (kind, name, sig), evs in sorted(events.items()):
        # A definition whose argument list could not be read is alone in its key by construction,
        # so it forms no chain and nothing below would ever mention it. Named here instead: the
        # grouping this gate rests on could not be established for it, which is the same class of
        # blind spot as a view whose output columns cannot be read.
        if sig and sig[0] == UNREADABLE:
            for e in evs:
                if e['what'] == 'create':
                    unreadable.append(
                        (kind, name, e['basename'], e['why'], is_domestic(e['basename'])))
            continue
        for chain in chains(evs):
            chain_count += 1
            def_count += len(chain)
            touches_domestic = any(is_domestic(e['basename']) for e in chain)

            if kind == 'view':
                cols = []
                for e in chain:
                    got, why = view_columns(e['body'])
                    if got is None:
                        # Named, never guessed past. A gate that cannot read a definition and
                        # says nothing is a gate that has gone blind on exactly the chain where
                        # the hazard lives.
                        blind.append((kind, name, e['basename'], why, touches_domestic))
                    else:
                        resolved += 1
                    cols.append(got)
                # Consecutive PAIRS, not "the last definition against the rest". A stale copy
                # does not have to be last: renumber two PRs that touch the same view and the
                # stale one can sit in the middle, where it still breaks the apply at its own
                # file. Checking each replacement against the one it actually replaces finds it
                # wherever it lands.
                for i in range(1, len(chain)):
                    before, after = cols[i - 1], cols[i]
                    if before is None or after is None:
                        continue
                    if after[:len(before)] != before:
                        lost = [c for c in before if c not in after]
                        failures_or_context = (
                            failures if is_domestic(chain[i]['basename']) else context)
                        failures_or_context.append({
                            'kind': kind, 'name': label(kind, name, sig),
                            'earlier': chain[i - 1]['basename'],
                            'later': chain[i]['basename'],
                            'why': 'column regression',
                            'detail': (f"{len(before)} columns -> {len(after)}; "
                                       + (f"no longer present: {', '.join(lost)}" if lost
                                          else "existing columns reordered or renamed")),
                        })

            bodies = [normalised_body(e['body']) for e in chain]
            for i in range(2, len(chain)):
                if bodies[i] == bodies[i - 1]:
                    continue                    # a no-op re-definition, not a reversion
                for j in range(0, i - 1):
                    if bodies[i] == bodies[j]:
                        target = failures if is_domestic(chain[i]['basename']) else context
                        target.append({
                            'kind': kind, 'name': label(kind, name, sig),
                            'earlier': chain[j]['basename'],
                            'later': chain[i]['basename'],
                            'why': 'body reversion',
                            'detail': (f"body is byte-identical to {chain[j]['basename']}, "
                                       f"skipping {chain[i - 1]['basename']}"),
                        })
                        break

    # The overload check is NOT folded into the loop above, because it does not ask about a chain
    # at all: it asks which signatures of a name are live at once, which is a question about the
    # whole set in apply order. Its findings are routed exactly like the chain findings, so a
    # domestic offender fails the run and a platform one is context.
    pairs, windows, (multi_ever, cut_all) = ambiguous_overloads(files)
    for f in pairs:
        (failures if is_domestic(f['later']) else context).append(f)

    return (failures, context, blind, unreadable,
            (chain_count, def_count, resolved, multi_ever, len(pairs), windows, cut_all))


SELFTEST = [
    # (name, expect_fail, [(filename, sql), ...])
    # Every scenario is the shape of a real decision this gate had to make, so a change that
    # breaks one of them is a change that reintroduces a measured defect.
    ('the PR #15 shape: a replacement that drops columns an earlier migration appended', True, [
        ('20260101000001_dom900_base.sql',
         'create or replace view public.v as select f.a, f.b from t f;'),
        ('20260101000002_dom901_extend.sql',
         'create or replace view public.v as select f.a, f.b, f.c, f.d from t f;'),
        ('20260101000003_dom902_stale.sql',
         'create or replace view public.v as select f.a, f.b, f.e from t f;'),
    ]),
    ('a stale copy that is NOT the last definition in the chain', True, [
        ('20260101000001_dom900_base.sql',
         'create or replace view public.v as select f.a, f.b from t f;'),
        ('20260101000002_dom901_extend.sql',
         'create or replace view public.v as select f.a, f.b, f.c, f.d from t f;'),
        ('20260101000003_dom902_stale.sql',
         'create or replace view public.v as select f.a, f.b, f.e from t f;'),
        ('20260101000004_dom903_later.sql',
         'create or replace view public.v as select f.a, f.b, f.e, f.g from t f;'),
    ]),
    ('a function body reverted to a definition two steps back (applies cleanly, silent)', True, [
        ('20260101000001_dom900_v1.sql',
         'create or replace function public.f(p uuid) returns int language sql as $$ select 1 $$;'),
        ('20260101000002_dom901_v2.sql',
         'create or replace function public.f(p uuid) returns int language sql as $$ select 2 $$;'),
        ('20260101000003_dom902_back.sql',
         'create or replace function public.f(p uuid) returns int language sql as $$ select 1 $$;'),
    ]),
    ('a view re-defined but unreadable, so the column check cannot run', True, [
        ('20260101000001_dom900_base.sql',
         'create or replace view public.v as select f.a, f.b from t f;'),
        ('20260101000002_dom901_star.sql',
         'create or replace view public.v as select f.* from t f;'),
    ]),
    ('an append-only extension, which is the normal and legitimate case', False, [
        ('20260101000001_dom900_base.sql',
         'create or replace view public.v as select f.a, f.b from t f;'),
        ('20260101000002_dom901_extend.sql',
         'create or replace view public.v as select f.a, f.b, f.c from t f;'),
    ]),
    ('three identical definitions, a no-op rather than a reversion', False, [
        ('20260101000001_dom900_a.sql',
         'create or replace view public.v as select f.a from t f;'),
        ('20260101000002_dom901_b.sql',
         'create or replace view public.v as select f.a from t f;'),
        ('20260101000003_dom902_c.sql',
         'create or replace view public.v as select f.a from t f;'),
    ]),
    ('a DROP before a narrower re-creation, which postgres allows (the dom078 shape)', False, [
        ('20260101000001_dom900_base.sql',
         'create or replace view public.v as select f.a, f.b, f.c from t f;'),
        ('20260101000002_dom901_recreate.sql',
         'drop view if exists public.v;\n'
         'create or replace view public.v as select f.a from t f;'),
    ]),
    ('a comment that quotes a narrower definition is prose, not SQL', False, [
        ('20260101000001_dom900_base.sql',
         'create or replace view public.v as select f.a, f.b from t f;'),
        ('20260101000002_dom901_extend.sql',
         '-- create or replace view public.v as select f.a from t f;\n'
         '/* create or replace view public.v as select f.a from t f; */\n'
         'create or replace view public.v as select f.a, f.b, f.c from t f;'),
    ]),
    ('an alias list on the view names the columns outright', True, [
        ('20260101000001_dom900_base.sql',
         'create or replace view public.v (one, two) as select f.a, f.b from t f;'),
        ('20260101000002_dom901_stale.sql',
         'create or replace view public.v (one, three) as select f.a, f.b from t f;'),
    ]),
    ('a platform-only reversion is reported but does not fail the run', False, [
        ('20260101000001_plat_v1.sql',
         'create or replace function public.g() returns int language sql as $$ select 1 $$;'),
        ('20260101000002_plat_v2.sql',
         'create or replace function public.g() returns int language sql as $$ select 2 $$;'),
        ('20260101000003_plat_back.sql',
         'create or replace function public.g() returns int language sql as $$ select 1 $$;'),
        ('20260101000004_dom900_anchor.sql',
         'create table if not exists public.anchor (id int);'),
    ]),
    # Postgres identifies a function by name AND input argument types, so the three definitions
    # below are TWO functions, and the third is an idempotent repeat of the first rather than a
    # reversion of the second. Keyed on the name alone this chain reads as a body reversion two
    # steps back, and the fix instruction would send the author hunting a staleness that does not
    # exist. Measured on 9 Oct: 6 function names in the 579-migration set are true overloads and
    # none is domestic yet, so this case is the guard that was missing rather than a live defect.
    # Both overloads use the SAME parameter name, so the case also pins that the grouping keys on
    # the argument TYPE and not on the parameter name.
    ('two overloads of one name, where a repeat of the first is idempotent and not stale', False, [
        ('20260101000001_dom900_by_id.sql',
         'create or replace function public.f(p uuid) returns int language sql as $$ select 1 $$;'),
        ('20260101000002_dom901_by_code.sql',
         'create or replace function public.f(p text) returns int language sql as $$ select 2 $$;'),
        ('20260101000003_dom902_by_id_again.sql',
         'create or replace function public.f(p uuid) returns int language sql as $$ select 1 $$;'),
    ]),
    # The other direction, so that keying by signature cannot be mistaken for switching the body
    # check off: a REAL reversion inside one signature, with the other overload interleaved so
    # that the reverted definition's immediate predecessor is the other function. The benign
    # no-op exclusion must not swallow this.
    ('a real reversion inside one signature, with the other overload interleaved', True, [
        ('20260101000001_dom900_id_v1.sql',
         'create or replace function public.f(p uuid) returns int language sql as $$ select 1 $$;'),
        ('20260101000002_dom901_code_v1.sql',
         'create or replace function public.f(p text) returns int language sql as $$ select 9 $$;'),
        ('20260101000003_dom902_id_v2.sql',
         'create or replace function public.f(p uuid) returns int language sql as $$ select 2 $$;'),
        ('20260101000004_dom903_code_v2.sql',
         'create or replace function public.f(p text) returns int language sql as $$ select 8 $$;'),
        ('20260101000005_dom904_id_back.sql',
         'create or replace function public.f(p uuid) returns int language sql as $$ select 1 $$;'),
    ]),
    # A DEFAULT is not part of a function's identity, and stripping it is what keeps a real chain
    # whole: domestic next_lr_number is re-defined by dom096 with the same four argument types and
    # a different default for p_format, and seed_default_finance_config, rpt_project_shipment and
    # trz_notification_settings are the same shape. Key on the parameter text instead of the types
    # and all four chains split into singletons, which cannot be checked at all. This case is RED
    # today and goes GREEN the moment defaults stop being stripped, so it fails loudly instead.
    ('a changed parameter DEFAULT is still one function, so its chain stays whole', True, [
        ('20260101000001_dom900_fmt_a.sql',
         "create or replace function public.f(p uuid, fmt text default 'a') "
         'returns int language sql as $$ select 1 $$;'),
        ('20260101000002_dom901_fmt_b.sql',
         "create or replace function public.f(p uuid, fmt text default 'b') "
         'returns int language sql as $$ select 2 $$;'),
        ('20260101000003_dom902_fmt_a_back.sql',
         "create or replace function public.f(p uuid, fmt text default 'a') "
         'returns int language sql as $$ select 1 $$;'),
    ]),
    # THE OVERLOAD-AMBIGUITY CASES. The six below pin the check that keys chains on the signature
    # could not make: adding a trailing parameter starts a NEW chain, so the staleness checks see
    # two one-definition chains and have nothing to say, while postgres sees two overloads and
    # refuses every call with the old argument count. The first of these is dom112 with its drop
    # deleted, which is the shape measured on a clone of the clean-room database on 12 Oct 2026.
    ('a trailing DEFAULTED parameter added with no drop, so both signatures stay live', True, [
        ('20260101000001_dom900_eight.sql',
         "create or replace function public.f(p uuid, fmt text default 'a') "
         'returns int language sql as $$ select 1 $$;'),
        ('20260101000002_dom901_nine.sql',
         "create or replace function public.f(p uuid, fmt text default 'a', ver integer default 1) "
         'returns int language sql as $$ select 2 $$;'),
    ]),
    # The SAME change done correctly, and the shape dom112 actually ships: the old signature is
    # dropped first, in the same file, so the create has nothing to stand beside. The drop and the
    # create are one file apart in dom112 by LINE and not by migration, which is why the scan
    # orders events by position within a file and not by filename alone. Get that ordering wrong
    # and this case goes red, which would condemn the one migration that handles this correctly.
    ('the same addition with the old signature dropped first, which is the dom112 shape', False, [
        ('20260101000001_dom900_eight.sql',
         "create or replace function public.f(p uuid, fmt text default 'a') "
         'returns int language sql as $$ select 1 $$;'),
        ('20260101000002_dom901_nine.sql',
         'drop function if exists public.f(uuid, text);\n'
         "create or replace function public.f(p uuid, fmt text default 'a', ver integer default 1) "
         'returns int language sql as $$ select 2 $$;'),
    ]),
    # A genuine overload, which this check must leave alone. The extra trailing parameter is
    # REQUIRED, so a two-argument call matches only the short one and a three-argument call only
    # the long one. Measured on PostgreSQL 15.17: both calls resolve, neither is ambiguous.
    ('a genuine overload whose extra trailing parameter is required, not defaulted', False, [
        ('20260101000001_dom900_two.sql',
         'create or replace function public.f(p uuid, fmt text) '
         'returns int language sql as $$ select 1 $$;'),
        ('20260101000002_dom901_three.sql',
         'create or replace function public.f(p uuid, fmt text, ver integer) '
         'returns int language sql as $$ select 2 $$;'),
    ]),
    # The other way a longer signature is harmless: it is not a PREFIX of the shorter one. Here
    # the second parameter's type differs, so each call shape picks exactly one function however
    # many defaults the tail carries. Without the prefix test this case goes red purely on length.
    ('a longer overload that differs in a type, so it is not a prefix of the shorter', False, [
        ('20260101000001_dom900_text.sql',
         'create or replace function public.f(p uuid, fmt text) '
         'returns int language sql as $$ select 1 $$;'),
        ('20260101000002_dom901_int.sql',
         'create or replace function public.f(p uuid, fmt integer, ver integer default 1) '
         'returns int language sql as $$ select 2 $$;'),
    ]),
    # Order does not matter, which is worth pinning because the obvious reading of the hazard is
    # "a migration ADDED a parameter". Creating the SHORTER signature second is equally fatal, and
    # measured so: with the three-argument form already live, `f(1,2)` answered cleanly until the
    # two-argument form was created, and `is not unique` immediately afterwards.
    ('the shorter signature created second, which is ambiguous in the same way', True, [
        ('20260101000001_dom900_long.sql',
         "create or replace function public.f(p uuid, fmt text default 'a', ver integer default 1) "
         'returns int language sql as $$ select 1 $$;'),
        ('20260101000002_dom901_short.sql',
         "create or replace function public.f(p uuid, fmt text default 'a') "
         'returns int language sql as $$ select 2 $$;'),
    ]),
    # A window that a LATER migration closes is not a failure, which is what keeps the three real
    # ones in platform history out of the failure list: create_team_account, create_lsp_account and
    # get_matching_charge_template each stood ambiguous for a while and each was resolved by a
    # later drop. The schema the set produces is correct, and going red on history nobody can
    # change is how a gate gets switched off. Reported with its window instead.
    ('an ambiguous window that a later migration closes, reported but not failed', False, [
        ('20260101000001_dom900_short.sql',
         "create or replace function public.f(p uuid, fmt text default 'a') "
         'returns int language sql as $$ select 1 $$;'),
        ('20260101000002_dom901_long.sql',
         "create or replace function public.f(p uuid, fmt text default 'a', ver integer default 1) "
         'returns int language sql as $$ select 2 $$;'),
        ('20260101000003_dom902_resolve.sql',
         'drop function if exists public.f(uuid, text);'),
    ]),
]


def selftest():
    """Run every scenario in SELFTEST and assert the verdict, RED ones included."""
    import tempfile
    passed = failed = 0
    for title, expect_fail, specs in SELFTEST:
        with tempfile.TemporaryDirectory(prefix='stale_redef_selftest_') as d:
            paths = []
            for fname, sql in specs:
                full = os.path.join(d, fname)
                with open(full, 'w') as fh:
                    fh.write(sql + '\n')
                paths.append(full)
            failures, context, blind, unreadable, _ = analyse(sorted(paths))
            red = (bool(failures) or any(b[4] for b in blind)
                   or any(u[4] for u in unreadable))
            if red == expect_fail:
                passed += 1
                print(f"  ok   expected {'RED ' if expect_fail else 'GREEN'}  {title}")
            else:
                failed += 1
                print(f"  FAIL expected {'RED ' if expect_fail else 'GREEN'}  {title}")
                print(f"       got failures={len(failures)} blind_in_chain="
                      f"{sum(1 for b in blind if b[4])} unreadable_sig="
                      f"{sum(1 for u in unreadable if u[4])} context={len(context)}")
    print(f"  selftest: {passed} passed, {failed} failed")
    return 0 if failed == 0 else 1


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('--migrations',
                    help="the migrations directory to read (default: this repo's own)")
    ap.add_argument('--selftest', action='store_true',
                    help='exercise the detector against synthetic RED and GREEN cases and exit')
    args = ap.parse_args()

    if args.selftest:
        return selftest()

    here = os.path.dirname(os.path.abspath(__file__))
    root = os.path.abspath(os.path.join(here, '..', '..'))
    mig = args.migrations or os.path.join(root, 'apps', 'web', 'supabase', 'migrations')
    mig = os.path.abspath(mig)

    files = sorted(glob.glob(os.path.join(mig, '*.sql')))
    dom_files = sorted(glob.glob(os.path.join(mig, DOM_GLOB)))
    # Both halves asserted, for the same reason the clean room asserts them: a glob that silently
    # matches nothing makes every check below pass by default, which is the one outcome a gate
    # must never produce.
    if not files:
        sys.exit(f"no migrations found under {mig}")
    if not dom_files:
        sys.exit(f"no domestic migrations found under {mig} - nothing this gate is for")

    # Printed so the scan's reach is a measured number rather than a claim in the docstring.
    dom_names = {kind: set() for kind in REPLACEABLE}
    plat_names = {kind: set() for kind in REPLACEABLE}
    for f in files:
        bucket = dom_names if is_domestic(os.path.basename(f)) else plat_names
        text = stripped(f)
        for kind in REPLACEABLE:
            for m in re.finditer(CREATE[kind], text, re.I):
                bucket[kind].add(m.group(1).lower())
    overlap = {kind: sorted(dom_names[kind] & plat_names[kind]) for kind in REPLACEABLE}

    (failures, context, blind, unreadable,
     (chain_count, def_count, resolved, multi_ever, pair_count, windows, cut_all)) = analyse(files)

    print(f"scanned {len(files)} migrations ({len(dom_files)} domestic) in filename order")
    print(f"  {sum(len(v) for v in dom_names.values())} domestic names "
          f"({len(dom_names['view'])} views, {len(dom_names['func'])} functions); "
          f"{sum(len(v) for v in overlap.values())} also defined by a platform migration")
    for kind, names in overlap.items():
        if names:
            print(f"    shared {kind} names, chains span both histories: {', '.join(names)}")
    print(f"  {chain_count} multi-definition chains, {def_count} definitions in them, "
          f"{resolved} view column lists resolved")
    # Printed whatever the verdict, because the reach of this check is the number that says
    # whether it could have seen anything at all. A 0 here would mean no name ever carried two
    # live signatures, and a green verdict would be green by default rather than by measurement.
    print(f"  {multi_ever} function names ever carried two live signatures at once, "
          f"{pair_count} of them left ambiguous by a defaulted trailing parameter"
          + (f" ({cut_all} drops cut every signature of their name)" if cut_all else ""))
    for w in windows:
        print(f"  closed window, not actionable here: {w['name']}"
              f"({', '.join(w['short'])}) stood beside ({', '.join(w['long'])}) "
              f"from {w['opened']} until {w['closed']} dropped one of them")

    unreadable_dom = [u for u in unreadable if u[4]]
    if unreadable:
        print(f"  {len(unreadable)} function definitions whose argument list could not be read "
              f"({len(unreadable_dom)} in a domestic migration)")
        for kind, name, base, why, _ in unreadable:
            print(f"    ? {name} in {base}: {why}")

    blind_in_chain = [b for b in blind if b[4]]
    if blind:
        print(f"  {len(blind)} view definitions whose output columns could not be read "
              f"({len(blind_in_chain)} in a chain touching a domestic migration)")
        for kind, name, base, why, _ in blind:
            print(f"    ? {name} in {base}: {why}")

    for f in context:
        print(f"  platform history, not actionable here: {f['why']} in {f['kind']} {f['name']} "
              f"({f['earlier']} -> {f['later']})")

    if not failures and not blind_in_chain and not unreadable_dom:
        print(f"  OK: no stale re-definition. {chain_count} chains checked, "
              f"{def_count} definitions, 0 column regressions, 0 body reversions in domestic files, "
              f"0 ambiguous overloads")
        return 0

    print()
    for f in failures:
        print(f"FAIL {f['why']}: {f['kind']} public.{f['name']}")
        print(f"     {f['earlier']}  defines it")
        if f['why'] == 'ambiguous overload':
            # Different prose, because this is a different defect. The later migration did not
            # re-define anything and nothing here is stale: it added a SECOND function beside the
            # first, and the two cannot both be called.
            print(f"     {f['later']}  adds a second signature beside it, without dropping it")
            print(f"     {f['detail']}")
            print("     postgres will refuse every such call with: function ... is not unique")
            print(f"     fix: drop the shorter signature in {f['later']}, BEFORE the create, with"
                  " its argument types spelled out")
            print("     ( `create or replace` cannot replace a signature it does not match, so"
                  " without the drop the old one simply stays )")
            continue
        print(f"     {f['later']}  re-defines it from an older body")
        print(f"     {f['detail']}")
        if f['why'] == 'column regression':
            print("     postgres will refuse this with: cannot drop columns from view")
        else:
            print("     this APPLIES CLEANLY and silently reverts the behaviour; no apply can see it")
        print(f"     fix: rebuild {f['later']}'s definition on top of {f['earlier']}'s successor,"
              " or drop the object first if the change is genuinely not an extension")
    for kind, name, base, why, _ in blind_in_chain:
        print(f"FAIL unreadable: {kind} public.{name} in {base} is re-defined, and its output "
              f"columns cannot be read ({why})")
        print("     the column-regression check cannot run on this chain, which is where it matters")
        print("     fix: give every select item an explicit alias, or drop the view before re-creating it")
    for kind, name, base, why, _ in unreadable_dom:
        print(f"FAIL unreadable: the argument list of function public.{name} in {base} could not "
              f"be read ({why})")
        print("     a function's identity is its name AND its argument types, so without them this")
        print("     definition cannot be grouped with the others of that name, and neither the")
        print("     column nor the body check can run over its history")
        print("     fix: spell each parameter as `name type`, with the type written out plainly")
    return 1


if __name__ == '__main__':
    sys.exit(main())
