'use client';

import { useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { Building2, Globe, Shield, CreditCard } from 'lucide-react';
import { CompanyInfoForm } from './company-info-form';
import { ServicesCoverageForm } from './services-coverage-form';
import { CertificationsForm } from './certifications-form';
import { BankingDetailsForm } from './banking-details-form';

interface CompanyProfileTabsProps {
  profile: any; // LSP profile data
  accountSlug: string;
}

export function CompanyProfileTabs({ profile, accountSlug }: CompanyProfileTabsProps) {
  const [activeTab, setActiveTab] = useState('company');

  return (
    <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
      <TabsList className="grid w-full grid-cols-4 mb-8">
        <TabsTrigger value="company" className="flex items-center gap-2">
          <Building2 className="h-4 w-4" />
          <span className="hidden sm:inline">Company Info</span>
        </TabsTrigger>
        <TabsTrigger value="services" className="flex items-center gap-2">
          <Globe className="h-4 w-4" />
          <span className="hidden sm:inline">Services & Coverage</span>
        </TabsTrigger>
        <TabsTrigger value="compliance" className="flex items-center gap-2">
          <Shield className="h-4 w-4" />
          <span className="hidden sm:inline">Compliance</span>
        </TabsTrigger>
        <TabsTrigger value="banking" className="flex items-center gap-2">
          <CreditCard className="h-4 w-4" />
          <span className="hidden sm:inline">Banking</span>
        </TabsTrigger>
      </TabsList>

      <TabsContent value="company" className="mt-6">
        <CompanyInfoForm {...{profile} as any} />
      </TabsContent>

      <TabsContent value="services" className="mt-6">
        <ServicesCoverageForm {...{profile} as any} />
      </TabsContent>

      <TabsContent value="compliance" className="mt-6">
        <CertificationsForm profile={profile} />
      </TabsContent>

      <TabsContent value="banking" className="mt-6">
        <BankingDetailsForm profile={profile} />
      </TabsContent>
    </Tabs>
  );
}