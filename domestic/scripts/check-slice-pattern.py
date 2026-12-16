#!/usr/bin/env python3
"""Check a web slice against the ADR-019 integration pattern, and refuse the ones that matter.

    python3 domestic/scripts/check-slice-pattern.py apps/web/app/home/\\[account\\]/customers
    python3 domestic/scripts/check-slice-pattern.py --all

WHY THIS EXISTS, measured rather than asserted. ADR-019 wrote the pattern down on 14 October. By
then the reference slice had already been copied by hand once, into `app/home/[account]/vendors`,
and the security half did not survive the copy:

    customers   9 actions, 5 with no has_permission call, 0 tests
    vendors     7 actions, 7 with no has_permission call, 0 tests

`inviteCustomerAction` checks the permission. `inviteVendorAction`, which is the same operation on
the same shape of data, does not. Eleven more port tasks are queued behind this slice. A prose ADR
did not stop the first copy from dropping the checks, so this is the same pattern with an exit code.

WHAT IT IS NOT. It reads source text. It proves nothing about whether the database enforces
anything: RLS and the permission tables are pgTAP's job, and a PASS here is not a statement about
security. What it catches is the pattern being copied with its gate removed, which is the thing that
actually happened.

EXIT CODES, following the clean room's three-verdict idiom:
    0  PASS           every blocking rule holds
    1  FAIL           at least one blocking rule is broken
    2  NOT A SLICE    the path given has no _lib/server directory to check
"""
import os
import re
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
WEB_HOME = os.path.join(ROOT, 'apps', 'web', 'app', 'home', '[account]')

# Blocking. Each of these is a way the gate goes missing or an action becomes unprovable.
# Advisory. Pattern hygiene: worth fixing, not worth blocking a merge over.
BLOCKING, ADVISORY = 'FAIL', 'warn'


def read(p):
    with open(p, encoding='utf-8') as fh:
        return fh.read()


def strip_comments(src):
    """Remove // line comments and /* */ blocks, so a rule cannot be satisfied by prose."""
    src = re.sub(r'/\*.*?\*/', '', src, flags=re.S)
    return '\n'.join(re.sub(r'//.*$', '', l) for l in src.splitlines())


def actions_in(src):
    """(line, name, body) for every enhanceAction export, in file order."""
    lines = src.splitlines()
    starts = [
        (i + 1, re.search(r'export const (\w+)', l).group(1))
        for i, l in enumerate(lines)
        if 'enhanceAction(' in l and 'export const' in l
    ]
    out = []
    for k, (ln, nm) in enumerate(starts):
        end = starts[k + 1][0] - 1 if k + 1 < len(starts) else len(lines)
        out.append((ln, nm, '\n'.join(lines[ln - 1:end])))
    return out


def check_slice(path):
    """Return (findings, checked_counts). A finding is (severity, rule, where, detail)."""
    f = []
    server = os.path.join(path, '_lib', 'server')
    if not os.path.isdir(server):
        return None, None
    rel = os.path.relpath(path, ROOT)
    ts = sorted(x for x in os.listdir(server) if x.endswith('.ts'))
    counts = {'files': len(ts), 'actions': 0, 'tests': 0}

    # R5 · a slice with no test is a slice nobody can prove. It is also how both existing slices
    # shipped, which is why this is blocking rather than advisory.
    tdir = os.path.join(server, '__tests__')
    tests = sorted(x for x in os.listdir(tdir) if x.endswith('.test.ts')) if os.path.isdir(tdir) else []
    counts['tests'] = len(tests)
    if not tests:
        f.append((BLOCKING, 'R5 a test exists', f'{rel}/_lib/server/__tests__/',
                  'no .test.ts file. ADR-019 section 5: route behaviour is tested beside the route'))

    for name in ts:
        p = os.path.join(server, name)
        src = read(p)
        lines = src.splitlines()
        where = f'{rel}/_lib/server/{name}'

        # R1 · a server-action file must be unimportable from the client
        if "'use server'" in src and "import 'server-only'" not in src:
            f.append((BLOCKING, 'R1 server-only', where,
                      "has 'use server' but not import 'server-only' (ADR-019 section 3)"))

        # R2 · the RLS bypass needs a reason in writing, at the point of use
        for i, l in enumerate(lines):
            if 'getSupabaseServerAdminClient()' in l:
                above = '\n'.join(lines[max(0, i - 5):i])
                if '//' not in above:
                    f.append((BLOCKING, 'R2 bypass justified', f'{where}:{i + 1}',
                              'getSupabaseServerAdminClient() with no comment above it. It has '
                              'bypassrls = true (ADR-019 section 4)'))

        # R4 · the permission name comes from the typed constant, never a literal or a cast
        for i, l in enumerate(lines):
            m = re.search(r'permission_name:\s*(.+?),?\s*$', l)
            if m and 'PERMISSIONS.' not in m.group(1):
                f.append((BLOCKING, 'R4 typed permission', f'{where}:{i + 1}',
                          f'permission_name is {m.group(1)[:40]!r}; use PERMISSIONS from '
                          "'~/lib/permissions' so a typo is a type error"))

        # R3 · an action either calls the gate, or says in writing what gates it instead.
        #
        # THE COMMENT MUST NOT COUNT AS THE CALL. The first version of this rule tested
        # `'has_permission' in body`, and the moment the reference slice gained comments explaining
        # where its gates live, four ungated actions started passing on the strength of the word
        # appearing in a comment. Strip comments first, then look for a call.
        for ln, nm, body in actions_in(src):
            counts['actions'] += 1
            code = strip_comments(body)
            if re.search(r'has_permission\s*\(|[\'"]has_permission[\'"]', code):
                continue
            if re.search(r'//.*\bNO has_permission\b', body):
                continue
            f.append((BLOCKING, 'R3 gate or reason', f'{where}:{ln}',
                      f'{nm} calls has_permission zero times and no comment says what gates it '
                      'instead. Write "NO has_permission CHECK HERE, DELIBERATELY" and the reason, '
                      'or add the check'))

    # Route hygiene. Advisory: these degrade the product rather than open it.
    for route in ('page.tsx', os.path.join('[id]', 'page.tsx')):
        p = os.path.join(path, route)
        if not os.path.isfile(p):
            continue
        src, where = read(p), f'{rel}/{route}'
        if 'withI18n' not in src:
            f.append((ADVISORY, 'R6 withI18n', where, 'default export is not wrapped in withI18n'))
        if 'generateMetadata' not in src:
            f.append((ADVISORY, 'R7 generateMetadata', where,
                      'no generateMetadata built from createI18nServerInstance'))
        n = len(src.splitlines())
        if n > 60:
            f.append((ADVISORY, 'R8 thin route', where,
                      f'{n} lines. The reference list route is 43 and ADR-019 calls that the '
                      'ceiling, not the average'))
    return f, counts


def main(argv):
    targets = []
    if '--all' in argv:
        targets = [os.path.join(WEB_HOME, d) for d in sorted(os.listdir(WEB_HOME))
                   if os.path.isdir(os.path.join(WEB_HOME, d, '_lib', 'server'))]
    else:
        args = [a for a in argv if not a.startswith('-')]
        if not args:
            print(__doc__)
            return 2
        targets = [a if os.path.isabs(a) else os.path.join(ROOT, a) for a in args]

    worst, any_checked = 0, False
    for t in targets:
        findings, counts = check_slice(t)
        name = os.path.basename(t.rstrip('/'))
        if findings is None:
            print(f'NOT A SLICE: {t} has no _lib/server directory')
            worst = max(worst, 2)
            continue
        any_checked = True
        blocking = [x for x in findings if x[0] == BLOCKING]
        advisory = [x for x in findings if x[0] == ADVISORY]
        print(f'\n{"=" * 78}\n{name}  ·  {counts["files"]} server files, '
              f'{counts["actions"]} actions, {counts["tests"]} test files')
        for sev, rule, where, detail in blocking + advisory:
            print(f'  {sev:4s}  {rule:22s} {where}\n        {detail}')
        if not findings:
            print('  nothing to report')
        if blocking:
            worst = max(worst, 1)

    print(f'\n{"=" * 78}')
    if not any_checked:
        print('SLICE PATTERN VERDICT: NOT A SLICE')
        return 2
    if worst == 0:
        print('SLICE PATTERN VERDICT: PASS · every blocking rule holds. This says nothing about '
              'whether the database enforces anything.')
    else:
        print('SLICE PATTERN VERDICT: FAIL · at least one blocking rule is broken. See ADR-019 '
              'sections 3 and 4.')
    return worst


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
