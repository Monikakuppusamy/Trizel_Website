# Does a reverse leave behind only what its own file DECLARED it leaves behind?
#
# The per-file rehearsal used to answer a question no alter-only migration can pass: does this
# file reverse to the fingerprint that existed immediately before it. A file that only adds a
# column to a table an earlier migration owns has nothing of its own to drop - its reverse is an
# honest no-op by design - so the fingerprint CANNOT come back, and the walk went red on the first
# such file every time. 26 of the 75 domestic migrations are in that class.
#
# What is asked instead: every difference the reverse leaves must be one the reverse's own header
# declares, naming the object and the earlier migration whose reverse does remove it. Both
# directions are checked, because a tolerance list is only worth what its tightest end is worth:
#
#   - no difference may be UNDECLARED        · a leftover the file never admitted to
#   - no declaration may be UNWITNESSED      · a file claiming residue it does not actually leave,
#                                              which is how an over-broad list hides a real one
#   - the fingerprint's own COUNTS must move by exactly the tolerated lines, so a difference
#     cannot be waved through in one section and go missing from the tally in another
#
# Section-aware on purpose. CONSTRAINTS, INDEXES and POLICIES lines are all shaped
# `public.<table>|<name>|<definition>`, so a comparison that only looked at the line text would
# let a declared index excuse an undeclared policy of the same name. The two fingerprints are
# therefore read WITH their section headers and compared as a multiset per section, rather than
# diffed as flat text.
#
#   awk -f declared-residue.awk -v before=A -v after=B -v carriers=C -v labels=L \
#       -v noop=0|1 -v noop_changed=N
#
# C is one declared object name per line, L is one `type|label` per line, both read out of the
# reverse file's OWN header by the caller - never from REVERSE.sql, so a per-file run cannot
# tolerate more than that one migration declared.
#
# Prints UNTOLERATED / UNWITNESSED / COUNTS / TOLERATED records and a final VERDICT, and exits 0
# either way: the caller decides what a FAIL means.
#
# The caller is declared_check() in lib/declared-tolerance.sh, which the per-file rehearsal runs. It
# strips the blank lines an empty section is dumped as before calling this, reads C, L and noop from
# the reverse's header, and adds the one refusal this file cannot make on its own: row level security
# that was enabled and no longer is. A TABLES line is a line like any other here, so a declared
# object's TABLES line is forgiven whatever changed on it (declared-tolerance.test.sh pins the
# refusal that sits around that).

function section_of(line,   w) { sub(/^── /, "", line); w = line; sub(/ .*$/, "", w); return w }

# The object a fingerprint line hangs off. Residue is declared at object level because an inline
# `references` makes a constraint postgres names itself and a `create or replace view` moves an
# md5 - neither is predictable from the SQL, while the object they hang off always is.
function carrier_of(sec, payload,   f, n) {
  # Only PUBLIC objects can be declared, so a column of auth.<x> or storage.<x> must not be excused
  # by a declared public.<x> of the same name. The other sections below get this for free: their
  # object keeps its schema prefix unless it is public, and a prefixed name never equals a declared
  # bare one. This one splits the prefix off, so it has to ask.
  if (sec == "COLUMNS")   { split(payload, f, "|"); split(f[1], n, "."); return (n[1] == "public" ? n[2] : "") }
  if (sec == "FUNCTIONS") { split(payload, f, "|"); n[1] = f[1]; sub(/^public\./, "", n[1]); sub(/\(.*$/, "", n[1]); return n[1] }
  # TABLE GRANTS (grantee|schema.table|privilege) and COLUMN GRANTS (grantee|schema.table.column|
  # privilege) hang off the table in FIELD 2. The role in field 1 is who was granted, not what was
  # altered, and the generic path below would answer "authenticated" for all of them: a declared
  # `leaves public.t [grants]` could then neither excuse its own grants nor be witnessed by them.
  # section_of() returns the header's FIRST WORD, so these two arrive as "TABLE" and "COLUMN", one
  # letter away from the "TABLES" and "COLUMNS" sections above, which are different sections with a
  # different shape. The `sec == "TABLE"` branch removed below was judged unreachable on the
  # reading that "TABLE" could only mean the TABLES section, whose field 2 is relkind. It is
  # reachable: it is the first word of the TABLE GRANTS header, and field 2 is right for that one.
  if (sec == "TABLE")     { split(payload, f, "|"); n[1] = f[2]; sub(/^public\./, "", n[1]); return n[1] }
  if (sec == "COLUMN")    { split(payload, f, "|"); split(f[2], n, "."); return (n[1] == "public" ? n[2] : "") }
  if (sec == "COUNTS" || sec == "SCHEMAS" || sec == "ENUM") return ""
  # TABLES falls through to the generic path below, and correctly: its payload is
  # `schema.name|relkind|...`, so field 1 IS the object. There used to be a `sec == "TABLE"`
  # branch here taking field 2, which is relkind. It was removed as unreachable for TABLES, and it
  # is: the header reads "TABLES", plural. It would have answered "r" for every table the day
  # anyone made that header singular, so the plural stays pinned by declared-residue.test.sh. The
  # singular is TABLE GRANTS' first word, handled above with the field that is right for it.
  split(payload, f, "|"); n[1] = f[1]; sub(/^public\./, "", n[1]); return n[1]
}

# Which COUNTS line restates which section. tables= and views= are deliberately NOT mapped to a
# section: they count a subset of the TABLES section (relkind r,p and v,m respectively), so their
# net is asserted to be ZERO instead. Residue only ever alters an object that already existed
# before the file ran, so a table or a view appearing or disappearing is never residue - it is a
# leftover, and this is where that gets caught rather than excused.
function counter_section(c) {
  if (c == "columns")     return "COLUMNS"
  if (c == "policies")    return "POLICIES"
  if (c == "indexes")     return "INDEXES"
  if (c == "constraints") return "CONSTRAINTS"
  if (c == "enum_labels") return "ENUM"
  if (c == "functions")   return "FUNCTIONS"
  if (c == "triggers")    return "TRIGGERS"
  return ""
}

BEGIN {
  FS = "\n"
  while ((getline l < carriers) > 0) if (l != "") declared[l] = 1
  while ((getline l < labels)   > 0) if (l != "") declared_label[l] = 1

  sec = "?"
  while ((getline l < before) > 0) {
    if (l ~ /^── /) { sec = section_of(l); continue }
    a[sec SUBSEP l]++; seca[sec SUBSEP l] = sec
  }
  sec = "?"
  while ((getline l < after) > 0) {
    if (l ~ /^── /) { sec = section_of(l); continue }
    b[sec SUBSEP l]++; secb[sec SUBSEP l] = sec
  }

  fail = 0; tolerated = 0; untolerated = 0

  # ── every line the reverse left behind (b > a) and every one it took too much of (a > b) ─────
  for (k in b) {
    n = b[k] - (k in a ? a[k] : 0)
    if (n <= 0) continue
    classify(secb[k], payload_of(k), "+", n)
  }
  for (k in a) {
    n = a[k] - (k in b ? b[k] : 0)
    if (n <= 0) continue
    classify(seca[k], payload_of(k), "-", n)
  }

  # ── the fingerprint's own tally has to agree with what was tolerated ─────────────────────────
  for (c in cnt_before) {
    if (!(c in cnt_after)) continue
    delta = cnt_after[c] - cnt_before[c]
    s = counter_section(c)
    expect = (s == "" ? 0 : (s in net ? net[s] : 0))
    if (delta != expect) {
      printf "COUNTS\t%s\t%d\t%d\n", c, delta, expect
      fail = 1
    }
  }

  # ── and nothing may be declared that is not actually there ───────────────────────────────────
  for (d in declared)
    if (!(d in witnessed)) { printf "UNWITNESSED\tobject\tpublic.%s\n", d; fail = 1 }
  for (d in declared_label)
    if (!(d in witnessed_label)) { printf "UNWITNESSED\tenum label\t%s\n", d; fail = 1 }

  # ── a reverse that says NOTHING TO DROP must have changed nothing at all ─────────────────────
  if (noop + 0 == 1 && noop_changed + 0 != 0) {
    printf "NOOP\t%d\n", noop_changed
    fail = 1
  }

  printf "TOLERATED\t%d\n", tolerated
  printf "VERDICT\t%s\n", (fail || untolerated ? "FAIL" : "OK")
}

function payload_of(k,   f) { split(k, f, SUBSEP); return f[2] }

function classify(sec, payload, sign, n,   c, lab, parts) {
  # Anything the reverse leaves that the fingerprint of the no-op comparison already counted is
  # still classified here: the two checks answer different questions and neither substitutes.
  # The COUNTS lines are a restatement of the sections above, reconciled separately below.
  if (sec == "COUNTS") {
    split(payload, parts, "=")
    if (sign == "-") cnt_before[parts[1]] = parts[2] + 0
    else             cnt_after[parts[1]]  = parts[2] + 0
    return
  }
  # An enum label the file's own header declares irreversible. Postgres has no DROP VALUE, so it
  # can only ever be an ADDITION that stays - a MISSING label is a real failure, never residue.
  if (sec == "ENUM" && sign == "+" && match(payload, /^public\.[a-z_0-9]+\|[0-9.]+\|/)) {
    split(substr(payload, 1, RLENGTH), parts, "|")
    c = parts[1]; sub(/^public\./, "", c)
    lab = c "|" substr(payload, RLENGTH + 1)
    if (lab in declared_label) {
      witnessed_label[lab] = 1
      tolerated += n; net[sec] += n
      return
    }
  }
  c = carrier_of(sec, payload)
  if (c != "" && c in declared) {
    witnessed[c] = 1
    tolerated += n
    net[sec] += (sign == "+" ? n : -n)
    return
  }
  printf "UNTOLERATED\t%s\t%s\t%s\n", sign, sec, payload
  untolerated += n
}
