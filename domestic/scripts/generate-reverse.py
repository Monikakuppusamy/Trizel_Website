#!/usr/bin/env python3
"""
Generate the down path for the domestic migrations.

Why generated and not hand-written: a hand-written DOWN drifts the moment someone adds a
migration, and it drifts SILENTLY - the reverse still runs, it just stops undoing everything.
This reads the migrations themselves, so a new table appears in the down path automatically.

The generator is not trusted either, and it has been wrong in five ways so far, four of them
found only by running the rehearsal:

  1. It classified `notification_channel` as ours because a domestic migration names it in a
     CREATE TYPE. The PLATFORM creates that type (20221215192558_schema.sql) and a platform
     table has a column of it. Dropping it CASCADE took the column and its data. Every object
     name is now checked against the platform's own migrations and excluded if it is theirs.

  2. It deleted role_permissions by a hardcoded list of five role names. dom061 actually
     inserts 129 rows across ELEVEN roles - five new ones, five of Malvin's existing LSP roles,
     and `owner`, the platform's own top role. Deleting by role would have stripped 15 grants
     the platform put there. The delete is now by the exact (role, permission) pairs the
     migration inserts, parsed from the statement.

  3. It found location codes with a loose regex over the whole file rather than parsing the
     INSERT it meant to reverse.

  4. It read object names out of SQL COMMENTS. dom098 line 219 opens a comment with
     `-- CREATE OR REPLACE VIEW may only APPEND columns`, and the view regex captured `may`, so
     every regeneration emitted `drop view if exists public.may cascade`. Harmless only because
     nothing is named `may`. The same blindness in the PLATFORM scan is the dangerous half: a
     name captured out of their prose is classified as theirs and quietly dropped from OUR down
     path, which is a migration that silently stops reversing. The platform set contains eight
     such captures today, across six names (`for`, `to`, `in`, `if`, `without`, `resets`), and
     none of them collides with a real domestic object yet. `resets` is the one to look at: it
     is not a keyword, so it is the shape of the name that eventually will collide. Every scan
     here now runs on comment-stripped text. Found by reading rather than by the rehearsal,
     because the rehearsal cannot see this one: dropping a view that does not exist is a no-op,
     so the fingerprints match either way.

  5. Each PER-FILE reverse declared its irreversible enum labels by asking the COMBINED
     question: is this type one no domestic migration owns. A label added to a type a DIFFERENT
     domestic migration created is irreversible for this file all the same, because this file's
     reverse does not drop that type. Three files were therefore claiming a complete reverse they
     do not have (dom011, dom033 and dom060, all adding labels to public.field_persona, which
     dom010 owns). Exposed by the rehearsal, as 1 and 2 were.

  6. It tracked neither ROW LEVEL SECURITY nor GRANTS, on any table. dom106 enables RLS on two
     PLATFORM-owned tables and grants on both, and all of it survived the reverse: 13 of the
     rehearsal's 13 unexplained differences. The two halves have OPPOSITE right answers, which
     is why this took a measurement rather than a rule:

       · GRANTS are revoked, below. A privilege on one of OUR tables goes with the table; one on
         THEIRS outlives it. Revoking is also the safe direction, because over-revoking denies
         and under-revoking exposes.
       · RLS is DECLARED and deliberately NOT turned back off. Where the platform's own migration
         completed it enabled RLS itself, so OFF was never the baseline; GRANT-BRIDGE.sql then
         granted authenticated full CRUD precisely BECAUSE RLS was on. Measured on a scratch
         database 9 Oct 2026: with RLS on, a signed-in session read 0 rows; disabling it, as a
         naive down path would, turned that into a full read of every tenant's ciphertext. A
         rollback may be wrong in the direction of too little access. Not this one.

  7. A per-file header said "this reverse puts the schema back exactly as it was beforehand" for
     every file whose ALTERED patterns found nothing, and a file that only REVOKES privileges has
     none: a revoke is not an ALTERED verb, so dom117, dom118, dom128 and dom129 fell into the empty
     case and carried a sentence that is false for them, because their reverse restores nothing.
     It cannot. The migration does not record who held the privilege, and granting one that was
     never held leaves more access than the baseline had. Found by reading the independent reviews
     of the pull requests that added them, not by the rehearsal: it cannot see a function privilege
     at all, and passes a table privilege vacuously on a host that never held it. The header now
     says what the reverse does not do (revokes_not_owned). Deliberately NOT done by adding a
     verb to ALTERED: a declared object is one the rehearsal demands to find altered, and a
     baseline that never held the privilege has nothing to show for it.

     The same sentence was false for two more kinds of change to an object a file does not create,
     neither an ALTERED verb nor a revoke, and an audit of the 58 headers that still carried it found
     them (18 Oct 2026). GRANT on a function: dom116 and dom119 (and dom117 and dom118, which PR 229 had
     already given the revoke block, beside their revokes). ALTERED's grant pattern reads
     `grant ... on table` and nothing else, so a function grant fell into the empty case, and a grant
     that stays is MORE access than the baseline, the direction a rollback must not be wrong in
     (grants_not_owned). COMMENT ON a table, a column or a function an earlier file owns: dom090, dom100,
     dom116, dom119, dom117, dom118, and dom064 beside its ALTERED list; the text it replaced is not put
     back, and nothing here replays comments (comments_not_owned). The fingerprint reads neither a
     function privilege nor a comment, so the rehearsal can neither confirm nor refute what a reverse
     does about them. Same answer as for revokes, and for the same reason NOT an ALTERED verb: the
     header says what the reverse does not put back, in one block (not_put_back_block).

     And one that was already declared but contradicted: dom000, dom011, dom033, dom060, dom074 and
     dom107 add enum labels to a type they do not drop, the header lists them under WHAT THIS CANNOT
     UNDO, and the sentence above the list said the schema comes back exactly. altered_block_for chooses
     the sentence, and only a file the generator knows nothing stays in may say it.

     Still not modelled, so that this is not mistaken for complete: a DROP of an object the file does not
     create (dom041 drops a function no migration has ever created, so it changes nothing here), a GRANT
     of one role to another, a statement built as a string, data a function call writes (dom071's
     backfill), an overload (ownership is by name, so a grant on f(text) is read as the file's own when
     it creates f(uuid)), and an object created in a spelling the CREATE patterns do not read (a quoted
     schema, UNLOGGED, TEMP), which _creates_here rescues for these readers but which the file's reverse
     does not drop, or by SELECT ... INTO, which nothing here recognises (a comment on such a table is
     counted as one on an object the file does not create). A statement the parsers cannot read (no space before to, from or is, or a comment
     text in dollar quotes), a kind they cannot attribute, a name they cannot compare, an index the file
     does not create by name and a sequence named after the file's own objects that no column of the
     file explains are not guessed at: the generator names them when it runs and the header keeps the
     old sentence. The header says "not an inventory" for that reason, and the 48 that keep the
     sentence say it without that, resting on the audit.

  8. Item 7's answer for a revoke, "restores nothing because who held the privilege is not recorded", was
     too strict where it IS recorded: in the migrations before the file. dom144 revokes INSERT on
     spend_drawdown_ledger from authenticated and drops two of its policies; dom014 granted the one and
     created the other, dom122 created the second, and nothing between undid any of it, so its per-file
     rehearsal reported four differences that no reverse put back (TRZ-197). provable_restores walks every
     migration in apply order and puts back a policy a file drops or a table privilege it revokes only
     where that walk PROVES an earlier domestic migration created or granted it and nothing between
     changed it, on a table a domestic migration owns (section 7). Anything the walk cannot read (dynamic
     SQL, a DROP ... CASCADE, ALTER POLICY, a schema-wide revoke) makes what it held unproven, so the cost
     of a gap is a restore not offered and never a privilege the baseline did not hold. Today that is
     dom113, dom144 and dom186. A function privilege is not covered: PUBLIC holds EXECUTE by default,
     which no migration states, so a revoke of it is still declared and not put back.

That is what the rehearsal is for: apply-reverse-rehearsal.sh diffs the schema before the apply
and after the reverse, so an object this misses shows up as a leftover and an object it should
not have touched shows up as missing.

This also writes a PER-FILE reverse for every domestic migration, one at a time, into
migrations/reverse/per-file/. AT-DECC-023: the combined REVERSE.sql answers "can the whole
domestic set come back off"; the per-file reverses answer the narrower, more useful question a
promotion actually needs - "does THIS migration, on its own, reverse to the fingerprint that
existed immediately before it". A name created by an earlier domestic migration and later
touched by `create or replace` in a later one (seed_default_tenant_config: dom075, dom076,
dom096) is attributed to the FIRST file that creates it, so it is not claimed - and therefore
dropped - by more than one per-file reverse.

Regenerate after adding a domestic migration:
    python3 scripts/generate-reverse.py
"""
import re, glob, os, sys, textwrap

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
# The comment-safe scanner lives in lib/migration_scan.py since 9 Oct, shared with
# check-stale-redefinition.py. uncommented() is the hard-won part (bug 4 above, and the
# policy-scan note in its own docstring); a second copy of it would drift, and two scanners
# that disagree about where a comment ends is the same defect in two places. CREATE lives
# there too, so the gate and this generator attribute object names by the same patterns.
from lib.migration_scan import CREATE, body_at, executed, split_top, stripped, uncommented, walk   # noqa: E402,F401

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
MIG = os.path.join(ROOT, 'apps', 'web', 'supabase', 'migrations')
OUT = os.path.normpath(os.path.join(os.path.dirname(__file__), '..', 'migrations', 'reverse', 'REVERSE.sql'))
PER_FILE_DIR = os.path.join(os.path.dirname(OUT), 'per-file')

DOM_GLOB = '*_dom[0-9][0-9][0-9]_*.sql'
dom_files = sorted(glob.glob(os.path.join(MIG, DOM_GLOB)))
plat_files = sorted(set(glob.glob(os.path.join(MIG, '*.sql'))) - set(dom_files))
if not dom_files:
    sys.exit(f"no domestic migrations found under {MIG}")
if not plat_files:
    sys.exit(f"no platform migrations found under {MIG} - cannot tell ours from theirs")


def names(files, kind):
    out = set()
    for f in files:
        for m in re.finditer(CREATE[kind], stripped(f), re.I):
            out.add(m.group(1).lower())
    return out


# ours / theirs / excluded stay GLOBAL, for the combined REVERSE.sql.
# per_file[kind][f] additionally attributes each owned name to the FIRST dom file that creates
# it, in apply order, so a later `create or replace` of the same name is not double-claimed by
# two different per-file reverses (both would then try to drop it, and the second would be a
# no-op today but a landmine the day one of the two files is rehearsed alone).
ours, theirs, excluded = {}, {}, {}
per_file = {kind: {} for kind in CREATE}
# object name -> basename of the dom migration that CREATES it, so a residue line can say which
# file's reverse does take it off. One map across all kinds: an object name is unique per kind and
# a table never shares a name with a view in this schema.
first_owner = {}
for kind in CREATE:
    theirs[kind] = names(plat_files, kind)
    claimed = set()
    raw = set()
    for f in dom_files:
        file_names = {m.group(1).lower() for m in re.finditer(CREATE[kind], stripped(f), re.I)}
        raw |= file_names
        file_owned = sorted((file_names - theirs[kind]) - claimed)
        # Keep the attribution, do not just use it. A residue declaration has to name the migration
        # whose own reverse removes the object, and that is exactly the file being credited here.
        for _n in file_owned:
            first_owner.setdefault(_n, os.path.basename(f))
        per_file[kind][f] = file_owned
        claimed |= set(file_owned)
    excluded[kind] = sorted(raw & theirs[kind])
    ours[kind] = sorted(claimed)

# Enum labels added to a type we drop disappear with it. Added to a type we do NOT drop, they
# stay: postgres has no DROP VALUE. That second set is the honest limit of this file.
# The rendered header says "types THIS FILE DOES NOT DROP" rather than "types the platform
# already owned", because those are the same set only in the COMBINED file. In a per-file reverse
# the set also contains types another DOMESTIC migration owns, and calling those the platform's
# would be a false statement in a rollback artifact.
# Attributed per file too, since the file that ADDS a label to a platform-owned type is the one
# whose per-file reverse header has to declare it irreversible - not the combined file alone.
enum_added = []
per_file_irreversible = {}
for f in dom_files:
    file_added = [
        (m.group(1).lower(), m.group(2))
        for m in re.finditer(
            r"alter\s+type\s+(?:public\.)?([a-z_0-9]+)\s+add\s+value\s+"
            r"(?:if\s+not\s+exists\s+)?'([^']+)'", stripped(f), re.I)
    ]
    enum_added.extend(file_added)
    # Declared against THIS file's own owned types, not the global set. A label added to a type
    # some OTHER domestic migration created is irreversible for this file even though the
    # combined REVERSE.sql drops the type outright and takes the label with it. Reading
    # ours['type'] here asked the combined question in the per-file loop, and three files went out
    # claiming they reverse completely when they do not: dom011 adds 'finance', dom033 'customer'
    # and dom060 'management' to public.field_persona, which dom010 creates and therefore owns.
    # The per-file rehearsal names this the moment it can run - one unexplained schema difference,
    # `public.field_persona|6|finance`, on file 12 of 74.
    per_file_irreversible[f] = sorted({(t, v) for t, v in file_added if t not in per_file['type'][f]})
irreversible = sorted({(t, v) for t, v in enum_added if t not in ours['type']})


def statement(sql, needle):
    """The text of the INSERT beginning at `needle`, up to its own terminating semicolon.
    Parens are tracked and line comments skipped, because a `;` inside either is not the end."""
    i = sql.lower().find(needle.lower())
    if i < 0:
        return None
    seg, depth = sql[i:], 0
    for j, ch in enumerate(seg):
        ls = seg.rfind('\n', 0, j) + 1
        if seg[ls:j].lstrip().startswith('--'):
            continue
        if ch == '(':
            depth += 1
        elif ch == ')':
            depth -= 1
        elif ch == ';' and depth == 0:
            return seg[:j]
    return seg


# Rows the domestic set writes into tables the PLATFORM owns. Reversed by exact key, never by a
# broader predicate: `where role = 'owner'` would delete grants that were there before us.
# Collected per file as well as into the combined sets, so a per-file reverse only ever deletes
# the (role, permission) pairs, role names and location codes THAT migration inserted.
role_perms, roles, locations = set(), set(), set()
per_file_role_perms, per_file_roles, per_file_locations = {}, {}, {}
for f in dom_files:
    s = stripped(f)
    file_rp, file_r, file_loc = set(), set(), set()
    st = statement(s, 'insert into public.role_permissions')
    if st:
        file_rp = set(re.findall(r"\(\s*'([a-z_]+)'\s*,\s*'([a-z_.]+)'\s*\)", st))
    st = statement(s, 'insert into public.roles')
    if st:
        file_r = {m.group(1) for m in re.finditer(r"\(\s*'([a-z_]+)'\s*,", st)}
    st = statement(s, 'INSERT INTO public.locations')
    if st:
        file_loc = {m.group(1) for m in re.finditer(r"\(\s*'([A-Z0-9]{3})'\s*,", st)}
    per_file_role_perms[f] = file_rp
    per_file_roles[f] = file_r
    per_file_locations[f] = file_loc
    role_perms |= file_rp
    roles |= file_r
    locations |= file_loc


# Policies and TRIGGERS the domestic set adds to tables the PLATFORM owns.
#
# Found by the rehearsal on 23 Aug, not by reading: dom085 is the first domestic migration to put
# a policy on `public.customer_relationships`, a platform table, and
# `customer_relationships_no_hard_delete` survived the reverse. Section 2 drops OUR tables cascade,
# which takes their policies; a policy on THEIR table has nothing to hang from. Three of dom085's
# four happened to disappear anyway because their expressions call `public.trz_may_see`, which
# section 3 drops CASCADE - and that is a coincidence of how they were written, not a rollback. The
# fourth is `using (false)`, depends on nothing, and stayed.
#
# So they are collected by name and dropped explicitly. Ours are told from theirs the same way
# every other object here is: a policy or trigger is only dropped when it is on a table the
# platform owns AND a domestic migration is what created it.
policies, triggers = set(), set()
per_file_policies, per_file_triggers = {}, {}
for f in dom_files:
    s_ = stripped(f)
    file_pol, file_trg = set(), set()
    for m in re.finditer(r'create\s+policy\s+"?([^"\s]+)"?\s+on\s+(?:public\.)?([a-z_0-9]+)', s_, re.I):
        tbl = m.group(2).lower()
        if tbl in theirs['table'] and tbl not in ours['table']:
            file_pol.add((tbl, m.group(1)))
    for m in re.finditer(r'create\s+trigger\s+([a-z_0-9]+)\s+(?:before|after|instead\s+of)\b[^;]*?\bon\s+(?:public\.)?([a-z_0-9]+)',
                         s_, re.I | re.S):
        tbl = m.group(2).lower()
        if tbl in theirs['table'] and tbl not in ours['table']:
            file_trg.add((tbl, m.group(1).lower()))
    per_file_policies[f] = file_pol
    per_file_triggers[f] = file_trg
    policies |= file_pol
    triggers |= file_trg


# ── GRANTS and RLS the domestic set applies to tables the PLATFORM owns ──────────────────────
# Item 6 in the docstring. Collected with exactly the ours/theirs discipline every other object
# here uses: only a table the platform owns AND a domestic migration touches.

# The privileges this generator is willing to revoke. A GRANT naming anything else (ALL
# PRIVILEGES among them) is REPORTED and left alone rather than guessed at, because the
# privilege string is interpolated into the emitted REVOKE and an unvalidated one would be an
# injection site in a rollback artifact. Leaving it alone is also the loud failure: the grant
# then survives the reverse and the rehearsal says so, which is how item 6 was found.
_GRANT_PRIVS = {'select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger'}

_NON_TABLE_OBJECT = re.compile(
    r'(sequence|function|procedure|routine|schema|type|domain|database|tablespace|language'
    r'|large\s+object|foreign\s+(?:data\s+wrapper|server)|all\s+\w+\s+in\s+schema)\s+', re.I)


def top_level(s, pattern):
    """The offset of the first match of `pattern` in `s` that is outside any parentheses.

    A GRANT's privilege clause can carry a COLUMN LIST, which puts commas - and, for a column
    named something like `created_on`, the letters `on` - inside the part being split. So the
    separators are matched with whitespace on both sides, which `created_on` does not satisfy,
    and only at paren depth zero, which a column list does not satisfy."""
    for m in re.finditer(pattern, s, re.I):
        if s.count('(', 0, m.start()) == s.count(')', 0, m.start()):
            return m.start()
    return None


def statements(sql, keyword):
    """Every statement in `sql` that begins at `keyword`, each up to its own top-level `;`.

    Like statement() above but returns ALL of them rather than the first, because a migration
    makes several grants. Comments are already blanked by stripped(), so a `;` in prose cannot
    end a statement here; a `;` inside parentheses still can't, hence the depth count."""
    out = []
    for m in re.finditer(r'\b' + keyword + r'\b', sql, re.I):
        depth = 0
        for j in range(m.start(), len(sql)):
            ch = sql[j]
            if ch == '(':
                depth += 1
            elif ch == ')':
                depth -= 1
            elif ch == ';' and depth == 0:
                out.append(sql[m.start():j])
                break
    return out


def parse_table_grant(st):
    """(privileges, tables, grantees) from a GRANT statement, or None when it is not a plain
    table grant.

    Returns None for a grant on a function, sequence, schema or anything else that is not a
    table, which matters more than it looks: the platform's
    `GRANT EXECUTE ON FUNCTION public.aggregate_ai_token_usage(...)` contains the substring
    `ai_token_usage`, and a looser scan reads it as a grant on the TABLE of that name."""
    # The trailing `;` is stripped here as well as by statements(), so this parses correctly on a
    # statement handed to it directly. Without it the last grantee comes back as `service_role;`
    # and the emitted REVOKE names a role that does not exist, which the role guard in 2d would
    # then silently skip - a reverse that looks complete and undoes nothing.
    body = re.sub(r'^grant\s+', '', st.strip().rstrip(';').strip(), flags=re.I)
    i = top_level(body, r'\son\s')
    if i is None:
        return None
    privs_txt, rest = body[:i], re.sub(r'^on\s+', '', body[i:].lstrip(), flags=re.I)
    if _NON_TABLE_OBJECT.match(rest):
        return None
    rest = re.sub(r'^table\s+', '', rest, flags=re.I)
    j = top_level(rest, r'\sto\s')
    if j is None:
        return None
    objs_txt = rest[:j]
    roles_txt = re.sub(r'^to\s+', '', rest[j:].lstrip(), flags=re.I)
    roles_txt = re.sub(r'\s+with\s+grant\s+option\s*$', '', roles_txt, flags=re.I)

    privs = [x for x in (re.sub(r'\([^)]*\)', '', p).strip().lower()
                         for p in re.split(r',(?![^(]*\))', privs_txt)) if x]
    tables = [re.sub(r'^public\.', '', o.strip().strip('"')).lower()
              for o in objs_txt.split(',') if o.strip()]
    roles = [r.strip().strip('"').lower() for r in roles_txt.split(',') if r.strip()]
    return privs, tables, roles


# Everything the PLATFORM itself grants, on every table, with no ours/theirs filter: this is the
# exclusion list. Revoking a privilege the platform granted is bug 1 of the docstring in another
# costume - taking something that was there before us and calling it a rollback.
plat_grants = set()
for f in plat_files:
    for st in statements(stripped(f), 'grant'):
        parsed = parse_table_grant(st)
        if not parsed:
            continue
        p_privs, p_tables, p_roles = parsed
        for tbl in p_tables:
            for pr in p_privs:
                for role in p_roles:
                    plat_grants.add((tbl, role, pr))

# Attributed to the FIRST domestic file that does it, for the same reason the CREATEs are: an
# idempotent `enable row level security` or a re-issued grant in a LATER migration was already
# true before that file ran, so that file's own reverse has nothing to undo and must not claim it.
grants, rls_enabled = set(), set()
per_file_grants, per_file_rls = {}, {}
grant_refused, rls_forced = [], []
claimed_grants, claimed_rls = set(), set()
for f in dom_files:
    s_ = stripped(f)
    file_grants, file_rls = set(), set()
    for st in statements(s_, 'grant'):
        parsed = parse_table_grant(st)
        if not parsed:
            continue
        g_privs, g_tables, g_roles = parsed
        for tbl in g_tables:
            if tbl not in theirs['table'] or tbl in ours['table']:
                continue
            for pr in g_privs:
                if pr not in _GRANT_PRIVS:
                    grant_refused.append((os.path.basename(f), tbl, pr))
                    continue
                for role in g_roles:
                    if (tbl, role, pr) not in plat_grants:
                        file_grants.add((tbl, role, pr))
    for m in re.finditer(r'alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(?:public\.)?'
                         r'([a-z_0-9]+)\s+(enable|force)\s+row\s+level\s+security', s_, re.I):
        tbl = m.group(1).lower()
        if tbl in theirs['table'] and tbl not in ours['table']:
            if m.group(2).lower() == 'force':
                # Not declared and not reversed: FORCE is a different flag in the fingerprint
                # (relforcerowsecurity), the tolerance below is written for relrowsecurity alone,
                # and no migration uses it today. If one ever does, the rehearsal goes red and
                # names the table, which is the right way to find out.
                rls_forced.append((os.path.basename(f), tbl))
            else:
                file_rls.add(tbl)
    per_file_grants[f] = sorted(file_grants - claimed_grants)
    per_file_rls[f] = sorted(file_rls - claimed_rls)
    claimed_grants |= file_grants
    claimed_rls |= file_rls
    grants |= file_grants
    rls_enabled |= file_rls


# CONFIG ROWS A MIGRATION UPDATES IN A TABLE AN EARLIER MIGRATION OWNS.
#
# The gap this closes, found on 9 Oct while merging #20. dom042 inserts the Gross Profit row into
# public.rpt_report_catalogue with group_by_keys '{customer,mode,route,period,lr}'. dom098 widens
# it, dom110 appends `master`, dom111 appends `aggregate`. None of those UPDATEs was reversed by
# anything: the generator tracked CREATEs and the three PLATFORM reference tables, and an UPDATE
# to one of OUR OWN tables fell between the two. The COMBINED reverse was always fine, because
# section 2 drops rpt_report_catalogue outright and the row goes with it. The PER-FILE reverses
# were not: rolling dom110 back on its own left group_by_keys carrying `master` with dom110 gone,
# which is precisely the claim AT-DECC-023 makes about a per-file reverse and the one it could not
# keep.
#
# IT IS INVISIBLE TO THE REHEARSAL, which is why it needed reading rather than running.
# lib/schema-dump.sh fingerprints pg_class, pg_attribute, enum labels, constraints, policies,
# triggers, view and function bodies and the two grant sets. There is NO row data in it at all, so
# a config row left at the wrong value diffs clean before and after and always will.
#
# WHAT QUALIFIES, and why it is a SHAPE test rather than a list of table names. Only an UPDATE
# whose WHERE pins one row by a literal key and whose SET assigns a literal (or appends a literal
# to the same column) can be reversed, because only then is the value before it derivable from the
# migration set alone, by replaying every earlier write to that one cell. Measured over the 81
# domestic migrations: 20 real UPDATE statements, of which exactly the 3 catalogue ones qualify
# and 17 do not, and the 17 are the ones that MUST not be touched. They are backfills -
# `update public.drivers set ...`, `update public.vehicles set ...`, master_shipments, bookings,
# spend_authorisations, customer_relationships, rpt_shipment_facts - with no literal key and no
# single prior value: they rewrite whatever rows that environment happens to hold. There is
# nothing to restore them to, and a generated guess would destroy operational data. So they are
# DECLARED in the header instead, the same answer this file already gives for enum labels and for
# RLS.
#
# Replay is sound here only because the migration set is the sole writer. Checked rather than
# assumed: application code reads public.rpt_report_catalogue in two SELECTs
# (packages/demo-api/routes/rpt.ts) and writes it nowhere.
_UPDATE_RE = re.compile(r'\bupdate\s+(?:only\s+)?(?:public\.)?([a-z_][a-z_0-9]*)\s+set\b', re.I)
_INSERT_RE = re.compile(r'\binsert\s+into\s+(?:public\.)?([a-z_][a-z_0-9]*)\s*\(', re.I)
_KEY_RE = re.compile(r"([a-z_][a-z_0-9]*)\s*=\s*'([^']*)'", re.I)
_LITERAL_RE = re.compile(r"^'([^']*)'(?:::[a-z_0-9\[\] ]+)?$", re.I)
_APPEND_RE = re.compile(r"^array_append\(\s*([a-z_][a-z_0-9]*)\s*,\s*'([^']*)'\s*\)$", re.I)


def parse_row_update(st):
    """(table, key_col, key_val, [(column, expr)]) for an UPDATE that pins ONE row by a literal
    key and assigns only literals, else None with the reason.

    The WHERE may carry further ANDed terms - dom111's is `and not ('aggregate' = any(...))`, an
    idempotency guard rather than row selection - and they are left out of the reverse on purpose:
    the row is identified by its key, and if such a guard made the UPDATE a no-op then the value
    before it already equals the value after it, so restoring the replayed value is a no-op too."""
    m = _UPDATE_RE.search(st)
    if not m:
        return None, 'not an update'
    tbl = m.group(1).lower()
    set_at = top_level(st[m.end() - 3:], r'\bset\b')
    set_at = (m.end() - 3) + (set_at if set_at is not None else 0)
    where_at = top_level(st, r'\bwhere\b')
    if where_at is None:
        return None, f'update on public.{tbl} has no WHERE, so it rewrites every row'
    assigns_src = st[set_at + 3:where_at]
    km = _KEY_RE.search(st[where_at:])
    if not km:
        return None, f'update on public.{tbl} selects rows by expression, not by a literal key'
    assigns = []
    for piece in split_top(assigns_src):
        col, eq, expr = piece.partition('=')
        if not eq:
            return None, f'update on public.{tbl} has an assignment this cannot read'
        expr = re.sub(r'\s+', ' ', expr).strip()
        if not (_LITERAL_RE.match(expr) or _APPEND_RE.match(expr)):
            return None, (f'update on public.{tbl} sets {col.strip()} from an expression, '
                          'so the value before it is not in the migration')
        assigns.append((col.strip().lower(), expr))
    return (tbl, km.group(1).lower(), km.group(2), assigns), None


def insert_cell(st, key_col, key_val, col):
    """The literal a multi-row INSERT gives `col` on the row whose `key_col` is `key_val`.

    The chain of values for a cell starts at the INSERT that created the row, so without this the
    earliest UPDATE in a chain has nothing to be restored to. Parsed with split_top so the commas
    inside rpt_report_catalogue's prose columns and inside its '{a,b,c}' arrays are not mistaken
    for field separators."""
    m = _INSERT_RE.search(st)
    if not m:
        return None
    open_cols = m.end() - 1
    close = None
    for i, ch, depth in walk(st, open_cols):
        if ch == ')' and depth == 1:
            close = i
            break
    if close is None:
        return None
    cols = [c.strip().lower() for c in split_top(st[open_cols + 1:close])]
    if key_col not in cols or col not in cols:
        return None
    # Sliced past the column list's own closing paren, not onto it: top_level only reports a
    # match where the parens before it balance, and a slice that opens on `)` never balances, so
    # starting at `close` made VALUES invisible and every chain root came back unknown.
    vat = top_level(st[close + 1:], r'\bvalues\b')
    if vat is None:
        return None
    rows_src = st[close + 1 + vat + 6:]
    for tup in split_top(rows_src):
        tup = tup.strip()
        if not tup.startswith('('):
            continue
        end = None
        for i, ch, depth in walk(tup, 0):
            if ch == ')' and depth == 1:
                end = i
                break
        fields = split_top(tup[1:end if end is not None else len(tup)])
        if len(fields) != len(cols):
            continue
        cell = dict(zip(cols, fields))
        km = _LITERAL_RE.match(re.sub(r'\s+', ' ', cell[key_col]).strip())
        if km and km.group(1) == key_val:
            return re.sub(r'\s+', ' ', cell[col]).strip()
    return None


def append_to_literal(literal, value):
    """`'{a,b}'` plus `c` is `'{a,b,c}'`, or None when the literal is not a simple array of
    bare identifiers. Needed only so a chain that passes THROUGH an append still knows the value
    after it; a chain that cannot be followed is declared rather than guessed."""
    lm = _LITERAL_RE.match(literal)
    if not lm:
        return None
    inner = lm.group(1).strip()
    if not (inner.startswith('{') and inner.endswith('}')):
        return None
    items = [x for x in inner[1:-1].split(',') if x != '']
    if not all(re.fullmatch(r'[A-Za-z_][A-Za-z_0-9]*', x) for x in items):
        return None
    return "'{" + ','.join(items + [value]) + "}'"


# One pass in apply order. `cell_value` carries the value each (table, key, column) holds at the
# point the pass has reached, so the reverse of a statement is simply "put back what was there
# when we arrived". A cell whose value is not derivable becomes None and every later UPDATE of it
# is declared rather than reversed, so an unreadable statement cannot silently poison the chain.
row_restores, row_unreversed = {}, {}
cell_value = {}
for f in dom_files:
    s = stripped(f)
    restores, unreversed = [], []
    for st in statements(s, 'update'):
        parsed, why = parse_row_update(st)
        if parsed is None:
            if why != 'not an update':
                unreversed.append(why)
            continue
        tbl, key_col, key_val, assigns = parsed
        for col, expr in assigns:
            ck = (tbl, key_col, key_val, col)
            if ck not in cell_value:
                # The chain root: whatever INSERT created this row, in any domestic migration.
                seed = None
                for g in dom_files:
                    for ist in statements(stripped(g), 'insert'):
                        seed = insert_cell(ist, key_col, key_val, col)
                        if seed:
                            break
                    if seed:
                        break
                cell_value[ck] = seed
            before = cell_value[ck]
            am = _APPEND_RE.match(expr)
            if before is None:
                unreversed.append(
                    f'update on public.{tbl} sets {col} where {key_col} = {key_val!r}, and the '
                    'value it held before is not derivable from the migration set')
            else:
                restores.append((tbl, key_col, key_val, col, before))
            cell_value[ck] = append_to_literal(before, am.group(2)) if am else expr
    if restores:
        row_restores[f] = restores
    if unreversed:
        row_unreversed[f] = unreversed


# Objects a migration ALTERS but does not OWN, and the migration whose reverse does take them off.
#
# This is the half of the per-file question the generator used to answer only in prose. A file that
# adds a column to a table an earlier migration created has nothing of its own to drop, so its
# reverse is an honest no-op - but "honest" was a claim in a comment, and the per-file rehearsal was
# meanwhile demanding the file reverse to the fingerprint immediately before it, which a no-op
# cannot do. The two contracts could not both hold, and the per-file walk went red on the first such
# file every time it ran.
#
# So the alterations are now DECLARED, per file, naming the object and the earlier migration that
# carries it. The rehearsal reads the declaration out of this file's own header and tolerates exactly
# those objects - and demands every declared one actually show up, because an over-declaration is how
# a genuine leftover would slip through a tolerance list.
#
# Declared at OBJECT level, not at column/constraint/index level, and that is deliberate: an inline
# `references public.partner_vendors(id)` becomes a constraint postgres names itself, a `unique`
# constraint brings a backing index with it, and `create or replace view` moves an md5 this generator
# has no way to predict. Naming the object is a statement this script can derive from the SQL and be
# right about; naming every catalogue row it will produce is one it would get wrong.
#
# THE LIST DOES NOT HAVE TO BE COMPLETE TO BE SAFE, and that is the property worth keeping: an
# alteration no pattern here recognises is simply never declared, so the rehearsal meets an
# UNDECLARED difference and goes RED, naming the file and the object. The failure mode of a gap is a
# loud one. `alter function ... security invoker` was exactly that gap - dom097's only statement,
# which moves the function's definition md5 - and the measured residue found it where the pattern
# list had not.
ALTERED = (
    ('alters',    r'alter\s+(?:table|view|materialized\s+view)\s+(?:if\s+exists\s+)?(?:only\s+)?'
                  r'(?:public\.)?([a-z_0-9]+)'),
    ('alters',    r'alter\s+(?:function|procedure)\s+(?:public\.)?([a-z_0-9]+)\s*\('),
    ('alters',    r'alter\s+sequence\s+(?:if\s+exists\s+)?(?:public\.)?([a-z_0-9]+)'),
    ('alters',    r'alter\s+(?:policy|trigger)\s+[a-z_0-9]+\s+on\s+(?:public\.)?([a-z_0-9]+)'),
    ('indexes',   r'create\s+(?:unique\s+)?index\s+(?:concurrently\s+)?(?:if\s+not\s+exists\s+)?'
                  r'(?:[a-z_0-9]+\s+)?on\s+(?:public\.)?([a-z_0-9]+)'),
    ('redefines', r'create\s+or\s+replace\s+view\s+(?:public\.)?([a-z_0-9]+)'),
    ('redefines', r'create\s+or\s+replace\s+function\s+(?:public\.)?([a-z_0-9]+)\s*\('),
    ('grants',    r'\bgrant\s+[a-z, ]+?\s+on\s+(?:table\s+)?(?:public\.)?([a-z_0-9]+)\s+to\b'),
)

# A migration can also DROP an index an earlier one created (dom131 drops the dom013 partial unique index that a trigger replaced).
# `create index n on t` names the table and `drop index n` does not, so the definition is looked up in the index's own `create`
# statement. What the reverse does with it: it RECREATES the index from that definition (section 6 of render_reverse_sql), because
# "anything a file dropped stays dropped" is the right answer for a column or a constraint nobody depends on and the wrong one for
# the only uniqueness guard a table had. The recreation is guarded: if the data now violates a unique index, the reverse stops with
# a message that says so and rolls back as a whole. An index with no definition to be found is declared as `indexes` residue
# instead, exactly like a created one, so the rehearsal meets a named difference and not an undeclared one.
_CREATE_INDEX_STMT = re.compile(
    r'create\s+(?:unique\s+)?index\s+(?:concurrently\s+)?(?:if\s+not\s+exists\s+)?'
    r'([a-z_0-9]+)\s+on\s+(?:only\s+)?(?:public\.)?([a-z_0-9]+)[^;]*;', re.I | re.S)
_DROP_INDEX = re.compile(r'drop\s+index\s+(?:concurrently\s+)?(?:if\s+exists\s+)?(?:public\.)?([a-z_0-9]+)', re.I)
INDEX_DEFS = {}                    # index name -> [(file, table, statement), ...] in apply order
for _f in sorted(dom_files + plat_files, key=os.path.basename):
    for _m in _CREATE_INDEX_STMT.finditer(executed(stripped(_f))):
        INDEX_DEFS.setdefault(_m.group(1).lower(), []).append((_f, _m.group(2).lower(), _m.group(0)))


def dropped_indexes(f):
    """[(index, table, create statement)] for each index f drops that an EARLIER file created and f does not itself create."""
    s_ = executed(stripped(f))
    made_here = {m.group(1).lower() for m in _CREATE_INDEX_STMT.finditer(s_)}
    out = []
    for m in _DROP_INDEX.finditer(s_):
        nm = m.group(1).lower()
        if nm in made_here:
            continue
        earlier = [d for d in INDEX_DEFS.get(nm, []) if os.path.basename(d[0]) < os.path.basename(f)]
        if earlier:
            _, tbl, stmt = earlier[-1]
            out.append((nm, tbl, re.sub(r'\s+', ' ', stmt).strip().rstrip(';')))
    return out


# ── What a file REMOVES that an earlier domestic file provably put there (TRZ-197) ─────────────────────────────────────────────
# A per-file reverse used to restore nothing a file dropped or revoked on a table it does not create, because a migration does not
# record who held a privilege or which policies were on a table before it ran, and granting back a privilege that was never held
# leaves MORE access than the baseline had. That is right as a default. It is too strict where the history is in the repository:
# dom144 revokes INSERT on spend_drawdown_ledger from authenticated and drops two of its policies, and the grant (dom014) and both
# policies (dom014, dom122) are plain statements in earlier domestic migrations that nothing in between undid. Putting those back
# is the baseline, not a guess at it.
#
# So the history is walked: every migration in apply order, platform and domestic, statement by statement as it RUNS (executed,
# literals blanked), keeping for each table a domestic migration owns the policies on it with the statement that last created
# each, and the table privileges explicitly granted to each role. A restore is offered only for what that walk can PROVE was there
# when f started, what f itself explicitly drops or revokes, and what is not there again when f ends:
#   · a policy whose last CREATE was in a domestic migration and which no later statement altered (ALTER POLICY changes a
#     definition this does not read, so it stops being provable);
#   · a table privilege (one of _GRANT_PRIVS, table-wide, not a column list) a domestic migration granted to that role.
# Anything the walk cannot read makes what it holds UNPROVEN rather than guessed at, which costs a restore and never adds access:
#   · dynamic SQL that can drop or alter a policy (an `execute` whose text names one) or REVOKE (dynamic grants only add, so
#     they cannot make a known privilege untrue);
#   · a DROP ... CASCADE, which takes policies depending on what it drops, on any table;
#   · a revoke this does not parse, or one on every table in a schema;
#   · renaming a table. Dropping one forgets everything held on it, which is exact: a recreated table starts with nothing.
# What is not offered stays as before: declared in the header, and named in docs/CLEANROOM.md.
_PROVE_HEAD = re.compile(
    r'\b(create\s+policy|drop\s+policy|alter\s+policy|grant|revoke|drop\s+table|drop\s+\w+(?:\s+\w+)?|alter\s+table|execute)\b',
    re.I)
_POLICY_NAME = r'(?:"([^"]+)"|([A-Za-z_][A-Za-z_0-9$]*))'
_POLICY_ON = re.compile(r'^(?:create|drop|alter)\s+policy\s+(?:if\s+exists\s+)?' + _POLICY_NAME +
                        r'\s+on\s+(?:only\s+)?(?:"?public"?\.)?"?([a-z_0-9]+)"?', re.I)
_ALL_PRIVS = ('select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger')


def _statement_end(text, start):
    """The offset of the top-level `;` that ends the statement beginning at `start`, or len(text)."""
    depth = 0
    for j in range(start, len(text)):
        ch = text[j]
        if ch == '(':
            depth += 1
        elif ch == ')':
            depth -= 1
        elif ch == ';' and depth <= 0:
            return j
    return len(text)


def _policy_key(m):
    """(table, policy name) from a _POLICY_ON match, the name as postgres stores it (an unquoted one folds to lower case)."""
    return m.group(3).lower(), (m.group(1) if m.group(1) is not None else m.group(2).lower())


def _table_acl(st, verb):
    """[(table, role, privilege)] for a table-wide GRANT or REVOKE, 'schema' for one on every table in a schema, None for one
    on something that is not a table, [] for a grant of a role or a `revoke grant option for`. `all [privileges]` is every
    privilege in _ALL_PRIVS; a privilege with a column list is left out (it is not table-wide, and revoking it leaves the
    table-wide one alone). `unparsed` when the statement has the shape of an ACL statement and still does not read."""
    body = st.strip().rstrip(';').strip()
    if verb == 'revoke' and re.match(r'^revoke\s+grant\s+option\s+for\b', body, re.I):
        return []
    body = re.sub(r'^' + verb + r'\s+', '', body, flags=re.I)
    i = top_level(body, r'\son\s')
    if i is None:
        return []
    privs_txt, rest = body[:i], re.sub(r'^on\s+', '', body[i:].lstrip(), flags=re.I)
    if re.match(r'all\s+tables\s+in\s+schema\b', rest, re.I):
        return 'schema'
    if _NON_TABLE_OBJECT.match(rest):
        return None
    rest = re.sub(r'^table\s+', '', rest, flags=re.I)
    j = top_level(rest, r'\s(?:to|from)\s')
    if j is None:
        return 'unparsed'
    tables = []
    for o in split_top(rest[:j]):
        nm = _bare_name(o)
        if nm is None:
            continue                            # another schema
        if nm == UNATTRIBUTED:
            return 'unparsed'
        tables.append(nm)
    roles_txt = re.sub(r'^(?:to|from)\s+', '', rest[j:].lstrip(), flags=re.I)
    roles_txt = re.sub(r'\s+(?:with\s+grant\s+option|granted\s+by\s+\S+|cascade|restrict)\b.*$', '', roles_txt,
                       flags=re.I | re.S)
    roles = [r.strip().strip('"').lower() for r in roles_txt.split(',') if r.strip()]
    privs = set()
    for p in split_top(privs_txt):
        p = re.sub(r'\s+', ' ', p.strip().lower())
        if '(' in p:
            continue
        if p in ('all', 'all privileges'):
            privs |= set(_ALL_PRIVS)
        elif p in _ALL_PRIVS:
            privs.add(p)
        elif p:
            return 'unparsed'
    if not roles or any(not re.fullmatch(r'[a-z_][a-z_0-9]*', r) for r in roles):
        return 'unparsed'
    return [(t, r, p) for t in tables for r in roles for p in sorted(privs)]


_EVENTS = {}


def provable_events(f):
    """The statements of f that change what provable_state holds, in the order f runs them:
      ('pcreate', table, name, statement) · ('pdrop', table, name) · ('palter', table, name)
      ('grant', table, role, privilege) · ('revoke', table, role, privilege)
      ('dropt', table) · ('renamet', table) · ('taint_p',) · ('taint_g',)"""
    if f in _EVENTS:
        return _EVENTS[f]
    e = executed(stripped(f))
    b = blank_literals(e)
    out, pos = [], 0
    for m in _PROVE_HEAD.finditer(b):
        if m.start() < pos:
            continue
        end = _statement_end(b, m.start())
        head = re.sub(r'\s+', ' ', m.group(1).lower())
        st_b, st_e = b[m.start():end], e[m.start():end]
        if head == 'execute':
            # Dynamic SQL: what it does is in a literal, so it is read in the unblanked text. `grant execute on ...`
            # and `execute function` in a trigger never reach here: the statement they are part of starts earlier.
            if re.search(r'\b(?:drop|alter|create)\s+policy\b', st_e, re.I):
                out.append(('taint_p',))
            if re.search(r'\brevoke\b', st_e, re.I):
                out.append(('taint_g',))
            if re.search(r'\bdrop\b[^;]*\bcascade\b', st_e, re.I):
                out.append(('taint_p',))
            pos = end
            continue
        pos = end
        if head in ('create policy', 'drop policy', 'alter policy'):
            pm = _POLICY_ON.match(st_b)
            if not pm:
                out.append(('taint_p',))
                continue
            tbl, nm = _policy_key(pm)
            if head == 'create policy':
                out.append(('pcreate', tbl, nm, re.sub(r'\s+', ' ', st_e).strip()))
            elif head == 'drop policy':
                out.append(('pdrop', tbl, nm))
            else:
                out.append(('palter', tbl, nm))
                rn = re.search(r'\srename\s+to\s+' + _POLICY_NAME, st_b, re.I)
                if rn:
                    out.append(('palter', tbl, rn.group(1) if rn.group(1) is not None else rn.group(2).lower()))
            continue
        if head in ('grant', 'revoke'):
            acl = _table_acl(st_b, head)
            if acl is None or acl == []:
                continue
            if acl in ('schema', 'unparsed'):
                if head == 'revoke':
                    out.append(('taint_g',))
                continue
            out.extend((head, t, r, p) for t, r, p in acl)
            if head == 'revoke' and '(' in st_b[:top_level(st_b, r'\son\s') or 0]:
                # Privileges with a column list are left out of `acl`, and the reverse puts none of them back.
                out.extend(('revoke_partial', t) for t in {t for t, _, _ in acl})
            continue
        if head.startswith('drop') and re.search(r'\bcascade\b', st_b, re.I):
            out.append(('taint_p',))
        if head == 'drop table':
            for o in split_top(re.sub(r'^drop\s+table\s+(?:if\s+exists\s+)?', '', st_b.strip(), flags=re.I)):
                nm = _bare_name(re.sub(r'\s+(?:cascade|restrict)\s*$', '', o.strip(), flags=re.I))
                if nm and nm != UNATTRIBUTED:
                    out.append(('dropt', nm))
        elif head == 'alter table':
            am = re.match(r'alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(?:"?public"?\.)?"?([a-z_0-9]+)"?\s+rename\s+to\b',
                          st_b, re.I)
            if am:
                out.append(('renamet', am.group(1).lower()))
            if re.search(r'\bdrop\s+(?:column|constraint)\b[^,;]*\bcascade\b', st_b, re.I):
                out.append(('taint_p',))
    _EVENTS[f] = out
    return out


def _apply_events(state, f, events, domestic=None):
    """Advance `state` over one file's events. state['pol'][(table, name)] is (statement, file) when that policy is provably
    there and None when it is there in a form this cannot prove; state['acl'][(table, role, privilege)] is the granting file
    or None the same way."""
    domestic = (f in _DOM_SET) if domestic is None else domestic
    for ev in events:
        kind = ev[0]
        if kind == 'pcreate':
            state['pol'][(ev[1], ev[2])] = (ev[3], f) if domestic else None
        elif kind == 'pdrop':
            state['pol'].pop((ev[1], ev[2]), None)
        elif kind == 'palter':
            if (ev[1], ev[2]) in state['pol']:
                state['pol'][(ev[1], ev[2])] = None
        elif kind == 'grant':
            if state['acl'].get(ev[1:]) is None:
                state['acl'][ev[1:]] = f if domestic else None
        elif kind == 'revoke':
            state['acl'].pop(ev[1:], None)
        elif kind == 'dropt':
            for k in [k for k in state['pol'] if k[0] == ev[1]]:
                del state['pol'][k]
            for k in [k for k in state['acl'] if k[0] == ev[1]]:
                del state['acl'][k]
        elif kind == 'renamet':
            for k in [k for k in state['pol'] if k[0] == ev[1]]:
                state['pol'][k] = None
            for k in [k for k in state['acl'] if k[0] == ev[1]]:
                state['acl'][k] = None
        elif kind == 'taint_p':
            for k in state['pol']:
                state['pol'][k] = None
        elif kind == 'taint_g':
            for k in state['acl']:
                state['acl'][k] = None


_DOM_SET = set(dom_files)
_STATE_BEFORE = {}


def provable_state_before(f):
    """What the history walk can prove about policies and table privileges just before f runs (see _apply_events)."""
    if not _STATE_BEFORE:
        state = {'pol': {}, 'acl': {}}
        for g in sorted(dom_files + plat_files, key=os.path.basename):
            if g in _DOM_SET:
                _STATE_BEFORE[g] = {'pol': dict(state['pol']), 'acl': dict(state['acl'])}
            _apply_events(state, g, provable_events(g))
    return _STATE_BEFORE[f]


def provable_restores(f, owned):
    """(policies, privileges) f's reverse can put back: [(table, policy, create statement)] and [(table, role, privilege)],
    each on a table a domestic migration owns and f does not, provably there when f started (provable_state_before), removed
    by a statement f runs, and not there again when f ends. Sorted."""
    pols, privs = _restorable(provable_state_before(f), provable_events(f), f)
    domestic_tables = set(ours['table'])
    return ([p for p in pols if p[0] in domestic_tables and p[0] not in owned],
            [k for k in privs if k[0] in domestic_tables and k[0] not in owned])


def _restorable(before, events, f):
    """(policies, privileges) provably there in `before`, removed by a statement in `events`, and not there again after them,
    on any table: provable_restores applies the table rules. Apart so --selftest can show it specimen histories."""
    after = {'pol': dict(before['pol']), 'acl': dict(before['acl'])}
    _apply_events(after, f, events, domestic=False)
    dropped = {ev[1:3] for ev in events if ev[0] == 'pdrop'}
    revoked = {ev[1:] for ev in events if ev[0] == 'revoke'}
    # A statement with a `$` in it is not offered: the reverse runs it inside dollar quotes, and one it cannot quote safely
    # is left declared rather than escaped by hand. None has one today.
    pols = sorted((t, n, before['pol'][(t, n)][0]) for (t, n) in dropped
                  if before['pol'].get((t, n)) and (t, n) not in after['pol'] and '$' not in before['pol'][(t, n)][0])
    privs = sorted(k for k in revoked if before['acl'].get(k) and k not in after['acl'])
    return pols, privs


def fully_restored_tables(f, owned):
    """The tables on which every privilege f revokes is put back by provable_restores, so the header's "revokes" paragraph
    does not name them. A revoke of anything else on the table (a privilege no migration granted, held perhaps by default
    privileges or GRANT-BRIDGE.sql) keeps the table in the paragraph."""
    events = provable_events(f)
    if any(ev[0] == 'taint_g' for ev in events):
        return set()                            # f revokes something this does not read: nothing is known to be whole
    _, privs = provable_restores(f, owned)
    restored = set(privs)
    revoked = {ev[1:] for ev in events if ev[0] == 'revoke'}
    partial = {ev[1] for ev in events if ev[0] == 'revoke_partial'}
    return {t for t in {k[0] for k in revoked} - partial if all(k in restored for k in revoked if k[0] == t)}


# The three PLATFORM reference tables section 5 empties by exact key. Rows a migration writes into
# any OTHER table it does not own are declared un-reversed instead. If section 5 ever stops taking
# one of these back, rows_not_owned stops declaring it and the rehearsal meets an undeclared
# difference: the desync fails loud rather than silently widening the tolerance.
ROW_REVERSED = ('role_permissions', 'roles', 'locations')


def altered_not_owned(f, owned, dropped_policies, dropped_triggers, owned_funcs=()):
    """{object: {verb, ...}} for everything f changes that f's own reverse does not drop.

    owned_funcs is what makes the CASCADE honest. Section 3 drops this file's own functions
    cascade, and that takes any trigger whose `execute function` is one of them and any policy
    whose expression calls one - on ANY table, including a table an earlier migration owns. So
    those are removed by this reverse and must NOT be declared as left behind. The generator's own
    notes already recorded the policy half of this as a coincidence it had noticed (three of
    dom085's four policies "happened to disappear" because their expressions call
    public.trz_may_see); it is modelled here rather than noticed, because the per-file rehearsal
    now demands every declaration actually show up, and a file declaring two triggers that its own
    reverse cascades away is a false statement the walk catches immediately.

    Getting this wrong fails LOUDLY either way, which is why a heuristic is acceptable here:
    over-declare and the rehearsal reports a declaration nothing witnessed, under-declare and it
    reports an undeclared difference. Neither direction passes quietly."""
    s_ = executed(stripped(f))
    out = {}
    for verb, pat in ALTERED:
        for m in re.finditer(pat, s_, re.I):
            nm = m.group(1).lower()
            if nm in owned:
                continue
            out.setdefault(nm, set()).add(verb)
    restorable = {d[0] for d in dropped_indexes(f)}
    for m in _DROP_INDEX.finditer(s_):
        nm = m.group(1).lower()
        if nm in restorable:
            continue                            # the reverse recreates it, so nothing is left behind
        defs = INDEX_DEFS.get(nm)
        if defs and defs[-1][1] not in owned:
            out.setdefault(defs[-1][1], set()).add('indexes')
    # A policy or trigger on a PLATFORM table is dropped by name in 2b/2c, so it is not residue.
    # On a table an earlier DOMESTIC migration owns it is neither dropped nor declared otherwise,
    # so it is residue and says so.
    for m in re.finditer(r'create\s+policy\s+"?([^"\s]+)"?\s+on\s+(?:public\.)?([a-z_0-9]+)([^;]*)',
                         s_, re.I):
        tbl = m.group(2).lower()
        if tbl in owned or (tbl, m.group(1)) in dropped_policies:
            continue
        if any(re.search(r'\b%s\s*\(' % re.escape(fn), m.group(3), re.I) for fn in owned_funcs):
            continue                            # section 3 drops the function cascade, policy too
        out.setdefault(tbl, set()).add('policies')
    for m in re.finditer(r'create\s+trigger\s+([a-z_0-9]+)\s+(?:before|after|instead\s+of)\b'
                         r'([^;]*?)\bon\s+(?:public\.)?([a-z_0-9]+)([^;]*)', s_, re.I | re.S):
        tbl = m.group(3).lower()
        if tbl in owned or (tbl, m.group(1).lower()) in dropped_triggers:
            continue
        fn = re.search(r'execute\s+(?:function|procedure)\s+(?:public\.)?([a-z_0-9]+)',
                       m.group(4), re.I)
        if fn and fn.group(1).lower() in owned_funcs:
            continue                            # same cascade, via the trigger's own function
        out.setdefault(tbl, set()).add('triggers')
    return out


def rows_not_owned(f, owned):
    """Tables f INSERTs into that neither f's reverse nor section 5 empties."""
    out = set()
    for m in re.finditer(r'insert\s+into\s+(?:public\.)?([a-z_0-9]+)', executed(stripped(f)), re.I):
        nm = m.group(1).lower()
        if nm not in owned and nm not in ROW_REVERSED:
            out.add(nm)
    return sorted(out)


# What a REVOKE or a GRANT names. Everything that is not a plain table is spelled out, so a statement on a function, a
# sequence or a schema is attributed by its own kind and never read as a table of that name. The plural kinds are what
# ALTER DEFAULT PRIVILEGES names (`revoke execute on functions from public`), which is no object at all.
_ACL_KIND = re.compile(
    r'(table|sequence|function|procedure|routine|schema|type|domain|database|tablespace|language'
    r'|large\s+object|parameter|foreign\s+(?:data\s+wrapper|server|table)|all\s+\w+\s+in\s+schema'
    r'|tables|sequences|functions|routines|types|schemas)(?:\s+|$)', re.I)

# A statement on one of these kinds names an object this generator has no CREATE pattern for, so it cannot tell whether
# the file creates it (a migration may create a schema or a domain). Such a statement is NOT counted, which leaves the
# header as it was, and it is reported, so the gap is loud when the generator runs and not silently wrong in either
# direction. UNATTRIBUTED is the name the parsers give it. A sequence is not on the list: whether a file owns one can be
# read, see owned_sequences.
_UNATTRIBUTABLE = ('schema', 'domain', 'database', 'tablespace', 'language', 'large object', 'parameter',
                   'foreign data wrapper', 'foreign server', 'foreign table',
                   'tables', 'sequences', 'functions', 'routines', 'types', 'schemas')
UNATTRIBUTED = '<unattributed>'


def blank_literals(sql):
    """`sql` with the CONTENTS of its single-quoted literals blanked, newlines and length kept.

    A REVOKE is a statement, and the word `revoke` inside a value a migration writes into a row is
    prose (dom083 seeds a route path ending /revoke and a note that begins "revoke an outstanding
    invitation"). Comments are already gone (stripped) and CREATE FUNCTION bodies are already blanked
    (executed); this removes the third place the keyword hides. '' is an escape and not the end of a
    literal. A backslash escape inside E'...', or inside any literal once standard_conforming_strings is off, is
    NOT understood here, nor by uncommented() upstream, which would already have misread the text. No
    migration in the set has either (checked 18 Oct 2026: the only E'' literals are two platform files,
    neither with a backslash-escaped quote, and no file names standard_conforming_strings). Nor is a
    dollar-quoted literal (`comment on ... is $$it's$$`) understood: the apostrophe would open a literal that swallows
    the statements after it, so a reader would miss them, never invent one. None in the set (checked 18 Oct 2026)."""
    out, i, n = [], 0, len(sql)
    while i < n:
        if sql[i] != "'":
            out.append(sql[i])
            i += 1
            continue
        j = i + 1
        while j < n:
            if sql[j] == "'":
                if j + 1 < n and sql[j + 1] == "'":
                    j += 2
                    continue
                break
            j += 1
        out.append("'" + ''.join(c if c == '\n' else ' ' for c in sql[i + 1:j]) + "'")
        i = j + 1
    return ''.join(out)


_QUALIFIED = re.compile(r'^(?:(?:"([^"]+)"|([A-Za-z_0-9]+))\.)?(?:"([^"]+)"|([A-Za-z_0-9]+))$')


def _bare_name(raw):
    """The public-schema name `raw` spells (`name`, `public.name` or `schema.name`, each part optionally quoted), None when
    it names another schema, and UNATTRIBUTED when it is not a spelling this generator can compare with what a file creates:
    a quoted name with a capital or a space, which the CREATE patterns (they read [a-z_0-9] only) can never have recorded as
    the file's own. Reading it as another file's object would put a claim in a header that may be false."""
    m = _QUALIFIED.match(raw.strip())
    if not m:
        return UNATTRIBUTED
    schema = m.group(1) if m.group(1) is not None else (m.group(2).lower() if m.group(2) else None)
    name = m.group(3) if m.group(3) is not None else m.group(4).lower()
    if not re.fullmatch(r'[a-z_0-9]+', name):
        return UNATTRIBUTED
    return None if schema not in (None, 'public') else name


def _acl_targets(st, verb, link):
    """[(kind, name), ...] for each object a plain GRANT or REVOKE statement names, or [] when it is not that shape.

    `revoke [grant option for] <privileges> on [<kind>] <objects> from <roles> [cascade|restrict]` and
    `grant <privileges> on [<kind>] <objects> to <roles> [with grant option] [granted by <role>]`; `verb` is what comes
    off the front and `link` is what ends the object list. A table, a type, a sequence or a function is named (a
    function by the part before its argument list); `all ... in schema` is (kind, None), which no migration owns because
    it reaches every object there; the kinds in _UNATTRIBUTABLE are (kind, UNATTRIBUTED), because nothing here can say
    whether the file created the object. A grant of one role to another has no `on` and is []. A name is read by
    _bare_name, so one in another schema is None and one it cannot compare is UNATTRIBUTED."""
    body = re.sub(verb, '', st.strip().rstrip(';').strip(), flags=re.I)
    i = top_level(body, r'\son\s')
    if i is None:
        return []
    rest = re.sub(r'^on\s+', '', body[i:].lstrip(), flags=re.I)
    j = top_level(rest, link)
    if j is None:
        return []
    objs_txt = rest[:j]
    m = _ACL_KIND.match(objs_txt)
    kind = re.sub(r'\s+', ' ', m.group(1).lower()) if m else 'table'
    if m:
        objs_txt = objs_txt[m.end():]
    if kind in ('function', 'procedure', 'routine'):
        # One signature per top-level comma, and the name is what precedes its first `(` (or the whole piece
        # when the statement leaves the argument list out, which postgres allows for a unique name). Splitting
        # first is what keeps `varchar(50)` and `numeric(12,2)` inside a signature from being read as
        # functions of their own. A name in another schema is (kind, None): not one this file creates.
        return [(kind, _bare_name(piece.split('(')[0])) for piece in split_top(objs_txt)]
    if kind in ('table', 'type', 'sequence'):
        return [(kind, _bare_name(o)) for o in split_top(objs_txt)]
    if kind in _UNATTRIBUTABLE:
        return [(kind, UNATTRIBUTED)]
    return [(kind, None)]


def parse_revoke(st):
    """[(kind, name), ...] for each object a plain REVOKE statement names, or [] when it is not that shape (_acl_targets)."""
    return _acl_targets(st, r'^revoke\s+(?:grant\s+option\s+for\s+)?', r'\sfrom\s')


def parse_grant(st):
    """[(kind, name), ...] for each object a plain GRANT statement names, or [] when it is not that shape (_acl_targets).

    Table grants come back too; grants_not_owned leaves them to the machinery that already reverses or declares them.
    `revoke grant option for ...` contains the word and has no `to`, so it is []."""
    return _acl_targets(st, r'^grant\s+', r'\sto\s')


_COLUMN_SEQUENCE = re.compile(r'\b(?:small|big)?serial\b|\bgenerated\s+(?:always|by\s+default)\s+as\s+identity\b', re.I)


def _column_sequences(tbl, column_defs):
    """`<table>_<column>_seq` for each column definition that says serial, bigserial or identity."""
    out = set()
    for col_def in column_defs:
        col = re.match(r'"?([a-z_][a-z_0-9]*)"?\s+(.*)$', col_def, re.I | re.S)
        if col and _COLUMN_SEQUENCE.search(col.group(2)):
            out.add(f"{tbl}_{col.group(1).lower()}_seq")
    return out


def owned_sequences(f, owned):
    """The sequences f brings into being: one per serial, bigserial or identity column of a table f creates, in its CREATE
    TABLE or added to it by ALTER TABLE ... ADD COLUMN, which postgres names `<table>_<column>_seq`, and any f CREATEs
    outright. Dropping the table drops the first kind with its privileges and its comment, so a grant or a comment on one is
    not a change to an object f does not own.

    The name is built here, not read from the catalogue, and postgres shortens a long one. No sequence in the set is
    near 63 bytes. A sequence whose name starts with one of f's own names and that none of the above explains is not
    counted either way (_classify): it may be f's, in a form this does not read."""
    s = blank_literals(executed(stripped(f)))
    out = {m.group(1).lower() for m in re.finditer(
        r'create\s+sequence\s+(?:if\s+not\s+exists\s+)?(?:"?public"?\.)?"?([a-z_0-9]+)', s, re.I)}
    for m in re.finditer(CREATE['table'], s, re.I):
        tbl = m.group(1).lower()
        open_at = s.find('(', m.end())
        if tbl not in owned or open_at < 0:
            continue
        close = next((i for i, ch, depth in walk(s, open_at) if ch == ')' and depth == 1), None)
        if close is not None:
            out |= _column_sequences(tbl, split_top(s[open_at + 1:close]))
    for m in re.finditer(r'alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(?:"?public"?\.)?"?([a-z_0-9]+)"?\s', s, re.I):
        if m.group(1).lower() in owned:
            for clause in split_top(body_at(s, m.end())):
                add = re.match(r'add\s+(?:column\s+)?(?:if\s+not\s+exists\s+)?(.*)$', clause, re.I | re.S)
                if add:
                    out |= _column_sequences(m.group(1).lower(), [add.group(1)])
    return out


def _creates_here(s, name):
    """Does the migration text `s` create something called `name`, in any spelling: quoted, UNLOGGED, TEMP, a materialized
    view? The CREATE patterns in lib/migration_scan.py read the common spellings only, so an object a file creates in another
    one is not in `owned`, and reading it as somebody else's would put a claim in a header that is false. Wider than those
    patterns on purpose; what it rescues is not dropped by the file's reverse, which the rehearsal reports as a leftover.
    It also takes an `if not exists` re-creation of an earlier file's object for the file's own, so a comment on that object
    is not counted: the safe direction, the header keeps the old sentence."""
    return re.search(
        r'\bcreate\s+(?:or\s+replace\s+)?(?:(?:global\s+|local\s+)?(?:temp|temporary)\s+|unlogged\s+|recursive\s+)?'
        r'(?:table|(?:materialized\s+)?view|type|domain|sequence|function|procedure|aggregate)\s+'
        r'(?:if\s+not\s+exists\s+)?(?:"?public"?\.)?"?' + re.escape(name) + r'"?(?![A-Za-z_0-9])', s, re.I) is not None


def _classify(f, owned, targets):
    """(the (kind, name) in `targets` that f does not create, the kinds this cannot attribute), each sorted and unique.

    An object is f's own when its name is in `owned` or f's text creates it in any spelling (_creates_here), and a sequence
    also when owned_sequences says so. The count is only of what is positively not f's: None is a name in another schema, a
    name the file does not mention is another file's. What cannot be told is not counted but reported: a name this cannot
    compare (UNATTRIBUTED), a kind with no CREATE pattern, and a sequence named after one of f's own objects that no column of
    f explains, which f may own in a form this does not read. A header that says f leaves something behind has to be sure."""
    s = blank_literals(executed(stripped(f)))
    seqs = owned_sequences(f, owned) if any(k == 'sequence' for k, _ in targets) else set()
    counted, unattributed = set(), set()
    for kind, nm in targets:
        if nm == UNATTRIBUTED:
            unattributed.add(kind)
        elif nm is not None and (nm in owned or _creates_here(s, nm) or (kind == 'sequence' and nm in seqs)):
            continue
        elif kind == 'sequence' and nm is not None and any(nm.startswith(o + '_') for o in owned):
            unattributed.add(kind)
        else:
            counted.add((kind, nm))
    return sorted(counted, key=lambda kn: (kn[0], kn[1] or '')), sorted(unattributed)


def _revokes_in(f):
    """Every (kind, name) the plain REVOKE statements f RUNS name: literals blanked (blank_literals), function bodies
    and comments already gone (executed, stripped). A DO block runs, so it is read."""
    out = []
    for st in statements(blank_literals(executed(stripped(f))), 'revoke'):
        out.extend(parse_revoke(st))
    return out


def _grants_in(f):
    """Every (kind, name) the plain GRANT statements f RUNS name, read the way _revokes_in reads revokes."""
    out = []
    for st in statements(blank_literals(executed(stripped(f))), 'grant'):
        out.extend(parse_grant(st))
    return out


def revokes_not_owned(f, owned):
    """(kind, name) for every object f REVOKES a privilege on and does not also create. Sorted, unique.

    The half of the per-file question ALTERED cannot answer, because a revoke is not a thing a file
    leaves behind, it is a thing a file takes away. f's own reverse drops what f creates and takes the
    privileges with it; it has no rule for a REVOKE, and cannot have one: a migration does not record who
    held a privilege before it ran, and granting back one that was never held would leave more access than
    the baseline had. So a file that revokes anything it does not create has a reverse that does not put
    the schema back, wherever the privilege was held, and its header must not say it does.

    Read from the statements a migration RUNS (executed), with literals blanked, and only the plain shape
    parse_revoke reads. A revoke it does not recognise, or cannot attribute (revokes_unattributed), is not
    counted, which leaves the header as it was before this existed: the failure mode of a gap is the old
    sentence, never a new false one."""
    return _classify(f, owned, _revokes_in(f))[0]


def revokes_unattributed(f, owned):
    """The kinds of object f REVOKES on that nothing here can attribute (see _classify), sorted, unique."""
    return _classify(f, owned, _revokes_in(f))[1]


def grants_not_owned(f, owned):
    """(kind, name) for every object f GRANTS a privilege on and does not also create, tables apart. Sorted, unique.

    The mirror of revokes_not_owned, and a header fact for the same reason. f's own reverse drops what f creates and
    takes the privileges with it (section 3), and it revokes the table privileges f granted on a platform table (2d),
    but it has no rule for a privilege on a FUNCTION, a type or a sequence an earlier migration owns. The grant stays,
    which is the direction a rollback must not be wrong in: a role that did not hold the privilege beforehand holds it
    afterwards. It cannot simply revoke it either, because it cannot tell whether the role held it before the file ran,
    and revoking one that was held takes away access the baseline had.

    A table is left out because the machinery already has it: ALTERED's grant pattern declares a table an earlier
    domestic migration owns, and 2d revokes what a platform table was granted. That pattern reads `grant ... on table`
    and nothing else, which is why a grant on a function fell into the empty case and its header said the schema comes
    back exactly. Read from the statements a migration RUNS, with literals blanked, as revokes_not_owned is."""
    return _classify(f, owned, [t for t in _grants_in(f) if t[0] != 'table'])[0]


def grants_unattributed(f, owned):
    """The kinds of object f GRANTS on that nothing here can attribute (see _classify), sorted, unique."""
    return _classify(f, owned, [t for t in _grants_in(f) if t[0] != 'table'])[1]


# What a COMMENT ON names. Longest first, so `foreign table` is not read as `table` and `event trigger` is not read as
# `trigger`. Only the kinds in _COMMENT_ATTRIBUTABLE have an owner this generator can read; any other is UNATTRIBUTED.
_COMMENT_KIND = re.compile(
    r'(materialized\s+view|foreign\s+table|foreign\s+data\s+wrapper|event\s+trigger|operator\s+class|operator\s+family'
    r'|text\s+search\s+\w+|access\s+method|large\s+object|procedural\s+language'
    r'|table|view|column|function|procedure|routine|aggregate|type|domain|index|constraint|policy|trigger|rule'
    r'|schema|sequence|extension|role|database|tablespace|language|cast|collation|conversion|operator'
    r'|publication|server|statistics|subscription|transform)\s+', re.I)
_COMMENT_ATTRIBUTABLE = ('table', 'view', 'type', 'sequence', 'function', 'procedure', 'routine', 'column',
                         'constraint', 'policy', 'trigger', 'rule', 'index')


def parse_comment(st):
    """(kind, name, child) for a plain `COMMENT ON <kind> <object> IS ...` statement, or None when it is not that shape.

    `name` is who owns the thing commented on, which is what attribution needs: the table for a column, a constraint, a
    policy, a trigger or a rule; the object itself otherwise (a function by the part before its argument list, as in
    _acl_targets). `child` is the constraint, policy, trigger, rule or index commented on, else None. A name is read by
    _bare_name, so one in another schema is None; a kind this generator cannot attribute, and a name it cannot compare,
    are UNATTRIBUTED."""
    body = re.sub(r'^comment\s+on\s+', '', st.strip().rstrip(';').strip(), flags=re.I)
    m = _COMMENT_KIND.match(body)
    if not m:
        return None
    kind = re.sub(r'\s+', ' ', m.group(1).lower())
    rest = body[m.end():]
    j = top_level(rest, r'\sis\s')
    if j is None:
        return None
    if kind not in _COMMENT_ATTRIBUTABLE:
        return kind, UNATTRIBUTED, None
    target = rest[:j].strip()
    if kind in ('function', 'procedure', 'routine'):
        return kind, _bare_name(target.split('(')[0]), None
    if kind == 'column':
        mm = re.match(r'^(.+)\.(?:"[^"]+"|[A-Za-z_0-9]+)$', target)         # the table is everything before the last dot
        return kind, _bare_name(mm.group(1)) if mm else UNATTRIBUTED, None
    if kind in ('constraint', 'policy', 'trigger', 'rule'):
        if re.search(r'\son\s+domain\s', target, re.I):
            return kind, UNATTRIBUTED, None
        mm = re.match(r'^("[^"]+"|[^\s"]+)\s+on\s+(.+)$', target)
        return (kind, _bare_name(mm.group(2)), mm.group(1).strip('"')) if mm else (kind, UNATTRIBUTED, None)
    name = _bare_name(target)
    return kind, name, (name if kind == 'index' and name not in (None, UNATTRIBUTED) else None)


def _comments_in(f):
    """Every (kind, name, child) the plain COMMENT ON statements f RUNS name, read the way _revokes_in reads revokes."""
    out = []
    for st in statements(blank_literals(executed(stripped(f))), 'comment'):
        parsed = parse_comment(st)
        if parsed:
            out.append(parsed)
    return out


def _created_here(s, kind, child, table):
    """Does the migration text `s` itself create the policy, trigger, constraint, rule or index called `child`? A comment
    on one it creates goes with it: the reverse drops the policy or the trigger by name or by cascade and the table takes
    the rest, or the ALTERED list already names the object it hangs from."""
    c = re.escape(child)
    pat = {
        'policy': r'create\s+policy\s+"?%s"?\s+on\s+(?:"?public"?\.)?"?%s"?\b' % (c, re.escape(table or '')),
        'trigger': (r'create\s+(?:or\s+replace\s+)?(?:constraint\s+)?trigger\s+"?%s"?\b[^;]*?\bon\s+(?:"?public"?\.)?"?%s"?\b'
                    % (c, re.escape(table or ''))),
        # `add constraint c` or `, constraint c` / `( constraint c` inside a CREATE TABLE; not the bare word, which the
        # COMMENT ON CONSTRAINT statement being asked about contains itself
        'constraint': r'(?:\badd\s+|[,(]\s*)constraint\s+"?%s"?\b' % c,
        'rule': r'create\s+(?:or\s+replace\s+)?rule\s+"?%s"?\b' % c,
        # an index is the file's when it creates one by that name, or a constraint of that name: postgres names the index of
        # a unique or primary key constraint after the constraint
        'index': (r'(?:create\s+(?:unique\s+)?index\s+(?:concurrently\s+)?(?:if\s+not\s+exists\s+)?(?:"?public"?\.)?"?%s"?\b'
                  r'|(?:\badd\s+|[,(]\s*)constraint\s+"?%s"?\b)' % (c, c)),
    }[kind]
    return re.search(pat, s, re.I) is not None


def _comment_classify(f, owned):
    """(the (kind, name) f COMMENTS ON that it does not create, the kinds this cannot attribute); see comments_not_owned."""
    s = blank_literals(executed(stripped(f)))
    seqs = owned_sequences(f, owned)
    counted, unattributed = set(), set()
    for kind, nm, child in _comments_in(f):
        if nm == UNATTRIBUTED:
            unattributed.add(kind)
        elif nm is not None and (nm in owned or _creates_here(s, nm) or (kind == 'sequence' and nm in seqs)):
            continue
        elif kind == 'sequence' and nm is not None and any(nm.startswith(o + '_') for o in owned):
            unattributed.add(kind)
        elif kind == 'index':
            # whose index it is depends on how postgres named it (after a constraint, or table_columns_idx for one the file
            # did not name), and only the first of those can be read here: an index the file does not create by name is
            # not attributed, however it is spelled
            if nm is None:
                counted.add((kind, nm))
            elif not _created_here(s, 'index', child, nm):
                unattributed.add(kind)
        elif child is not None and _created_here(s, kind, child, nm):
            continue
        else:
            counted.add((kind, nm))
    return sorted(counted, key=lambda kn: (kn[0], kn[1] or '')), sorted(unattributed)


def comments_not_owned(f, owned):
    """(kind, name) for every object f COMMENTS ON and does not also create. Sorted, unique; `name` is the owner, so a
    column is its table.

    A comment is replaced, not added to: the text an earlier migration put there is gone, and this generator has no rule
    that puts it back (section 5b replays a config cell's UPDATEs to do that; it does not replay comments). The
    rehearsal cannot notice either, because lib/schema-dump.sh never reads pg_description. So the reverse leaves this
    file's text where the baseline had the earlier one, or none, and the header of a file with nothing else to declare
    must not say the schema comes back exactly.

    Not counted, because the reverse takes the comment with its object: one on something f creates; one on a sequence f's
    own tables bring (owned_sequences); one on a policy, trigger, constraint or rule f itself creates. An index is never
    counted: whether it is f's depends on how postgres named it, so one that f does not create by name is reported
    (comments_unattributed) and not guessed at. Read from the statements a migration RUNS, with literals blanked, as
    revokes_not_owned is."""
    return _comment_classify(f, owned)[0]


def comments_unattributed(f, owned):
    """The kinds of object f COMMENTS ON that nothing here can attribute (see _comment_classify), sorted, unique."""
    return _comment_classify(f, owned)[1]


def _unparsed(f, keyword, parse, has_shape):
    """The first 60 characters of every statement the keyword found, that has the shape `has_shape` says it should and that
    `parse` could not read. A statement written in a way the parsers do not know (no space before `to`, `from` or `is`) is
    otherwise dropped without a word, and the header of a file that has one keeps the old sentence."""
    return [re.sub(r'\s+', ' ', st.strip())[:60]
            for st in statements(blank_literals(executed(stripped(f))), keyword)
            if has_shape(st) and not parse(st)]


def _acl_shaped(st, verb):
    """Does this GRANT or REVOKE statement say `on` at its top level? One that does not is a role granted to a role."""
    return top_level(re.sub(verb, '', st.strip().rstrip(';').strip(), flags=re.I), r'\son\s') is not None


def revokes_unparsed(f):
    """Statements that begin at a REVOKE and name an object, and that parse_revoke could not read."""
    return _unparsed(f, 'revoke', parse_revoke, lambda st: _acl_shaped(st, r'^revoke\s+(?:grant\s+option\s+for\s+)?'))


def grants_unparsed(f):
    """Statements that begin at a GRANT and name an object, and that parse_grant could not read. The word also begins the
    tail of `with grant option` and of `revoke grant option for`, which are not statements."""
    return _unparsed(f, 'grant', parse_grant,
                     lambda st: not st.strip().lower().startswith('grant option') and _acl_shaped(st, r'^grant\s+'))


def comments_unparsed(f):
    """Statements that begin `comment on` and that parse_comment could not read, and any whose text is dollar-quoted
    (`comment on ... is $$...$$`): blank_literals does not know that quoting, so an apostrophe in the text would open a
    literal that swallows the statements after it. A column called comment is not a statement."""
    heads = _unparsed(f, 'comment', parse_comment, lambda st: re.match(r'comment\s+on\s', st.strip(), re.I) is not None)
    heads += [re.sub(r'\s+', ' ', m.group(0))[:60] for m in re.finditer(
        r"\bcomment\s+on\b[^;']*?\bis\s+\$[A-Za-z_0-9]*\$", blank_literals(executed(stripped(f))), re.I)]
    return heads


def object_text(pairs):
    """`kind public.name` for each (kind, name) the readers above return, for the generator's own summary. A column, a
    constraint, a policy, a trigger or a rule is named by its table."""
    return [f"{k} of public.{n}" if n and k in ('column', 'constraint', 'policy', 'trigger', 'rule')
            else f"{k} public.{n}" if n else k for k, n in pairs]


# The CLEANROOM.md section the "does not put back" header points at, by name. Renaming it means renaming it here.
NOT_PUT_BACK_SECTION = 'Files whose reverse puts nothing back'


def _wrapped(text):
    """`text` as comment lines, wrapped at the width the first of these blocks was written at by hand, so that block's
    text did not move when it was generated this way. No hyphen or long-word breaking: GRANT-BRIDGE.sql stays whole.
    A no-break space in `text` is kept off a line break and comes out as a plain space, which is how the section name the
    header points at stays on one line, where a reader looking for it can find it."""
    return textwrap.fill(text, width=102, initial_indent='-- ', subsequent_indent='-- ',
                         break_long_words=False, break_on_hyphens=False).replace('\u00a0', ' ') + '\n'


def not_put_back_block(revoked_x, granted_x, commented_x):
    """The header block of a file that changes objects it does not create in ways its reverse has no rule for.

    One paragraph for each kind of change the generator can see (revoked, granted, commented), the first under the
    heading, then a closing one that says the list is not complete and where the rehearsal's side of it is written down.
    Nothing is named but the kinds; the objects are in the migration and in the generator's own summary.

    NOT a `leaves` line, deliberately: the per-file rehearsal reads those as objects it must find altered and fails a
    declaration nothing in the fingerprint backs (UNWITNESSED), and the fingerprint holds no function privilege and no
    comment, and nothing about a privilege no baseline held. So no line here has the shape of a declaration the readers in
    lib/declared-tolerance.sh look for, which selftest_header checks."""
    def kinds(xs):
        return ', '.join(sorted({k for k, _ in xs}))
    paras = []
    if revoked_x:
        paras.append(
            "this file REVOKES privileges on objects it does not create, and this reverse undoes none of it. It cannot tell "
            "whether a role held a privilege before the file ran, and granting one that was never held would leave MORE "
            "access than the baseline had, the one direction a rollback must not be wrong in. So wherever a role held the "
            "privilege beforehand (the platform's own migrations, GRANT-BRIDGE.sql or a project's default privileges, for "
            "example) it is still revoked after this reverse, and the schema is NOT back as it was beforehand there. Where "
            "no role held it, that privilege needs nothing put back.")
    if granted_x:
        paras.append(
            ("this file" if not paras else "AND this file also") + " GRANTS privileges on objects it does not create "
            f"({kinds(granted_x)}), and this reverse takes none of them back. It cannot tell whether a role held a "
            "privilege before the file ran, and revoking one that was held would take away access the baseline had. So "
            "wherever a role did NOT hold the privilege beforehand it still holds it after this reverse, which is MORE "
            "access than the baseline had, the one direction a rollback must not be wrong in, and the schema is NOT back "
            "as it was beforehand there. Where a role already held it, the grant changed nothing. The per-file rehearsal "
            "cannot see it: its fingerprint holds privileges on tables and columns only, so it can neither confirm nor "
            "refute what a reverse does about it.")
    if commented_x:
        paras.append(
            ("this file" if not paras else "AND this file also") + " runs COMMENT ON for objects it does not create "
            f"({kinds(commented_x)}), and this reverse leaves each comment as this file wrote it. It does not put the "
            "comment it replaced back, so after this reverse the catalogue carries this file's text where the baseline "
            "carried the earlier one, or none, and the schema is NOT back as it was beforehand there. A comment changes no "
            "access. The per-file rehearsal cannot see it: its fingerprint holds no comment, so it can neither confirm "
            "nor refute what a reverse does about it.")
    if not paras:
        return ""
    paras.append(
        "This is the part that is known, not an inventory: the generator does not model everything a file does to an "
        "object it does not own (a DROP, or a GRANT of one role to another, for example). What the per-file rehearsal "
        "reports in each case is in docs/CLEANROOM.md, " + f'under "{NOT_PUT_BACK_SECTION}".'.replace(' ', '\u00a0'))
    # The first paragraph carries the heading; each is set off by a bare comment line, as the other blocks are.
    paras[0] = "WHAT THIS REVERSE DOES NOT PUT BACK: " + paras[0]
    return ''.join("--\n" + _wrapped(p) for p in paras)


def altered_block_for(altered_x, revoked_x=(), granted_x=(), commented_x=(), irreversible_x=()):
    """The header block that says what a per-file reverse does not undo among the objects its migration does not own, or ''
    for the combined file (altered_x None).

    Four cases, and the last is the only one allowed to say the schema comes back exactly:
      · something is ALTERED and left: the `leaves` declarations the rehearsal reads back, and after them the
        not_put_back_block for whatever the file also revokes, grants or comments on that those lines do not name;
      · nothing is, but the file revokes, grants or comments on an object it does not create: not_put_back_block;
      · nothing is, but the file adds enum labels to types it does not drop: those are declared further down and they
        stay, so the sentence below would contradict its own header (row level security left on is never this case:
        `alter table t enable row level security` on a table the file does not create is an ALTERED object itself);
      · nothing the generator knows of stays: the sentence."""
    if altered_x is None:
        return ""
    if altered_x:
        lines = []
        for nm in sorted(altered_x):
            who = first_owner.get(nm) or (
                "THE PLATFORM - nothing in the domestic down path removes this"
                if nm in theirs['table'] or nm in theirs['view']
                else "NOBODY - unattributed, look at this")
            lines.append("--   leaves public.%s [%s] <- %s"
                         % (nm, ', '.join(sorted(altered_x[nm])), who))

        def unnamed(xs):
            # A grant or a comment on an object the list above names is part of what the file did to it, and is declared
            # there. One on any other object is not, and the list says nothing about it.
            return [(k, n) for k, n in xs if n is None or n not in altered_x]
        return (
            "--\n"
            "-- WHAT THIS FILE ALTERS BUT DOES NOT OWN. Every object below is created by an EARLIER\n"
            "-- migration, and this reverse DOES NOT UNDO what this file did to it. That cuts both ways:\n"
            "-- a column, constraint, index or policy this file ADDED stays, and anything it DROPPED\n"
            "-- stays dropped. It comes off, or back, when THAT file's own reverse drops the object\n"
            "-- outright. These are the only schema differences the per-file rehearsal tolerates for\n"
            "-- this file, and it demands every one of them actually show up:\n"
            + '\n'.join(lines) + "\n"
            + not_put_back_block(unnamed(revoked_x), unnamed(granted_x), unnamed(commented_x)))
    if revoked_x or granted_x or commented_x:
        # A file that only REVOKES, GRANTS or COMMENTS on what it does not create. Nothing is declared above, and the
        # sentence below used to be the empty case's: "puts the schema back exactly as it was beforehand", which is
        # false here. The reverse of a revoke is a re-grant and the reverse of a grant is a revoke, and this generator
        # can write neither: the file does not record who held the privilege, and getting it wrong is the direction a
        # rollback is not allowed to be wrong in. A comment it replaced is not recorded where this reads. So the
        # reverse is an honest no-op and the header says what that means instead of the opposite.
        return not_put_back_block(revoked_x, granted_x, commented_x)
    if irreversible_x:
        return "--\n" + _wrapped(
            "WHAT THIS ALTERS BUT DOES NOT OWN: no existing table, view, function, sequence, index, policy or trigger. What "
            "it leaves behind is declared below (enum labels), and it stays, so this reverse does NOT put the schema back "
            "exactly as it was beforehand.")
    return (
        "--\n"
        "-- WHAT THIS ALTERS BUT DOES NOT OWN: nothing. Every object it changes is one it also\n"
        "-- drops, so this reverse puts the schema back exactly as it was beforehand.\n")


def _selftest_file(lines):
    """Write `lines` to a throwaway migration and return (directory handle, path); the caller reads then drops it."""
    import tempfile
    d = tempfile.TemporaryDirectory(prefix='genrev_selftest_')
    path = os.path.join(d.name, 'x.sql')
    open(path, 'w').write('\n'.join(lines) + '\n')
    return d, path


def _selftest_report(group, cases_run, failed):
    print(f"  {group}: {cases_run - failed} passed, {failed} failed")
    return failed


def selftest_revokes():
    """Specimens for the revoke reader, run by `python3 scripts/generate-reverse.py --selftest` (writes nothing).

    The reader decides which headers say the reverse restores nothing, and a wrong answer is silent in
    both directions: it either leaves the false sentence where a revoke is, or puts the new one where
    there is none. So it is shown its cases, each of which a review found or could have."""
    cases = [
        ('revoke select on table public.ai_provider_api_keys from authenticated', [('table', 'ai_provider_api_keys')]),
        ('REVOKE ALL PRIVILEGES ON TABLE "public"."t_a", public.t_b FROM anon, authenticated CASCADE',
         [('table', 't_a'), ('table', 't_b')]),
        ('revoke truncate on public.t_c from anon', [('table', 't_c')]),
        ('revoke grant option for select on table public.t_d from authenticated', [('table', 't_d')]),
        ('revoke execute on function public.f(uuid, text) from authenticated', [('function', 'f')]),
        # a parenthesised type inside a signature is not a function of its own
        ('revoke all on function public.g(varchar(50), numeric(12,2)) from public', [('function', 'g')]),
        ('revoke all on function public.h(character varying(50)) from public', [('function', 'h')]),
        # postgres allows the argument list to be left out when the name is unique
        ('revoke execute on function public.i from authenticated', [('function', 'i')]),
        ('revoke execute on function public.j(uuid), public.k(text) from authenticated', [('function', 'j'), ('function', 'k')]),
        ('revoke execute on function kit.l(uuid) from authenticated', [('function', None)]),
        # a type or a sequence is attributed by name, like a table; a schema cannot be attributed at all
        ('revoke all on type public.x from public', [('type', 'x')]),
        ('revoke usage on schema public from anon', [('schema', UNATTRIBUTED)]),
        ('revoke all on sequence public.s from anon', [('sequence', 's')]),
        ('revoke all on foreign table public.ft from anon', [('foreign table', UNATTRIBUTED)]),
        ('revoke set on parameter work_mem from anon', [('parameter', UNATTRIBUTED)]),
        ('revoke select on all tables in schema public from anon', [('all tables in schema', None)]),
        ('revoke from nobody', []),
        # a name in another schema is not the file's; one that cannot be compared with what a file creates is not attributed
        ('revoke select on table auth.users from anon', [('table', None)]),
        ('revoke select on table "Mixed Case" from anon', [('table', UNATTRIBUTED)]),
        ('revoke select on table "MixedCase" from anon', [('table', UNATTRIBUTED)]),
        ('revoke select on table "Public".t from anon', [('table', None)]),
        # ALTER DEFAULT PRIVILEGES names a kind of object, not an object
        ('revoke execute on functions from public', [('functions', UNATTRIBUTED)]),
    ]
    failed = 0
    for sql, want in cases:
        got = parse_revoke(sql)
        if got != want:
            failed += 1
            print(f"  ✗ parse_revoke({sql!r})\n      want {want}\n      got  {got}")
    d, path = _selftest_file([
        "create function public.own_fn(a varchar(50), b numeric(12,2)) returns void language sql as $$ select 1 $$;",
        "revoke all on function public.own_fn(varchar(50), numeric(12,2)) from public;",
        "-- revoke select on table public.in_a_comment from anon;",
        "comment on table public.t is 'revoke select on table public.in_a_literal from anon';",
        "create function public.caller() returns void language plpgsql as $$ begin",
        "  revoke select on table public.in_a_body from anon; end $$;",
        "do $$ begin revoke select on table public.in_a_do_block from anon; end $$;",
        "revoke select on table public.platform_t from authenticated;",
        "revoke execute on function public.platform_fn from authenticated;",
        "revoke execute on function kit.elsewhere(uuid) from authenticated;",
        "create type public.own_t as enum ('a');",
        "revoke all on type public.own_t from public;",
        "revoke usage on schema public from anon;",
    ])
    with d:
        # own_fn and caller are created here; a revoke on them goes with the file's own reverse. A revoke in a
        # comment, a literal or a function body is not a statement the migration runs. A DO block runs.
        got = revokes_not_owned(path, {'own_fn', 'caller', 'own_t'})
        unattributed = revokes_unattributed(path, {'own_fn', 'caller', 'own_t'})
    want = [('function', None), ('function', 'platform_fn'), ('table', 'in_a_do_block'), ('table', 'platform_t')]
    if got != want:
        failed += 1
        print(f"  ✗ revokes_not_owned\n      want {want}\n      got  {got}")
    if unattributed != ['schema']:
        failed += 1
        print(f"  ✗ revokes_unattributed\n      want ['schema']\n      got  {unattributed}")
    return _selftest_report('revokes', len(cases) + 2, failed)


def selftest_grants():
    """Specimens for the grant reader. A grant on a function is the case that fell into the empty ALTERED list (its grant
    pattern reads `grant ... on table`), and what the reader must not do is as much of the test as what it must: a table
    grant is the other machinery's, a sequence a table brought with it is the file's own, and the word `grant` in a
    comment, a literal, a function body or a `revoke grant option for` is not a grant."""
    cases = [
        ('grant select on table public.t to authenticated', [('table', 't')]),
        ('grant select (id, account_id) on table public.ai_provider_api_keys to authenticated',
         [('table', 'ai_provider_api_keys')]),
        ('grant execute on function public.f(uuid, text) to service_role', [('function', 'f')]),
        ('GRANT EXECUTE ON FUNCTION public.a(uuid), "public"."b"(text) TO authenticated, service_role',
         [('function', 'a'), ('function', 'b')]),
        # a parenthesised type inside a signature is not a function of its own, and `to` is the grantee list's, not a type's
        ('grant all on function public.g(varchar(50), numeric(12,2)) to anon', [('function', 'g')]),
        ('grant execute on function public.i to authenticated', [('function', 'i')]),
        ('grant execute on function kit.l(uuid) to authenticated', [('function', None)]),
        ('grant execute on function public.j(uuid) to authenticated with grant option', [('function', 'j')]),
        ('grant execute on function public.j(uuid) to authenticated granted by postgres', [('function', 'j')]),
        ('grant execute on procedure public.p(int) to authenticated', [('procedure', 'p')]),
        ('grant usage, select on sequence public.s_id_seq to authenticated', [('sequence', 's_id_seq')]),
        ('grant usage on type public.x to anon', [('type', 'x')]),
        ('grant usage on schema public to anon', [('schema', UNATTRIBUTED)]),
        ('grant select on all tables in schema public to anon', [('all tables in schema', None)]),
        ('grant execute on all functions in schema public to authenticated', [('all functions in schema', None)]),
        # a role granted to a role has no `on`; the tail of a revoke is not a grant
        ('grant authenticated to postgres', []),
        ('grant option for select on public.t from authenticated', []),
        ('grant execute on function public."Odd Name"(uuid) to anon', [('function', UNATTRIBUTED)]),
        ('grant select on tables to anon', [('tables', UNATTRIBUTED)]),
    ]
    failed = 0
    for sql, want in cases:
        got = parse_grant(sql)
        if got != want:
            failed += 1
            print(f"  ✗ parse_grant({sql!r})\n      want {want}\n      got  {got}")
    d, path = _selftest_file([
        "create table public.own_t (id bigserial primary key, note text);",
        "create table public.own_i (id bigint generated by default as identity primary key, n int);",
        "create table public.own_g (id uuid primary key, n int, doubled int generated always as (n * 2) stored);",
        "alter table public.own_t add column added bigint generated always as identity;",
        "create function public.own_fn(a uuid) returns void language sql as $$ select 1 $$;",
        "grant usage, select on sequence public.own_t_id_seq to authenticated;",
        "grant usage on sequence public.own_i_id_seq to authenticated;",
        "grant usage on sequence public.own_t_added_seq to authenticated;",
        # named after an object the file owns, and no column the file declares explains it: not counted either way
        "grant usage on sequence public.own_t_mystery_seq to authenticated;",
        "grant usage on sequence public.other_id_seq to authenticated;",
        # created in a spelling the CREATE patterns do not read, so not in `owned`; still the file's
        "create unlogged table \"public\".unread_t (id int);",
        "grant usage on type public.unread_t to authenticated;",
        "grant execute on function public.own_fn(uuid) to authenticated;",
        "grant execute on function public.platform_fn(uuid) to authenticated;",
        "grant execute on function public.platform_fn2 to service_role;",
        "grant execute on function kit.elsewhere(uuid) to anon;",
        "grant select on table public.platform_t to authenticated;",
        "grant usage on schema public to anon;",
        "-- grant execute on function public.in_a_comment() to anon;",
        "comment on table public.platform_t is 'grant execute on function public.in_a_literal() to anon';",
        "create function public.caller() returns void language plpgsql as $$ begin",
        "  grant execute on function public.in_a_body() to anon; end $$;",
        "do $$ begin grant execute on function public.in_a_do_block() to anon; end $$;",
        "revoke grant option for select on public.platform_t from authenticated;",
    ])
    with d:
        owned = {'own_t', 'own_i', 'own_g', 'own_fn', 'caller'}
        got = grants_not_owned(path, owned)
        unattributed = grants_unattributed(path, owned)
        seqs = owned_sequences(path, {'own_t', 'own_i', 'own_g'})
    want = [('function', None), ('function', 'in_a_do_block'), ('function', 'platform_fn'),
            ('function', 'platform_fn2'), ('sequence', 'other_id_seq')]
    if got != want:
        failed += 1
        print(f"  ✗ grants_not_owned\n      want {want}\n      got  {got}")
    if unattributed != ['schema', 'sequence']:
        failed += 1
        print(f"  ✗ grants_unattributed\n      want ['schema', 'sequence']\n      got  {unattributed}")
    if seqs != {'own_t_id_seq', 'own_i_id_seq', 'own_t_added_seq'}:
        failed += 1
        print(f"  ✗ owned_sequences\n      want {{'own_i_id_seq', 'own_t_added_seq', 'own_t_id_seq'}}\n      got  {seqs}")
    return _selftest_report('grants', len(cases) + 3, failed)


def selftest_comments():
    """Specimens for the comment reader. A comment on what the file creates goes with it; one on anything else replaces a
    text this generator cannot put back, so the cases that matter are the boundary: a column is its table's, a policy or
    a constraint the file itself creates is its own, an index a primary key brings is its own, and a comment in a comment,
    a literal or a function body is not a statement."""
    cases = [
        ("comment on table public.master_shipments is ' '", ('table', 'master_shipments', None)),
        ("comment on column public.customer_invoices.cancel_reason is ' '", ('column', 'customer_invoices', None)),
        ('comment on column "public"."t"."c" is \' \'', ('column', 't', None)),
        ("comment on column t.c is ' '", ('column', 't', None)),
        ("comment on column kit.t.c is ' '", ('column', None, None)),
        ("comment on function public.f(uuid, text) is ' '", ('function', 'f', None)),
        ("comment on function public.g(varchar(50), numeric(12,2)) is ' '", ('function', 'g', None)),
        ("comment on function public.i is ' '", ('function', 'i', None)),
        ("comment on function kit.l(uuid) is ' '", ('function', None, None)),
        ("comment on view public.v is ' '", ('view', 'v', None)),
        ("comment on type public.e is ' '", ('type', 'e', None)),
        ("comment on sequence public.s_id_seq is ' '", ('sequence', 's_id_seq', None)),
        ("comment on policy \"p_select\" on public.customer_relationships is ' '",
         ('policy', 'customer_relationships', 'p_select')),
        ("comment on policy \"two words\" on public.t is ' '", ('policy', 't', 'two words')),
        ("comment on constraint c1 on public.lr_documents is ' '", ('constraint', 'lr_documents', 'c1')),
        ("comment on constraint c on domain public.d is ' '", ('constraint', UNATTRIBUTED, None)),
        ("comment on trigger trg on public.t is ' '", ('trigger', 't', 'trg')),
        ("comment on index public.drivers_account_user_uq is ' '",
         ('index', 'drivers_account_user_uq', 'drivers_account_user_uq')),
        ("comment on schema public is ' '", ('schema', UNATTRIBUTED, None)),
        ("comment on materialized view public.mv is ' '", ('materialized view', UNATTRIBUTED, None)),
        ("comment on extension pgcrypto is ' '", ('extension', UNATTRIBUTED, None)),
        ("comment on table public.t is null", ('table', 't', None)),
        ("comment text", None),
        # a quoted column name is not the end of the table's name, and a name that cannot be compared is not attributed
        ("comment on column public.own.\"Two Words\" is ' '", ('column', 'own', None)),
        ("comment on table public.\"Two Words\" is ' '", ('table', UNATTRIBUTED, None)),
        ("comment on table auth.users is ' '", ('table', None, None)),
    ]
    failed = 0
    for sql, want in cases:
        got = parse_comment(sql)
        if got != want:
            failed += 1
            print(f"  ✗ parse_comment({sql!r})\n      want {want}\n      got  {got}")
    d, path = _selftest_file([
        "create table public.own_t (id bigserial primary key, note text);",
        "create function public.own_fn(a uuid) returns void language sql as $$ select 1 $$;",
        "create view public.own_v as select 1 as one;",
        "comment on table public.own_t is 'x';",
        # the word in a literal is prose: an owned table's comment that quotes another statement
        "comment on table public.own_t is 'comment on table public.in_a_literal is nothing';",
        "comment on column public.own_t.note is 'x';",
        "comment on function public.own_fn(uuid) is 'x';",
        "comment on view public.own_v is 'x';",
        "comment on sequence public.own_t_id_seq is 'x';",
        "alter table public.own_t add column added bigint generated always as identity;",
        "comment on sequence public.own_t_added_seq is 'x';",
        "comment on sequence public.own_t_mystery_seq is 'x';",
        "create unlogged table public.unread_t (id int);",
        "comment on table public.unread_t is 'x';",
        "comment on table public.platform_t is 'x';",
        "comment on column public.platform_t.c is 'x';",
        "comment on column public.platform_t.d is 'x';",
        "comment on function public.platform_fn(uuid) is 'x';",
        "comment on function kit.elsewhere(uuid) is 'x';",
        "comment on policy p_old on public.platform_t is 'x';",
        # a policy of that NAME created on another table does not make this one the file's
        "create policy p_same on public.other_t for select using (true);",
        "comment on policy p_same on public.platform_u is 'x';",
        # a trigger of that NAME created on another table does not make this one the file's
        "create trigger trg after insert on public.other_t for each row execute function public.own_fn();",
        "comment on trigger trg on public.platform_t is 'x';",
        "comment on constraint c_old on public.platform_t is 'x';",
        "comment on index public.platform_idx is 'x';",
        "comment on index kit.elsewhere_idx is 'x';",
        # an index the file does not create by name is not attributed, whatever it is called
        "create index on public.own_t (note);",
        "comment on index public.own_t_note_idx is 'x';",
        "comment on index public.own_t_pkey is 'x';",
        "comment on schema public is 'x';",
        "-- comment on table public.in_a_comment is 'x';",
        "create function public.caller() returns void language plpgsql as $$ begin",
        "  comment on table public.in_a_body is 'x'; end $$;",
    ])
    with d:
        owned = {'own_t', 'own_fn', 'own_v', 'caller'}
        got = comments_not_owned(path, owned)
        unattributed = comments_unattributed(path, owned)
    want = [('column', 'platform_t'), ('constraint', 'platform_t'), ('function', None), ('function', 'platform_fn'),
            ('index', None), ('policy', 'platform_t'), ('policy', 'platform_u'), ('table', 'platform_t'),
            ('trigger', 'platform_t')]
    if got != want:
        failed += 1
        print(f"  ✗ comments_not_owned\n      want {want}\n      got  {got}")
    if unattributed != ['index', 'schema', 'sequence']:
        failed += 1
        print(f"  ✗ comments_unattributed\n      want ['index', 'schema', 'sequence']\n      got  {unattributed}")
    # Everything the file creates itself, each on a table it does not own and each with a name no other specimen shares, so that
    # a reader that stops recognising one cannot hide behind a specimen with the same answer. Nothing counted, nothing unsure.
    d, path = _selftest_file([
        "create table public.own_u (id int, code text, constraint own_u_code_uniq unique (code));",
        "create function public.own_fn() returns trigger language plpgsql as $$ begin return new; end $$;",
        "comment on index public.own_u_code_uniq is 'x';",
        "create index own_idx on public.platform_t (id);",
        "comment on index public.own_idx is 'x';",
        "alter table public.platform_w add constraint own_w_uniq unique (code);",
        "comment on index public.own_w_uniq is 'x';",
        "create policy p_new on public.platform_v for select using (true);",
        "comment on policy p_new on public.platform_v is 'x';",
        "alter table public.platform_y add constraint c_new check (true);",
        "comment on constraint c_new on public.platform_y is 'x';",
        "create trigger trg_new after insert on public.platform_x for each row execute function public.own_fn();",
        "comment on trigger trg_new on public.platform_x is 'x';",
    ])
    with d:
        owned = {'own_u', 'own_fn'}
        got, unattributed = comments_not_owned(path, owned), comments_unattributed(path, owned)
    if got or unattributed:
        failed += 1
        print(f"  ✗ what the file creates itself is neither counted nor unattributed\n      got {got} and {unattributed}")
    return _selftest_report('comments', len(cases) + 3, failed)


def selftest_unparsed():
    """The statements the readers find and cannot read are reported, and the ones that are not that shape are not. A statement
    with no space before `to`, `from` or `is` is valid SQL; without this it would be skipped and the old sentence kept."""
    d, path = _selftest_file([
        "grant execute on function public.platform_fn(uuid)to anon;",
        "revoke execute on function public.platform_fn(uuid)from anon;",
        "comment on function public.platform_fn(uuid)is 'x';",
        "grant authenticated to postgres;",
        "revoke authenticated from postgres;",
        "grant select on table public.t to authenticated with grant option;",
        "revoke grant option for select on table public.t from authenticated;",
        "create table public.u (comment text, note text);",
        "comment on table public.u is 'x';",
        # a literal that quotes the pattern is prose, and the statement around it was read
        "comment on table public.u is 'example: comment on x is $$y$$';",
        "comment on table public.u is $$it's dollar-quoted$$;",
    ])
    with d:
        got = (grants_unparsed(path), revokes_unparsed(path), comments_unparsed(path))
        notes = file_notes(path, {'u'}, 'x.sql')
    want = (['grant execute on function public.platform_fn(uuid)to anon'],
            ['revoke execute on function public.platform_fn(uuid)from anon'],
            ["comment on function public.platform_fn(uuid)is ' '", 'comment on table public.u is $$'])
    failed = 0
    if got != want:
        failed += 1
        print(f"  ✗ unparsed statements\n      want {want}\n      got  {got}")
    if (len([n for n in notes if 'cannot read' in n]) != 4 or any('x.sql' not in n for n in notes)
            or len([n for n in notes if 'cannot attribute' in n]) != 0):
        failed += 1
        print(f"  ✗ file_notes should name the four statements it cannot read and nothing it cannot attribute\n      got {notes}")
    d, path = _selftest_file(["grant usage on schema public to anon;", "revoke execute on functions from public;",
                              "comment on schema public is 'x';"])
    with d:
        notes = file_notes(path, set(), 'y.sql')
    if sorted(n.split(',')[0] for n in notes) != ['NOTE: y.sql comments on schema', 'NOTE: y.sql grants on schema',
                                                  'NOTE: y.sql revokes on functions']:
        failed += 1
        print(f"  ✗ file_notes should name the three kinds it cannot attribute\n      got {notes}")
    return _selftest_report('unparsed', 3, failed)


def selftest_header():
    """The wording rules of the per-file header block, as facts that can fail.

    Which sentence a header carries is the whole point of this file's item 7, and it is decided in one place
    (altered_block_for), so this checks that place: the sentence appears only where the generator knows of nothing that
    stays; every other case says what is not put back; and no line of any of them can be read as a declaration by
    lib/declared-tolerance.sh (its four shapes are written out below), which is the UNWITNESSED trap in a line of text.
    It also holds the generator and CLEANROOM.md to the same section name."""
    failed = 0
    ran = 0
    declaration = [re.compile(p) for p in (
        r"^--   leaves public\.[a-z_0-9]+ \[",
        r"^--     [a-z_]+ \+= '[^']+'",
        r"^--     public\.[a-z_0-9]+ RLS stays enabled",
        r"^--     public\.[a-z_0-9]+ [a-z_]+ [A-Z]+ over-revoked")]
    exactly = 'puts the schema back exactly'
    heading = 'WHAT THIS REVERSE DOES NOT PUT BACK'

    def check(label, ok, detail=''):
        nonlocal failed, ran
        ran += 1
        if not ok:
            failed += 1
            print(f"  ✗ {label}" + (f": {detail}" if detail else ""))

    one = {'revoked_x': [('table', 't')], 'granted_x': [('function', 'f')], 'commented_x': [('table', 't')]}
    import itertools
    for picks in itertools.chain.from_iterable(itertools.combinations(one, n) for n in (1, 2, 3)):
        block = altered_block_for({}, **{k: one[k] for k in picks})
        label = '+'.join(p[:-2] for p in picks)
        check(f"{label}: carries the heading once and not the sentence",
              block.count(heading) == 1 and exactly not in block and block.startswith("--\n-- " + heading + ": "))
        check(f"{label}: closes with the section name, whole on one line, and says the list is not complete",
              f'under "{NOT_PUT_BACK_SECTION}".' in block and 'not an inventory' in block)
        check(f"{label}: no line is a declaration the rehearsal reads",
              not any(p.match(line) for line in block.splitlines() for p in declaration))
        check(f"{label}: every line is a comment and none is long",
              all(line.startswith('--') and len(line) <= 110 for line in block.splitlines()))
        check(f"{label}: one paragraph for each kind of change it was given, and none for the others",
              ('REVOKES privileges' in block) == ('revoked_x' in picks)
              and ('GRANTS privileges' in block) == ('granted_x' in picks)
              and ('runs COMMENT ON' in block) == ('commented_x' in picks))
    check("nothing known: the sentence", exactly in altered_block_for({}))
    check("combined file: no block at all", altered_block_for(None, revoked_x=[('table', 't')]) == '')
    labels = altered_block_for({}, irreversible_x=[('t', 'v')])
    check("labels: no sentence, says they are declared below and stay",
          exactly not in labels and 'declared below (enum labels), and it stays' in labels)
    check("labels: no declaration-shaped line",
          not any(p.match(line) for line in labels.splitlines() for p in declaration))
    check("a block names the kinds of object it was given",
          '(function, sequence), and this reverse takes none' in altered_block_for(
              {}, granted_x=[('sequence', 's'), ('function', 'f')])
          and '(column, table), and this reverse leaves each comment' in altered_block_for(
              {}, commented_x=[('table', 't'), ('column', 't')]))
    leaves = altered_block_for({'f': {'redefines'}}, granted_x=[('function', 'f')], commented_x=[('function', 'f')],
                               irreversible_x=[('t', 'v')])
    check("something ALTERED and every grant and comment on it: the leaves lines only",
          '--   leaves public.f [redefines] <- ' in leaves and exactly not in leaves
          and heading not in leaves and 'declared below' not in leaves)
    beside = altered_block_for({'f': {'redefines'}}, granted_x=[('function', 'f'), ('function', 'g')],
                               commented_x=[('function', 'f')], irreversible_x=[('t', 'v')])
    check("something ALTERED and a grant on another object: the same leaves lines, then the block for that one alone",
          beside.startswith(leaves) and beside.count(heading) == 1 and 'GRANTS privileges' in beside
          and 'COMMENT ON' not in beside and exactly not in beside and 'declared below' not in beside
          and not any(p.match(line) for line in beside.splitlines()[len(leaves.splitlines()):] for p in declaration))
    doc = os.path.join(ROOT, 'domestic', 'docs', 'CLEANROOM.md')
    check("CLEANROOM.md has the section the header names",
          os.path.exists(doc) and f"**{NOT_PUT_BACK_SECTION}.**" in open(doc).read(), doc)
    return _selftest_report('header', ran, failed)


def selftest_provable():
    """Specimen histories for the walk behind section 7 (provable_restores). Each is a list of (domestic?, migration lines),
    the last being the file whose reverse is asked about, and the answer is what that reverse puts back. The direction
    that matters is the one a wrong answer goes in: a restore of something the history does not prove leaves MORE access
    than the baseline had, so most cases are ones where the right answer is nothing."""
    grant = 'grant select, insert on table public.t to authenticated, service_role;'
    pol = 'create policy "t_insert" on public.t for insert with check (true);'
    cases = [
        ("a domestic grant revoked later is put back",
         [(True, [grant]), (True, ['revoke insert on table public.t from authenticated;'])],
         [], [('t', 'authenticated', 'insert')]),
        ("a domestic policy dropped later is put back from its own statement",
         [(True, [pol]), (True, ['drop policy if exists "t_insert" on public.t;'])],
         [('t', 't_insert')], []),
        ("an unquoted policy name folds to lower case",
         [(True, ['create policy T_Read on public.t for select using (true);']), (True, ['drop policy t_read on t;'])],
         [('t', 't_read')], []),
        ("a platform grant is not a domestic one",
         [(False, [grant]), (True, ['revoke insert on table public.t from authenticated;'])], [], []),
        ("a platform policy is not a domestic one",
         [(False, [pol]), (True, ['drop policy "t_insert" on public.t;'])], [], []),
        ("a dynamic revoke in between makes every privilege unproven",
         [(True, [grant]), (False, ["do $$ begin execute format('revoke all on table %s from authenticated', 'public.t'); end $$;"]),
          (True, ['revoke insert on table public.t from authenticated;'])], [], []),
        ("a dynamic grant in between proves nothing away",
         [(True, [grant]), (False, ["do $$ begin execute 'grant select on table public.u to anon'; end $$;"]),
          (True, ['revoke insert on table public.t from authenticated;'])], [], [('t', 'authenticated', 'insert')]),
        ("a dynamic policy drop in between makes every policy unproven",
         [(True, [pol]), (True, ["do $$ begin execute format('drop policy %I on public.t', 'x'); end $$;"]),
          (True, ['drop policy "t_insert" on public.t;'])], [], []),
        ("ALTER POLICY in between makes that policy unproven",
         [(True, [pol]), (True, ['alter policy "t_insert" on public.t with check (false);']),
          (True, ['drop policy "t_insert" on public.t;'])], [], []),
        ("DROP ... CASCADE in between makes every policy unproven",
         [(True, [pol]), (True, ['drop function if exists public.f() cascade;']),
          (True, ['drop policy "t_insert" on public.t;'])], [], []),
        ("a table dropped and created again starts with nothing",
         [(True, [grant, pol]), (True, ['drop table public.t;', 'create table public.t (id int);']),
          (True, ['revoke insert on table public.t from authenticated;', 'drop policy "t_insert" on public.t;'])], [], []),
        ("a revoke in between leaves nothing to put back",
         [(True, [grant]), (True, ['revoke insert on public.t from authenticated;']),
          (True, ['revoke insert on table public.t from authenticated;'])], [], []),
        ("revoke all puts back only what was granted",
         [(True, [grant]), (True, ['revoke all on table public.t from authenticated;'])],
         [], [('t', 'authenticated', 'insert'), ('t', 'authenticated', 'select')]),
        ("grant all is every table privilege",
         [(True, ['grant all privileges on public.t to authenticated;']), (True, ['revoke delete on public.t from authenticated;'])],
         [], [('t', 'authenticated', 'delete')]),
        ("a column grant is not a table-wide one",
         [(True, ['grant insert (id) on table public.t to authenticated;']),
          (True, ['revoke insert on table public.t from authenticated;'])], [], []),
        ("revoke grant option for takes no privilege away",
         [(True, [grant]), (True, ['revoke grant option for insert on table public.t from authenticated;'])], [], []),
        ("a schema-wide revoke in between makes every privilege unproven",
         [(True, [grant]), (False, ['revoke all on all tables in schema public from authenticated;']),
          (True, ['revoke insert on table public.t from authenticated;'])], [], []),
        ("a file that drops and creates a policy again has nothing to put back",
         [(True, [pol]), (True, ['drop policy "t_insert" on public.t;', pol.replace('(true)', '(false)')])], [], []),
        ("a file that revokes and grants again has nothing to put back",
         [(True, [grant]), (True, ['revoke insert on table public.t from authenticated;',
                                   'grant insert on table public.t to authenticated;'])], [], []),
        ("a revoke of what nobody granted puts nothing back",
         [(True, ['create table public.t (id int);']), (True, ['revoke insert on table public.t from anon;'])], [], []),
        ("DDL inside a function body does not run",
         [(True, [grant]), (True, ['create function public.f() returns void language plpgsql as $$ begin',
                                   '  revoke insert on table public.t from authenticated; end $$;'])], [], []),
    ]
    failed = 0
    for label, history, want_pols, want_privs in cases:
        dirs, state, last = [], {'pol': {}, 'acl': {}}, None
        try:
            for i, (domestic, lines) in enumerate(history):
                d, path = _selftest_file(lines)
                dirs.append(d)
                events = provable_events(path)
                _EVENTS.pop(path, None)
                if i < len(history) - 1:
                    _apply_events(state, path, events, domestic=domestic)
                else:
                    last = _restorable(state, events, path)
        finally:
            for d in dirs:
                d.cleanup()
        got = ([(t, n) for t, n, _ in last[0]], last[1])
        if got != (want_pols, want_privs):
            failed += 1
            print(f"  ✗ {label}: put back {got}, wanted {(want_pols, want_privs)}")
    return _selftest_report('provable', len(cases), failed)


def selftest_render():
    """render_reverse_sql end to end, for what altered_block_for cannot show: that each list it is given reaches the header,
    that the combined file (altered_x None) gets none of it, and that the title and the SQL are left alone. A wiring slip
    regenerates without a word and every file keeps the old sentence; nothing else in the repository regenerates and diffs."""
    failed = 0
    ours = {'view': [], 'table': [], 'func': [], 'type': []}

    def render(irreversible=(), **kw):
        return render_reverse_sql('-- title', ours, set(), set(), set(), set(), set(), list(irreversible), [], [], **kw)

    cases = [
        ("revoked_x reaches the header", render(altered_x={}, revoked_x=[('table', 't')]), 'REVOKES privileges'),
        ("granted_x reaches the header", render(altered_x={}, granted_x=[('function', 'f')]), 'GRANTS privileges'),
        ("commented_x reaches the header", render(altered_x={}, commented_x=[('table', 't')]), 'runs COMMENT ON'),
        ("irreversible labels reach the header", render(irreversible=[('t', 'v')], altered_x={}), 'declared below (enum labels)'),
        ("nothing known keeps the sentence", render(altered_x={}), 'puts the schema back exactly'),
    ]
    for label, text, needle in cases:
        if needle not in text:
            failed += 1
            print(f"  ✗ {label}: {needle!r} not in the rendered file")
    combined = render(altered_x=None, revoked_x=[('table', 't')], granted_x=[('function', 'f')], commented_x=[('table', 't')])
    if 'DOES NOT PUT BACK' in combined or 'puts the schema back exactly' in combined:
        failed += 1
        print("  ✗ the combined file (altered_x None) carries a per-file block")
    plain, with_block = render(altered_x={}), render(altered_x={}, granted_x=[('function', 'f')])
    if (plain.split('\nbegin;\n', 1)[1] != with_block.split('\nbegin;\n', 1)[1]
            or plain.splitlines()[0] != with_block.splitlines()[0]):
        failed += 1
        print("  ✗ a header block changed the title line or the SQL")
    return _selftest_report('render', len(cases) + 2, failed)


def q(x):
    return "'" + str(x).replace("'", "''") + "'"


def sql_list(xs):
    return ', '.join(q(x) for x in sorted(xs))


def arr(xs):
    """A postgres text[] array literal. `array[]` alone (no elements) cannot have its type
    inferred, which only bites once a per-file reverse has nothing in a given slot - the combined
    REVERSE.sql never hit this because every slot in it is non-empty today."""
    lst = sql_list(xs)
    return f"array[{lst}]" if lst else "array[]::text[]"


def render_reverse_sql(title, ours_x, policies_x, triggers_x, role_perms_x, roles_x, locations_x,
                        irreversible_x, grants_x, rls_x, excl_note=None,
                        restores_x=(), unreversed_x=(), altered_x=None, rows_x=None,
                        declare_overrevoked=False, revoked_x=None, granted_x=None, commented_x=None,
                        index_restores_x=(), policy_restores_x=(), privilege_restores_x=()):
    # A restore on a table THIS file drops outright is pointless, so it is dropped from the list
    # rather than emitted and then discarded by section 2. In the combined REVERSE.sql that is
    # every one of them, because the combined file owns and drops rpt_report_catalogue; in a
    # per-file reverse the table belongs to an earlier migration and the restore is the point.
    restores_x = [r for r in restores_x if r[0] not in ours_x['table']]
    # Each restore reports its own row count. A reverse whose UPDATE matches nothing runs, says
    # success and undoes nothing, which is the failure this whole file exists to avoid; the only
    # way that is visible is to count and say so.
    restore_block = '\n'.join(
        f"    update public.{t} set {c} = {v} where {kc} = {q(kv)};\n"
        f"    get diagnostics n = row_count;\n"
        f"    if n <> 1 then\n"
        f"      raise notice 'reverse: public.{t}.{c} where {kc} = {kv} matched % rows, expected 1', n;\n"
        f"    end if;"
        for t, kc, kv, c, v in restores_x) or "    n := 0;"
    restore_tables = sorted({t for t, _, _, _, _ in restores_x})
    restore_guard = ' and '.join(
        f"to_regclass('public.{t}') is not null" for t in restore_tables) or 'false'
    # Built as a whole paragraph and left out entirely when there is nothing to declare, the way
    # excl_block below already does it. Rendered unconditionally it read "0 UPDATE statements ...
    # does not reverse these:" with nothing after the colon, in every file that has no backfill.
    backfill_block = ""
    if unreversed_x:
        backfill_block = (
            "--\n"
            f"-- AND NEITHER WILL IT REWIND A BACKFILL: {len(unreversed_x)} UPDATE "
            f"{'statement' if len(unreversed_x) == 1 else 'statements'} in this migration\n"
            f"-- {'rewrites' if len(unreversed_x) == 1 else 'rewrite'} whatever rows the"
            " environment happens to hold, so there is no single earlier value\n"
            "-- to restore and this file does not invent one. Reversing the schema does not"
            " reverse these:\n"
            + '\n'.join(f"--     {w}" for w in unreversed_x) + "\n"
        )
    residue = '\n'.join(f"--     {t} += '{v}'" for t, v in irreversible_x)
    rls_note = '\n'.join(f"--     public.{t} RLS stays enabled" for t in sorted(rls_x))
    # TRZ-198. 2d revokes the privileges this set granted on a platform-owned table (except any the
    # platform's own migrations also grant), including one the environment already held from another
    # source, so the rehearsal's baseline-only side differs by exactly those. Declared here, one line per
    # privilege, in the form lib/declared-tolerance.sh reads.
    # COMBINED FILE ONLY (declare_overrevoked): the per-file walk has no step that reads it or runs the
    # remedy, and a per-file header must not claim behaviour that mode does not have. Empty for a file with
    # no such grant, which keeps every other header byte-identical.
    overrevoked_note = '\n'.join(
        f"--     public.{t} {g} {pr.upper()} over-revoked" for t, g, pr in sorted(grants_x))
    overrevoked_block = (
        "--\n"
        "-- AND THE PRIVILEGES 2d REVOKES. 2d removes the table privileges this migration set granted on a\n"
        "-- platform-owned table, except any the platform's own migrations also grant, even where the\n"
        "-- environment already held the same one from another source (GRANT-BRIDGE.sql, or the hand-applied\n"
        "-- production grants the bridge stands in for), because the catalogue cannot tell the two apart.\n"
        "-- Declared per privilege, as above, so the rehearsal accepts a privilege missing from the baseline\n"
        "-- only if it is named here. It then re-runs GRANT-BRIDGE.sql, the remedy 2d names, and fails unless\n"
        "-- every named privilege the baseline held is back:\n"
        f"{overrevoked_note}\n"
    ) if (declare_overrevoked and grants_x) else ""
    grant_triples = ',\n    '.join(
        f"({q(t)}, {q(g)}, {q(pr)})" for t, g, pr in sorted(grants_x)) or "(null, null, null)"
    pairs = ',\n  '.join(f"({q(r)}, {q(p)})" for r, p in sorted(role_perms_x)) or "(null, null)"
    policy_pairs = ',\n    '.join(f"({q(t)}, {q(n)})" for t, n in sorted(policies_x)) or "(null, null)"
    trigger_pairs = ',\n    '.join(f"({q(t)}, {q(n)})" for t, n in sorted(triggers_x)) or "(null, null)"

    # WHAT THIS FILE ALTERS BUT DOES NOT OWN · the declaration the per-file rehearsal reads back.
    #
    # `None` means do not emit the section at all, which is the combined REVERSE.sql's case when it
    # has nothing to say. An EMPTY dict is different and says so out loud: this file alters nothing
    # it does not also drop. That distinction matters because declared-residue.awk treats a missing
    # declaration and an empty one identically - it tolerates nothing either way - so the difference
    # is for the person reading the file, who should be able to tell "nothing to declare" from
    # "nobody looked".
    # What the header says follows altered_block_for: the `leaves` declarations, the "does not put back" block, or
    # the sentence, and only the last of those may say the schema comes back exactly.
    altered_block = altered_block_for(altered_x, revoked_x or (), granted_x or (), commented_x or (), irreversible_x)

    # ROWS · declared, never checked, and the file says which it is. The rehearsal fingerprints the
    # SCHEMA, so it cannot see a row either way; writing this down is the only way the limit is
    # visible at all.
    rows_block = ""
    if rows_x:
        rows_block = (
            "--\n"
            "-- ROWS THIS FILE WRITES INTO TABLES IT DOES NOT OWN. Section 5 takes back the platform's\n"
            "-- three reference tables by exact key; these are not those, and they stay until the owning\n"
            "-- table is dropped. The rehearsal cannot see this either way - it fingerprints the schema,\n"
            "-- not the data - so this is a declared limit and not a checked one:\n"
            + '\n'.join("--     public.%s" % t for t in rows_x) + "\n")

    index_note = ""
    index_section = ""
    if index_restores_x:
        index_note = (
            "--\n"
            "-- AND IT PUTS BACK what this file DROPPED and an earlier file owns, where that is a unique index (section 6): the\n"
            "-- other kinds of dropped object stay dropped, but an index may be the only uniqueness guard its table has.\n"
            "-- Recreated from the earlier file's own definition. If the data in the table now violates it, the reverse stops\n"
            "-- with a message saying so and rolls back as a whole; nothing is left half undone:\n"
            + '\n'.join(f"--     public.{ix} on public.{tb}" for ix, tb, _ in index_restores_x) + "\n")
        blocks = []
        for ix, tb, stmt in index_restores_x:
            blocks.append(
                f"  if to_regclass('public.{tb}') is not null then\n"
                f"    begin\n"
                f"      execute $ix${stmt}$ix$;\n"
                f"    exception when unique_violation then\n"
                f"      raise exception 'reverse: cannot recreate unique index {ix} on public.{tb}: rows now in the table violate it (%). "
                f"The rule this file replaced cannot hold for them, and issued invoices can be neither cancelled nor edited, so the only real option is to leave this migration in place (or have the database owner decide by DDL which rows go).', sqlerrm;\n"
                f"    end;\n"
                f"  end if;")
        index_section = (
            "\n-- 6 - unique indexes this file dropped and an earlier file owns, recreated from that file's own definition. The create\n"
            "--     fails loudly (and takes the whole reverse with it) if the data violates the index.\n"
            "do $$ begin\n" + '\n'.join(blocks) + "\nend $$;\n")

    provable_note = ""
    provable_section = ""
    if policy_restores_x or privilege_restores_x:
        provable_note = (
            "--\n"
            "-- AND IT PUTS BACK the policies this file DROPPED and the table privileges it REVOKED where an earlier domestic\n"
            "-- migration provably created or granted them and nothing between undid that (section 7): each policy from the\n"
            "-- statement that last created it, each privilege to the role it was granted to. Nothing else that was there\n"
            "-- beforehand is known, so nothing else is put back:\n"
            + ''.join(f"--     policy {nm} on public.{tb}\n" for tb, nm, _ in policy_restores_x)
            + ''.join(f"--     grant {pr} on public.{tb} to {role}\n" for tb, role, pr in privilege_restores_x))
        blocks = []
        for tb, nm, stmt in policy_restores_x:
            blocks.append(
                f"  if to_regclass('public.{tb}') is not null and not exists (\n"
                f"      select 1 from pg_policies where schemaname = 'public' and tablename = {q(tb)} and policyname = {q(nm)}) then\n"
                f"    execute $pol${stmt.rstrip(';')}$pol$;\n"
                f"  end if;")
        for tb, role, pr in privilege_restores_x:
            blocks.append(
                f"  if to_regclass('public.{tb}') is not null and exists (select 1 from pg_roles where rolname = {q(role)}) then\n"
                f"    execute 'grant {pr} on table public.{tb} to {role}';\n"
                f"  end if;")
        provable_section = (
            "\n-- 7 - policies this file dropped and table privileges it revoked, put back where an earlier domestic migration\n"
            "--     provably created or granted them (scripts/generate-reverse.py, provable_restores).\n"
            "do $$ begin\n" + '\n'.join(blocks) + "\nend $$;\n")

    excl_block = ""
    if excl_note is not None:
        excl_block = (
            "--\n"
            "-- NAMES A DOMESTIC MIGRATION MENTIONS BUT THE PLATFORM OWNS, so this file leaves them alone:\n"
            f"{excl_note}\n"
        )

    return f"""-- {title}
-- GENERATED by scripts/generate-reverse.py. Do not hand-edit; regenerate.
--
-- Drops {len(ours_x['view'])} views, {len(ours_x['table'])} tables, {len(ours_x['func'])} function names and {len(ours_x['type'])} enum types, and removes
-- the {len(role_perms_x)} role grants, {len(roles_x)} roles, {len(locations_x)} locations, {len(policies_x)} policies, {len(triggers_x)} triggers and
-- {len(grants_x)} table privileges written into the platform's own tables. It also puts {len(restores_x)} config
-- {'cell' if len(restores_x) == 1 else 'cells'} back to the value {'it held' if len(restores_x) == 1 else 'they held'} when this migration ran (section 5b).
{altered_block}{index_note}{provable_note}{rows_block}{excl_block}--
-- WHAT THIS CANNOT UNDO. Postgres has no DROP VALUE, and {len(irreversible_x)} labels were added to enum
-- types THIS FILE DOES NOT DROP. They stay:
{residue}
-- An unreferenced enum label costs nothing and breaks nothing, which is why running this on
-- DEVELOP is honest. It is also why the rollback plan for an environment carrying real data is
-- a snapshot taken immediately before the push, not this file: what you get back here is the
-- schema, not the rows.
{backfill_block}--
-- AND WHAT THIS WILL NOT UNDO, which is a different sentence: {len(rls_x)} tables the PLATFORM owns are
-- left with ROW LEVEL SECURITY ENABLED. A domestic migration turned it on; this file does not
-- turn it off, by decision and not by oversight. Where the platform's own migration completed it
-- enabled RLS itself, so OFF was never that environment's baseline, and GRANT-BRIDGE.sql then
-- granted authenticated full CRUD precisely BECAUSE RLS was on. Measured on a scratch database
-- 9 Oct 2026: with RLS enabled a signed-in session read 0 rows, and disabling it turned that
-- into a full read of another tenant's ciphertext. The privileges revoked in 2d below are the
-- half that can be given back safely; a protection flag is not, because a rollback is allowed
-- to be wrong only in the direction of too little access. These names are declared so the
-- rehearsal tolerates them explicitly rather than passing on a filter nobody can see:
{rls_note}
{overrevoked_block}
begin;

-- 1 - views first: they read the tables below.
do $$ declare r text; begin
  foreach r in array {arr(ours_x['view'])}
  loop execute format('drop view if exists public.%I cascade', r); end loop;
end $$;

-- 2 - tables, cascading so their policies, indexes, triggers and foreign keys go too.
do $$ declare r text; begin
  foreach r in array {arr(ours_x['table'])}
  loop execute format('drop table if exists public.%I cascade', r); end loop;
end $$;

-- 2b - policies the domestic set added to tables the PLATFORM owns. A policy on one of OUR
--      tables went with the table above; one on THEIRS has nothing to hang from, so it is named.
--      Found by the rehearsal, which is what the rehearsal is for.
do $$ declare r record; begin
  for r in select * from (values
    {policy_pairs}
  ) as v(tbl, pol) where v.tbl is not null
  loop execute format('drop policy if exists %I on public.%I', r.pol, r.tbl); end loop;
end $$;

-- 2c - triggers the domestic set added to tables the PLATFORM owns, same reasoning as 2b.
do $$ declare r record; begin
  for r in select * from (values
    {trigger_pairs}
  ) as v(tbl, trg) where v.tbl is not null
  loop execute format('drop trigger if exists %I on public.%I', r.trg, r.tbl); end loop;
end $$;

-- 2d - table privileges the domestic set granted on tables the PLATFORM owns, same reasoning as
--      2b: a grant on one of OUR tables went with the table above, one on THEIRS outlives it.
--      Only the exact (table, grantee, privilege) triples a domestic migration grants are
--      revoked, and any triple the platform's own migrations also grant is excluded, so this
--      cannot take a privilege that was there before us.
--
--      Revoking at TABLE level also clears a COLUMN level grant of the same privilege (verified
--      against the catalogues 9 Oct 2026). That is the only way dom106's column grant on
--      public.ai_provider_api_keys gets undone, because information_schema.role_table_grants
--      does not show column privileges at all - the same blind spot GRANT-BRIDGE.sql works
--      around, and the reason the COLUMN GRANTS section exists in the fingerprint.
--
--      WHERE THIS OVER-REVOKES, stated rather than discovered later. In the clean room the
--      domestic set is the only source of these privileges, because GRANT-BRIDGE.sql keys off
--      relrowsecurity and the two AI token tables still had RLS off when it ran, so it skipped
--      them. In an environment where the platform migration COMPLETED, RLS was on from the
--      start, and the bridge - or the hand-applied production grants the bridge's own header
--      says it stands in for - is a second source of the very same CRUD tuples to authenticated
--      and service_role. Postgres records the grantor, not the migration, and both run as the
--      table owner, so nothing in the catalogue can tell the two apart. This revokes anyway.
--      The failure is then a denial and not an exposure, it is visible the first time a caller
--      hits it, and the remedy is to re-run GRANT-BRIDGE.sql (or re-apply the production grant
--      export), both of which are idempotent. The opposite choice, leaving the privileges in
--      place, would mean a rollback that silently leaves a tenant role holding CRUD on a
--      platform table nobody re-granted.
do $$ declare r record; begin
  for r in select * from (values
    {grant_triples}
  ) as v(tbl, grantee, priv) where v.tbl is not null
  loop
    -- Guarded on both sides. REVOKE errors on a table that is not there and on a role that is
    -- not there, and a reverse that aborts half way through is worse than one that skips what it
    -- cannot find: the first leaves a database nobody can describe.
    if to_regclass('public.' || quote_ident(r.tbl)) is not null
       and exists (select 1 from pg_roles where rolname = r.grantee) then
      execute format('revoke %s on table public.%I from %I', r.priv, r.tbl, r.grantee);
    end if;
  end loop;
end $$;

-- 3 - functions, by name and whatever signature they ended up with.
do $$ declare r record; begin
  for r in select p.oid::regprocedure as sig
             from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname = any({arr(ours_x['func'])})
  loop execute format('drop function if exists %s cascade', r.sig); end loop;
end $$;

-- 4 - enum types the domestic set created outright. Their added labels go with them.
do $$ declare r text; begin
  foreach r in array {arr(ours_x['type'])}
  loop execute format('drop type if exists public.%I cascade', r); end loop;
end $$;

-- 5 - rows written into the platform's own reference tables. By exact key: the grants below
--     include roles that existed before us (owner among them), so a delete keyed on the role
--     alone would take grants this module never made.
delete from public.role_permissions rp
 using (values
  {pairs}
 ) as v(role, permission)
 where v.role is not null and rp.role::text = v.role and rp.permission::text = v.permission;

delete from public.roles     where name          in (select unnest({arr(roles_x)}));
delete from public.locations where location_code in (select unnest({arr(locations_x)}));

-- 5b - config cells an UPDATE in THIS migration changed, in a table an EARLIER migration owns, put
--      back to the value they held when it ran. The value is not a guess: it is read out of the
--      migration history, by replaying every write to that one cell in apply order, so the chain
--      starts at the INSERT that created the row and ends at the statement being reversed.
--
--      This existed as a silent hole until 9 Oct. The COMBINED reverse was always right, because
--      it drops the table and the row goes with it, but a PER-FILE reverse left the cell carrying
--      the newer value with its migration gone - which is the one claim AT-DECC-023 makes. It is
--      invisible to the rehearsal by construction: lib/schema-dump.sh fingerprints catalogues, not
--      rows, so a cell at the wrong value diffs clean and always will.
--
--      Only an UPDATE that pins ONE row by a literal key and assigns a literal qualifies. A
--      backfill over whatever rows an environment holds has no single prior value and is declared
--      in the header instead. Where this over-writes: if an environment hand-edited one of these
--      cells after the migration ran, the restore replaces that edit with the migration's own
--      earlier value, stated here rather than discovered later. These are report definitions, so
--      the cost is a re-run of the later migration, not lost data.
do $$ declare n int; begin
  if {restore_guard} then
{restore_block}
  end if;
end $$;
{index_section}{provable_section}
commit;
"""


def combined_reverse():
    """The text of migrations/reverse/REVERSE.sql, short of writing it."""
    excl_note = '\n'.join(
        f"--   {k}: {', '.join(v)}" for k, v in sorted(excluded.items()) if v) or "--   (none)"
    return render_reverse_sql(
        f"REVERSE.sql - the down path for the {len(dom_files)} domestic migrations.",
        ours, policies, triggers, role_perms, roles, locations, irreversible, grants, rls_enabled,
        excl_note,
        restores_x=[r for f in dom_files for r in row_restores.get(f, [])],
        unreversed_x=[w for f in dom_files for w in row_unreversed.get(f, [])],
        declare_overrevoked=True,
    )


def file_notes(f, owned, base):
    """The notes for what the readers could not use in f: a kind or a name they cannot attribute, and a statement in a shape
    they do not parse. Said when the generator runs so that a gap is never silent; the header of such a file keeps the old
    sentence, and the note is how a person finds out the sentence rests on a statement nobody read."""
    notes = []
    for verb, kinds in (('revokes on', revokes_unattributed(f, owned)), ('grants on', grants_unattributed(f, owned)),
                        ('comments on', comments_unattributed(f, owned))):
        if kinds:
            notes.append(f"NOTE: {base} {verb} {', '.join(kinds)}, which this generator cannot attribute to the file or "
                         "to an earlier one, so it is not counted and the header keeps the old sentence if nothing else applies")
    for verb, heads in (('revoke', revokes_unparsed(f)), ('grant', grants_unparsed(f)), ('comment', comments_unparsed(f))):
        notes.extend(f"NOTE: {base} has a {verb} statement this generator cannot read ({head!r}), so it is not counted "
                     "and the header keeps the old sentence if nothing else applies" for head in heads)
    return notes


def per_file_reverse(f):
    """Everything this generator works out for one domestic migration, short of writing it: its per-file reverse, whether it has
    anything of its own to drop, what the header's "does not put back" block names, and the notes for what no reader could
    attribute or read. Pure, so that --selftest can run it on the real tree and hold it to the readers it is built from; the
    loop at the bottom of this file only writes."""
    ours_f = {kind: per_file[kind][f] for kind in CREATE}
    policies_f = per_file_policies[f]
    triggers_f = per_file_triggers[f]
    role_perms_f = per_file_role_perms[f]
    roles_f = per_file_roles[f]
    locations_f = per_file_locations[f]
    irr_f = per_file_irreversible[f]
    grants_f = per_file_grants[f]
    rls_f = per_file_rls[f]

    # One reverse per migration, always - even where it is a no-op begin;commit;. A file that
    # only ALTERs a table an earlier migration owns (adds a column, an index, a check) has
    # nothing this generator tracks to drop on its own; that table's CREATE is what claims it,
    # and dropping the table (in ITS per-file reverse) already takes the later ALTERs with it.
    # An empty reverse is an honest answer to "what does this migration add that only it owns" -
    # zero - not a missing file a range selector would otherwise have to special-case.
    restores_f = row_restores.get(f, [])
    unreversed_f = row_unreversed.get(f, [])
    # Everything THIS file owns, across every kind: an alteration to one of its own objects is
    # not residue, because its own reverse drops the object and takes the alteration with it.
    owned_f = {nm for kind in CREATE for nm in per_file[kind][f]}
    # Section 7 changes the schema, so a file with something to put back is not NOTHING TO DROP: the per-file rehearsal
    # fails a reverse whose title says so and that changes a fingerprint line (NOOP in lib/declared-tolerance.sh).
    policy_restores_f, privilege_restores_f = provable_restores(f, owned_f)
    contributes = any([
        ours_f['view'], ours_f['table'], ours_f['func'], ours_f['type'],
        policies_f, triggers_f, role_perms_f, roles_f, locations_f, irr_f, grants_f, rls_f,
        restores_f, policy_restores_f, privilege_restores_f,
    ])

    base = os.path.basename(f)
    stem = base[:-4] if base.endswith('.sql') else base
    title = f"{stem}.reverse.sql - the down path for {base} alone."
    if not contributes:
        title += " NOTHING TO DROP: this migration only alters objects an earlier one owns."
    altered_f = altered_not_owned(f, owned_f, policies_f, triggers_f, set(per_file['func'][f]))
    rows_f = rows_not_owned(f, owned_f)
    revoked_f = revokes_not_owned(f, owned_f)
    granted_f = grants_not_owned(f, owned_f)
    commented_f = comments_not_owned(f, owned_f)
    notes_f = file_notes(f, owned_f, base)
    # What the "does not put back" block will name: everything, for a file with nothing ALTERED, and for one that alters
    # something only what its `leaves` lines do not already cover (altered_block_for makes the same cut).
    # A table on which section 7 puts back every privilege the file revoked is not something it fails to put back.
    whole_f = fully_restored_tables(f, owned_f)
    revoked_f = [(k, n) for k, n in revoked_f if not (k == 'table' and n in whole_f)]
    unnamed_f = [(k, n) for k, n in revoked_f + granted_f + commented_f if n is None or n not in altered_f]
    body_f = render_reverse_sql(
        title, ours_f, policies_f, triggers_f, role_perms_f, roles_f, locations_f, irr_f,
        grants_f, rls_f, restores_x=restores_f, unreversed_x=unreversed_f,
        altered_x=altered_f, rows_x=rows_f,
        revoked_x=revoked_f, granted_x=granted_f, commented_x=commented_f,
        index_restores_x=dropped_indexes(f),
        policy_restores_x=policy_restores_f, privilege_restores_x=privilege_restores_f,
    )
    return {'base': base, 'stem': stem, 'title': title, 'body': body_f, 'contributes': bool(contributes),
            'unnamed': unnamed_f, 'beside_leaves': bool(altered_f), 'altered': altered_f, 'irreversible': irr_f,
            'notes': notes_f}


def selftest_fresh():
    """What this generator writes, for the combined file and for every per-file reverse, against the files in the repository,
    byte for byte. Every other check takes its expectation from the code it tests or from specimens; a loop that drops a list on
    its way to the header (the leaves lines, the enum labels, the ROWS block, the title) changes what is written and nothing else
    notices, because nothing else in the repository regenerates and compares. It also fails the other way round: a migration added
    and not regenerated, or a generated file edited by hand. Skipped by `--no-freshness`, which is how the sabotage battery asks
    the specimens, and not this, whether a reader is wrong."""
    failed = 0
    wanted = {os.path.basename(OUT): combined_reverse()}
    wanted.update({f"{r['stem']}.reverse.sql": r['body'] for r in (per_file_reverse(f) for f in dom_files)})
    for name, text in sorted(wanted.items()):
        path = OUT if name == os.path.basename(OUT) else os.path.join(PER_FILE_DIR, name)
        have = open(path).read() if os.path.exists(path) else None
        if have != text:
            failed += 1
            print(f"  ✗ {os.path.relpath(path, ROOT)} is not what this generator writes ("
                  f"{'missing' if have is None else 'differs'}): regenerate with python3 scripts/generate-reverse.py")
    stale = sorted(n for n in os.listdir(PER_FILE_DIR) if n.endswith('.reverse.sql') and n not in wanted) \
        if os.path.isdir(PER_FILE_DIR) else []
    if stale:
        failed += 1
        print(f"  ✗ per-file reverses that no migration has: {stale}")
    return _selftest_report('fresh', len(wanted) + 1, failed)


def selftest_wiring():
    """per_file_reverse over the real tree, held to the readers it is built from: the three lists the new block is made of reach
    the header, each into its own paragraph. Not tied to any file: whichever files the readers find something in must carry the
    block, and whichever they find nothing in, and that alter nothing and leave no label, must carry the sentence and only those.
    It takes `altered`, `irreversible` and the title from per_file_reverse itself, so it cannot see those go missing; selftest_fresh
    can."""
    failed = 0
    exactly, heading = 'puts the schema back exactly', 'WHAT THIS REVERSE DOES NOT PUT BACK'
    for f in dom_files:
        r = per_file_reverse(f)
        owned = {nm for kind in CREATE for nm in per_file[kind][f]}
        whole = fully_restored_tables(f, owned)
        named = {label: [(k, n) for k, n in found(f, owned) if n is None or n not in r['altered']]
                 for label, found in (('revoked', revokes_not_owned), ('granted', grants_not_owned),
                                      ('commented', comments_not_owned))}
        named['revoked'] = [(k, n) for k, n in named['revoked'] if not (k == 'table' and n in whole)]
        want = named['revoked'] + named['granted'] + named['commented']
        quiet = not want and not r['altered'] and not r['irreversible']
        problems = []
        for label, marker in (('revoked', 'REVOKES privileges'), ('granted', 'GRANTS privileges'),
                              ('commented', 'runs COMMENT ON')):
            if (marker in r['body']) != bool(named[label]):
                problems.append(f"{'has' if marker in r['body'] else 'lacks'} the {label} paragraph with "
                                f"{len(named[label])} found")
        if r['unnamed'] != want:
            problems.append(f"names {r['unnamed']}, the readers found {want}")
        if (heading in r['body']) != bool(want):
            problems.append(f"{'has' if heading in r['body'] else 'lacks'} the block with {len(want)} found")
        if (exactly in r['body']) != quiet:
            problems.append(f"{'has' if exactly in r['body'] else 'lacks'} the sentence where {'nothing' if quiet else 'something'} stays")
        if r['body'].splitlines()[0] != '-- ' + r['title']:
            problems.append('its title line is not the title')
        if problems:
            failed += 1
            print(f"  ✗ per_file_reverse({r['base']}): " + '; '.join(problems))
    return _selftest_report('wiring', len(dom_files), failed)


if '--selftest' in sys.argv:
    failed = (selftest_revokes() + selftest_grants() + selftest_comments() + selftest_unparsed()
              + selftest_header() + selftest_render() + selftest_provable() + selftest_wiring()
              + (0 if '--no-freshness' in sys.argv else selftest_fresh()))
    print('selftest: ' + (f'{failed} failed' if failed else 'all passed'))
    sys.exit(1 if failed else 0)

body = combined_reverse()

os.makedirs(os.path.dirname(OUT), exist_ok=True)
open(OUT, 'w').write(body)
print(f"wrote {os.path.relpath(OUT, ROOT)}")
print(f"  {len(ours['view'])} views | {len(ours['table'])} tables | "
      f"{len(ours['func'])} functions | {len(ours['type'])} types")
print(f"  {len(role_perms)} role grants | {len(roles)} roles | {len(locations)} locations")
print(f"  {len(policies)} policies | {len(triggers)} triggers | {len(grants)} privileges on PLATFORM-owned tables")
for t, n in sorted(policies):
    print(f"    policy  {t}.{n}")
for t, n in sorted(triggers):
    print(f"    trigger {t}.{n}")
for t, g, pr in sorted(grants):
    print(f"    revoke  {pr} on {t} from {g}")
for fn, t, pr in grant_refused:
    print(f"  NOT REVERSED, privilege not in the allow list: {pr} on {t} ({fn})")
for fn, t in rls_forced:
    print(f"  NOT DECLARED, FORCE row level security needs its own handling: {t} ({fn})")
for k, v in sorted(excluded.items()):
    if v:
        print(f"  PLATFORM-OWNED, left alone ({k}): {', '.join(v)}")
print(f"  IRREVERSIBLE: {len(irreversible)} enum labels on platform-owned types")
for t, v in irreversible:
    print(f"    {t} += '{v}'")
print(f"  NOT REVERSED BY DECISION: RLS left enabled on {len(rls_enabled)} platform-owned tables")
for t in sorted(rls_enabled):
    print(f"    public.{t} stays RLS-enabled")

# AT-DECC-023 - one reverse per domestic migration, so a promotion can rehearse (and roll back)
# a single file's worth of change rather than the whole domestic set at once.
os.makedirs(PER_FILE_DIR, exist_ok=True)
for stale in glob.glob(os.path.join(PER_FILE_DIR, '*.reverse.sql')):
    os.remove(stale)

written, empty = 0, 0
# The files whose header carries the "does not put back" block (they revoke, grant or comment on an object they do not
# create), and the notes for what no reader could attribute or read, which are said out loud so a gap is never silent.
not_put_back = []
notes = []
for f in dom_files:
    r = per_file_reverse(f)
    if not r['contributes']:
        empty += 1
    if r['unnamed']:
        not_put_back.append((r['base'], object_text(r['unnamed']), r['beside_leaves']))
    notes.extend(r['notes'])
    open(os.path.join(PER_FILE_DIR, f"{r['stem']}.reverse.sql"), 'w').write(r['body'])
    written += 1


print(f"  {sum(len(v) for v in row_restores.values())} config cells restored by per-file reverses | "
      f"{sum(len(v) for v in row_unreversed.values())} backfill updates declared un-reversed")
print(f"  {len(not_put_back)} per-file reverses belong to files that revoke, grant or comment on objects they do not "
      "create, and put none of it back (their header says so):")
for base_r, what_r, beside_leaves in not_put_back:
    shown_r = sorted(set(what_r))
    print(f"    {base_r}{' (beside its leaves list)' if beside_leaves else ''}: {len(shown_r)} object(s) "
          f"({', '.join(shown_r[:3])}{', ...' if len(shown_r) > 3 else ''})")
for note_r in notes:
    print("  " + note_r)
print(f"wrote {written} per-file reverses to {os.path.relpath(PER_FILE_DIR, ROOT)}"
      + (f" ({empty} are no-ops - alter-only migrations with nothing of their own to drop)" if empty else ""))
