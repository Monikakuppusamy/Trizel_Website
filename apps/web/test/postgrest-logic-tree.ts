/** Test helper: a model of PostgREST's logic-tree parser, for tests of filter strings. */

/**
 * A small model of how PostgREST reads the string given to `.or(...)` (the client sends it as `or=(<string>)`). It follows
 * the parser in PostgREST's QueryParams: conditions are separated by ",", `and(...)` / `or(...)` nest, a condition is
 * `column.operator.value`, and a value is either double-quoted (a backslash escapes the next character, and the closing
 * quote must be followed by "," or ")") or runs to the next "," or ")". It returns the leaf conditions, so a test can
 * count them: a value that adds a condition shows up as an extra leaf.
 */
export type Leaf = { column: string; operator: string; value: string };
export function parseLogicTree(filters: string): Leaf[] {
  const s = `(${filters})`;
  let i = 0;
  const leaves: Leaf[] = [];
  const fail = (why: string): never => {
    throw new Error(`parse error at ${i}: ${why}`);
  };
  const quoted = (): string | null => {
    if (s[i] !== '"') return null;
    let j = i + 1;
    let out = '';
    while (j < s.length && s[j] !== '"') {
      if (s[j] === '\\') {
        j += 1;
        if (j >= s.length) return null;
      }
      out += s[j];
      j += 1;
    }
    if (s[j] !== '"') return null;
    if (s[j + 1] !== ',' && s[j + 1] !== ')') return null; // notFollowedBy (noneOf ",)")
    i = j + 1;
    return out;
  };
  const raw = (): string => {
    const start = i;
    while (i < s.length && s[i] !== ',' && s[i] !== ')') i += 1;
    return s.slice(start, i);
  };
  const group = (): void => {
    if (s[i] !== '(') fail('expected (');
    i += 1;
    for (;;) {
      condition();
      if (s[i] === ',') {
        i += 1;
        continue;
      }
      if (s[i] === ')') {
        i += 1;
        return;
      }
      fail('expected , or )');
    }
  };
  const condition = (): void => {
    const nested = /^(?:not\.)?(?:and|or)\(/.exec(s.slice(i));
    if (nested) {
      i += nested[0].length - 1;
      group();
      return;
    }
    const head = /^([a-z_][a-z0-9_]*)\.(?:not\.)?([a-z]+)\./.exec(s.slice(i));
    if (!head) fail('expected column.operator.');
    i += head![0].length;
    const save = i;
    const q = quoted();
    let value: string;
    if (q !== null) value = q;
    else {
      i = save;
      value = raw();
    }
    leaves.push({ column: head![1]!, operator: head![2]!, value });
  };
  group();
  if (i !== s.length) fail('trailing text');
  return leaves;
}
