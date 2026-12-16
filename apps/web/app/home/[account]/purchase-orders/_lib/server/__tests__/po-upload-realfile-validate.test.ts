import { describe, it, expect } from 'vitest';
import fs from 'node:fs';

import { parsePoUpload } from '../po-upload-actions';

// Validates the prepared upload files against the REAL system parser
// (extractPoRows -> validateRow -> groupByPoNumber). 0 errors == will upload clean.
const DIR = 'C:/Users/SvaanTech/Projects/trizel PO';
const V3 = `${DIR}/filled-v3`;

const cases: Array<{ label: string; file: string; po: string; items: number }> = [
  { label: 'LOV34345 (combined 3 containers)', file: `${DIR}/template_LOV34345_COMBINED.xlsx`, po: 'LOV34345', items: 121 },
  { label: 'LOV34456 Aberdeen', file: `${V3}/template_(Aberdeen Mall, BC CAN) - LOV34456 - CI PL.xlsx`, po: 'LOV34456', items: 93 },
  { label: 'LOV34438 Carrefour', file: `${V3}/template_(Carrefour Angrignon, QC CAN) - LOV34438 -CI PL.xlsx`, po: 'LOV34438', items: 88 },
  { label: 'LOV34469 May S5 UK', file: `${V3}/template_(May S5 Spare Store_UK) - LOV34469 - CI PL.xlsx`, po: 'LOV34469', items: 99 },
  { label: "LOV34468 Place d'Armes", file: `${V3}/template_(PLACE D'ARMES - VALENCIENNES_FRA) - LOV34468 - CI PL.xlsx`, po: 'LOV34468', items: 95 },
  { label: 'LOV34455 River Ridge', file: `${V3}/template_(River Ridge Mall, VA USA) - LOV34455 - CI PL.xlsx`, po: 'LOV34455', items: 96 },
];

describe('PO upload — real-parser validation of prepared files', () => {
  for (const c of cases) {
    it(`${c.label}: parses with 0 errors and ${c.items} line items`, async () => {
      expect(fs.existsSync(c.file), `file exists: ${c.file}`).toBe(true);
      const buf = fs.readFileSync(c.file);
      const pos = await parsePoUpload(buf);

      const totalItems = pos.reduce((s, p) => s + p.line_items.length, 0);
      const totalErrors = pos.reduce((s, p) => s + p.errors.length, 0);
      const totalWarnings = pos.reduce((s, p) => s + p.warnings.length, 0);
      const poNumbers = pos.map((p) => p.po_number);

      // eslint-disable-next-line no-console
      console.log(
        `[${c.po}] groups=${pos.length} po_numbers=${poNumbers.join(',')} lineItems=${totalItems} errors=${totalErrors} warnings=${totalWarnings}`,
      );
      if (totalErrors > 0) {
        // eslint-disable-next-line no-console
        console.log('  ERRORS:', JSON.stringify(pos.flatMap((p) => p.errors).slice(0, 10)));
      }

      expect(totalErrors).toBe(0);
      expect(totalItems).toBe(c.items);
      expect(poNumbers).toContain(c.po);
      expect(pos.length).toBe(1); // single PO per file
    });
  }
});
