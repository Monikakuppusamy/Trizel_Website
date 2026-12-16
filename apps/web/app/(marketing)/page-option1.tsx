import Image from 'next/image';
import Link from 'next/link';

import {
  ArrowRightIcon,
  Truck,
  Users,
  Globe2,
  TrendingUp,
  Zap,
  CheckCircle2,
  Star,
  Play
} from 'lucide-react';

import {
  CtaButton,
} from '@kit/ui/marketing';
import { Trans } from '@kit/ui/trans';
import StatsSection from './_components/stats-section';

import billingConfig from '~/config/billing.config';
import featureFlagsConfig from '~/config/feature-flags.config';
import pathsConfig from '~/config/paths.config';
import { withI18n } from '~/lib/i18n/with-i18n';

/**
 * OPTION 1: MINIMALIST TECH
 * Apple-inspired clean design with subtle animations
 * Premium white space, refined typography, elegant interactions
 */

function Home() {
  return (
    <div className={'flex flex-col bg-white dark:bg-gray-950'}>
      {/* Hero Section - Ultra Clean with Subtle Gradient */}
      <div className="relative overflow-hidden bg-gradient-to-b from-white via-gray-50 to-white dark:from-gray-950 dark:via-gray-900 dark:to-gray-950">
        <div className={'container mx-auto px-6 py-32 lg:py-40'}>
          <div className="max-w-4xl mx-auto text-center space-y-12">
            {/* Subtle badge */}
            <div className="inline-flex items-center gap-2 px-4 py-2 bg-gray-100 dark:bg-gray-800/50 rounded-full">
              <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
              <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                Rate cards, invoice audit and shipment tracking in one platform
              </span>
            </div>

            {/* Main Headline - Clean & Bold */}
            <h1 className="font-heading text-6xl lg:text-7xl xl:text-8xl font-bold leading-[1.1] tracking-tight">
              <span className="text-gray-900 dark:text-white">The future of</span>
              <br />
              <span className="text-gray-900 dark:text-white">freight forwarding</span>
            </h1>

            {/* Subtitle */}
            <p className="text-xl lg:text-2xl text-gray-600 dark:text-gray-400 max-w-2xl mx-auto font-light leading-relaxed">
              AI-powered platform that simplifies quotes, bookings, and operations.
              Built for the next generation of logistics.
            </p>

            {/* CTA Buttons */}
            <div className="flex flex-col sm:flex-row gap-4 justify-center pt-4">
              <CtaButton className="bg-gray-900 dark:bg-white text-white dark:text-gray-900 hover:bg-gray-800 dark:hover:bg-gray-100 px-8 py-4 text-base font-semibold rounded-full transition-all duration-200">
                <Link href={'/auth/sign-up'}>
                  <span className={'flex items-center gap-2'}>
                    <span>Start free trial</span>
                    <ArrowRightIcon className={'h-4 w-4'} />
                  </span>
                </Link>
              </CtaButton>

              <CtaButton variant={'outline'} className="border-2 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-white hover:bg-gray-50 dark:hover:bg-gray-800 px-8 py-4 text-base font-semibold rounded-full">
                <Link href={'/contact'}>
                  <span className={'flex items-center gap-2'}>
                    <Play className={'h-4 w-4'} />
                    <span>Watch demo</span>
                  </span>
                </Link>
              </CtaButton>
            </div>
          </div>

          {/* Hero Image - Floating with subtle shadow */}
          <div className="relative max-w-5xl mx-auto mt-20">
            <div className="relative rounded-3xl overflow-hidden shadow-2xl shadow-gray-200/50 dark:shadow-black/50">
              <Image
                src="/images/hero-image-trizel.png"
                alt="Trizel Dashboard"
                width={1200}
                height={800}
                className="w-full h-auto"
                priority
              />
            </div>
          </div>
        </div>
      </div>

      {/* Stats Section - Minimalist */}
      <div className="bg-gray-50 dark:bg-gray-900 py-20">
        <div className="container mx-auto px-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-12 max-w-5xl mx-auto">
            {[
              { value: 'Rate cards', label: 'Versioned, approved, compared' },
              { value: 'Invoice audit', label: 'Every line vs the approved rate' },
              { value: 'Tracking', label: 'Master bill to container and PO' },
              { value: 'Access', label: 'Roles enforced in the database' }
            ].map((stat, idx) => (
              <div key={idx} className="text-center">
                <div className="font-heading text-4xl lg:text-5xl font-bold text-gray-900 dark:text-white mb-2">
                  {stat.value}
                </div>
                <div className="text-sm text-gray-600 dark:text-gray-400">
                  {stat.label}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Features Grid - Clean Cards */}
      <div className="bg-white dark:bg-gray-950 py-32">
        <div className="container mx-auto px-6">
          <div className="text-center mb-20 max-w-3xl mx-auto">
            <h2 className="font-heading text-5xl lg:text-6xl font-bold text-gray-900 dark:text-white mb-6">
              Everything you need
            </h2>
            <p className="text-xl text-gray-600 dark:text-gray-400 font-light">
              A complete platform designed for modern freight forwarding
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8 max-w-6xl mx-auto">
            {[
              { icon: Zap, title: 'Instant Quotes', desc: 'Generate door-to-door quotes in seconds with AI-powered pricing' },
              { icon: Truck, title: 'Smart Routing', desc: 'Optimize routes automatically across your carriers' },
              { icon: Globe2, title: 'Your Network', desc: 'Work with your own vendors, customers and partners in one place' },
              { icon: TrendingUp, title: 'Real-time Analytics', desc: 'Track performance and make data-driven decisions' },
              { icon: Users, title: 'Team Collaboration', desc: 'Unified workspace for sales and operations teams' },
              { icon: CheckCircle2, title: 'Automated Booking', desc: 'One-click booking with automatic documentation' }
            ].map((feature, idx) => (
              <div key={idx} className="group p-8 rounded-2xl border border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700 transition-all duration-200">
                <div className="w-12 h-12 rounded-xl bg-gray-100 dark:bg-gray-800 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform duration-200">
                  <feature.icon className="h-6 w-6 text-gray-900 dark:text-white" />
                </div>
                <h3 className="font-heading text-xl font-semibold text-gray-900 dark:text-white mb-3">
                  {feature.title}
                </h3>
                <p className="text-gray-600 dark:text-gray-400 leading-relaxed">
                  {feature.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Testimonial - Single Large Quote */}
      <div className="bg-gray-50 dark:bg-gray-900 py-32">
        <div className="container mx-auto px-6">
          <div className="max-w-4xl mx-auto text-center">
            <div className="mb-8">
              <div className="flex justify-center gap-1 mb-8">
                {[...Array(5)].map((_, i) => (
                  <Star key={i} className="w-6 h-6 fill-gray-900 dark:fill-white text-gray-900 dark:text-white" />
                ))}
              </div>
            </div>
            <blockquote className="text-3xl lg:text-4xl font-light text-gray-900 dark:text-white leading-relaxed mb-12">
              &quot;Trizel transformed how we operate. What used to take hours now takes minutes.&quot;
            </blockquote>
            <div className="flex items-center justify-center gap-4">
              <div className="w-14 h-14 rounded-full bg-gray-200 dark:bg-gray-700" />
              <div className="text-left">
                <div className="font-semibold text-gray-900 dark:text-white">Sarah Chen</div>
                <div className="text-sm text-gray-600 dark:text-gray-400">VP Operations, GlobalFreight</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Final CTA - Clean & Bold */}
      <div className="bg-white dark:bg-gray-950 py-32">
        <div className="container mx-auto px-6">
          <div className="max-w-4xl mx-auto text-center space-y-8">
            <h2 className="font-heading text-5xl lg:text-6xl font-bold text-gray-900 dark:text-white">
              Ready to transform your operations?
            </h2>
            <p className="text-xl text-gray-600 dark:text-gray-400 font-light">
              See how Trizel works for your team
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center pt-4">
              <CtaButton className="bg-gray-900 dark:bg-white text-white dark:text-gray-900 hover:bg-gray-800 dark:hover:bg-gray-100 px-10 py-5 text-lg font-semibold rounded-full">
                <Link href={'/auth/sign-up'}>
                  <span className={'flex items-center gap-2'}>
                    <span>Start free trial</span>
                    <ArrowRightIcon className={'h-5 w-5'} />
                  </span>
                </Link>
              </CtaButton>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default withI18n(Home);