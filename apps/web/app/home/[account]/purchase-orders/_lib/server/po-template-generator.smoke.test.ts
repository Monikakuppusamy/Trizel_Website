// Phase 34 Plan 01 — smoke test: confirms generatePoTemplate() returns a
// non-empty Buffer with a valid XLSX/ZIP signature and writes it to /tmp for
// optional manual inspection in Excel/Numbers (Task 3 checkpoint).
// This file is intentionally named *.smoke.test.ts so it stays separate from
// the project's regression suite. Delete after Plan 03 ships verified UAT.
import { describe, it, expect } from 'vitest';
import { writeFileSync } from 'node:fs';

import { generatePoTemplate, BLANK_ROW_COUNT } from './po-template-generator';

describe('po-template-generator smoke', () => {
  it('produces a non-empty buffer with a valid XLSX (ZIP) signature', async () => {
    const buf = await generatePoTemplate();

    expect(buf).toBeInstanceOf(Buffer);
    expect(buf.length).toBeGreaterThan(1024); // at minimum, header + 3 sheets

    // XLSX files are ZIP archives — first 4 bytes are PK\x03\x04
    expect(buf[0]).toBe(0x50); // P
    expect(buf[1]).toBe(0x4b); // K
    expect(buf[2]).toBe(0x03);
    expect(buf[3]).toBe(0x04);

    // Write to /tmp for optional human inspection per Task 3.
    writeFileSync('/tmp/po-template-test.xlsx', buf);
     
    console.log(
      `[smoke] wrote ${buf.length} bytes to /tmp/po-template-test.xlsx (BLANK_ROW_COUNT=${BLANK_ROW_COUNT})`,
    );
  });

  it('respects an explicit blankRowCount override', async () => {
    const small = await generatePoTemplate({ blankRowCount: 5 });
    const big = await generatePoTemplate({ blankRowCount: 50 });
    expect(small.length).toBeGreaterThan(0);
    expect(big.length).toBeGreaterThan(small.length);
  });
});
