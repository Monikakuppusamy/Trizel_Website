'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { 
  Building2, 
  Truck, 
  Globe, 
  Shield, 
  CreditCard,
  Check,
  ChevronRight,
  ChevronLeft,
  DollarSign
} from 'lucide-react';

import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Progress } from '@kit/ui/progress';
import { toast } from '@kit/ui/sonner';
import { Trans } from '@kit/ui/trans';

import { CompanyInfoStep } from './company-info-step';
import { ServicesStep } from './services-step';
import { CoverageStep } from './coverage-step';
import { CertificationsStep } from './certifications-step';
import { BankingStep } from './banking-step';
import { PricingStep } from './pricing-step';
import { CompletionStep } from './completion-step';

type OnboardingStep = 'company_info' | 'services' | 'coverage' | 'certifications' | 'banking' | 'pricing' | 'complete';

interface LSPOnboardingWizardProps {
  accountId: string;
  accountName: string;
  accountSlug: string;
  initialData: any;
  currentStep: OnboardingStep;
  skipPricing?: boolean;
}

const STEPS: { id: OnboardingStep; title: string; description: string; icon: any }[] = [
  {
    id: 'company_info',
    title: 'Company Information',
    description: 'Basic details about your logistics company',
    icon: Building2
  },
  {
    id: 'services',
    title: 'Services & Capabilities',
    description: 'What logistics services do you offer?',
    icon: Truck
  },
  {
    id: 'coverage',
    title: 'Geographic Coverage',
    description: 'Where do you operate?',
    icon: Globe
  },
  {
    id: 'certifications',
    title: 'Certifications & Insurance',
    description: 'Your compliance and coverage',
    icon: Shield
  },
  {
    id: 'banking',
    title: 'Banking & Payment',
    description: 'How you get paid',
    icon: CreditCard
  },
  {
    id: 'pricing',
    title: 'Choose Your Plan',
    description: 'Select the pricing plan that fits your needs',
    icon: DollarSign
  },
  {
    id: 'complete',
    title: 'Complete',
    description: 'Review and submit',
    icon: Check
  }
];

export function LSPOnboardingWizard({
  accountId,
  accountName,
  accountSlug,
  initialData,
  currentStep: initialStep,
  skipPricing = false,
}: LSPOnboardingWizardProps) {
  const router = useRouter();
  const lspDashboardPath = `/home/${accountSlug}`;

  // Filter out pricing step if admin already selected a plan
  const steps = skipPricing ? STEPS.filter(s => s.id !== 'pricing') : STEPS;

  const [currentStep, setCurrentStep] = useState<OnboardingStep>(
    // If landing on pricing but it's skipped, move to the next step
    initialStep === 'pricing' && skipPricing ? 'complete' : initialStep
  );
  const [formData, setFormData] = useState(initialData || {});
  const [isPending, startTransition] = useTransition();

  const currentStepIndex = steps.findIndex(step => step.id === currentStep);
  const progress = ((currentStepIndex + 1) / steps.length) * 100;

  const handleStepComplete = (stepData: any, nextStep: OnboardingStep) => {
    setFormData({ ...formData, ...stepData });
    
    startTransition(async () => {
      try {
        // Save progress to database
        const { saveLSPProfileProgress } = await import('../_lib/server/lsp-onboarding-actions');
        await saveLSPProfileProgress({
          accountId,
          data: { ...formData, ...stepData },
          nextStep
        });
        
        if (nextStep === 'complete') {
          // Mark profile as complete
          await saveLSPProfileProgress({
            accountId,
            data: { profile_complete: true },
            nextStep: 'complete'
          });
          
          toast.success('Profile completed successfully!');
          router.push(lspDashboardPath);
        } else {
          setCurrentStep(nextStep);
        }
      } catch (error) {
        toast.error('Failed to save progress. Please try again.');
        console.error('Error saving onboarding progress:', error);
      }
    });
  };

  const handleBack = () => {
    const currentIndex = steps.findIndex(step => step.id === currentStep);
    if (currentIndex > 0) {
      setCurrentStep(steps[currentIndex - 1]!.id);
    }
  };

  const renderStep = () => {
    switch (currentStep) {
      case 'company_info':
        return (
          <CompanyInfoStep
            initialData={formData}
            onComplete={(data) => handleStepComplete(data, 'services')}
            isLoading={isPending}
          />
        );
      case 'services':
        return (
          <ServicesStep
            initialData={formData}
            onComplete={(data) => handleStepComplete(data, 'coverage')}
            onBack={handleBack}
            isLoading={isPending}
          />
        );
      case 'coverage':
        return (
          <CoverageStep
            initialData={formData}
            onComplete={(data) => handleStepComplete(data, 'certifications')}
            onBack={handleBack}
            isLoading={isPending}
          />
        );
      case 'certifications':
        return (
          <CertificationsStep
            initialData={formData}
            onComplete={(data) => handleStepComplete(data, 'banking')}
            onBack={handleBack}
            isLoading={isPending}
          />
        );
      case 'banking':
        return (
          <BankingStep
            initialData={formData}
            onComplete={(data) => handleStepComplete(data, skipPricing ? 'complete' : 'pricing')}
            onBack={handleBack}
            isLoading={isPending}
          />
        );
      case 'pricing':
        return (
          <PricingStep
            initialData={formData}
            onComplete={(data) => handleStepComplete(data, 'complete')}
            onBack={handleBack}
            isLoading={isPending}
            accountId={accountId}
          />
        );
      case 'complete':
        return (
          <CompletionStep
            formData={formData}
            accountName={accountName}
            onBack={handleBack}
            isLoading={isPending}
          />
        );
      default:
        return null;
    }
  };

  const CurrentIcon = steps[currentStepIndex]!.icon;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 py-12">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-gray-900 dark:text-gray-100">
            Complete Your LSP Profile
          </h1>
          <p className="mt-2 text-lg text-gray-600 dark:text-gray-400">
            Set up your logistics service provider account for {accountName}
          </p>
        </div>

        {/* Progress Bar */}
        <div className="mb-8">
          <div className="flex justify-between mb-2">
            {steps.map((step, index) => {
              const Icon = step.icon;
              const isActive = index === currentStepIndex;
              const isComplete = index < currentStepIndex;
              
              return (
                <div
                  key={step.id}
                  className={`flex flex-col items-center ${
                    index < steps.length - 1 ? 'flex-1' : ''
                  }`}
                >
                  <div
                    className={`w-10 h-10 rounded-full flex items-center justify-center ${
                      isActive
                        ? 'bg-primary text-primary-foreground'
                        : isComplete
                        ? 'bg-green-500 text-white'
                        : 'bg-gray-300 text-gray-600'
                    }`}
                  >
                    {isComplete ? (
                      <Check className="w-5 h-5" />
                    ) : (
                      <Icon className="w-5 h-5" />
                    )}
                  </div>
                  <span className="text-xs mt-1 text-center hidden sm:block">
                    {step.title}
                  </span>
                </div>
              );
            })}
          </div>
          <Progress value={progress} className="h-2" />
        </div>

        {/* Current Step Card */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <CurrentIcon className="w-8 h-8 text-primary" />
              <div>
                <CardTitle>{steps[currentStepIndex]!.title}</CardTitle>
                <CardDescription>
                  {steps[currentStepIndex]!.description}
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {renderStep()}
          </CardContent>
        </Card>

        {/* Skip for now option */}
        <div className="mt-6 text-center">
          <Button
            variant="ghost"
            onClick={() => {
              // 24-hour skip window — guard reads this cookie before redirecting
              const maxAge = 60 * 60 * 24;
              document.cookie = `lsp-onboarding-skipped=1; path=/; max-age=${maxAge}; samesite=lax`;
              router.push(lspDashboardPath);
            }}
            disabled={isPending}
          >
            Skip for now (you can complete this later)
          </Button>
        </div>
      </div>
    </div>
  );
}