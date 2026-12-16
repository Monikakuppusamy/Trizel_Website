/**
 * TRZ-203 · the operation ids that belong to generated documents, with no database.
 *
 * A generated document's operation id is a version-5 UUID (documentOperationId), and dom173 reserves that space in the database:
 * a row of public.lr_documents may hold a version-5 operation id only as the generated document it names. The application's own
 * photo route (POST /photos/chunk) files a row at whatever id the client sends, so it asks isGeneratedDocumentId first and answers
 * 400. The database is the floor, this is the early and readable refusal, and the two must agree on every uuid Postgres reads: the
 * DATABASE half of that claim (the same list of spellings, asked of Postgres) is documentService.integration.test.ts.
 *
 * What the id of a client looks like is the other half: the handset makes version-4 ids (trizel-mobile src/engine/queue.ts uuid()),
 * and so does every test in this repository (crypto.randomUUID), so refusing version 5 refuses none of them.
 */
import { describe, it, expect } from 'vitest';
import { documentOperationId, isGeneratedDocumentId, uuidv5 } from '../src/documentService';

const LR = '0b7d3a52-6c1e-4f08-9a2d-5e83b1c47f60';

/** The spellings Postgres reads as one uuid: case, braces, and hyphens after any group of four digits or none at all. */
const spellings = (id: string) => {
  const bare = id.replace(/-/g, '');
  return [id, id.toUpperCase(), `{${id}}`, bare, bare.toUpperCase(), `{${bare}}`, bare.match(/.{4}/g)!.join('-'), `{${bare.match(/.{4}/g)!.join('-')}}`];
};

/** The shape the handset makes: version 4, variant 8 to b (queue.ts uuid()). */
const handsetId = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
  const r = (Math.random() * 16) | 0;
  return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
});

describe('isGeneratedDocumentId · the space reserved for generated documents', () => {
  it('is true for every id documentOperationId makes, whatever the kind', () => {
    for (const id of [
      documentOperationId('lr', LR), documentOperationId('mawb', LR), documentOperationId('tax_invoice', LR),
      documentOperationId('credit_note', LR, 'BLIS/CN/26-27/00001'), documentOperationId('credit_note', LR, 'a number that has not been issued'),
    ]) expect(isGeneratedDocumentId(id), id).toBe(true);
  });

  it('is true for each of those in every spelling Postgres reads', () => {
    for (const id of [documentOperationId('lr', LR), documentOperationId('credit_note', LR, 'BLIS/CN/26-27/00001')]) {
      for (const spelling of spellings(id)) expect(isGeneratedDocumentId(spelling), spelling).toBe(true);
    }
  });

  it('is false for the ids a client makes: random version 4, the handset\'s own generator, and the ones the tests use', () => {
    for (let i = 0; i < 500; i++) {
      for (const id of [crypto.randomUUID(), handsetId()]) {
        expect(isGeneratedDocumentId(id), id).toBe(false);
        for (const spelling of spellings(id)) expect(isGeneratedDocumentId(spelling), spelling).toBe(false);
      }
    }
    expect(isGeneratedDocumentId('00000000-0000-4000-8000-0000000a0003')).toBe(false);   // the literal ids of the pgTAP fixtures
  });

  it('reads the version digit and nothing else: only 5 in the third group counts', () => {
    const withVersion = (v: string) => `7f3b2a10-9c41-${v}d68-b2e7-0a6c4d1f8e23`;
    for (const v of '012346789abcdef') expect(isGeneratedDocumentId(withVersion(v)), `version ${v}`).toBe(false);
    expect(isGeneratedDocumentId(withVersion('5'))).toBe(true);
    // a 5 anywhere else is not a version
    expect(isGeneratedDocumentId('5f3b2a10-5c41-4d68-b2e7-5a6c4d1f8e25')).toBe(false);
  });

  it('is false for what is not a uuid at all, which the database rejects by itself', () => {
    for (const junk of ['', ' ', 'not-a-uuid', '7f3b2a10-9c41-5d68-b2e7', `${documentOperationId('lr', LR)}0`, `x${documentOperationId('lr', LR)}`,
      ` ${documentOperationId('lr', LR)}`, '{' + documentOperationId('lr', LR), 'zzzzzzzz-zzzz-5zzz-zzzz-zzzzzzzzzzzz']) {
      expect(isGeneratedDocumentId(junk), JSON.stringify(junk)).toBe(false);
    }
  });
});

describe('documentOperationId · the house record is named by the text Postgres prints for its id', () => {
  // Computed by Postgres on 18 Oct 2026, for this house record: select extensions.uuid_generate_v5('7f3b2a10-9c41-5d68-b2e7-0a6c4d1f8e23',
  // kind || ':' || '0b7d3a52-6c1e-4f08-9a2d-5e83b1c47f60'), and for a credit note || ':BLIS/CN/26-27/00001'. The CHECK dom173 computes the same.
  const VECTORS: ReadonlyArray<readonly [Parameters<typeof documentOperationId>[0], string | undefined, string]> = [
    ['lr', undefined, '1e22d4d2-ae17-52f4-9ea4-07f921b85327'],
    ['mawb', undefined, '487acc7f-c175-5520-bee0-146140f3ef14'],
    ['tax_invoice', undefined, '1f8fa270-1b0a-5090-aa33-d6cf164aab91'],
    ['credit_note', 'BLIS/CN/26-27/00001', '802377be-99af-5398-96d2-c998a2a68df4'],
  ];

  it('gives the ids Postgres computes for the same house record, so no stored document id moves', () => {
    for (const [kind, discriminator, expected] of VECTORS) expect(documentOperationId(kind, LR, discriminator), kind).toBe(expected);
  });

  it('gives the same id for every spelling of the house record id that Postgres reads', () => {
    for (const spelling of spellings(LR)) {
      for (const [kind, discriminator, expected] of VECTORS) expect(documentOperationId(kind, spelling, discriminator), `${kind} ${spelling}`).toBe(expected);
    }
  });

  it('leaves a string Postgres would not read as a uuid as it was, for the database to refuse', () => {
    expect(documentOperationId('lr', 'not-a-uuid')).toBe(uuidv5('7f3b2a10-9c41-5d68-b2e7-0a6c4d1f8e23', 'lr:not-a-uuid'));
    expect(documentOperationId('lr', 'NOT-A-UUID')).toBe(uuidv5('7f3b2a10-9c41-5d68-b2e7-0a6c4d1f8e23', 'lr:NOT-A-UUID'));
  });
});

describe('documentOperationId · only a credit note takes a number, and a credit note always does', () => {
  // The CHECK dom173 puts on lr_documents appends document_number for a credit note and for no other kind, and computes no id for a
  // credit note without one. An id made outside that rule would be refused by the database as HTTP 500, so it is refused here first.
  it('refuses a credit note with no number, or with an empty one', () => {
    expect(() => documentOperationId('credit_note', LR)).toThrow(/credit note is named by its number/);
    expect(() => documentOperationId('credit_note', LR, '')).toThrow(/credit note is named by its number/);
  });

  it('refuses a number for every other kind, an empty one included', () => {
    for (const kind of ['lr', 'mawb', 'tax_invoice'] as const) {
      expect(() => documentOperationId(kind, LR, 'BLIS/CN/26-27/00001'), kind).toThrow(/only a credit note takes a number/);
      expect(() => documentOperationId(kind, LR, ''), kind).toThrow(/only a credit note takes a number/);
    }
  });
});
