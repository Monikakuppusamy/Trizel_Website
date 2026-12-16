# Rate Card Upload Sample — scenario coverage

File: `rate-card-upload-sample.csv` — the **vendor wide format** (Malvin/CIMC template). The first 3 rows are the required headers, reused verbatim from a known-good submission:
- Row 1 — charge codes (e.g. `1014`, `2006`, `3008`) above each charge column
- Row 2 — UOM per charge column (`BL`, `CNTR`, …)
- Row 3 — column labels (`Forwarder … Currency … Ocean Freight … Currency … Valid From/To`)

Currency is set **per section**: column `Currency` (origin) · `Currency` (ocean/PTP) · `Currency` (destination). Each data row = one lane / container type.

## How to use
Upload via the **rate-card upload** screen as the LSP/vendor account (Forwarder `CIMC`). All 6 rows share the same forwarder so they import as lanes of one rate card.

All ports are valid `locations` codes and the carrier is `COSCO` (in the carriers master) — so the upload preview shows **no port/carrier warnings**.

## Rows & what each tests
| # | Lane (PoL → PoD) | Container | Origin cur | Ocean cur | Dest cur | Tests |
|---|------|-----------|-----------|-----------|----------|-------|
| 1 | CNSHA → AUMEL | 40HC | CNY | USD | AUD | Standard multi-currency lane |
| 2 | CNSHA → AUMEL | 20GP | CNY | USD | AUD | Second container type on the same lane |
| 3 | CNNGB → AUSYD | 40GP | CNY | USD | AUD | Different lane/route |
| 4 | CNSZX → AUBNE | 40HC | CNY | **EUR** | AUD | Ocean freight billed in EUR → EUR→base conversion |
| 5 | CNSHA → AUFRE | 20GP | **AUD** | **AUD** | **AUD** | Single-currency lane (no conversion) |
| 6 | CNNGB → AUMEL | 40HC | CNY | **GBP** | AUD | Ocean freight billed in GBP → GBP→base conversion |

## What to verify after upload
1. **Charges import** across all 6 lanes with the correct per-section currencies (origin CNY, ocean USD/EUR/GBP, destination AUD).
2. **Base-currency conversion** (the recent fix): on the rate card detail → Lane Pairs & Charges, every non-base charge (CNY/EUR/GBP) shows the converted base amount — none blank. The cross-rate is computed against the card's base (AUD), not USD.
3. **Display-currency selector** (new): change the "Display currency" dropdown → Summary totals and every charge re-convert; the original charge currency stays as a muted secondary; an unconvertible currency falls back to base with a hint.
4. **Single-currency lane (row 5)**: all amounts already in AUD; converting to another currency scales them by the rate.

## Notes
- Charge codes/UOM in the header rows are real codes from the master, so charges map correctly.
- `Valid From/To` = `1-Feb-26` … `30-Mar-26` (adjust if you want current-dated validity).
- Amounts are illustrative; vary them to test totals/percentages.
