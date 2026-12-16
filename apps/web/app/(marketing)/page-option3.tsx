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
  ChevronRight,
  Activity,
  Shield,
  Cpu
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
 * OPTION 3: DARK FUTURISTIC
 * Cyberpunk-inspired with neon accents and high-tech aesthetics
 * Cutting-edge, bold, tech-forward
 */

function Home() {
  return (
    <div className={'flex flex-col bg-black text-white'}>
      {/* Hero Section - Cyberpunk Grid */}
      <div className="relative overflow-hidden bg-black">
        {/* Grid Background */}
        <div className="absolute inset-0 bg-[linear-gradient(rgba(0,255,255,0.05)_1px,transparent_1px),linear-gradient(90deg,rgba(0,255,255,0.05)_1px,transparent_1px)] bg-[size:50px_50px] [mask-image:radial-gradient(ellipse_80%_80%_at_50%_50%,black,transparent)]" />

        {/* Neon Glow Effects */}
        <div className="absolute inset-0">
          <div className="absolute top-0 left-1/4 w-96 h-96 bg-cyan-500 rounded-full mix-blend-screen filter blur-[128px] opacity-20 animate-pulse" />
          <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-purple-500 rounded-full mix-blend-screen filter blur-[128px] opacity-20 animate-pulse delay-1000" />
          <div className="absolute top-1/2 left-1/2 w-96 h-96 bg-pink-500 rounded-full mix-blend-screen filter blur-[128px] opacity-10 animate-pulse delay-500" />
        </div>

        <div className={'container mx-auto px-6 py-24 lg:py-32 relative z-10'}>
          <div className="max-w-6xl mx-auto">
            {/* Status Badge */}
            <div className="inline-flex items-center gap-3 px-4 py-2 bg-cyan-500/10 border border-cyan-500/30 rounded-full mb-12">
              <Activity className="h-4 w-4 text-cyan-400 animate-pulse" />
              <span className="text-sm font-mono text-cyan-400 font-bold">
                SYSTEM ONLINE // v2.0.0
              </span>
            </div>

            {/* Main Content Grid */}
            <div className="grid lg:grid-cols-2 gap-16 items-center">
              {/* Left - Text */}
              <div className="space-y-8">
                <h1 className="font-heading text-6xl lg:text-7xl xl:text-8xl font-black leading-[1] tracking-tight">
                  <span className="text-white">NEXT-GEN</span>
                  <br />
                  <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-purple-400 to-pink-400 animate-gradient">
                    LOGISTICS
                  </span>
                  <br />
                  <span className="text-white">PLATFORM</span>
                </h1>

                <p className="text-xl text-gray-400 leading-relaxed font-light">
                  AI-powered freight forwarding system designed for the future.
                  Real-time rates. Instant quotes. Global scale.
                </p>

                {/* Feature Pills */}
                <div className="flex flex-wrap gap-3">
                  {['AI-Powered', 'Real-Time', 'Global Network', 'Blockchain Verified'].map((tag, idx) => (
                    <div key={idx} className="px-4 py-2 bg-gray-900 border border-cyan-500/30 rounded-full">
                      <span className="text-sm font-mono text-cyan-400">{tag}</span>
                    </div>
                  ))}
                </div>

                {/* CTAs */}
                <div className="flex flex-col sm:flex-row gap-4 pt-4">
                  <CtaButton className="relative group bg-gradient-to-r from-cyan-500 to-purple-600 text-black font-bold px-8 py-4 rounded-lg overflow-hidden transition-all duration-300 hover:scale-105">
                    <div className="absolute inset-0 bg-gradient-to-r from-purple-600 to-pink-600 opacity-0 group-hover:opacity-100 transition-opacity" />
                    <Link href={'/auth/sign-up'}>
                      <span className={'flex items-center gap-2 relative z-10'}>
                        <span className="font-mono">INITIALIZE SYSTEM</span>
                        <ChevronRight className={'h-5 w-5'} />
                      </span>
                    </Link>
                  </CtaButton>

                  <CtaButton variant={'outline'} className="border-2 border-cyan-500/50 text-cyan-400 hover:bg-cyan-500/10 px-8 py-4 rounded-lg font-mono font-bold">
                    <Link href={'/contact'}>
                      <span className={'flex items-center gap-2'}>
                        <Play className={'h-4 w-4'} />
                        <span>VIEW DEMO</span>
                      </span>
                    </Link>
                  </CtaButton>
                </div>

                {/* Stats Bar */}
                <div className="grid grid-cols-3 gap-6 pt-8 border-t border-gray-800">
                  {[
                    { value: 'RATES', label: 'VERSIONED' },
                    { value: 'AUDIT', label: 'EVERY LINE' },
                    { value: 'ROLES', label: 'IN THE DATABASE' }
                  ].map((stat, idx) => (
                    <div key={idx}>
                      <div className="text-2xl font-mono font-bold text-cyan-400 mb-1">{stat.value}</div>
                      <div className="text-xs font-mono text-gray-500">{stat.label}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Right - Terminal/Dashboard */}
              <div className="relative">
                {/* Holographic Border */}
                <div className="absolute -inset-1 bg-gradient-to-r from-cyan-500 via-purple-500 to-pink-500 rounded-2xl opacity-75 blur-xl animate-pulse" />

                {/* Terminal Window */}
                <div className="relative bg-gray-900 rounded-2xl border border-cyan-500/30 overflow-hidden">
                  {/* Terminal Header */}
                  <div className="bg-gray-950 border-b border-gray-800 px-4 py-3 flex items-center gap-2">
                    <div className="flex gap-2">
                      <div className="w-3 h-3 rounded-full bg-red-500" />
                      <div className="w-3 h-3 rounded-full bg-yellow-500" />
                      <div className="w-3 h-3 rounded-full bg-green-500" />
                    </div>
                    <span className="text-xs font-mono text-gray-500 ml-4">trizel-system.ai</span>
                  </div>

                  {/* Dashboard Image */}
                  <div className="p-4">
                    <Image
                      src="/images/hero-image-trizel.png"
                      alt="System Dashboard"
                      width={800}
                      height={600}
                      className="w-full h-auto rounded-lg"
                      priority
                    />
                  </div>

                  {/* Status Indicators */}
                  <div className="bg-gray-950 border-t border-gray-800 px-4 py-3 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                      <span className="text-xs font-mono text-green-400">CONNECTED</span>
                    </div>
                    <span className="text-xs font-mono text-gray-500">LATENCY: 47ms</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Stats Grid - Neon Cards */}
      <div className="bg-gray-950 py-24 border-y border-gray-900">
        <div className="container mx-auto px-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
            {[
              { value: 'SHIPPERS', label: 'AND LSPS', icon: Users, color: 'cyan' },
              { value: 'MBL→PO', label: 'SHIPMENT TREE', icon: Truck, color: 'purple' },
              { value: 'VENDORS', label: 'CUSTOMERS, PARTNERS', icon: Globe2, color: 'pink' },
              { value: 'AUDIT', label: 'TRAIL', icon: Activity, color: 'green' }
            ].map((stat, idx) => (
              <div key={idx} className="relative group">
                <div className={`absolute inset-0 bg-${stat.color}-500 rounded-xl opacity-0 group-hover:opacity-20 blur-xl transition-opacity`} />
                <div className="relative bg-gray-900 border border-gray-800 rounded-xl p-6 group-hover:border-cyan-500/50 transition-all">
                  <stat.icon className={`h-6 w-6 text-${stat.color}-400 mb-4`} />
                  <div className={`text-3xl font-mono font-bold text-${stat.color}-400 mb-1`}>{stat.value}</div>
                  <div className="text-xs font-mono text-gray-500">{stat.label}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Features - Tech Cards */}
      <div className="bg-black py-32">
        <div className="container mx-auto px-6">
          <div className="text-center mb-20">
            <div className="inline-block px-4 py-2 bg-cyan-500/10 border border-cyan-500/30 rounded-full mb-6">
              <span className="text-sm font-mono text-cyan-400">CORE MODULES</span>
            </div>
            <h2 className="font-heading text-5xl lg:text-6xl font-black text-white mb-4">
              SYSTEM CAPABILITIES
            </h2>
            <p className="text-xl text-gray-500 font-mono">
              {'// Enterprise-grade logistics infrastructure'}
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6 max-w-7xl mx-auto">
            {[
              { icon: Zap, title: 'QUANTUM QUOTES', desc: 'AI-generated pricing in milliseconds', color: 'yellow' },
              { icon: Shield, title: 'SECURE CHAIN', desc: 'Blockchain-verified transactions', color: 'green' },
              { icon: Globe2, title: 'GLOBAL MESH', desc: 'Your vendors, customers and partners in one place', color: 'cyan' },
              { icon: Cpu, title: 'NEURAL ROUTING', desc: 'ML-optimized carrier selection', color: 'purple' },
              { icon: TrendingUp, title: 'LIVE ANALYTICS', desc: 'Real-time performance metrics', color: 'pink' },
              { icon: Activity, title: 'AUTO TRACKING', desc: 'Autonomous shipment monitoring', color: 'blue' }
            ].map((feature, idx) => (
              <div key={idx} className="group relative">
                {/* Glow Effect */}
                <div className={`absolute -inset-0.5 bg-gradient-to-r from-${feature.color}-500 to-${feature.color}-600 rounded-xl opacity-0 group-hover:opacity-100 blur transition-opacity`} />

                {/* Card */}
                <div className="relative bg-gray-950 border border-gray-800 rounded-xl p-8 group-hover:border-cyan-500/50 transition-all">
                  <div className={`w-12 h-12 rounded-lg bg-${feature.color}-500/10 border border-${feature.color}-500/30 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform`}>
                    <feature.icon className={`h-6 w-6 text-${feature.color}-400`} />
                  </div>
                  <h3 className="font-mono text-xl font-bold text-white mb-3">
                    {feature.title}
                  </h3>
                  <p className="text-gray-500 leading-relaxed font-light">
                    {feature.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Testimonial - Hacker Terminal Style */}
      <div className="bg-gray-950 py-32 border-y border-gray-900">
        <div className="container mx-auto px-6">
          <div className="max-w-4xl mx-auto">
            <div className="bg-gray-900 rounded-2xl border border-cyan-500/30 p-12">
              <div className="flex gap-2 mb-8">
                {[...Array(5)].map((_, i) => (
                  <Star key={i} className="w-5 h-5 fill-cyan-400 text-cyan-400" />
                ))}
              </div>
              <blockquote className="text-3xl font-light text-white mb-8 leading-relaxed">
                {/* TRZ-369: the quote here was invented (a named person at a company that is not a customer). */}
                &quot;Placeholder: a customer quote goes here once a customer has agreed to be quoted.&quot;
              </blockquote>
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-full bg-gradient-to-br from-cyan-500 to-purple-500" />
                <div>
                  <div className="font-mono font-bold text-cyan-400">PLACEHOLDER</div>
                  <div className="text-sm font-mono text-gray-500">Not a customer quote</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Final CTA - Neon Glow */}
      <div className="relative bg-black py-32 overflow-hidden">
        {/* Background Grid */}
        <div className="absolute inset-0 bg-[linear-gradient(rgba(0,255,255,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(0,255,255,0.03)_1px,transparent_1px)] bg-[size:50px_50px]" />

        {/* Glow */}
        <div className="absolute inset-0">
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-gradient-to-r from-cyan-500 via-purple-500 to-pink-500 rounded-full filter blur-[150px] opacity-20" />
        </div>

        <div className="container mx-auto px-6 relative z-10">
          <div className="max-w-4xl mx-auto text-center space-y-8">
            <div className="inline-block px-4 py-2 bg-cyan-500/10 border border-cyan-500/30 rounded-full mb-4">
              <span className="text-sm font-mono text-cyan-400">READY TO UPGRADE?</span>
            </div>
            <h2 className="font-heading text-6xl lg:text-7xl font-black text-white leading-tight">
              ENTER THE
              <br />
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-purple-400 to-pink-400">
                FUTURE OF FREIGHT
              </span>
            </h2>
            <p className="text-xl text-gray-500 font-mono">
              {'// See how Trizel works for your team'}
            </p>
            <div className="pt-8">
              <CtaButton className="relative group bg-gradient-to-r from-cyan-500 via-purple-500 to-pink-500 text-black font-bold px-12 py-6 text-lg rounded-xl overflow-hidden hover:scale-105 transition-all duration-300">
                <div className="absolute inset-0 bg-gradient-to-r from-pink-500 via-purple-500 to-cyan-500 opacity-0 group-hover:opacity-100 transition-opacity" />
                <Link href={'/auth/sign-up'}>
                  <span className={'flex items-center gap-3 relative z-10'}>
                    <span className="font-mono font-black">INITIALIZE NOW</span>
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