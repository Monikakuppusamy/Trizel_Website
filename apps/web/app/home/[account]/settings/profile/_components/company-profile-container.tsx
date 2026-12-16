'use client';

import { useState, useEffect } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { Button } from '@kit/ui/button';
import { Card } from '@kit/ui/card';
import { cn } from '@kit/ui/cn';
import { 
  Building2, 
  Globe, 
  Shield, 
  CreditCard, 
  LayoutGrid, 
  SidebarOpen,
  ChevronRight
} from 'lucide-react';
import { CompanyInfoForm } from './company-info-form';
import { ServicesCoverageForm } from './services-coverage-form';
import { CertificationsForm } from './certifications-form';
import { BankingDetailsForm } from './banking-details-form';
import { ShipperCompanyInfoForm } from './shipper-company-info-form';
import { ShipperComplianceForm } from './shipper-compliance-form';

interface CompanyProfileContainerProps {
  profile: any;
  accountSlug: string;
  accountId: string;
  accountType?: string;
}

type LayoutType = 'tabs' | 'sidebar';
type SectionType = 'company' | 'services' | 'compliance' | 'banking';

const lspSections = [
  {
    id: 'company' as SectionType,
    label: 'Company Info',
    icon: Building2,
    description: 'Basic company information and contact details'
  },
  {
    id: 'services' as SectionType,
    label: 'Services & Coverage',
    icon: Globe,
    description: 'Service offerings and geographic coverage'
  },
  {
    id: 'compliance' as SectionType,
    label: 'Compliance',
    icon: Shield,
    description: 'Certifications and insurance information'
  },
  {
    id: 'banking' as SectionType,
    label: 'Banking',
    icon: CreditCard,
    description: 'Payment terms and banking details'
  }
];

const shipperSections = [
  {
    id: 'company' as SectionType,
    label: 'Company Info',
    icon: Building2,
    description: 'Basic company information and contact details'
  },
  {
    id: 'compliance' as SectionType,
    label: 'KYC Documents',
    icon: Shield,
    description: 'Company verification documents'
  }
];

export function CompanyProfileContainer({ profile, accountSlug, accountId, accountType }: CompanyProfileContainerProps) {
  const [layout, setLayout] = useState<LayoutType>('tabs');
  const [activeSection, setActiveSection] = useState<SectionType>('company');
  
  // Select sections based on account type
  const sections = accountType === 'shipper' ? shipperSections : lspSections;

  // Load layout preference from localStorage
  useEffect(() => {
    const savedLayout = localStorage.getItem('lsp-profile-layout') as LayoutType;
    if (savedLayout) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Loading persisted preference on mount
      setLayout(savedLayout);
    }
  }, []);

  const toggleLayout = (newLayout: LayoutType) => {
    setLayout(newLayout);
    localStorage.setItem('lsp-profile-layout', newLayout);
  };

  const renderContent = (section: SectionType) => {
    // Use different forms based on account type
    if (accountType === 'shipper') {
      switch (section) {
        case 'company':
          return <ShipperCompanyInfoForm profile={profile} accountId={accountId} />;
        case 'compliance':
          return <ShipperComplianceForm profile={profile} accountId={accountId} />;
        default:
          return null;
      }
    }
    
    // LSP forms (existing)
    switch (section) {
      case 'company':
        return <CompanyInfoForm profile={profile} accountId={accountId} />;
      case 'services':
        return <ServicesCoverageForm profile={profile} accountId={accountId} />;
      case 'compliance':
        return <CertificationsForm {...{profile, accountId} as any} />;
      case 'banking':
        return <BankingDetailsForm {...{profile, accountId} as any} />;
      default:
        return null;
    }
  };

  return (
    <div className="space-y-6">
      {/* Layout Toggle */}
      <div className="flex justify-end">
        <div className="inline-flex rounded-lg border p-1">
          <Button
            size="sm"
            variant={layout === 'tabs' ? 'default' : 'ghost'}
            onClick={() => toggleLayout('tabs')}
            className="gap-2"
          >
            <LayoutGrid className="h-4 w-4" />
            Tabs
          </Button>
          <Button
            size="sm"
            variant={layout === 'sidebar' ? 'default' : 'ghost'}
            onClick={() => toggleLayout('sidebar')}
            className="gap-2"
          >
            <SidebarOpen className="h-4 w-4" />
            Sidebar
          </Button>
        </div>
      </div>

      {/* Tabs Layout */}
      {layout === 'tabs' && (
        <Tabs value={activeSection} onValueChange={(v) => setActiveSection(v as SectionType)} className="w-full">
          <TabsList className="grid w-full grid-cols-2 lg:grid-cols-4 mb-8">
            {sections.map((section) => {
              const Icon = section.icon;
              return (
                <TabsTrigger key={section.id} value={section.id} className="gap-2">
                  <Icon className="h-4 w-4" />
                  <span className="hidden sm:inline">{section.label}</span>
                </TabsTrigger>
              );
            })}
          </TabsList>

          {sections.map((section) => (
            <TabsContent key={section.id} value={section.id} className="mt-6">
              {renderContent(section.id)}
            </TabsContent>
          ))}
        </Tabs>
      )}

      {/* Sidebar Layout */}
      {layout === 'sidebar' && (
        <div className="flex flex-col lg:flex-row gap-6">
          {/* Sidebar Navigation */}
          <div className="w-full lg:w-64 space-y-2">
            <Card className="p-4">
              <nav className="space-y-1">
                {sections.map((section) => {
                  const Icon = section.icon;
                  const isActive = activeSection === section.id;
                  
                  return (
                    <button
                      key={section.id}
                      onClick={() => setActiveSection(section.id)}
                      className={cn(
                        'w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors',
                        isActive 
                          ? 'bg-primary text-primary-foreground' 
                          : 'hover:bg-muted'
                      )}
                    >
                      <div className="flex items-center gap-3">
                        <Icon className="h-4 w-4" />
                        <div className="text-left">
                          <div className="font-medium">{section.label}</div>
                          <div className={cn(
                            "text-xs",
                            isActive ? "text-primary-foreground/80" : "text-muted-foreground"
                          )}>
                            {section.description}
                          </div>
                        </div>
                      </div>
                      {isActive && <ChevronRight className="h-4 w-4" />}
                    </button>
                  );
                })}
              </nav>
            </Card>
          </div>

          {/* Content Area */}
          <div className="flex-1">
            {renderContent(activeSection)}
          </div>
        </div>
      )}
    </div>
  );
}