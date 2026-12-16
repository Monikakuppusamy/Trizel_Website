# Partner Rate Card Markup System Implementation Guide

**Created**: August 27, 2025  
**Status**: Design Complete, Implementation Pending  
**Priority**: High

## 📋 Overview

This document provides a complete implementation guide for the charge-level markup system that LSPs apply to partner rate cards when assigning them to customers. The system allows granular control over pricing with bulk application options and post-assignment modifications.

## 🎯 Business Requirements

### Core Principles

1. **Charge-Level Granularity**: Markup is applied per charge code, not per rate card
2. **Flexibility**: Can increase (markup) or decrease (discount) prices
3. **Privacy**: Partners never see markup values or customer information
4. **Independence**: Customer rate cards become independent after creation
5. **Efficiency**: Bulk apply with individual overrides

### Use Cases

1. **Competitive Pricing**: LSP offers lower price on specific charges to win business
2. **Value Addition**: LSP adds premium for specialized handling
3. **Market Adaptation**: Different markup for different customers
4. **Service Bundling**: LSP adds own charges to partner's base offering

## 🏗 Technical Architecture

### Database Schema

```sql
-- Already exists: partner_charge_code_markups table
partner_charge_code_markups
├── id (uuid)
├── partner_relationship_id (references partner_relationships)
├── charge_code_id (references charge_codes)
├── markup_percentage (-100 to 1000)
├── markup_type (percentage/fixed/none)
├── fixed_markup_amount
├── minimum_markup_amount
├── maximum_markup_amount
├── is_active
├── priority
├── effective_from
└── effective_to

-- New table needed: rate_card_assignment_markups
-- Stores markup history for each assignment
CREATE TABLE rate_card_assignment_markups (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    source_rate_card_id UUID REFERENCES rate_cards(id),
    target_rate_card_id UUID REFERENCES rate_cards(id),
    customer_account_id UUID REFERENCES accounts(id),
    bulk_markup_percentage NUMERIC(7,4),
    bulk_markup_type TEXT,
    charge_markups JSONB, -- Store individual charge overrides
    created_by UUID REFERENCES auth.users(id),
    created_at TIMESTAMPTZ DEFAULT NOW()
);
```

### Markup Calculation Logic

```typescript
interface ChargeMarkup {
  chargeCodeId: string;
  originalAmount: number;
  markupType: 'percentage' | 'fixed' | 'none';
  markupValue: number;
  finalAmount: number;
}

interface BulkMarkupOptions {
  type: 'percentage' | 'fixed';
  value: number;
  applyToAll: boolean;
  excludeCharges?: string[]; // Charge codes to skip
}

function calculateMarkup(
  originalAmount: number,
  markupType: string,
  markupValue: number
): number {
  switch (markupType) {
    case 'percentage':
      return originalAmount * (1 + markupValue / 100);
    case 'fixed':
      return originalAmount + markupValue;
    case 'none':
      return originalAmount;
    default:
      return originalAmount;
  }
}
```

## 💻 Implementation Components

### 1. Markup Dialog Component

```typescript
// /app/home/[account]/rate-cards/_components/charge-markup-dialog.tsx

interface ChargeMarkupDialogProps {
  sourceRateCard: RateCard;
  targetCustomers: Customer[];
  onConfirm: (markups: ChargeMarkup[]) => void;
  onCancel: () => void;
}

export function ChargeMarkupDialog({ 
  sourceRateCard, 
  targetCustomers,
  onConfirm,
  onCancel 
}: ChargeMarkupDialogProps) {
  const [bulkMarkup, setBulkMarkup] = useState<BulkMarkupOptions>({
    type: 'percentage',
    value: 10,
    applyToAll: false
  });
  
  const [chargeMarkups, setChargeMarkups] = useState<Map<string, ChargeMarkup>>();
  
  // Features:
  // 1. Bulk apply buttons (10%, 15%, 20%, Custom)
  // 2. Individual charge override grid
  // 3. Live preview of final amounts
  // 4. Validation (min/max limits)
  // 5. Save as template option
}
```

### 2. Enhanced Assignment Action

```typescript
// Update existing assignRateCardsToCustomersAction

interface AssignWithMarkupParams {
  rateCardIds: string[];
  customerIds: string[];
  lspAccountId: string;
  bulkMarkup?: {
    type: 'percentage' | 'fixed';
    value: number;
  };
  chargeOverrides?: Map<string, ChargeMarkup>;
}

export const assignRateCardsToCustomersWithMarkupAction = enhanceAction(
  async (data: AssignWithMarkupParams, user) => {
    // 1. Fetch original rate card with charges
    const originalRateCard = await fetchRateCardWithCharges(data.rateCardIds[0]);
    
    // 2. Apply bulk markup if specified
    let chargeMarkups = applyBulkMarkup(
      originalRateCard.charges,
      data.bulkMarkup
    );
    
    // 3. Apply individual overrides
    if (data.chargeOverrides) {
      chargeMarkups = applyOverrides(chargeMarkups, data.chargeOverrides);
    }
    
    // 4. Create customer rate cards with markup
    for (const customerId of data.customerIds) {
      // Create rate card
      const newRateCard = await createRateCard({
        ...originalRateCard,
        account_id: customerId,
        parent_rate_card_id: originalRateCard.id,
        source_type: 'partner_derived'
      });
      
      // Create charges with markup
      for (const charge of chargeMarkups) {
        await createCharge({
          ...charge,
          rate_card_id: newRateCard.id,
          amount: charge.finalAmount
        });
      }
      
      // Store markup history
      await storeMarkupHistory({
        source_rate_card_id: originalRateCard.id,
        target_rate_card_id: newRateCard.id,
        customer_account_id: customerId,
        charge_markups: chargeMarkups
      });
    }
  }
);
```

### 3. Visual Differentiation Component

```typescript
// /app/home/[account]/rate-cards/_components/rate-card-row.tsx

const RateCardRow = ({ rateCard }: { rateCard: RateCard }) => {
  const getSourceStyle = () => {
    if (rateCard.partner_relationship_id) {
      const partnerIndex = getPartnerColorIndex(rateCard.partner_relationship_id);
      return {
        backgroundColor: PARTNER_COLORS[partnerIndex % PARTNER_COLORS.length],
        badge: { icon: '🤝', text: 'Partner' }
      };
    }
    if (rateCard.vendor_relationship_id) {
      return {
        backgroundColor: '#FFF7ED', // orange-50
        badge: { icon: '📦', text: 'Vendor' }
      };
    }
    return {
      backgroundColor: 'transparent',
      badge: { icon: '🏢', text: 'LSP' }
    };
  };
  
  return (
    <TableRow style={{ backgroundColor: getSourceStyle().backgroundColor }}>
      <TableCell>
        <div className="flex items-center gap-2">
          <span>{getSourceStyle().badge.icon}</span>
          <span>{rateCard.rate_card_name}</span>
          <Badge variant="outline">{getSourceStyle().badge.text}</Badge>
        </div>
      </TableCell>
      {/* Other cells */}
    </TableRow>
  );
};
```

### 4. Markup Management Dashboard

```typescript
// /app/home/[account]/partners/markups/page.tsx

export default function PartnerMarkupsPage() {
  // Features:
  // 1. List all partner relationships with default markups
  // 2. Charge code specific markup rules
  // 3. Markup history and audit trail
  // 4. Bulk update markups
  // 5. Markup templates management
  
  return (
    <div>
      <Tabs>
        <TabsList>
          <TabsTrigger value="relationships">Partner Markups</TabsTrigger>
          <TabsTrigger value="charge-codes">Charge Rules</TabsTrigger>
          <TabsTrigger value="templates">Templates</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
        </TabsList>
        
        <TabsContent value="relationships">
          <PartnerMarkupsList />
        </TabsContent>
        
        <TabsContent value="charge-codes">
          <ChargeCodeMarkupRules />
        </TabsContent>
        
        <TabsContent value="templates">
          <MarkupTemplates />
        </TabsContent>
        
        <TabsContent value="history">
          <MarkupAuditTrail />
        </TabsContent>
      </Tabs>
    </div>
  );
}
```

## 🎨 UI/UX Design

### Markup Application Flow

```
1. Select Partner Rate Card
     ↓
2. Choose Target Customers
     ↓
3. Markup Configuration Dialog
   ├── Quick Apply Section
   │   ├── [10% to All]
   │   ├── [15% to All]
   │   ├── [20% to All]
   │   └── [Custom %]
   │
   ├── Individual Charges Grid
   │   ├── Charge Name
   │   ├── Partner Rate
   │   ├── Markup Type [Dropdown]
   │   ├── Markup Value [Input]
   │   ├── Customer Rate [Preview]
   │   └── [Reset] [Edit]
   │
   └── Summary Section
       ├── Total Partner Cost
       ├── Total Markup Amount
       ├── Total Customer Price
       └── Effective Margin %
     ↓
4. Review & Confirm
     ↓
5. Create Customer Rate Cards
```

### Color Coding System

```scss
// Partner rate cards - rotating colors
$partner-colors: (
  1: #EBF8FF, // blue-50
  2: #F0FDF4, // green-50
  3: #FAF5FF, // purple-50
  4: #FDF2F8, // pink-50
  5: #FEF3C7, // yellow-50
);

// Source type indicators
.rate-card-row {
  &.partner-source {
    background-color: var(--partner-color);
    border-left: 3px solid var(--partner-accent);
  }
  
  &.vendor-source {
    background-color: #FFF7ED; // orange-50
    border-left: 3px solid #EA580C; // orange-600
  }
  
  &.lsp-source {
    background-color: transparent;
    border-left: 3px solid #3B82F6; // blue-500
  }
}
```

### Markup Indicator Icons

```typescript
const MarkupIndicator = ({ markup }: { markup: number }) => {
  if (markup > 0) {
    return <ArrowUpIcon className="text-green-500" title={`+${markup}%`} />;
  } else if (markup < 0) {
    return <ArrowDownIcon className="text-red-500" title={`${markup}%`} />;
  } else {
    return <MinusIcon className="text-gray-400" title="No markup" />;
  }
};
```

## 📊 Implementation Phases

### Phase 1: Core Markup System (Week 1)
- [ ] Create charge markup dialog component
- [ ] Update assignment action with markup support
- [ ] Create markup history table
- [ ] Implement bulk apply functionality

### Phase 2: Visual Differentiation (Week 2)
- [ ] Add color coding to rate card lists
- [ ] Implement source badges
- [ ] Add partner name column
- [ ] Create source filter dropdown

### Phase 3: Management Dashboard (Week 3)
- [ ] Build markup management page
- [ ] Create markup templates system
- [ ] Implement audit trail view
- [ ] Add bulk update functionality

### Phase 4: Post-Assignment Features (Week 4)
- [ ] Enable adding charges after assignment
- [ ] Implement rate modification tracking
- [ ] Add version control for customer rate cards
- [ ] Create markup analytics dashboard

## 🧪 Testing Scenarios

### Unit Tests

```typescript
describe('Markup Calculations', () => {
  test('applies percentage markup correctly', () => {
    expect(calculateMarkup(100, 'percentage', 15)).toBe(115);
  });
  
  test('applies fixed markup correctly', () => {
    expect(calculateMarkup(100, 'fixed', 25)).toBe(125);
  });
  
  test('handles negative markup (discount)', () => {
    expect(calculateMarkup(100, 'percentage', -10)).toBe(90);
  });
  
  test('respects minimum markup limit', () => {
    expect(calculateMarkup(100, 'percentage', -150, { min: -50 })).toBe(50);
  });
});
```

### Integration Tests

1. **Bulk Apply with Overrides**
   - Apply 10% to all charges
   - Override Ocean Freight to 15%
   - Override Documentation to -$10 fixed
   - Verify final amounts

2. **Multi-Customer Assignment**
   - Select 3 customers
   - Apply different markups
   - Verify 3 rate cards created
   - Check markup history

3. **Post-Assignment Modification**
   - Create customer rate card with markup
   - Add new charge from template
   - Modify existing charge
   - Verify partner card unchanged

## 🔐 Security Considerations

### Data Isolation

```sql
-- Partners cannot see markup information
CREATE POLICY "hide_markup_from_partners" ON rate_card_assignment_markups
FOR SELECT TO authenticated
USING (
  NOT EXISTS (
    SELECT 1 FROM accounts_memberships
    WHERE user_id = auth.uid()
    AND account_role = 'partner'
  )
);

-- Customers cannot see source partner information
CREATE POLICY "hide_partner_from_customers" ON rate_cards
FOR SELECT TO authenticated
USING (
  CASE
    WHEN is_customer_role() THEN partner_relationship_id IS NULL
    ELSE true
  END
);
```

### Audit Trail

```sql
-- Track all markup changes
CREATE TABLE markup_audit_log (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  action TEXT NOT NULL, -- 'create', 'update', 'delete'
  rate_card_id UUID,
  charge_code_id UUID,
  old_markup JSONB,
  new_markup JSONB,
  performed_by UUID REFERENCES auth.users(id),
  performed_at TIMESTAMPTZ DEFAULT NOW(),
  ip_address INET,
  user_agent TEXT
);
```

## 📈 Performance Optimization

### Caching Strategy

```typescript
// Cache markup calculations for frequently accessed rate cards
const markupCache = new Map<string, CachedMarkup>();

interface CachedMarkup {
  sourceRateCardId: string;
  markups: ChargeMarkup[];
  calculatedAt: Date;
  ttl: number; // seconds
}

function getCachedMarkup(rateCardId: string): ChargeMarkup[] | null {
  const cached = markupCache.get(rateCardId);
  if (!cached) return null;
  
  const age = Date.now() - cached.calculatedAt.getTime();
  if (age > cached.ttl * 1000) {
    markupCache.delete(rateCardId);
    return null;
  }
  
  return cached.markups;
}
```

### Database Indexes

```sql
-- Optimize markup queries
CREATE INDEX idx_assignment_markups_source ON rate_card_assignment_markups(source_rate_card_id);
CREATE INDEX idx_assignment_markups_target ON rate_card_assignment_markups(target_rate_card_id);
CREATE INDEX idx_assignment_markups_customer ON rate_card_assignment_markups(customer_account_id);
CREATE INDEX idx_partner_markups_active ON partner_charge_code_markups(partner_relationship_id, is_active);
```

## 🚀 Future Enhancements

### Advanced Features

1. **Dynamic Markup Rules**
   - Volume-based discounts
   - Seasonal adjustments
   - Customer tier pricing
   - Lane-specific markups

2. **Markup Intelligence**
   - AI-suggested markups based on market
   - Competitor price tracking
   - Margin optimization
   - Demand forecasting

3. **Automation**
   - Auto-apply markup templates
   - Rule-based markup assignment
   - Scheduled markup updates
   - Alert on margin thresholds

## 📝 Implementation Checklist

### Pre-Implementation
- [ ] Review existing partner_charge_code_markups table
- [ ] Design markup dialog mockups
- [ ] Get stakeholder approval on UI/UX
- [ ] Plan database migrations

### Development
- [ ] Create markup dialog component
- [ ] Update assignment server action
- [ ] Implement bulk apply logic
- [ ] Add individual override capability
- [ ] Create visual differentiation
- [ ] Build management dashboard
- [ ] Add audit trail
- [ ] Implement caching

### Testing
- [ ] Unit test calculations
- [ ] Integration test workflows
- [ ] Security test data isolation
- [ ] Performance test bulk operations
- [ ] UAT with sample data

### Deployment
- [ ] Run database migrations
- [ ] Deploy frontend components
- [ ] Update documentation
- [ ] Train users
- [ ] Monitor performance

## 🔗 Related Documentation

- `/docs/PARTNER_MODULE_COMPLETE_GUIDE.md` - Complete partner implementation
- `/docs/LSP_PARTNER_INTEGRATION_ISSUES.md` - Issues and resolutions
- Database schema: `/supabase/schemas/29-subcontractor-charge-code-markups.sql`

---

**Document Version**: 1.0  
**Created**: August 27, 2025  
**Status**: Ready for Implementation  
**Next Review**: After Phase 1 completion