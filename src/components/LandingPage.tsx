import { useState } from 'react';
import { ArrowRight, CheckCircle2, Clock, MapPin, ShieldAlert, Siren } from 'lucide-react';

interface LandingPageProps {
  onSignIn: () => Promise<void>;
  authBusy: boolean;
  authError: string | null;
}

export function LandingPage({ onSignIn, authBusy, authError }: LandingPageProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [unitImgFailed, setUnitImgFailed] = useState(false);
  const [bayImgFailed, setBayImgFailed] = useState(false);

  return (
    <div className="min-h-screen bg-[#0B111B] text-[#E8EDF4]">
      {/* Top Bar Contract: exactly 3 zones (wordmark, 4 links, 1 primary action) */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#0B111B]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-6">
          <a
            href="#top"
            className="whitespace-nowrap shrink-0 font-[family-name:var(--font-display)] text-lg font-semibold tracking-tight text-white"
          >
            GoldenHour AI
          </a>

          <nav className="hidden items-center gap-7 text-sm font-medium text-slate-400 md:flex">
            <a
              href="#innovation"
              className="whitespace-nowrap shrink-0 transition-colors hover:text-white"
            >
              TTDC Engine
            </a>
            <a
              href="#modules"
              className="whitespace-nowrap shrink-0 transition-colors hover:text-white"
            >
              Modules
            </a>
            <a
              href="#roles"
              className="whitespace-nowrap shrink-0 transition-colors hover:text-white"
            >
              Command Roles
            </a>
            <a
              href="#corridors"
              className="whitespace-nowrap shrink-0 transition-colors hover:text-white"
            >
              Chennai Pilot
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={onSignIn}
              disabled={authBusy}
              className="whitespace-nowrap shrink-0 rounded-md bg-[#DC2626] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#B91C1C] disabled:opacity-60 cursor-pointer"
            >
              {authBusy ? 'Signing in…' : 'Sign In'}
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Split */}
        <section className="mx-auto max-w-7xl px-6 py-16 lg:py-22">
          <div className="grid items-stretch gap-12 lg:grid-cols-12">
            <div className="flex flex-col justify-center lg:col-span-6">
              <p className="mb-4 text-sm font-medium text-[#14B8A6]">
                Emergency Trauma Dispatch Intelligence · Chennai Demonstration Dataset
              </p>
              <h1 className="max-w-xl text-4xl font-semibold leading-[1.12] tracking-tight text-white sm:text-5xl">
                Every Second Matters. Every Decision Counts.
              </h1>
              <p className="mt-5 max-w-lg text-base leading-relaxed text-slate-400">
                GoldenHour AI does not simply dispatch the nearest ambulance to the nearest hospital.
                It evaluates every feasible clinical pairing to minimise each patient&apos;s{' '}
                <span className="text-slate-200">Time to Definitive Care</span>.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={onSignIn}
                  disabled={authBusy}
                  className="inline-flex items-center gap-2 whitespace-nowrap rounded-md bg-[#DC2626] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#B91C1C] disabled:opacity-60 cursor-pointer"
                >
                  <span>{authBusy ? 'Connecting account…' : 'Enter Command Centre'}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <a
                  href="#innovation"
                  className="inline-flex items-center gap-2 whitespace-nowrap rounded-md border border-slate-700 px-5 py-3 text-sm font-medium text-slate-200 transition-colors hover:border-slate-500 hover:text-white"
                >
                  How TTDC works
                </a>
              </div>

              {authError && (
                <p className="mt-4 text-sm text-red-400" role="alert">
                  {authError}
                </p>
              )}

              <p className="mt-6 text-xs text-slate-500">
                Sign in with Google to access Emergency Control Room, Ambulance Operator, and Hospital
                Administrator workspaces backed by live PostgreSQL records.
              </p>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[320px] overflow-hidden rounded-xl border border-slate-800 bg-[#111926]">
                {!heroImgFailed ? (
                  <img
                    src="/src/assets/images/hero_command_centre_1797741547403.jpg"
                    alt="Modern emergency response command centre overlooking urban road corridors at dusk"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full min-h-[320px] flex-col items-center justify-center bg-gradient-to-br from-[#0F172A] to-[#1E293B] p-8 text-center">
                    <ShieldAlert className="mb-3 h-10 w-10 text-[#DC2626]" />
                    <p className="text-sm font-medium text-slate-200">
                      GoldenHour AI Emergency Operations
                    </p>
                  </div>
                )}
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B111B]/80 via-[#0B111B]/15 to-transparent" />
                <div className="absolute bottom-4 left-5 right-5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-200">
                  <span>Multi-Agency Dispatch &amp; Trauma Readiness</span>
                  <span className="font-[family-name:var(--font-mono)] tabular-nums text-[#14B8A6]">
                    13.0827° N · 80.2707° E
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* 4-column equation proof strip below hero split */}
          <div className="mt-12 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-800 bg-slate-800 md:grid-cols-4">
            <div className="bg-[#111926] p-6">
              <p className="font-[family-name:var(--font-mono)] text-xs text-slate-400">Tdispatch</p>
              <p className="mt-2 text-lg font-semibold text-white">Mobilisation</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                Unit turnout time and readiness window before departure.
              </p>
            </div>
            <div className="bg-[#111926] p-6">
              <p className="font-[family-name:var(--font-mono)] text-xs text-slate-400">Tscene</p>
              <p className="mt-2 text-lg font-semibold text-white">Arrival &amp; Stabilise</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                Corridor travel to scene plus severity-weighted triage care.
              </p>
            </div>
            <div className="bg-[#111926] p-6">
              <p className="font-[family-name:var(--font-mono)] text-xs text-slate-400">Ttransport</p>
              <p className="mt-2 text-lg font-semibold text-white">Hospital Transit</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                Estimated transit from crash coordinates to selected facility.
              </p>
            </div>
            <div className="bg-[#111926] p-6">
              <p className="font-[family-name:var(--font-mono)] text-xs text-slate-400">Treadiness</p>
              <p className="mt-2 text-lg font-semibold text-white">Hospital Prep Delay</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                Live bay, blood bank, imaging, and trauma team wait time.
              </p>
            </div>
          </div>
        </section>

        {/* Core Innovation */}
        <section id="innovation" className="border-t border-slate-800/80 py-20">
          <div className="mx-auto max-w-7xl px-6">
            <div className="max-w-2xl">
              <p className="text-sm font-medium text-[#D97706]">Core Innovation</p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight text-white">
                Minimising Time to Definitive Care, not straight-line distance
              </h2>
              <p className="mt-4 text-base leading-relaxed text-slate-400">
                When a nearby hospital has no blood bank, congested trauma bays, or an unready
                surgical team, naive nearest-hospital dispatch costs critical minutes. GoldenHour AI
                evaluates every feasible ambulance-hospital pair and explains every rejection.
              </p>
            </div>

            <div className="mt-10 rounded-xl border border-slate-800 bg-[#111926] p-6 sm:p-8">
              <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-slate-800 pb-6">
                <p className="font-[family-name:var(--font-mono)] text-lg text-white sm:text-2xl tabular-nums">
                  TTDC = T<span className="text-sm text-slate-400">dispatch</span> + T
                  <span className="text-sm text-slate-400">scene</span> + T
                  <span className="text-sm text-slate-400">transport</span> + T
                  <span className="text-sm text-slate-400">readiness</span>
                </p>
                <span className="text-xs font-medium text-[#14B8A6]">
                  Constraint-validated · MILP-ready solver architecture
                </span>
              </div>

              <div className="mt-6 grid gap-6 md:grid-cols-3">
                <div>
                  <h3 className="text-sm font-semibold text-white">Hard Clinical Constraints</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-400">
                    Critical trauma enforces ALS capability, open trauma beds, active blood bank,
                    imaging access, and trauma team readiness before ranking by time.
                  </p>
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-white">Explainable Trade-offs</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-400">
                    Dispatchers see side-by-side comparisons against alternatives and naive
                    nearest-facility routing with exact minutes saved.
                  </p>
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-white">Dynamic Re-Optimisation</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-400">
                    When a hospital updates bed availability or preparation delay, active incidents
                    are automatically re-checked for faster feasible options.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Modules Showcase with generated imagery */}
        <section id="modules" className="border-t border-slate-800/80 py-20">
          <div className="mx-auto max-w-7xl px-6">
            <div className="grid gap-10 lg:grid-cols-2 lg:items-stretch">
              <div className="flex flex-col overflow-hidden rounded-xl border border-slate-800 bg-[#111926]">
                <div className="aspect-[4/3] w-full overflow-hidden bg-slate-900">
                  {!unitImgFailed ? (
                    <img
                      src="/src/assets/images/detect_dispatch_unit_1797741546993.jpg"
                      alt="Emergency ambulance navigating an urban highway corridor at twilight"
                      referrerPolicy="no-referrer"
                      onError={() => setUnitImgFailed(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center bg-slate-900">
                      <Siren className="h-10 w-10 text-[#DC2626]" />
                    </div>
                  )}
                </div>
                <div className="flex flex-1 flex-col p-6">
                  <p className="text-xs font-medium text-slate-400">01. Detect &amp; 02. Assess</p>
                  <h3 className="mt-2 text-xl font-semibold text-white">
                    Multi-source intake and transparent trauma scoring
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-slate-400">
                    Log manual reports with live GPS capture or map pin placement, and evaluate
                    clearly labelled simulated CCTV and vehicle impact sensor triggers with
                    duplicate suppression and rule-based clinical severity scoring.
                  </p>
                </div>
              </div>

              <div className="flex flex-col overflow-hidden rounded-xl border border-slate-800 bg-[#111926]">
                <div className="aspect-[4/3] w-full overflow-hidden bg-slate-900">
                  {!bayImgFailed ? (
                    <img
                      src="/src/assets/images/hospital_trauma_bay_1797741549687.jpg"
                      alt="Spotless hospital trauma resuscitation bay ready for emergency arrival"
                      referrerPolicy="no-referrer"
                      onError={() => setBayImgFailed(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center bg-slate-900">
                      <Clock className="h-10 w-10 text-[#14B8A6]" />
                    </div>
                  )}
                </div>
                <div className="flex flex-1 flex-col p-6">
                  <p className="text-xs font-medium text-slate-400">03. Decide &amp; 04. Prepare</p>
                  <h3 className="mt-2 text-xl font-semibold text-white">
                    Automated hospital pre-alerts before the ambulance arrives
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-slate-400">
                    Confirming an optimal assignment automatically transmits victim count, severity,
                    blood bank, and imaging requirements directly to the receiving trauma team so
                    preparation runs in parallel with transit.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Roles & Chennai Pilot */}
        <section id="roles" className="border-t border-slate-800/80 py-20">
          <div className="mx-auto max-w-7xl px-6">
            <div className="grid gap-12 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <p className="text-sm font-medium text-[#14B8A6]">Role-Based Workspaces</p>
                <h2 className="mt-2 text-3xl font-semibold tracking-tight text-white">
                  Built for coordinated multi-agency response
                </h2>
                <p className="mt-4 text-sm leading-relaxed text-slate-400">
                  Every signed-in evaluator can switch between all three operational roles inside
                  the command platform to verify permissions, live lifecycle handoffs, and
                  real-time re-optimisation alerts.
                </p>
              </div>
              <div className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-[#111926] lg:col-span-7">
                {[
                  {
                    role: 'Emergency Control Room',
                    desc: 'Intake incidents, run severity assessment, execute TTDC optimisation, monitor the Chennai GIS map, inspect city coverage gaps, and launch the 8-step Demo Mode.',
                  },
                  {
                    role: 'Ambulance Operator',
                    desc: 'Track unit readiness, view dispatched routes, advance pickup and arrival stages, and update availability back into the live pool.',
                  },
                  {
                    role: 'Hospital Administrator',
                    desc: 'Receive structured pre-alerts, confirm trauma team readiness, edit trauma/ICU beds, blood bank, imaging, and preparation delay feeding the TTDC solver.',
                  },
                ].map((item) => (
                  <div key={item.role} className="flex items-start gap-4 p-6">
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#14B8A6]" />
                    <div>
                      <h3 className="text-base font-semibold text-white">{item.role}</h3>
                      <p className="mt-1 text-sm leading-relaxed text-slate-400">{item.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div
              id="corridors"
              className="mt-16 flex flex-col items-start justify-between gap-6 rounded-xl border border-slate-800 bg-[#111926] p-8 md:flex-row md:items-center"
            >
              <div>
                <p className="flex items-center gap-2 text-xs font-medium text-slate-400">
                  <MapPin className="h-3.5 w-3.5 text-[#DC2626]" />
                  <span>Chennai Metropolitan Demonstration Dataset (Simulated)</span>
                </p>
                <h3 className="mt-2 text-xl font-semibold text-white">
                  6 hospitals · 9 ambulances · 12 corridor incidents pre-loaded in PostgreSQL
                </h3>
              </div>
              <button
                type="button"
                onClick={onSignIn}
                disabled={authBusy}
                className="shrink-0 whitespace-nowrap rounded-md bg-[#DC2626] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#B91C1C] disabled:opacity-60 cursor-pointer"
              >
                Launch Workspace
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-800/80 py-8">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 text-xs text-slate-500">
          <span>GoldenHour AI · Emergency Response &amp; Trauma Care Optimisation</span>
          <span>Decision support system — simulated feeds clearly distinguished from live inputs.</span>
        </div>
      </footer>
    </div>
  );
}
