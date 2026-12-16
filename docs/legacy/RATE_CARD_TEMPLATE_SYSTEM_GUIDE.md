# Rate Card Template System Guide

## Understanding the Three Types of Rate Cards

### 🟢 **Template Rate Cards** (Master)
- **What**: LSP's master rate cards that serve as templates
- **Identifies**: No customer assigned, no vendor relationship
- **Purpose**: Master template for creating customer assignments
- **Badge**: Green "Template" badge
- **Location**: LSP account (`vendor_account_id` = LSP account)

### 🔵 **Assignment Rate Cards** (Customer Copies)
- **What**: Copies of template rate cards assigned to specific customers
- **Identifies**: Has `customer` field populated, has `parent_rate_card_id`
- **Purpose**: Rate cards specific to individual customers
- **Badge**: Blue "Assignment" badge
- **Location**: Customer account (`account_id` = customer account)

### 🟣 **Vendor Rate Cards** (Traditional)
- **What**: Rate cards submitted by vendors to shippers
- **Identifies**: Has `vendor_relationship_id`, no customer
- **Purpose**: Traditional vendor submission workflow
- **Badge**: Purple "Vendor" badge
- **Location**: Shipper account (`account_id` = shipper account)

## How to Identify Each Type

### Template Rate Card
```typescript
const isTemplate = !rateCard.customer && 
                   !rateCard.vendor_relationship_id && 
                   rateCard.vendor_account_id === lspAccountId;
```

### Assignment Rate Card
```typescript
const isAssignment = !!rateCard.customer && 
                     !!rateCard.parent_rate_card_id;
```

### Vendor Rate Card
```typescript
const isVendorSubmission = !!rateCard.vendor_relationship_id && 
                           !rateCard.customer;
```

## Template Workflow

### 1. Creating a Template
1. LSP creates a new rate card without selecting a customer
2. System identifies it as a template (green badge)
3. Rate card is stored in LSP account with no assignments

### 2. Assigning to Customers
1. From rate card list, select template rate cards
2. Click "Assign to Customers" button
3. Choose which customers to assign to
4. System creates copies for each customer (blue badges)

### 3. Smart Versioning for Templates
**The system automatically detects when versioning is needed:**

#### For Draft Templates with Approved Assignments:
- Template may be in draft, but customer assignments are approved
- "Create Version" button appears automatically
- Choose update strategy: template only, all assignments, or selected assignments

#### For Approved Templates:
- Standard versioning applies
- All changes require new versions

### 4. Version Creation Options

#### Template-Only Updates:
1. Edit template → Create version → Select "Template only"
2. Customer assignments remain unchanged
3. Use when making experimental changes

#### Bulk Assignment Updates:
1. Edit template → Create version → Select "All assignments"
2. Creates new versions for ALL approved customer assignments
3. Use for rate updates affecting all customers

#### Selective Assignment Updates:
1. Edit template → Create version → Select "Selected assignments"
2. Choose specific customers to update
3. Creates new versions only for selected assignments
4. Use for targeted updates

### 5. Individual Assignment Changes
1. Edit an assignment rate card (shows blue "Assignment" badge)
2. If approved, "Create Version" button appears
3. Changes only affect that specific customer assignment
4. Template remains unchanged

## Template Protection Rules

### ✅ **Safe Operations** (Won't lose template)
- Editing template rate card details
- Adding/removing lane pairs in template
- Updating charges in template
- Applying template changes to assignments

### ❌ **Operations Blocked** (Prevents template loss)
- Cannot assign template to customer from edit page
- Cannot change template type once created
- Cannot accidentally convert assignment back to template

## UI Indicators

### Rate Card List
- **Green "Template"**: Master rate card
- **Blue "Assignment"**: Customer-specific copy
- **Purple "Vendor"**: Traditional vendor submission

### Edit Page
- **Template Protection Warning**: Shows for templates
- **Assignment Info**: Shows customer name for assignments
- **Vendor Info**: Shows vendor details for vendor submissions

## Smart Versioning Features

### ✨ **Automatic Detection**
- System detects when versioning is needed
- Shows "Create Version" button only when required
- Considers both template status and assignment approval status

### 🎯 **Flexible Update Strategies**
- **Template Only**: Safe experimental changes
- **All Assignments**: Bulk rate updates
- **Selected Assignments**: Targeted customer updates

### 🔄 **Version Propagation**
- Template changes can cascade to customer assignments
- Each customer gets their own new version to approve
- Original approved versions remain intact until customers approve new ones

## Best Practices

### For LSPs
1. **Create Templates First**: Build your master rate cards without assigning
2. **Use Assignment Feature**: Use "Assign to Customers" from list view
3. **Smart Versioning**: Let the system guide you when versioning is needed
4. **Choose Update Strategy**: Consider impact before selecting update strategy
5. **Version Notes**: Always add clear notes explaining changes

### For Customers
1. **Understand Assignment Source**: Know which rate cards come from LSP templates
2. **Review New Versions**: Check and approve new versions from LSP updates
3. **Local Changes**: Use individual versioning for customer-specific modifications

## Common Scenarios

### Scenario 1: "I want to create a standard rate card for multiple customers"
1. Create rate card without selecting customer (becomes template)
2. Use "Assign to Customers" to create copies
3. Edit template when rates change, apply to assignments

### Scenario 2: "I need custom rates for one specific customer"
1. Create template as base
2. Assign to customer
3. Edit the assignment with customer-specific changes

### Scenario 3: "I updated my template and want to push changes"
1. Edit template rate card
2. Click "Create Version" (appears automatically if assignments are approved)
3. Choose update strategy: template only, all assignments, or selected assignments
4. Add version notes explaining the changes
5. System creates new versions as needed

### Scenario 4: "I'm confused about what type of rate card this is"
1. Look for the colored badge (Template/Assignment/Vendor)
2. Check the edit page for clear indicators
3. Template = green, Assignment = blue, Vendor = purple

## Database Fields Reference

```sql
-- Template Rate Card
account_id = lsp_account_id
vendor_account_id = lsp_account_id  
customer = NULL
vendor_relationship_id = NULL
parent_rate_card_id = NULL

-- Assignment Rate Card  
account_id = customer_account_id
vendor_account_id = lsp_account_id
customer = customer_account_info
vendor_relationship_id = NULL
parent_rate_card_id = template_rate_card_id

-- Vendor Rate Card
account_id = shipper_account_id
vendor_account_id = vendor_account_id
customer = NULL  
vendor_relationship_id = relationship_id
parent_rate_card_id = NULL
```