# Lane Pair Validation Engine - Real-World Examples

## Example 1: Basic Seasonal Handover

**Scenario**: Lovisa (Shipper) awards Shanghai-Melbourne route to different LSPs by season

### Setup:
```
Route: CNSHA (Shanghai) → AUMEL (Melbourne)
Service: FCL, 40' Container, Sea Freight

CEVA (LSP1):
- Period: Jan 1, 2025 - Jun 30, 2025
- Carrier: Maersk
- Rate: $2,500 per container
- Transit: 21 days

GEODIS (LSP2):
- Period: Jul 1, 2025 - Dec 31, 2025
- Carrier: Maersk
- Rate: $2,300 per container
- Transit: 21 days
```

### Validation Result:
✅ **No Conflict** - Different validity periods, seamless handover

### Invoice Examples:
- Invoice dated Mar 15, 2025 → Validates against CEVA rate
- Invoice dated Aug 20, 2025 → Validates against GEODIS rate

---

## Example 2: Same Route, Different Services

**Scenario**: Multiple LSPs serve same route with different service levels

### Setup:
```
Route: CNSHA → AUMEL
Active Period: Jan 1, 2025 - Dec 31, 2025

CEVA:
- Service: FCL (Full Container)
- Container: 40' Standard
- Carrier: Maersk
- Rate: $2,500

GEODIS:
- Service: LCL (Consolidation)
- Carrier: MSC
- Rate: $150 per CBM
- Minimum: 1 CBM

DHL:
- Service: Air Freight Express
- Carrier: DHL Aviation
- Rate: $8.50 per KG
- Transit: 3 days
```

### Validation Result:
✅ **No Conflict** - Different service types (FCL vs LCL vs Air)

### Invoice Selection Logic:
- Shipment Type = "Full Container" → CEVA
- Shipment Type = "LCL" → GEODIS  
- Shipment Type = "Air Express" → DHL

---

## Example 3: Carrier Differentiation

**Scenario**: Same route and service, different carriers

### Setup:
```
Route: SGSIN (Singapore) → USNYC (New York)
Service: FCL, 40' Container
Period: Jan 1, 2025 - Dec 31, 2025

CEVA:
- Carrier: ONE (Ocean Network Express)
- Rate: $3,200
- Transit: 30 days via Pacific

GEODIS:
- Carrier: Hapag-Lloyd
- Rate: $3,350
- Transit: 28 days via Suez

Kuehne+Nagel:
- Carrier: CMA CGM
- Rate: $3,100
- Transit: 32 days via Pacific
```

### Validation Result:
✅ **No Conflict** - Different carriers make each lane unique

### Invoice Validation:
- Invoice shows "Carrier: ONE" → CEVA rate applies
- Invoice shows "Carrier: CMA CGM" → K+N rate applies

---

## Example 4: Exclusive Contract Scenario

**Scenario**: Exclusive agreement blocks other vendors

### Setup:
```
Route: HKHKG (Hong Kong) → USLAX (Los Angeles)
Service: All container types
Period: Jan 1, 2025 - Dec 31, 2025

CEVA:
- Type: EXCLUSIVE CONTRACT
- Covers: All FCL services
- Rate: Negotiated rates by container size
- Priority: N/A (exclusive)

GEODIS (Attempted):
- Service: FCL
- Period: Jun 1, 2025 - Dec 31, 2025
```

### Validation Result:
❌ **Conflict** - CEVA has exclusive rights

### System Behavior:
- GEODIS rate card upload → Warning: "Exclusive contract exists"
- Options: 
  1. Cancel upload
  2. Set as "inactive" for future use
  3. Override (requires shipper approval)

---

## Example 5: Complex Multi-Modal Route

**Scenario**: Door-to-door service with multiple legs

### Setup:
```
Full Route: Factory (Shenzhen) → CNSZX → HKHKG → USNYC → Warehouse (New Jersey)
Service Scope: DOOR_TO_DOOR

CEVA:
- Origin Truck: Shenzhen to SZX port
- Sea Freight: SZX → HKG → NYC
- Destination Truck: NYC to New Jersey
- Total Rate: $3,850
- Carrier (Sea): Maersk
- Valid: Jan-Jun 2025

GEODIS:
- Origin Truck: Shenzhen to HKG port (direct)
- Sea Freight: HKG → NYC
- Destination Truck: NYC to New Jersey
- Total Rate: $3,720
- Carrier (Sea): MSC
- Valid: Jan-Jun 2025
```

### Validation Result:
✅ **No Conflict** - Different routing (SZX vs direct to HKG)

### Unique Identifiers:
- CEVA: Origin→SZX→HKG→NYC→Delivery + Maersk
- GEODIS: Origin→HKG→NYC→Delivery + MSC

---

## Example 6: Supplier-Specific Rates

**Scenario**: Different rates for different suppliers/factories

### Setup:
```
Route: VNSGN (Ho Chi Minh) → USLAX (Los Angeles)
Service: FCL, 40' Container
Period: Jan 1, 2025 - Dec 31, 2025

CEVA:
- Supplier: "Nike Factories" (Code: NIKE-VN)
- Rate: $2,100 (contracted rate)
- Carrier: Evergreen

CEVA (Same LSP):
- Supplier: "Adidas Factories" (Code: ADID-VN)
- Rate: $2,250 (contracted rate)
- Carrier: Evergreen

CEVA (Same LSP):
- Supplier: "General/Others"
- Rate: $2,400 (standard rate)
- Carrier: Evergreen
```

### Validation Result:
✅ **No Conflict** - Different supplier codes

### Invoice Matching:
- Invoice from Nike factory → $2,100 rate
- Invoice from Adidas factory → $2,250 rate
- Invoice from other suppliers → $2,400 rate

---

## Example 7: Overlapping with Priorities

**Scenario**: Multiple valid options, system uses priority

### Setup:
```
Route: DEHAM (Hamburg) → CNSHA (Shanghai)
Service: FCL, 40' Container
Period: Jan 1, 2025 - Dec 31, 2025

CEVA:
- Carrier: Any (null)
- Rate: $1,800
- Priority: 100 (default)

GEODIS:
- Carrier: COSCO (specific)
- Rate: $1,750
- Priority: 50 (higher priority)

DHL:
- Carrier: Hapag-Lloyd (specific)
- Rate: $1,850
- Priority: 100 (default)
```

### Validation Logic:
1. Invoice with COSCO → GEODIS (specific match)
2. Invoice with Hapag-Lloyd → DHL (specific match)
3. Invoice with Yang Ming → GEODIS (priority 50 wins)
4. Invoice with no carrier → GEODIS (priority 50 wins)

---

## Example 8: Gap in Coverage

**Scenario**: Period with no LSP coverage

### Setup:
```
Route: JPTYO (Tokyo) → GBLON (London)

CEVA:
- Valid: Jan 1, 2025 - May 31, 2025
- Rate: $4,200

[GAP: Jun 1 - Jun 30, 2025]

GEODIS:
- Valid: Jul 1, 2025 - Dec 31, 2025
- Rate: $4,100
```

### System Behavior:
- Invoice dated Jun 15, 2025 → ❌ No valid rate found
- Dashboard shows → ⚠️ "Coverage gap for Tokyo-London in June"
- Suggested action → "Extend CEVA contract or start GEODIS earlier"

---

## Validation Decision Tree

```
Invoice Validation Process:
│
├─ 1. Extract Route Details
│   ├─ Origin, POL, POD, Delivery
│   ├─ Service Type (FCL/LCL/Air)
│   └─ Carrier, Container, Supplier
│
├─ 2. Find Active Vendor Relationships
│   └─ Shipper must have active vendor
│
├─ 3. Match Lane Pairs
│   ├─ Route match (based on service scope)
│   ├─ Date within validity period
│   ├─ Service characteristics match
│   └─ Is active = true
│
├─ 4. Handle Multiple Matches
│   ├─ Check exclusivity
│   ├─ Apply priority
│   ├─ Most specific wins
│   └─ Price comparison (if needed)
│
└─ 5. Return Result
    ├─ Success: Lane pair ID + Rate
    └─ Failure: Reason + Suggestions
```

---

## Best Practices

1. **Always Define Differentiators**
   - If same route/service, specify carrier
   - Use supplier codes for customer-specific rates
   - Set clear validity periods

2. **Use Priorities Wisely**
   - Lower number = higher priority
   - Default contracts at 100
   - Preferred vendors at 50
   - Spot rates at 200

3. **Handle Transitions**
   - Overlap by 1-2 days for smooth handover
   - Send notifications before expiry
   - Plan for renewal negotiations

4. **Exclusive Contracts**
   - Use sparingly
   - Clear documentation
   - Override process defined

5. **Coverage Analysis**
   - Regular gap analysis
   - Contingency planning
   - Multiple vendor strategy