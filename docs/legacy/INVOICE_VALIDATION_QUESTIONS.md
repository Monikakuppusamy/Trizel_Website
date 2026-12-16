# Invoice Validation - Questions & Discussion Points

## 1. Financial Terminology & Display

### Current Implementation
- **Total Overcharge**: Shown when invoice amount > expected amount (e.g., Invoice $234, Expected $195 = $39 overcharge)
- **Total Undercharge**: Shown when invoice amount < expected amount
- **Potential Savings**: Currently shows $0 when overcharged, shows actual amount when undercharged

### Questions
1. **Definition of "Potential Savings"**:
   - **Option A (Current)**: Only show savings when undercharged (being charged less than expected)
   - **Option B**: Show absolute difference that could be recovered by disputing ALL discrepancies
   - **Option C**: Show only the amount that could be saved by accepting lower rates

2. **Rate Validation Summary Card**:
   - Currently shows "Total Savings" which might be confusing
   - Should it be renamed to "Total Discrepancy Amount" or "Potential Recovery"?
   - Should we differentiate between overcharges and undercharges in the summary?

### Proposed Changes
- Consider renaming "Total Savings" in rate validation to "Total Overcharge" when positive
- Add tooltip explanations for each financial metric
- Consider showing both "Overcharged Amount" and "Recoverable Amount" separately

## 2. Resolution Workflow

### Current Implementation
- Resolve button shows for all discrepancy items (including adhoc/unmatched)
- Resolution types: Accept Invoiced, Accept Expected, Negotiate Rate, Dispute Charge
- Resolution status shown as badges after resolution

### Questions
1. **Adhoc Items Resolution**:
   - Should adhoc items have different resolution options?
   - Should "Accept Expected" be available for adhoc items (currently expected = $0)?
   - Should we add "Create Rate Card Entry" as a resolution option?

2. **Bulk Resolution**:
   - Should we add "Resolve All" functionality?
   - Should similar discrepancies be grouped for bulk resolution?

## 3. Validation Status Types

### Current Implementation
- **Matched**: Line item matches rate card
- **Discrepancy**: Line item found in rate card but rates don't match
- **Unmatched/Adhoc**: Line item not found in any rate card

### Questions
1. Should we add more granular statuses?
   - "Partial Match" (e.g., charge code matches but route doesn't)
   - "Expired Rate" (rate card expired)
   - "Missing Rate Card" vs "Missing Charge Code"

2. How to handle edge cases?
   - Multiple rate cards matching
   - Overlapping date ranges
   - Different currencies

## 4. User Experience Issues

### Identified Issues
1. **Comment Refresh**: Comments don't appear immediately after adding (requires page refresh)
2. **Rate Card Display**: Sometimes not showing for matched items
3. **Validation Results**: May show stale data after re-validation

### Proposed Fixes
- [ ] Fix comment real-time updates
- [ ] Ensure rate card info always displays for matched items
- [ ] Add loading states during validation
- [ ] Show validation progress/status

## 5. Data Consistency

### Questions
1. **Expected Values for Adhoc Items**:
   - Currently set to $0 - is this correct?
   - Should we estimate based on similar items?
   - Should we show "N/A" instead?

2. **Discrepancy Calculations**:
   - How to handle quantity-based discrepancies?
   - Should we show per-unit discrepancy?
   - How to handle different units of measurement?

## 6. Reporting & Analytics

### Future Considerations
1. **Discrepancy Trends**:
   - Track overcharge patterns by carrier
   - Identify frequently disputed charges
   - Monitor resolution success rates

2. **Savings Reports**:
   - Actual savings (from accepted lower rates)
   - Potential savings (from unresolved discrepancies)
   - Historical comparison

## 7. Business Rules

### Questions
1. **Auto-Approval Thresholds**:
   - Should small discrepancies auto-approve?
   - What's the threshold?
   - Should it be configurable per account?

2. **Escalation Rules**:
   - When should discrepancies be escalated?
   - Who should be notified?
   - What's the escalation workflow?

## Next Steps
1. Review and prioritize these questions
2. Define clear business rules for each scenario
3. Update UI/UX based on decisions
4. Create user documentation

---
*Last Updated: December 2024*