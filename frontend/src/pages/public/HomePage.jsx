import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  ShoppingBag,
  Sparkles,
  Wallet,
  Wrench,
} from 'lucide-react';
import { ROUTES } from '../../constants/routes';
import { useAuth } from '../../hooks/useAuth';
import { Button } from '../../components/ui';

const FEATURE_HIGHLIGHTS = [
  {
    title: 'Order Management',
    description: 'Custom & multi-item orders',
    icon: ShoppingBag,
    bg: 'bg-[#EBF6F3] text-brand-teal',
  },
  {
    title: 'Production Tracking',
    description: 'Track work progress',
    icon: Wrench,
    bg: 'bg-[#FDF0EC] text-[#D15B44]',
  },
  {
    title: 'Finances',
    description: 'Payments & records',
    icon: Wallet,
    bg: 'bg-[#EBF6F3] text-brand-teal',
  },
  {
    title: 'Studio Calendar',
    description: 'Deadlines & reminders',
    icon: Calendar,
    bg: 'bg-[#FDF0EC] text-[#D15B44]',
  },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Capture Custom Orders',
    text: 'Select a customer, pick one dynamic craft template, configure multiple customized items, and record manual customer approvals cleanly.',
  },
  {
    step: '02',
    title: 'Track Every Piece',
    text: 'Schedule production windows, update item-level completion, and spot upcoming deadlines before rushes happen.',
  },
  {
    step: '03',
    title: 'Deliver & Stay Paid',
    text: 'Coordinate courier, local delivery, or studio pickups while tracking advances, expenses, pending balances, and profit.',
  },
];

export function HomePage() {
  const { isAuthenticated } = useAuth();

  return (
    <div className="relative">
      {/* Hero Section — Seamless artistic composition over fixed watercolor canvas */}
      <section className="relative max-w-6xl mx-auto px-4 sm:px-6 pt-10 pb-8 lg:pt-14 lg:pb-12">
        <div className="grid lg:grid-cols-12 gap-8 lg:gap-6 items-center">
          <div className="lg:col-span-6 space-y-5 relative z-10 cf-animate-fade-up">
            <div className="space-y-2">
              <h1 className="font-display text-5xl sm:text-[56px] font-bold text-brand-ink tracking-tight leading-[1.06]">
                CraftFlow
              </h1>
              <p className="font-display text-2xl sm:text-[28px] font-semibold text-brand-teal leading-snug">
                Artisan Business Workspace
              </p>
            </div>

            <p className="text-base sm:text-[17px] text-[#455B57] max-w-lg leading-relaxed">
              Manage your creative business with orders, production, deliveries, payments and
              more — all in one place.
            </p>

            <div className="flex flex-wrap items-center gap-3.5 pt-2">
              {isAuthenticated ? (
                <Link to={ROUTES.DASHBOARD}>
                  <Button
                    variant="primary"
                    size="lg"
                    rightIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
                  >
                    Open Workspace
                  </Button>
                </Link>
              ) : (
                <>
                  <Link to={ROUTES.SIGN_UP}>
                    <Button
                      variant="primary"
                      size="lg"
                      rightIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
                    >
                      Get Started
                    </Button>
                  </Link>
                  <Link to={ROUTES.SIGN_IN}>
                    <Button
                      variant="outline"
                      size="lg"
                      className="bg-brand-card hover:bg-brand-mint-subtle"
                    >
                      Sign In
                    </Button>
                  </Link>
                </>
              )}
            </div>
          </div>

          <div className="lg:col-span-6 relative flex justify-center lg:justify-end">
            <img
              src="/images/welcome-crafts-hero.jpg"
              alt="Watercolor handmade embroidery hoop, ceramic pottery with paintbrushes, woven yarn basket, and artisan jewellery"
              className="w-full max-w-[600px] h-auto object-contain cf-hero-illustration-blend brightness-[1.03] contrast-[1.02] select-none pointer-events-none"
            />
          </div>
        </div>

        {/* Bottom Feature Highlights Strip */}
        <div
          id="features"
          className="mt-10 pt-8 border-t border-brand-border/90 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5"
        >
          {FEATURE_HIGHLIGHTS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="group flex items-start gap-3.5 p-4 rounded-2xl bg-brand-card/90 border border-brand-border/90 shadow-[0_2px_10px_rgba(38,61,59,0.04)] hover:bg-brand-card hover:shadow-card transition-all duration-200"
              >
                <div
                  className={`h-11 w-11 rounded-xl flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 ${item.bg}`}
                >
                  <Icon className="h-5 w-5" strokeWidth={1.85} aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-brand-ink">{item.title}</h2>
                  <p className="text-xs text-brand-muted mt-0.5">{item.description}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* How It Works */}
      <section
        id="how-it-works"
        className="max-w-6xl mx-auto px-4 sm:px-6 py-12 border-t border-brand-border/70"
      >
        <div className="max-w-xl mb-8">
          <p className="text-xs font-semibold uppercase tracking-wider text-brand-teal mb-1.5">
            Workflow
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-brand-ink">
            Built around how handmade studios actually work
          </h2>
        </div>

        <div className="grid md:grid-cols-3 gap-5">
          {WORKFLOW_STEPS.map((item) => (
            <div
              key={item.step}
              className="rounded-2xl bg-brand-card border border-brand-border p-6 shadow-[0_2px_10px_rgba(38,61,59,0.04)] space-y-2.5"
            >
              <span className="inline-flex items-center justify-center px-2.5 py-0.5 rounded-full bg-brand-coral-bg text-brand-coral-strong text-xs font-semibold">
                Step {item.step}
              </span>
              <h3 className="font-display text-lg font-bold text-brand-ink">
                {item.title}
              </h3>
              <p className="text-sm text-brand-muted leading-relaxed">{item.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* About CraftFlow */}
      <section
        id="about"
        className="max-w-6xl mx-auto px-4 sm:px-6 pb-16 pt-4"
      >
        <div className="rounded-3xl bg-[#EAF5F1]/80 border border-brand-border p-6 sm:p-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-brand-teal">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>Craft-Independent Studio Workspace</span>
            </div>
            <h2 className="font-display text-2xl font-bold text-brand-ink">
              Tailored for pottery, embroidery, painting, crochet, weaving &amp; jewellery
            </h2>
            <p className="text-sm text-[#49615D] leading-relaxed">
              Define your own customizable product templates, track internal customer records and
              revisions cleanly, and stay ahead of every delivery and payment deadline.
            </p>
          </div>
          <div className="flex flex-col gap-2 text-xs font-medium text-brand-ink shrink-0">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-brand-teal" aria-hidden="true" />
              <span>Dynamic craft templates</span>
            </span>
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-brand-teal" aria-hidden="true" />
              <span>Deadline &amp; schedule alerts</span>
            </span>
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-brand-teal" aria-hidden="true" />
              <span>INR order finances &amp; profit</span>
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
