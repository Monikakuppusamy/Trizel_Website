/** #430 · the Insurance card on the LR detail screen, rendered to HTML (no browser needed). */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { InsuranceCard } from '../LrInsuranceCard';
import type { LrInsuranceFields } from '../lrInsurance';

const lr = (over: Partial<LrInsuranceFields>): LrInsuranceFields => ({
  insured: false, insurer_name: null, insurance_policy_number: null, insured_value_paise: null, ...over,
});
const render = (over: Partial<LrInsuranceFields>) => renderToStaticMarkup(createElement(InsuranceCard, { lr: lr(over) }));

describe('InsuranceCard', () => {
  it('shows an insured LR\'s insurer, policy and insured value (the TRZ-265 D6 row)', () => {
    const html = render({ insured: true, insurer_name: 'New India Assurance', insurance_policy_number: 'NIA/MC/2026/TRZ265-B', insured_value_paise: '37500000' });
    expect(html).toContain('<h3>Insurance</h3>');
    expect(html).toMatch(/data-testid="insurance-cover">Insured</);
    expect(html).toMatch(/data-testid="insurance-insurer">New India Assurance</);
    expect(html).toMatch(/data-testid="insurance-policy"><span class="[^"]*mono[^"]*">NIA\/MC\/2026\/TRZ265-B</);
    expect(html).toMatch(/data-testid="insurance-value">₹3,75,000.00</);
    expect(html).not.toContain('insurance-none');
  });

  it('says plainly that an LR is not insured, and shows no cover rows', () => {
    const html = render({ insured: false });
    expect(html).toContain('<h3>Insurance</h3>');
    expect(html).toMatch(/data-testid="insurance-none">Not insured. No insurance cover is recorded on this LR.</);
    expect(html).not.toContain('insurance-insurer');
    expect(html).not.toMatch(/docs\/01|§/);
  });

  it('is on the LR detail screen, after the customer references (the lorry receipt order)', () => {
    // LrDetail.tsx needs the desk shell's build-time constants, so it is read as text, not rendered.
    const src = readFileSync(fileURLToPath(new URL('../LrDetail.tsx', import.meta.url)), 'utf8');
    const refs = src.indexOf('<h3>Customer references</h3>');
    const card = src.indexOf('<InsuranceCard lr={lr} />');
    expect(refs, 'the Customer references card is still on the screen').toBeGreaterThan(-1);
    expect(card, 'LrDetailScreen renders <InsuranceCard lr={lr} />').toBeGreaterThan(-1);
    expect(card).toBeGreaterThan(refs);
  });
});
