"""ONE comment-safe scanner over the migration set, shared by every script that reads it.

It lived inside generate-reverse.py until 9 Oct, when check-stale-redefinition.py needed the
same comment stripping and the same quote tracking to read definition BODIES rather than just
object names. Two copies of this would drift, and a drifted scanner is the worst kind here: both
copies still run, they just stop seeing the same bytes. That is the argument scripts/lib/
schema-dump.sh already made for the schema query set, so this follows it.

The hard-won part is `uncommented`. A regex over a .sql file that does not skip comments is
reading prose as instructions, and that has been the bug twice in the generator alone (its
docstring, bugs 4 and the policy-scan note). Everything here therefore runs on comment-stripped
text, and nothing in this module reads a raw .sql file.

  from lib.migration_scan import stripped, CREATE, definitions

What this module does NOT do: parse SQL. It tracks quoting well enough to know where a statement
ends and where a comment is not a comment, and it reads a view's output column names off its
select list. Anything it cannot resolve it reports as unresolved rather than guessing, because a
scanner that guesses is a gate that is quietly wrong.
"""
import re
import os

CREATE = {
    'table': r'create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?([a-z_0-9]+)',
    'view':  r'create\s+(?:or\s+replace\s+)?view\s+(?:public\.)?([a-z_0-9]+)',
    'type':  r'create\s+type\s+(?:public\.)?([a-z_0-9]+)',
    'func':  r'create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?([a-z_0-9]+)\s*\(',
}

# Only views and functions can be re-defined in place with CREATE OR REPLACE, so only those two
# can carry a STALE body. A table or a type has to be dropped first, which is a visible edit.
REPLACEABLE = ('view', 'func')

# The matching DROP for each replaceable kind. A drop between two definitions means the later one
# creates the object fresh, so no property of the earlier one constrains it.
#
# THESE MATCH THE STATEMENT HEAD ONLY, and the object name is read after it by qualified_name().
# They captured the name themselves until 12 Oct, as `(?:public\.)?([a-z_0-9]+)`, and that spelling
# was wrong in two ways that only showed up when a check started depending on WHICH signatures are
# live rather than only on the order of definitions:
#
#   * A QUOTED name did not match, and because `if\s+exists\s+` was optional the engine then
#     backtracked and captured the word `if` as the function name. Measured on the 579-migration
#     set: 2 statements, both in 20260108114816_create-team-with-slug.sql, one of them
#     `drop function if exists "public"."create_team_account"(text)`. So the set carried 2 drops of
#     a function called `if`, which exists nowhere, and the two real drops were invisible.
#   * A name qualified with a schema OTHER than public captured the SCHEMA as the name, for the
#     same backtracking reason: 2 more statements captured `kit`. A `drop function kit.f()` must
#     not cut the chain of `public.f`, and a phantom `kit` is exactly the kind of invented object
#     this module's comment stripping exists to prevent.
#
# That mattered beyond tidiness. create_team_account is defined with one text argument by the base
# schema and re-defined with a second, DEFAULTED text argument by
# 20250708120001_unified_platform_phase1.sql, and 20260108114816 is the migration that drops the
# one-argument signature to resolve it. Miss that drop and the overload-ambiguity check below
# reports a hazard the platform has already fixed, which is the one output a gate must never
# produce. Fixing the regex is what makes that check honest.
#
# A `drop function f(uuid)` still has to be read further, in definitions() and function_events()
# below, to know WHICH overload it cuts: it carries its argument list as the next thing after the
# name. A drop that names no argument list cuts every chain for the name, which is both the
# conservative reading and postgres's own, since `DROP FUNCTION f` with no arguments is legal only
# when f is unique in its schema. Measured 12 Oct over the 579-migration set: 137 drop-function
# statements, of which 135 name a public or unqualified object (133 of those carrying an argument
# list) and 2 name a `kit` object that no check here is about.
DROP = {
    'view': r'drop\s+view\s+(?:if\s+exists\s+)?',
    'func': r'drop\s+function\s+(?:if\s+exists\s+)?',
}

# An object name as a drop spells it: optionally schema-qualified, either part optionally quoted.
# Both halves are needed together - `"public"."f"`, `public.f`, `"f"` and `f` all occur.
_QUALIFIED = re.compile(
    r'\s*(?:(?:"([a-z_0-9]+)"|([a-z_0-9]+))\s*\.\s*)?(?:"([a-z_0-9]+)"|([a-z_0-9]+))', re.I)


def qualified_name(text, at):
    """((schema or None, name), end index) for the object name at `at`, or (None, at).

    Split out of the DROP regexes so that the schema is READ rather than assumed away. The schema
    is returned rather than silently accepted because a drop in another schema is not a drop of
    the object this module is tracking: callers keep `None` (unqualified, so public under the
    search path these migrations run with) and `public`, and ignore the rest.

    None is returned for a name this cannot read, so a caller can count it instead of guessing at
    it. A guessed drop is worse than a missed one in only one direction, but both are wrong, and
    the point of reading the name here is that neither has to happen."""
    m = _QUALIFIED.match(text, at)
    if not m:
        return None, at
    schema = m.group(1) or m.group(2)
    name = m.group(3) or m.group(4)
    return (schema.lower() if schema else None, name.lower()), m.end()


def public_drop(text, at):
    """((name, end index)) for a drop of a public object at `at`, or (None, None).

    (None, None) means either a name this module could not read, or a name belonging to another
    schema. Both are "not a drop of the object being tracked", and the caller treats them alike."""
    got, end = qualified_name(text, at)
    if got is None or got[0] not in (None, 'public'):
        return None, None
    return got[1], end

_DOLLAR_TAG = re.compile(r'\$(?:[a-zA-Z_][a-zA-Z_0-9]*)?\$')


def uncommented(text):
    """The file with -- line comments and /* block */ comments blanked out.

    Not fastidiousness, and not hypothetical: this has now been the bug twice. The policy scan
    matched `create policy invitations_create_self on public.invitations` inside dom082's HEADER,
    where it is QUOTING the platform's own base schema to explain what the platform removed in
    January, and would have emitted a drop for a policy no domestic migration creates. The CREATE
    scan then made the same mistake on its own and put a view called `may` in the drop list, from
    dom098's `-- CREATE OR REPLACE VIEW may only APPEND columns`. A regex over a .sql file that
    does not skip comments is reading prose as instructions.

    What stops this from becoming the next bug in that list: a `--` or `/*` inside a string
    literal is NOT a comment, and blanking from there would truncate real SQL and lose the
    objects after it. So quoting is tracked rather than assumed - single-quoted literals (where
    '' is an escape, not the end), double-quoted identifiers (likewise ""), and dollar-quoted
    bodies, which close only on their own matching tag. A body is stripped recursively, because
    `--` inside a plpgsql function body is a comment there too. Block comments nest in postgres,
    so they are counted rather than matched to the first `*/`.

    Comment bytes become spaces and newlines are kept, so offsets and line numbers survive and
    no two tokens are ever joined into one.
    """
    out, i, n = [], 0, len(text)
    while i < n:
        ch = text[i]
        if ch == "'" or ch == '"':
            j = i + 1
            while j < n:
                if text[j] == ch:
                    if j + 1 < n and text[j + 1] == ch:
                        j += 2
                        continue
                    j += 1
                    break
                j += 1
            out.append(text[i:j])
            i = j
        elif ch == '$' and _DOLLAR_TAG.match(text, i):
            tag = _DOLLAR_TAG.match(text, i).group(0)
            end = text.find(tag, i + len(tag))
            out.append(tag)
            out.append(uncommented(text[i + len(tag):n if end < 0 else end]))
            if end < 0:
                i = n                       # unterminated: the rest of the file is the body
            else:
                out.append(tag)
                i = end + len(tag)
        elif text.startswith('--', i):
            j = text.find('\n', i)
            j = n if j < 0 else j
            out.append(' ' * (j - i))
            i = j
        elif text.startswith('/*', i):
            depth, j = 1, i + 2
            while j < n and depth:
                if text.startswith('/*', j):
                    depth += 1
                    j += 2
                elif text.startswith('*/', j):
                    depth -= 1
                    j += 2
                else:
                    j += 1
            out.append(''.join(c if c == '\n' else ' ' for c in text[i:j]))
            i = j
        else:
            out.append(ch)
            i += 1
    return ''.join(out)


_BODY_HEAD = re.compile(r'create\s+(?:or\s+replace\s+)?(?:function|procedure)\b', re.I)


def executed(text):
    """The statements a migration actually RUNS, with CREATE FUNCTION bodies blanked out.

    The distinction matters and it is not pedantic: `do $$ ... $$` runs at migration time, and
    dom016's two ADD CONSTRAINTs live in one, so dollar-quoted text cannot simply be discarded.
    A CREATE FUNCTION body does NOT run at migration time - it runs when something calls the
    function - so an `insert into public.accounts` inside dom088's plpgsql is not a row that
    migration writes. Reading both the same way had the combined down path declaring it leaves
    rows behind in three PLATFORM tables (accounts, customer_relationships, invitations) that no
    migration ever writes a row into. A rollback artifact that invents a limit is as misleading as
    one that hides a real one.

    Bodies become spaces, newlines kept, exactly as uncommented() does, so offsets survive.

    Lives here rather than in generate-reverse.py because it is a scanning primitive over the same
    dollar-quoting rules uncommented() already had to get right, and two implementations that
    disagree about where a body ends is the defect this module exists to prevent twice over.
    """
    out, i, n = [], 0, len(text)
    while i < n:
        m = _BODY_HEAD.search(text, i)
        if not m:
            out.append(text[i:])
            break
        tag = _DOLLAR_TAG.search(text, m.end())
        if not tag:
            out.append(text[i:])
            break
        end = text.find(tag.group(0), tag.end())
        stop = n if end < 0 else end
        out.append(text[i:tag.end()])
        out.append(''.join(c if c == '\n' else ' ' for c in text[tag.end():stop]))
        i = stop
    return ''.join(out)


_STRIPPED = {}


def stripped(f):
    """A migration's text, comments blanked, read and stripped once.

    Cached because every scan wants the same stripped text and there are several hundred
    platform migrations: uncached, stripping them once per object kind is most of the runtime.
    Caching also guarantees every scan sees exactly the same bytes.

    Named `stripped` and not `sql` because generate-reverse.py's statement() binds `sql` to a
    text argument; a module-level sql() would be shadowed inside exactly the function most
    likely to want it."""
    if f not in _STRIPPED:
        _STRIPPED[f] = uncommented(open(f).read())
    return _STRIPPED[f]


def walk(text, start=0):
    """Yield (index, char, paren_depth) from `start`, skipping over quoted regions entirely.

    The one primitive the rest of this module is built on. Single-quoted literals, double-quoted
    identifiers and dollar-quoted bodies are stepped OVER rather than yielded, so a caller
    looking for a `;`, a `,` or a keyword never finds one inside a string or a plpgsql body.
    `uncommented` has already removed comments, so this does not repeat that work; it only has
    to keep the caller out of the quoting it deliberately preserved.

    Depth is the depth BEFORE the yielded character, so the `)` that closes a top-level pair is
    reported at depth 1 and the `(` that opens it at depth 0."""
    n, depth, i = len(text), 0, start
    while i < n:
        ch = text[i]
        if ch == "'" or ch == '"':
            j = i + 1
            while j < n:
                if text[j] == ch:
                    if j + 1 < n and text[j + 1] == ch:
                        j += 2
                        continue
                    j += 1
                    break
                j += 1
            i = j
            continue
        if ch == '$':
            m = _DOLLAR_TAG.match(text, i)
            if m:
                tag = m.group(0)
                end = text.find(tag, m.end())
                i = n if end < 0 else end + len(tag)
                continue
        yield i, ch, depth
        if ch == '(':
            depth += 1
        elif ch == ')':
            depth -= 1
        i += 1


def body_at(text, start):
    """The statement beginning at `start`, up to its own terminating semicolon.

    A `;` inside a string literal or a dollar-quoted function body is not the end of the
    statement, which is why this walks rather than calling find(';'). Nested parens are tracked
    too, so a `;` that could only be inside one is not mistaken for the terminator."""
    for i, ch, depth in walk(text, start):
        if ch == ';' and depth == 0:
            return text[start:i]
    return text[start:]


def split_top(s):
    """`s` split on its top-level commas, each piece stripped."""
    out, begin = [], 0
    for i, ch, depth in walk(s):
        if ch == ',' and depth == 0:
            out.append(s[begin:i])
            begin = i + 1
    out.append(s[begin:])
    return [x.strip() for x in out if x.strip()]


def find_keyword(s, word, start=0):
    """Index of `word` as a whole word at paren depth 0, or -1.

    Depth 0 is what makes this usable on a query with a CTE or a sub-select: the `select` inside
    `with x as (select ...)` sits at depth 1 and is correctly skipped, so the first depth-0
    `select` is the one whose output columns the view actually has."""
    w = word.lower()
    low = s.lower()
    for i, ch, depth in walk(s, start):
        if depth != 0 or low[i] != w[0] or low[i:i + len(w)] != w:
            continue
        if i > 0 and (low[i - 1].isalnum() or low[i - 1] == '_'):
            continue
        after = i + len(w)
        if after < len(low) and (low[after].isalnum() or low[after] == '_'):
            continue
        return i
    return -1


def normalised_body(body):
    """A definition body reduced to the form two definitions can be compared in: whitespace
    collapsed, lowercased. Comments are already gone before this is ever called."""
    return re.sub(r'\s+', ' ', body).strip().lower()


def view_columns(body):
    """(column names in output order, None) for a CREATE VIEW body, or (None, reason).

    This is the one thing here that reads the SHAPE of a query rather than just its boundaries,
    because it is the only property postgres enforces across a CREATE OR REPLACE VIEW: the
    existing output columns may not be dropped, renamed or reordered, only appended to.

    It is deliberately narrow, and it refuses rather than guesses. `select *` expands to columns
    this cannot know, and an expression with no alias gets a name postgres chooses, so both come
    back as a reason instead of a wrong list. Verified rather than trusted: on the 78-migration
    domestic set every one of the 19 views it parses matches `information_schema.columns` for
    that view exactly, measured against a clean-room apply on 9 Oct."""
    m = re.match(r'create\s+(?:or\s+replace\s+)?view\s+(?:public\.)?([a-z_0-9]+)', body, re.I)
    if not m:
        return None, 'not a create view'
    rest = body[m.end():]

    # CREATE VIEW n (a, b) AS ... names the output columns outright, and those names win over
    # anything in the select list. Told apart from `with (security_invoker = true)` by position:
    # the alias list is the first thing after the name, the WITH options come after the keyword.
    lead = rest.lstrip()
    if lead.startswith('('):
        close = None
        for i, ch, depth in walk(lead):
            if ch == ')' and depth == 1:
                close = i
                break
        if close is not None:
            inner = lead[1:close]
            aliases = [x.strip().strip('"').lower() for x in split_top(inner)]
            if aliases and all(re.fullmatch(r'[a-z_0-9]+', a) for a in aliases):
                return aliases, None

    at = find_keyword(rest, 'as')
    if at < 0:
        return None, 'no top-level AS'
    query = rest[at + 2:]
    sel = find_keyword(query, 'select')
    if sel < 0:
        return None, 'no top-level SELECT'
    items = query[sel + 6:]

    # DISTINCT, and DISTINCT ON (...), sit between SELECT and the first output column.
    d = re.match(r'\s*distinct\s*', items, re.I)
    if d:
        items = items[d.end():]
        on = re.match(r'on\s*', items, re.I)
        if on:
            tail = items[on.end():].lstrip()
            close = None
            for i, ch, depth in walk(tail):
                if ch == ')' and depth == 1:
                    close = i
                    break
            if close is None:
                return None, 'unbalanced DISTINCT ON'
            items = tail[close + 1:]

    frm = find_keyword(items, 'from')
    if frm >= 0:
        items = items[:frm]

    cols = []
    for item in split_top(items):
        if item.endswith('*'):
            return None, 'select list contains *'
        # A trailing top-level `as <name>` is the column name. Looked for at depth 0 so a cast
        # or a function call's own `as` inside parens is not mistaken for the alias.
        alias_at = -1
        pos = 0
        while True:
            nxt = find_keyword(item, 'as', pos)
            if nxt < 0:
                break
            alias_at = nxt
            pos = nxt + 2
        if alias_at >= 0:
            alias = item[alias_at + 2:].strip().strip('"')
            if re.fullmatch(r'[a-zA-Z_0-9]+', alias):
                cols.append(alias.lower())
                continue
        # No alias: postgres names the column after the final identifier, but only when the item
        # IS an identifier (`f.lr_date` -> lr_date). An expression without an alias is refused.
        if re.search(r'[)\'"\]]\s*$', item):
            return None, f'unresolvable select item: {item[:50]!r}'
        trailing = re.search(r'([a-zA-Z_0-9]+)\s*$', item)
        if not trailing:
            return None, f'unresolvable select item: {item[:50]!r}'
        cols.append(trailing.group(1).lower())
    if not cols:
        return None, 'empty select list'
    return cols, None


# WHAT IDENTIFIES A FUNCTION. Postgres identifies a function by its name AND its input argument
# types, so f(uuid) and f(text) are two different functions and neither one replaces the other.
# A view cannot be overloaded, so a view's identity is its name alone.
#
# Measured on the 579-migration set on 9 Oct 2026: 756 function definitions over 491 distinct
# names, of which 6 are true overloads - add_invitations_to_account, create_lsp_account,
# create_rate_card_version_from_template_update, create_team_account,
# get_matching_charge_template and process_rate_card_approval - and none of them is domestic.
# Grouping by name alone therefore mis-groups six platform chains today and the first overloaded
# domestic function the day after it lands.
#
# What is NOT part of the identity, and so has to be normalised away: parameter names, DEFAULT
# clauses, OUT parameters (pg_proc.proargtypes holds the INPUT types only), type modifiers, the
# public. schema prefix, case and whitespace. Stripping the default is not a nicety: domestic
# next_lr_number is re-defined by dom096 with the same four argument types and a different default
# for p_format, and keeping the default would split that real chain into two singletons that
# nothing can check. What IS part of it: the array marker, and the difference between text and
# character varying, which is what makes process_rate_card_approval a genuine overload.
#
# STRIPPED FROM THE IDENTITY IS NOT THE SAME AS DISCARDED. Which parameters carry a DEFAULT decides
# whether two signatures of one name can be called unambiguously, so it is read and kept BESIDE the
# types rather than thrown away. input_parameters() below returns both, and argument_types() is the
# identity-only view of it, which is what definitions() keys chains on. Measured on PostgreSQL
# 15.17 on 12 Oct 2026: with f(int, int default 0) and f(int, int default 0, int default 0) both
# live, `f(1,2)` and `f(1)` BOTH fail with `function f(integer, integer) is not unique`, and the
# order the two were created in does not matter. check-stale-redefinition.py is where that rule is
# applied; this module's job is only to report the defaults faithfully.

# Types postgres spells with more than one word. Needed to tell a bare `character varying` from a
# named `p_code text`, since the parameter name, when present, is the leading token.
MULTIWORD_TYPES = {
    'character varying', 'bit varying', 'double precision',
    'timestamp with time zone', 'timestamp without time zone',
    'time with time zone', 'time without time zone',
}

# Spellings of ONE type, folded so two definitions written by different hands still group
# together. Note what is deliberately absent: text is NOT folded into character varying. Those are
# different types to postgres and a definition that differs there is a real overload.
TYPE_ALIAS = {
    'int': 'integer', 'int4': 'integer', 'int2': 'smallint', 'int8': 'bigint',
    'bool': 'boolean', 'varchar': 'character varying', 'char': 'character',
    'bpchar': 'character', 'decimal': 'numeric', 'float8': 'double precision',
    'float4': 'real', 'timestamptz': 'timestamp with time zone',
    'timestamp': 'timestamp without time zone', 'timetz': 'time with time zone',
    'time': 'time without time zone',
}

_ARGMODE = re.compile(r'^(?:in|out|inout|variadic)\s+', re.I)

# The first element of the signature given to a definition whose argument list this module could
# not read. Unique per definition at the call site, so two unreadable definitions never land in
# one chain and get compared as though they were the same function. A parsed type can never begin
# with this byte, so a real signature cannot collide with it.
UNREADABLE = '\x00unreadable'


def inside_group(s, start):
    """`s` from `start`, which is already INSIDE a paren group, up to its matching close.

    `start` is the index just past the opening `(`, which is where CREATE['func'] leaves off, so
    walk() reports the matching `)` at depth 0. None if the group never closes."""
    for i, ch, depth in walk(s, start):
        if ch == ')' and depth == 0:
            return s[start:i]
    return None


def argument_list(s, at):
    """The text inside the argument list at or after `at`, or None if there is no argument list.

    None is a real answer rather than a failure: `drop function f` with no arguments spelled out
    is valid SQL, which postgres accepts only when f is the one function of that name."""
    lead = s[at:]
    off = len(lead) - len(lead.lstrip())
    if not lead[off:].startswith('('):
        return None
    return inside_group(s, at + off + 1)


def input_parameters(inner):
    """(((type, has_default), ...), None) for an argument list's inner text, or (None, reason).

    The full reading of a declared argument list: each INPUT parameter's type, and whether it
    carries a DEFAULT. Two callers want two different views of this, which is why the parse lives
    here once rather than twice:

      * argument_types() wants the types alone, because that plus the name is what postgres
        identifies a function by, and so is what a definition chain is keyed on.
      * the overload-ambiguity check wants the defaults too, because a trailing parameter with a
        default is what lets one signature answer a call meant for a shorter one.

    Refuses rather than guesses, for the same reason view_columns does: a signature guessed wrong
    either splits one function's history into chains that cannot be checked, or merges two
    functions into a chain whose comparisons are meaningless. Verified rather than trusted - over
    the 579-migration set all 756 function definitions resolve, 0 refused, measured 9 Oct 2026.

    OUT parameters are dropped here, types and defaults together, because pg_proc.proargtypes
    holds the input types only. Dropping the type while keeping its default flag would misalign
    every parameter after it, which is the one way this could be quietly wrong."""
    params = []
    for p in split_top(inner):
        s = re.sub(r'\s+', ' ', p.strip()).lower()
        mode = 'in'
        m = _ARGMODE.match(s)
        if m:
            mode = m.group(0).strip()
            s = s[m.end():]
        # `DEFAULT expr`, and its `= expr` spelling. The `=` is looked for at paren depth 0 so an
        # `=` inside a default expression's own call is not mistaken for the separator.
        d = re.search(r'\s+default\s+', s)
        has_default = False
        if d:
            s = s[:d.start()]
            has_default = True
        else:
            for i, ch, depth in walk(s):
                if ch == '=' and depth == 0:
                    s = s[:i]
                    has_default = True
                    break
        s = re.sub(r'\bpublic\.', '', s.strip())        # the search path, not part of the type
        arr = ''
        while s.rstrip().endswith('[]'):                # the array marker IS part of the type
            s = s.rstrip()[:-2]
            arr += '[]'
        s = re.sub(r'\([^()]*\)', '', s).strip()        # numeric(10,2) and numeric are one type
        toks = s.split()
        if not toks:
            return None, f'empty parameter in {inner.strip()[:50]!r}'
        if len(toks) == 1 or s in MULTIWORD_TYPES:
            t = s                                       # a bare type, no parameter name
        elif len(toks) == 2 or ' '.join(toks[1:]) in MULTIWORD_TYPES:
            t = ' '.join(toks[1:])                      # leading token is the parameter name
        else:
            return None, f'cannot tell parameter name from type in {p.strip()[:50]!r}'
        if mode == 'out':
            continue                                    # not part of the function's identity
        params.append((TYPE_ALIAS.get(t, t) + arr, has_default))
    return tuple(params), None


def argument_types(inner):
    """(input argument types, None) for an argument list's inner text, or (None, reason).

    The identity-only view of input_parameters(): the types, with the DEFAULT flags dropped. This
    is what a chain is keyed on, and dropping the defaults here is load-bearing rather than tidy -
    see the note above the type tables."""
    params, why = input_parameters(inner)
    if params is None:
        return None, why
    return tuple(t for t, _ in params), None


def definitions(files, kinds=REPLACEABLE):
    """Every create and drop of a replaceable object across `files`, in apply order.

    Returns {(kind, name, signature): [event, ...]} where each event is a dict with `what`
    ('create' or 'drop'), `file`, `basename`, `why` (a reason, when the signature could not be
    read) and, for a create, `body`. Events are ordered by file (the caller passes them in apply
    order) and then by position within the file, so two definitions of the same name in one
    migration are kept in the order they run.

    THE SIGNATURE IS PART OF THE KEY because postgres identifies a function by name and input
    argument types together: f(uuid) and f(text) are two functions, and putting them in one chain
    reads every alternation between them as a replacement. For a view, which cannot be overloaded,
    the signature is always () and the key is effectively the name.

    A signature is a tuple of type names, so keys stay sortable. One that could not be read is
    made unique per definition rather than shared, because two definitions this module cannot
    group are two definitions it must not compare either; the caller reports them.
    """
    events = {}

    def add(key, ev):
        events.setdefault(key, []).append(ev)

    for f in files:
        text = stripped(f)
        base = os.path.basename(f)
        found = []
        for kind in kinds:
            for m in re.finditer(CREATE[kind], text, re.I):
                found.append((m.start(), m.end(), kind, m.group(1).lower(), 'create'))
            for m in re.finditer(DROP[kind], text, re.I):
                # DROP matches the head only; the name, and where it ends, are read after it. A
                # name in another schema, or one that cannot be read, is not a drop of anything
                # tracked here and cuts no chain.
                name, end = public_drop(text, m.end())
                if name is not None:
                    found.append((m.start(), end, kind, name, 'drop'))
        for pos, end, kind, name, what in sorted(found, key=lambda e: e[0]):
            # Bounded to the statement, so an unterminated argument list cannot run off into the
            # rest of the file and swallow the objects after it.
            stmt = body_at(text, pos)
            rel = end - pos
            ev = {'what': what, 'file': f, 'basename': base,
                  'body': stmt if what == 'create' else None, 'why': None}

            if kind != 'func':
                add((kind, name, ()), ev)
                continue

            if what == 'create':
                # CREATE['func'] ends just past the opening paren, so the list is already open.
                inner = inside_group(stmt, rel)
                if inner is None:
                    sig, why = None, 'unterminated argument list'
                else:
                    sig, why = argument_types(inner)
                if sig is None:
                    ev['why'] = why
                    add((kind, name, (UNREADABLE, base, str(pos))), ev)
                else:
                    add((kind, name, sig), ev)
                continue

            # A drop. Cut the one chain it names when the argument list says which, and every
            # chain for the name otherwise. Over-cutting can only cost a finding; under-cutting
            # would invent one, and a gate that invents findings is a gate that gets switched off.
            inner = argument_list(stmt, rel)
            sig = argument_types(inner)[0] if inner is not None else None
            if sig is not None and (kind, name, sig) in events:
                add((kind, name, sig), ev)
            else:
                for key in [k for k in events if k[0] == kind and k[1] == name]:
                    add(key, dict(ev))
    return events


def function_events(files):
    """Every create and drop of a function across `files`, as ONE list in apply order.

    definitions() answers "what is the history of this one object", which is what the staleness
    checks need: it buckets by (kind, name, signature) and a bare `drop function f` is copied into
    every bucket for the name. The overload-ambiguity check needs the opposite shape, "which
    signatures of this name are live AT THIS POINT", and that question cannot be answered from
    buckets at all, because it turns on the order of events ACROSS signatures and, within one file,
    on their order inside it.

    That last part is not a refinement. dom112 drops the eight-argument emit_domain_event at its
    line 97 and creates the nine-argument one at its line 100, in that order, in ONE file. Read the
    file as an unordered set of statements and the drop looks like it might come after the create,
    which is the difference between the one migration that handles this hazard correctly and a
    false positive against it. So events are ordered by file, then by byte position within the
    file, which is the order postgres will run them in.

    Each event is a dict with:
      what       'create' or 'drop'
      name       the function name, lowercased, schema prefix removed
      sig        the input argument types, or None (see `spelled` and `why`)
      defaults   one bool per input parameter, True where it carries a DEFAULT; None with sig
      spelled    whether an argument list was written out at all. False only on a drop, where
                 `DROP FUNCTION f` with no arguments is legal SQL, and postgres accepts it only
                 when f is the one function of that name. Such a drop therefore cuts EVERY
                 signature of the name, which is both postgres's reading and the conservative one.
      why        why sig could not be read, when it could not; None otherwise
      file, basename, pos
    """
    out = []
    for f in files:
        text = stripped(f)
        base = os.path.basename(f)
        found = []
        for m in re.finditer(CREATE['func'], text, re.I):
            found.append((m.start(), m.end(), 'create', m.group(1).lower()))
        for m in re.finditer(DROP['func'], text, re.I):
            name, end = public_drop(text, m.end())
            if name is not None:
                found.append((m.start(), end, 'drop', name))
        for pos, end, what, name in sorted(found, key=lambda e: e[0]):
            # Bounded to the statement, so an unterminated argument list cannot run off into the
            # rest of the file and read the next statement's parameters as its own.
            stmt = body_at(text, pos)
            rel = end - pos
            if what == 'create':
                # CREATE['func'] ends just past the opening paren, so the list is already open.
                # A create ALWAYS spells its argument list, even when that list is empty.
                inner = inside_group(stmt, rel)
                spelled = True
                params, why = ((None, 'unterminated argument list') if inner is None
                               else input_parameters(inner))
            else:
                inner = argument_list(stmt, rel)
                spelled = inner is not None
                params, why = (input_parameters(inner) if spelled else (None, None))
            out.append({
                'what': what, 'name': name, 'spelled': spelled, 'why': why,
                'sig': None if params is None else tuple(t for t, _ in params),
                'defaults': None if params is None else tuple(d for _, d in params),
                'file': f, 'basename': base, 'pos': pos,
            })
    return out


def chains(events):
    """The definition CHAINS for one object, cut at every drop.

    A `drop view x` between two definitions means the second one is not replacing the first: the
    object is gone by then and the create makes it fresh. Nothing the first definition did
    constrains the second, so comparing them would be a false positive. Measured, not
    hypothetical: dom078 drops public.trz_vendor_detail at its line 81 before re-creating it,
    which is how it changes a column's enum type at all, and its body is byte-identical to
    dom065's. Without this cut that pair reads as a body reversion.

    Only chains with more than one definition are returned, because a single create cannot
    conflict with anything."""
    out, current = [], []
    for ev in events:
        if ev['what'] == 'drop':
            if len(current) > 1:
                out.append(current)
            current = []
        else:
            current.append(ev)
    if len(current) > 1:
        out.append(current)
    return out
