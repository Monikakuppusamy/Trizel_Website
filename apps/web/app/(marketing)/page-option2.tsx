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
  Play,
  Sparkles,
  Rocket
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
 * OPTION 2: BOLD GRADIENT
 * Vibrant, energetic design with strong gradients and bold colors
 * Modern, eye-catching, high energy
 */

function Home() {
  return (
    <div className={'flex flex-col'}>
      {/* Hero Section - Bold Gradient with Mesh Background */}
      <div className="relative overflow-hidden bg-gradient-to-br from-violet-600 via-purple-600 to-indigo-700">
        {/* Animated Mesh Background */}
        <div className="absolute inset-0 opacity-30">
          <div className="absolute top-0 left-1/4 w-96 h-96 bg-pink-500 rounded-full mix-blend-multiply filter blur-3xl animate-pulse" />
          <div className="absolute top-1/4 right-1/4 w-96 h-96 bg-cyan-500 rounded-full mix-blend-multiply filter blur-3xl animate-pulse delay-700" />
          <div className="absolute bottom-1/4 left-1/3 w-96 h-96 bg-yellow-500 rounded-full mix-blend-multiply filter blur-3xl animate-pulse delay-1000" />
        </div>

        <div className={'container mx-auto px-6 py-24 lg:py-32 relative z-10'}>
          <div className="grid lg:grid-cols-2 gap-16 items-center">
            {/* Left Content */}
            <div className="space-y-8">
              {/* Badge */}
              <div className="inline-flex items-center gap-2 px-5 py-2.5 bg-white/20 backdrop-blur-md rounded-full border border-white/30">
                <Sparkles className="h-4 w-4 text-yellow-300" />
                <span className="text-sm font-bold text-white">
                  AI-Powered Logistics Platform
                </span>
              </div>

              {/* Headline */}
              <h1 className="font-heading text-6xl lg:text-7xl xl:text-8xl font-black leading-[1.05] text-white">
                Ship Smarter,
                <br />
                <span className="bg-clip-text text-transparent bg-gradient-to-r from-yellow-300 via-pink-300 to-cyan-300">
                  Ship Faster
                </span>
              </h1>

              {/* Subtitle */}
              <p className="text-xl lg:text-2xl text-purple-100 leading-relaxed">
                The all-in-one platform that&apos;s revolutionizing freight forwarding.
                Quote, book, and track in real-time.
              </p>

              {/* CTAs */}
              <div className="flex flex-col sm:flex-row gap-4 pt-4">
                <CtaButton className="bg-white text-purple-600 hover:bg-gray-50 px-10 py-5 text-lg font-bold rounded-2xl shadow-2xl shadow-purple-900/50 transition-all duration-300 hover:scale-105">
                  <Link href={'/auth/sign-up'}>
                    <span className={'flex items-center gap-3'}>
                      <Rocket className="h-5 w-5" />
                      <span>Get Started Free</span>
                      <ArrowRightIcon className={'h-5 w-5'} />
                    </span>
                  </Link>
                </CtaButton>

                <CtaButton variant={'outline'} className="border-3 border-white/30 text-white hover:bg-white/10 backdrop-blur-sm px-10 py-5 text-lg font-bold rounded-2xl">
                  <Link href={'/contact'}>
                    <span className={'flex items-center gap-3'}>
                      <Play className={'h-5 w-5'} />
                      <span>Watch Demo</span>
                    </span>
                  </Link>
                </CtaButton>
              </div>

              {/* Social Proof */}
              <div className="flex items-center gap-6 pt-4">
                <div className="flex -space-x-2">
                  {[...Array(4)].map((_, i) => (
                    <div key={i} className="w-10 h-10 rounded-full bg-gradient-to-br from-pink-400 to-purple-400 border-2 border-white" />
                  ))}
                </div>
                <div className="text-white">
                  <div className="font-bold">Shippers and LSPs</div>
                  <div className="text-sm text-purple-200">on one platform</div>
                </div>
              </div>
            </div>

            {/* Right - Dashboard Preview */}
            <div className="relative">
              <div className="absolute -inset-4 bg-gradient-to-r from-pink-500 via-purple-500 to-cyan-500 rounded-3xl blur-2xl opacity-50" />
              <div className="relative bg-white/10 backdrop-blur-xl rounded-3xl p-3 border border-white/20 shadow-2xl">
                <Image
                  src="/images/hero-image-trizel.png"
                  alt="Dashboard"
                  width={800}
                  height={600}
                  className="w-full h-auto rounded-2xl"
                  priority
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Stats - Bold Cards */}
      <div className="bg-gray-900 py-20">
        <div className="container mx-auto px-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
            {[
              { value: 'Rates', label: 'Versioned rate cards', color: 'from-pink-500 to-purple-500' },
              { value: 'Audit', label: 'Every invoice line checked', color: 'from-purple-500 to-indigo-500' },
              { value: 'Track', label: 'Master bill to PO', color: 'from-indigo-500 to-cyan-500' },
              { value: 'Access', label: 'Database-enforced roles', color: 'from-cyan-500 to-teal-500' }
            ].map((stat, idx) => (
              <div key={idx} className="relative group">
                <div className={`absolute inset-0 bg-gradient-to-br ${stat.color} rounded-2xl opacity-10 group-hover:opacity-20 transition-opacity`} />
                <div className="relative p-6 text-center">
                  <div className={`font-heading text-5xl font-bold bg-gradient-to-br ${stat.color} bg-clip-text text-transparent mb-2`}>
                    {stat.value}
                  </div>
                  <div className="text-sm text-gray-400 font-medium">
                    {stat.label}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Features - Gradient Cards */}
      <div className="bg-white dark:bg-gray-950 py-32">
        <div className="container mx-auto px-6">
          <div className="text-center mb-20">
            <h2 className="font-heading text-5xl lg:text-6xl font-black text-gray-900 dark:text-white mb-6">
              Supercharge Your{' '}
              <span className="bg-gradient-to-r from-purple-600 to-pink-600 bg-clip-text text-transparent">
                Operations
              </span>
            </h2>
            <p className="text-xl text-gray-600 dark:text-gray-400">
              Everything you need in one powerful platform
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
            {[
              { icon: Zap, title: 'Lightning Fast Quotes', desc: 'AI-powered instant pricing across all routes', gradient: 'from-yellow-400 to-orange-500' },
              { icon: Truck, title: 'Smart Booking', desc: 'One-click booking with your carriers', gradient: 'from-orange-500 to-pink-500' },
              { icon: Globe2, title: 'Your Network', desc: 'Vendors, customers and partners in one place', gradient: 'from-pink-500 to-purple-500' },
              { icon: TrendingUp, title: 'Live Analytics', desc: 'Real-time insights and reporting', gradient: 'from-purple-500 to-indigo-500' },
              { icon: Users, title: 'Team Workspace', desc: 'Collaborate seamlessly across teams', gradient: 'from-indigo-500 to-cyan-500' },
              { icon: CheckCircle2, title: 'Auto Documentation', desc: 'Automated paperwork and compliance', gradient: 'from-cyan-500 to-teal-500' }
            ].map((feature, idx) => (
              <div key={idx} className="group relative p-8 rounded-3xl bg-gradient-to-br from-gray-50 to-gray-100 dark:from-gray-800 dark:to-gray-900 hover:shadow-2xl transition-all duration-300 hover:-translate-y-2">
                <div className={`absolute top-0 right-0 w-32 h-32 bg-gradient-to-br ${feature.gradient} rounded-full blur-3xl opacity-20 group-hover:opacity-30 transition-opacity`} />
                <div className="relative">
                  <div className={`w-14 h-14 rounded-2xl bg-gradient-to-br ${feature.gradient} flex items-center justify-center mb-6 group-hover:scale-110 transition-transform`}>
                    <feature.icon className="h-7 w-7 text-white" />
                  </div>
                  <h3 className="font-heading text-2xl font-bold text-gray-900 dark:text-white mb-3">
                    {feature.title}
                  </h3>
                  <p className="text-gray-600 dark:text-gray-300 leading-relaxed">
                    {feature.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Testimonials - Bold Style */}
      <div className="bg-gradient-to-br from-purple-600 to-indigo-700 py-32">
        <div className="container mx-auto px-6">
          <div className="text-center mb-16">
            <h2 className="font-heading text-5xl lg:text-6xl font-black text-white mb-4">
              Customer Stories
            </h2>
          </div>

          <div className="grid lg:grid-cols-2 gap-8 max-w-6xl mx-auto">
            {[
              // TRZ-369: the two quotes here were invented (named people at companies that are not customers). This
              // slot stays empty until a real customer agrees to be quoted; see ./CLAIMS.md.
              { quote: "Placeholder: a customer quote goes here once a customer has agreed to be quoted.", author: "Placeholder", role: "Not a customer quote", rating: 0 }
            ].map((testimonial, idx) => (
              <div key={idx} className="bg-white/10 backdrop-blur-xl rounded-3xl p-10 border border-white/20">
                <div className="flex gap-1 mb-6">
                  {[...Array(testimonial.rating)].map((_, i) => (
                    <Star key={i} className="w-5 h-5 fill-yellow-300 text-yellow-300" />
                  ))}
                </div>
                <blockquote className="text-2xl font-medium text-white mb-8 leading-relaxed">
                  &quot;{testimonial.quote}&quot;
                </blockquote>
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-full bg-gradient-to-br from-pink-400 to-purple-400" />
                  <div>
                    <div className="font-bold text-white">{testimonial.author}</div>
                    <div className="text-sm text-purple-200">{testimonial.role}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Final CTA - Bold Gradient */}
      <div className="bg-gray-900 py-32">
        <div className="container mx-auto px-6">
          <div className="max-w-4xl mx-auto text-center space-y-8">
            <h2 className="font-heading text-6xl lg:text-7xl font-black bg-gradient-to-r from-purple-400 via-pink-400 to-cyan-400 bg-clip-text text-transparent">
              Ready to Ship Smarter?
            </h2>
            <p className="text-2xl text-gray-400">
              See how Trizel works for your team
            </p>
            <div className="pt-6">
              <CtaButton className="bg-gradient-to-r from-purple-600 via-pink-600 to-cyan-600 hover:from-purple-700 hover:via-pink-700 hover:to-cyan-700 text-white px-12 py-6 text-xl font-bold rounded-2xl shadow-2xl shadow-purple-500/50 transition-all duration-300 hover:scale-105">
                <Link href={'/auth/sign-up'}>
                  <span className={'flex items-center gap-3'}>
                    <Rocket className="h-6 w-6" />
                    <span>Start Free Trial</span>
                    <ArrowRightIcon className={'h-6 w-6'} />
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