# Technical Stack

## Application Framework
- **Framework:** Next.js 15.3.3 with App Router and Turbopack
- **Runtime:** Node.js 22 LTS
- **Language:** TypeScript with strict configuration

## Database System
- **Primary Database:** Supabase (PostgreSQL 17+)
- **Authentication:** Supabase Auth with Row Level Security (RLS)
- **Real-time:** Supabase Realtime for notifications
- **Storage:** Supabase Storage for documents and assets

## JavaScript Framework
- **Frontend:** React 19.1.0 with React Compiler (19.1.0-rc.2)
- **State Management:** TanStack React Query 5.80.7 + React Context
- **Form Handling:** React Hook Form 7.57.0 with Zod 3.25.63 validation
- **Import Strategy:** ES Modules (Node.js modules)

## Package Manager
- **Monorepo:** Turborepo for monorepo management
- **Package Manager:** pnpm
- **Build Tool:** Turbopack (Next.js 15 built-in)

## CSS Framework
- **Styling:** Tailwind CSS 4.1.10
- **Component System:** Shadcn/ui components
- **Design Tokens:** Custom design system with semantic classes

## UI Component Library
- **Base Components:** Shadcn/ui with Radix UI primitives
- **Custom Components:** Makerkit UI components (@packages/ui)
- **Icons:** Lucide React icons
- **Charts:** Recharts for analytics dashboards

## Fonts Provider
- **Primary Font:** Google Fonts
- **Loading Strategy:** Self-hosted for performance optimization
- **Font Management:** Next.js font optimization

## Specialized Libraries

**Logistics-Specific:**
- **PDF Generation:** jsPDF 3.0.1 + jsPDF-AutoTable 5.0.2 for invoice and report generation
- **Data Processing:** Papa Parse 5.5.3 for CSV import/export, XLSX 0.18.5 for Excel handling
- **Geographic Visualization:** Leaflet 1.9.4 + React Leaflet 5.0.0 + React Leaflet Cluster 3.1.0
- **File Handling:** React Dropzone 14.3.8 for document uploads
- **Data Tables:** TanStack React Table 8.21.3 for complex data grids
- **Date Handling:** date-fns 4.1.0 for freight date calculations

**Business Logic:**
- **Form Validation:** Zod 3.25.63 for schema validation
- **Grid Layouts:** React Grid Layout 1.5.2 for dashboard customization  
- **Drag & Drop:** Hello Pangea DnD 18.0.1 for UI interactions
- **Internationalization:** React i18next 15.5.3 with server-side rendering

## Application Hosting
- **Primary:** Vercel (recommended for Next.js)
- **Alternative:** Digital Ocean App Platform
- **CDN:** Vercel Edge Network / CloudFront
- **Region Strategy:** Global edge deployment

## Database Hosting
- **Provider:** Supabase Cloud
- **Backup Strategy:** Automated daily backups
- **Scaling:** Automatic horizontal scaling
- **Security:** Row Level Security (RLS) + API keys

## Asset Hosting
- **Storage:** Supabase Storage
- **CDN:** Integrated CDN with global distribution
- **Access Control:** Private buckets with signed URLs
- **File Types:** Documents, images, invoices, reports

## Deployment Solution
- **CI/CD:** GitHub Actions
- **Environments:** Production (main), Staging (develop)
- **Database Migrations:** Supabase CLI with automated migrations
- **Environment Variables:** Vercel Environment Variables / .env files
- **Monitoring:** Vercel Analytics + Supabase Dashboard

## Development Tools
- **Code Repository:** GitHub
- **IDE Extensions:** ESLint, Prettier, TypeScript
- **Testing:** Jest + React Testing Library + Playwright E2E
- **Code Quality:** ESLint + Prettier + pre-commit secret scan (`core.hooksPath` → `.githooks/`, no Husky dependency)
- **Documentation:** Agent OS standards + CLAUDE.md

## Security & Compliance
- **Authentication:** Supabase Auth with MFA support
- **Authorization:** Row Level Security (RLS) policies
- **Data Protection:** GDPR compliance tools
- **API Security:** CSRF protection + rate limiting
- **Audit Trails:** Database triggers for change tracking