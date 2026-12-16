# 🚀 Rate Validation Engine - Quick Reference

## Sample Test Invoices

After seeding the database, you'll have these test invoices:

| Invoice # | Carrier | Route | Status | Discrepancy |
|-----------|---------|-------|---------|-------------|
| **INV-VAL-001** | ANLU | Shanghai → Melbourne | 🔴 Overcharged | $230 (multiple charges) |
| **INV-VAL-002** | Ocean Freight Inc | LA → Sydney | ✅ Correct | $0 |
| **INV-VAL-003** | Euro Shipping | Hamburg → Melbourne | 🟡 Mixed | -$50 + $80 |
| **INV-VAL-004** | ANLU | Korea → NYC | ❓ No Rate Card | Unknown |

## Testing Steps

1. **Navigate to Invoice**
   ```
   http://localhost:3000/home/makerkit/invoices
   → Click any INV-VAL-00X invoice
   ```

2. **Run Validation**
   ```
   → Click "Rate Validation" tab
   → Click "Validate Invoice" button
   → View results instantly
   ```

3. **Check Results**
   - 🟢 **Green**: Matches rate card
   - 🔴 **Red**: Overcharge detected
   - 🟡 **Yellow**: Needs review
   - ⚪ **Gray**: No rate card found

## Key Metrics Displayed

- **Total Savings**: Amount that can be disputed
- **Discrepancies**: Number of mismatched charges
- **Confidence Score**: How certain the match is (0-100%)

## Sample Rate Card (from CSV)

```
ANLU China to Australia 2025
├── Basic Ocean Freight: $1,200
├── Bunker Adjustment: $350
├── Terminal Handling: $275
├── Final Delivery: $220
└── Import Documentation: $150
```

## Common Discrepancy Types

| Type | Description | Action |
|------|-------------|--------|
| **Overcharge** | Invoiced > Rate Card | Dispute with carrier |
| **Undercharge** | Invoiced < Rate Card | Review for accuracy |
| **Unmatched** | Charge not in rate card | Verify if valid |
| **Wrong UOM** | Unit mismatch | Recalculate |

## Validation Triggers

- ✅ Automatic on invoice upload
- ✅ Automatic on invoice edit
- ✅ Manual via "Re-validate" button
- ✅ Batch via admin tools

## Quick Wins

1. **INV-VAL-001** shows $230 in overcharges - immediate dispute opportunity
2. **INV-VAL-003** has mixed results - review the $80 fuel overcharge
3. **INV-VAL-004** needs rate card - identify missing contract rates

## Support

- View detailed guide: [RATE_VALIDATION_ENGINE_GUIDE.md](RATE_VALIDATION_ENGINE_GUIDE.md)
- Technical details: [SETUP_COMPLETE.md](SETUP_COMPLETE.md#rate-validation-engine---completed)