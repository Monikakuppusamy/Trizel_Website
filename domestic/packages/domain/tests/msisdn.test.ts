/** WhatsApp recipients · the phone normaliser. Pure: no database, no network, nothing sent. */
import { describe, it, expect } from 'vitest';
import { normaliseMsisdn, DEFAULT_COUNTRY_CODE } from '../src/msisdn.js';

describe('normaliseMsisdn · every way a person writes one Indian mobile number means the same number', () => {
  const same = '919800000010';
  it.each([
    '+919800000010',
    '+91 98000 00010',
    '+91-98000-00010',
    '+91 (98000) 00010',
    '0091 9800000010',
    '919800000010',
    '9800000010',
    '98000 00010',
    '09800000010',
    '  98000.00010  ',
  ])('reads %j as %s', (raw) => {
    expect(normaliseMsisdn(raw)).toBe(same);
  });

  it('is what the dedupe key and the recipient column rely on: two spellings, one string', () => {
    expect(normaliseMsisdn('+91 98000 00010')).toBe(normaliseMsisdn('09800000010'));
  });

  it('returns digits only: no plus, which is the form the Cloud API echoes back as wa_id', () => {
    expect(normaliseMsisdn('+919800000010')).toMatch(/^[0-9]+$/);
  });
});

describe('normaliseMsisdn · a foreign number must say what country it is', () => {
  it('accepts an explicit international number, with the plus or the 00 prefix', () => {
    expect(normaliseMsisdn('+1 (650) 555-1234')).toBe('16505551234');
    expect(normaliseMsisdn('+44 7911 123456')).toBe('447911123456');
    expect(normaliseMsisdn('0044 7911 123456')).toBe('447911123456');
  });

  it('reads a BARE number as Indian, and only when it could be an Indian mobile', () => {
    expect(normaliseMsisdn('9800000010')).toBe('919800000010');
    expect(normaliseMsisdn('1234567890')).toBeNull();      // starts 1: not an Indian mobile, so it is refused, not read as another country
    expect(normaliseMsisdn('4423456789')).toBeNull();      // a Chennai landline cannot receive WhatsApp
  });

  it('documents its own limit: a bare US number whose digits happen to be a valid Indian mobile is read as Indian', () => {
    // 6505551234 begins 6, which is a valid Indian mobile prefix, so without a plus there is no way to
    // tell. This is why the default country code is a parameter and a TODO, and why the contact card
    // should carry the plus for anyone outside India.
    expect(normaliseMsisdn('6505551234')).toBe('916505551234');
    expect(normaliseMsisdn('+16505551234')).toBe('16505551234');
  });

  it('takes the default country code as a parameter, so a tenant can carry its own later', () => {
    expect(DEFAULT_COUNTRY_CODE).toBe('91');
    expect(normaliseMsisdn('4155551234', '1')).toBe('14155551234');
    expect(normaliseMsisdn('14155551234', '1')).toBe('14155551234');
  });
});

describe('normaliseMsisdn · refuses what it cannot place, rather than sending a customer\'s notice to a stranger', () => {
  it.each([
    [null], [undefined], [''], ['   '],
    ['abc'], ['98000 00010 ext 4'], ['9800000010x'], ['+'], ['++919800000010'], ['91+9800000010'],
    ['12345'],                    // far too short
    ['+0123456789'],              // a country code never starts with 0
    ['+91 98000'],                // too short once the plus has said it is international
    ['+9198000000101234'],        // 16 digits: beyond E.164
    ['98000000101'],              // 11 digits not starting 0
    ['919800000010123'],          // 15 digits not shaped like 91 + 10
    ['5800000010'],               // 10 digits, but 5 is not an Indian mobile prefix
  ])('returns null for %j', (raw) => {
    expect(normaliseMsisdn(raw as string | null | undefined)).toBeNull();
  });
});
