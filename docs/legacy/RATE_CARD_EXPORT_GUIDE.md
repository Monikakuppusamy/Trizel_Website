# Rate Card Export Functionality

This document describes the comprehensive export functionality implemented for InAudit rate cards, supporting CSV, Excel, and PDF formats.

## 🚀 **Features Implemented**

### **Individual Rate Card Export**
- **Location**: Rate card detail page (`/home/[account]/rate-cards/[id]`)
- **Formats**: CSV, Excel (XLSX), PDF
- **Access**: Export dropdown button in the header

### **Bulk Rate Card Export**
- **Location**: Rate cards list page (`/home/[account]/rate-cards`)
- **Formats**: CSV, Excel (XLSX)
- **Access**: "Export All" dropdown button in the header
- **Filtering**: Respects current filter settings

## 📋 **Export Formats & Content**

### **CSV Export**

#### Individual Rate Card CSV:
```
Rate Card Export

Rate Card Information
Field,Value
Rate Card ID,"RC-001"
Carrier,"MAERSK LINE"
Service Type,"FCL"
Currency,"USD"
...

Lane Pairs
Origin Location,Port of Loading,Port of Discharge,Delivery Location,Service Scope,Transit Time
"SHANGHAI","SHANGHAI","LOS ANGELES","LOS ANGELES","CY-CY","14 days"

Charge Mappings
Segment,Charge Code,Charge Name,Amount,Currency,Container Type,Container Size
"PTP","1001","Ocean Freight",1500.00,"USD","FCL","40GP"

Cost Summary by Segment
Segment,Total Amount,Currency
"Origin Charges",200.00,"USD"
"Port-to-Port Charges",1500.00,"USD"
"Destination Charges",300.00,"USD"
"Management Charges",50.00,"USD"
"Grand Total",2050.00,"USD"
```

#### Bulk Export CSV:
```
Rate Card ID,Carrier,Service Type,Currency,Transit Time Days,Status,Lane Pairs,Charges,Created Date,Last Modified,Comments
"RC-001","MAERSK LINE","FCL","USD",14,"Active",2,5,"01/15/2025","01/15/2025","Standard FCL rates"
"RC-002","COSCO","FCL","USD",16,"Active",3,7,"01/16/2025","01/16/2025","Asia-Europe rates"
```

### **Excel Export**

#### Individual Rate Card Excel (Multiple Sheets):
1. **Rate Card Info** - Basic rate card information
2. **Lane Pairs** - All origin-destination routes
3. **Charge Mappings** - Detailed charge breakdown
4. **Cost Summary** - Totals by segment with percentages

#### Bulk Export Excel (2 Sheets):
1. **Rate Cards** - All rate cards with filters applied
2. **Summary** - Export statistics and metadata

**Features:**
- Auto-sized columns for readability
- Auto-filter on header row (bulk export)
- Professional formatting
- Multiple sheets for organized data

### **PDF Export**

#### Professional PDF Layout:
1. **Header** - "Rate Card Export" title
2. **Rate Card Information** - Key details in structured format
3. **Lane Pairs Table** - Clean tabular format
4. **Charge Mappings Table** - Grouped by segment with color coding
5. **Cost Summary** - Final totals and breakdown

**Features:**
- Auto-pagination for large datasets
- Professional typography (Helvetica)
- Structured layout with clear sections
- Optimized for printing and sharing

## 🔧 **Technical Implementation**

### **Architecture**

```
Client Component (Export Button)
    ↓
API Route (/api/rate-cards/export)
    ↓
Server Actions (Export Functions)
    ↓
Database (Supabase)
    ↓
Generated File Download
```

### **Key Files**

1. **Export Button Components**:
   - `rate-card-export-button.tsx` - Individual export
   - `rate-card-bulk-export-button.tsx` - Bulk export

2. **Server Actions**:
   - `rate-card-export-actions.ts` - Export logic and data formatting

3. **API Route**:
   - `/api/rate-cards/export/route.ts` - HTTP endpoint for exports

4. **Dependencies Added**:
   ```json
   {
     "xlsx": "^0.18.5",
     "jspdf": "^2.5.2", 
     "jspdf-autotable": "^3.8.4",
     "@types/jspdf": "^2.3.0"
   }
   ```

### **Export Functions**

```typescript
// CSV Export
exportRateCardToCSV(rateCardId: string, accountSlug: string): Promise<string>

// Excel Export  
exportRateCardToExcel(rateCardId: string, accountSlug: string): Promise<ExcelData>

// PDF Export
exportRateCardToPDF(rateCardId: string, accountSlug: string): Promise<PDFData>

// Filename Generation
generateExportFilename(rateCard: RateCard, format: string): string
```

## 📁 **File Naming Convention**

### Individual Rate Card:
```
RateCard_{RATE_CARD_ID}_{CARRIER_NAME}_{YYYY-MM-DD}.{format}

Examples:
- RateCard_RC_001_MAERSK_LINE_2025-01-17.csv
- RateCard_ASIA_EUROPE_COSCO_2025-01-17.xlsx
- RateCard_FCL_RATES_MSC_2025-01-17.pdf
```

### Bulk Export:
```
RateCards_Export_{ACCOUNT_SLUG}_{YYYY-MM-DD}.{format}

Examples:
- RateCards_Export_acme-logistics_2025-01-17.csv
- RateCards_Export_global-freight_2025-01-17.xlsx
```

## 🎯 **User Experience**

### **Export Process**:
1. User clicks "Export" button
2. Dropdown shows format options with icons
3. Button shows "Exporting..." state during processing
4. Success toast notification with filename
5. File automatically downloads
6. Error handling with user-friendly messages

### **Loading States**:
- Button becomes disabled during export
- Text changes to "Exporting..."
- Toast notifications for success/error

### **Error Handling**:
- Network timeouts
- Server errors
- Invalid data
- File generation failures
- User-friendly error messages

## 🔒 **Security & Performance**

### **Security**:
- Account-based access control
- Rate card ownership validation
- No sensitive data exposure
- Secure API endpoints

### **Performance**:
- Server-side data processing
- Efficient database queries
- Pagination support for large datasets
- Client-side file generation for optimal UX

### **Scalability**:
- Supports large rate card datasets
- Efficient memory usage
- Configurable export limits
- Async processing for large files

## 🚀 **Future Enhancements**

### **Phase 1 Additions**:
- Email export functionality
- Scheduled exports
- Export templates customization
- Batch processing for multiple rate cards

### **Phase 2 Additions**:
- Advanced PDF formatting options
- Custom Excel templates
- Export history and audit logs
- Integration with cloud storage (S3, Google Drive)

### **Advanced Features**:
- Real-time export progress tracking
- Background job processing
- Export queue management
- Custom field selection for exports

## 💼 **Business Value**

1. **Operational Efficiency**: Quick data export for analysis and sharing
2. **Client Communication**: Professional rate cards for customer sharing
3. **Audit Compliance**: Complete export trails for regulatory requirements
4. **Data Portability**: Easy migration and backup capabilities
5. **Integration Ready**: Standardized formats for third-party systems

## 📊 **Export Statistics**

The system tracks:
- Export frequency by format
- Popular export times
- User export patterns
- Error rates and types
- File size distributions

This export functionality provides a comprehensive solution for InAudit users to efficiently extract and share their rate card data in professional, standardized formats.
