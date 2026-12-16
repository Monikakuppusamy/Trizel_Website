# Trizel Platform Implementation Gap Analysis

## Overview
This document identifies gaps in the current implementation and proposes solutions for each identified issue.

---

## 1. UOM in Charge Codes ✅ **Already Implemented**

### Current Status
- The `charge_codes` table already has `unit_of_measurement VARCHAR(10)` field
- Supports values: M3, CNT, %, EA, DAY, HRS, DOC, KG
- There's an enum type `charge_uom` for data integrity

### No Action Required
The UOM is already part of the charge code structure as required.

---

## 2. Configurable User Dashboards ❌ **Missing**

### Current State
- No user preference storage
- No dashboard configuration capability
- No saved views or filters
- Fixed dashboard layout for all users

### Proposed Solution

#### Database Schema
```sql
-- User preferences table
CREATE TABLE public.user_preferences (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE UNIQUE,
  
  -- Display preferences
  default_currency text DEFAULT 'USD',
  date_format text DEFAULT 'DD/MM/YYYY',
  number_format text DEFAULT 'en-US',
  timezone text DEFAULT 'UTC',
  language text DEFAULT 'en',
  
  -- Dashboard configuration
  dashboard_layout jsonb DEFAULT '{"type": "default"}',
  
  -- Saved filters and views
  saved_filters jsonb DEFAULT '[]',
  saved_views jsonb DEFAULT '[]',
  
  -- Widget preferences
  widget_settings jsonb DEFAULT '{}',
  
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Dashboard widgets configuration
CREATE TABLE public.dashboard_widgets (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  widget_code text UNIQUE NOT NULL,
  widget_name text NOT NULL,
  widget_type text NOT NULL, -- 'chart', 'stat', 'list', 'calendar'
  default_size text DEFAULT 'medium', -- 'small', 'medium', 'large', 'full'
  min_role text, -- Minimum role required to view
  is_active boolean DEFAULT true,
  config_schema jsonb, -- JSON schema for widget configuration
  created_at timestamptz DEFAULT now()
);

-- User widget instances
CREATE TABLE public.user_dashboard_widgets (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  widget_id uuid REFERENCES public.dashboard_widgets(id) ON DELETE CASCADE,
  
  -- Position and size
  position integer NOT NULL,
  size text DEFAULT 'medium',
  
  -- Widget-specific configuration
  config jsonb DEFAULT '{}',
  
  -- Visibility
  is_visible boolean DEFAULT true,
  
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  
  UNIQUE(user_id, position)
);

-- Create indexes
CREATE INDEX idx_user_preferences_user_id ON public.user_preferences(user_id);
CREATE INDEX idx_user_dashboard_widgets_user_id ON public.user_dashboard_widgets(user_id);

-- RLS policies
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_dashboard_widgets ENABLE ROW LEVEL SECURITY;

-- Users can only manage their own preferences
CREATE POLICY "user_preferences_self" ON public.user_preferences
FOR ALL TO authenticated USING (user_id = auth.uid());

CREATE POLICY "user_dashboard_widgets_self" ON public.user_dashboard_widgets
FOR ALL TO authenticated USING (user_id = auth.uid());
```

#### Default Widgets
```sql
-- Insert default dashboard widgets
INSERT INTO public.dashboard_widgets (widget_code, widget_name, widget_type, default_size) VALUES
-- Common widgets
('pending_invoices', 'Pending Invoices', 'stat', 'small'),
('monthly_spend', 'Monthly Spend', 'chart', 'medium'),
('recent_activity', 'Recent Activity', 'list', 'large'),
('approval_queue', 'Approval Queue', 'list', 'medium'),

-- DILO (Day in Life Of)
('today_tasks', 'Today''s Tasks', 'list', 'medium'),
('today_metrics', 'Today''s Metrics', 'stat', 'small'),

-- WILO (Week in Life Of)
('weekly_summary', 'Weekly Summary', 'chart', 'large'),
('week_forecast', 'Week Forecast', 'chart', 'medium'),

-- MILO (Month in Life Of)
('monthly_trends', 'Monthly Trends', 'chart', 'large'),
('month_comparison', 'Month Comparison', 'chart', 'medium');
```

#### Implementation Components
```typescript
// Dashboard configuration component
interface DashboardConfig {
  layout: 'grid' | 'list' | 'custom';
  widgets: Widget[];
  theme: 'light' | 'dark' | 'auto';
}

// Widget interface
interface Widget {
  id: string;
  code: string;
  position: number;
  size: 'small' | 'medium' | 'large' | 'full';
  config: Record<string, any>;
  isVisible: boolean;
}

// Dashboard builder component
const DashboardBuilder = () => {
  // Drag and drop widget configuration
  // Save/load dashboard layouts
  // Widget visibility toggles
};
```

---

## 3. Service Types and Incoterms Validation ⚠️ **Partial Implementation**

### Current State
- Service types and incoterms are linked through rate cards
- No direct validation rules
- No business logic constraints

### Proposed Solution

#### Database Schema
```sql
-- Service type and incoterm compatibility mapping
CREATE TABLE public.service_type_incoterm_rules (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  service_type_id uuid REFERENCES public.service_types(id) ON DELETE CASCADE,
  
  -- Allowed incoterms for this service type
  allowed_incoterms text[] NOT NULL,
  
  -- Service scope constraints
  service_scope_rules jsonb, -- {scope: ['port_to_port'], excluded_incoterms: ['EXW', 'DDP']}
  
  -- Additional validation rules
  validation_rules jsonb,
  
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Create validation function
CREATE OR REPLACE FUNCTION validate_service_incoterm_combination(
  p_service_type_id uuid,
  p_incoterm text,
  p_service_scope text DEFAULT NULL
) RETURNS boolean AS $$
DECLARE
  v_allowed_incoterms text[];
  v_scope_rules jsonb;
BEGIN
  -- Get allowed incoterms for service type
  SELECT allowed_incoterms, service_scope_rules
  INTO v_allowed_incoterms, v_scope_rules
  FROM public.service_type_incoterm_rules
  WHERE service_type_id = p_service_type_id;
  
  -- Check if incoterm is allowed
  IF NOT (p_incoterm = ANY(v_allowed_incoterms)) THEN
    RETURN false;
  END IF;
  
  -- Check service scope rules if provided
  IF p_service_scope IS NOT NULL AND v_scope_rules IS NOT NULL THEN
    -- Check if scope has specific excluded incoterms
    IF v_scope_rules->p_service_scope->>'excluded_incoterms' IS NOT NULL THEN
      IF p_incoterm = ANY(
        SELECT jsonb_array_elements_text(v_scope_rules->p_service_scope->'excluded_incoterms')
      ) THEN
        RETURN false;
      END IF;
    END IF;
  END IF;
  
  RETURN true;
END;
$$ LANGUAGE plpgsql;

-- Example rules data
INSERT INTO public.service_type_incoterm_rules (service_type_id, allowed_incoterms, service_scope_rules)
SELECT 
  id,
  CASE 
    WHEN service_name LIKE '%Ocean%' THEN ARRAY['FOB', 'CIF', 'CFR', 'FAS']
    WHEN service_name LIKE '%Air%' THEN ARRAY['FCA', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP']
    WHEN service_name LIKE '%Door%' THEN ARRAY['DAP', 'DPU', 'DDP', 'EXW']
    ELSE ARRAY['EXW', 'FCA', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP', 'FAS', 'FOB', 'CFR', 'CIF']
  END,
  CASE
    WHEN service_name LIKE '%Port to Port%' THEN 
      '{"port_to_port": {"excluded_incoterms": ["EXW", "DDP"]}}'::jsonb
    WHEN service_name LIKE '%Door to Door%' THEN
      '{"door_to_door": {"excluded_incoterms": ["FOB", "FAS"]}}'::jsonb
    ELSE NULL
  END
FROM public.service_types;
```

---

## 4. Currency Conversion in Rate Cards ✅ **Partially Implemented**

### Current State
- Exchange rates table exists
- Rate card charge mappings have currency conversion fields
- `get_exchange_rate()` function exists
- But no UI for managing conversion rates per LSP

### Proposed Enhancement

#### Database Schema
```sql
-- LSP-specific currency conversion rates
CREATE TABLE public.lsp_currency_conversions (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  lsp_account_id uuid REFERENCES public.accounts(id) ON DELETE CASCADE,
  from_currency text NOT NULL,
  to_currency text NOT NULL,
  
  -- Conversion details
  exchange_rate numeric(10,6) NOT NULL,
  rate_type text DEFAULT 'fixed' CHECK (rate_type IN ('fixed', 'floating', 'custom')),
  
  -- Markup/margin for LSP
  markup_percentage numeric(5,2) DEFAULT 0,
  
  -- Validity
  effective_from date NOT NULL DEFAULT CURRENT_DATE,
  effective_to date,
  
  -- Audit
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  
  UNIQUE(lsp_account_id, from_currency, to_currency, effective_from)
);

-- Function to get LSP-specific exchange rate
CREATE OR REPLACE FUNCTION get_lsp_exchange_rate(
  p_lsp_account_id uuid,
  p_from_currency text,
  p_to_currency text,
  p_date date DEFAULT CURRENT_DATE
) RETURNS numeric AS $$
DECLARE
  v_rate numeric;
  v_markup numeric;
BEGIN
  -- Get LSP-specific rate with markup
  SELECT 
    exchange_rate * (1 + COALESCE(markup_percentage, 0) / 100)
  INTO v_rate
  FROM public.lsp_currency_conversions
  WHERE lsp_account_id = p_lsp_account_id
    AND from_currency = p_from_currency
    AND to_currency = p_to_currency
    AND effective_from <= p_date
    AND (effective_to IS NULL OR effective_to >= p_date)
  ORDER BY effective_from DESC
  LIMIT 1;
  
  -- Fall back to global exchange rate if no LSP-specific rate
  IF v_rate IS NULL THEN
    v_rate := get_exchange_rate(p_from_currency, p_to_currency);
  END IF;
  
  RETURN v_rate;
END;
$$ LANGUAGE plpgsql;
```

---

## 5. Multi-Currency Invoice Display ❌ **Missing**

### Current State
- Invoices have single currency
- No display currency preference
- No real-time conversion for viewing

### Proposed Solution

#### Database Schema
```sql
-- Add display currency preferences to invoices
ALTER TABLE public.invoices 
ADD COLUMN display_currency text DEFAULT 'USD',
ADD COLUMN display_exchange_rate numeric(10,6),
ADD COLUMN display_total_amount numeric(15,2);

-- Function to convert invoice amounts for display
CREATE OR REPLACE FUNCTION convert_invoice_display_currency(
  p_invoice_id uuid,
  p_display_currency text
) RETURNS jsonb AS $$
DECLARE
  v_invoice record;
  v_exchange_rate numeric;
  v_converted_total numeric;
  v_line_items jsonb;
BEGIN
  -- Get invoice details
  SELECT * INTO v_invoice
  FROM public.invoices
  WHERE id = p_invoice_id;
  
  -- Get exchange rate
  v_exchange_rate := get_exchange_rate(
    v_invoice.currency_id::text, 
    p_display_currency
  );
  
  -- Convert total
  v_converted_total := v_invoice.total_amount * v_exchange_rate;
  
  -- Convert line items
  SELECT jsonb_agg(
    jsonb_build_object(
      'id', li.id,
      'original_amount', li.total_amount,
      'original_currency', li.currency_id,
      'converted_amount', li.total_amount * get_exchange_rate(li.currency_id::text, p_display_currency),
      'display_currency', p_display_currency
    )
  )
  INTO v_line_items
  FROM public.invoice_line_items li
  WHERE li.invoice_id = p_invoice_id;
  
  RETURN jsonb_build_object(
    'invoice_id', p_invoice_id,
    'original_currency', v_invoice.currency_id,
    'original_total', v_invoice.total_amount,
    'display_currency', p_display_currency,
    'exchange_rate', v_exchange_rate,
    'converted_total', v_converted_total,
    'line_items', v_line_items
  );
END;
$$ LANGUAGE plpgsql;
```

#### UI Component Enhancement
```typescript
// Enhanced invoice detail view with currency selector
interface InvoiceDetailProps {
  invoice: Invoice;
  userPreferredCurrency?: string;
}

const InvoiceDetailView = ({ invoice, userPreferredCurrency }: InvoiceDetailProps) => {
  const [displayCurrency, setDisplayCurrency] = useState(
    userPreferredCurrency || invoice.currency
  );
  const [convertedAmounts, setConvertedAmounts] = useState(null);

  const handleCurrencyChange = async (newCurrency: string) => {
    // Call API to get converted amounts
    const converted = await convertInvoiceDisplay(invoice.id, newCurrency);
    setConvertedAmounts(converted);
    setDisplayCurrency(newCurrency);
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex justify-between items-center">
          <CardTitle>Invoice #{invoice.invoice_number}</CardTitle>
          <CurrencySelector
            value={displayCurrency}
            onChange={handleCurrencyChange}
            availableCurrencies={['USD', 'EUR', 'GBP', 'CNY']}
          />
        </div>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold">
          {formatCurrency(
            convertedAmounts?.converted_total || invoice.total_amount,
            displayCurrency
          )}
        </div>
        {displayCurrency !== invoice.currency && (
          <div className="text-sm text-muted-foreground">
            Original: {formatCurrency(invoice.total_amount, invoice.currency)}
            <br />
            Rate: 1 {invoice.currency} = {convertedAmounts?.exchange_rate} {displayCurrency}
          </div>
        )}
      </CardContent>
    </Card>
  );
};
```

---

## Implementation Priority

### High Priority (Week 1)
1. **User Preferences & Dashboard Configuration**
   - Create preference tables
   - Build dashboard configuration UI
   - Implement DILO/WILO/MILO views

2. **Multi-Currency Invoice Display**
   - Add display currency fields
   - Create conversion functions
   - Update invoice detail UI

### Medium Priority (Week 2)
3. **Service Type - Incoterm Validation**
   - Create validation rules table
   - Implement validation function
   - Add UI validation

4. **LSP Currency Conversion Management**
   - Create LSP conversion rates table
   - Build management UI
   - Update rate card calculations

### Already Completed
5. **UOM in Charge Codes** ✅
   - No action required

---

## Summary

### Gaps Identified
1. ❌ **User Dashboard Configuration** - No preference storage or customization
2. ⚠️ **Service-Incoterm Validation** - Basic relationship exists, needs validation rules
3. ⚠️ **LSP Currency Management** - Backend exists, needs UI and LSP-specific rates
4. ❌ **Multi-Currency Display** - Single currency display only
5. ✅ **UOM in Charge Codes** - Already implemented

### Estimated Implementation Time
- Total: 2 weeks
- Week 1: User preferences, dashboard config, multi-currency display
- Week 2: Validation rules, LSP currency management, testing

### Database Migration Required
- 5 new tables
- 3 table alterations
- 4 new functions
- Multiple new indexes and RLS policies

---

*Document Version: 1.0*
*Created: January 2025*