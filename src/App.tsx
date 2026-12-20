import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Activity,
  BarChart3,
  Building2,
  ClipboardCheck,
  Compass,
  LayoutDashboard,
  LogOut,
  Map as MapIcon,
  Menu,
  PlayCircle,
  Radio,
  Truck,
  X,
} from 'lucide-react';
import { auth, getSessionToken, logOut } from './lib/firebase.ts';
import {
  api,
  type AccidentWithAssignment,
  type ExtendedDashboardSummary,
  type HospitalWithResources,
} from './lib/api.ts';
import type {
  AmbulanceRecord,
  PreAlertRecord,
  UserProfile,
  UserRole,
} from './shared/types.ts';
import { LandingPage } from './components/LandingPage.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { CommandOverview } from './components/CommandOverview.tsx';
import { DetectModule } from './components/DetectModule.tsx';
import { AssessModule } from './components/AssessModule.tsx';
import { DecideModule } from './components/DecideModule.tsx';
import { PrepareModule } from './components/PrepareModule.tsx';
import { FleetModule } from './components/FleetModule.tsx';
import { EmergencyMap } from './components/EmergencyMap.tsx';
import { AnalyticsModule } from './components/AnalyticsModule.tsx';
import { DemoModeModule } from './components/DemoModeModule.tsx';
import { IncidentDetailDrawer } from './components/IncidentDetailDrawer.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';

type NavTab =
  | 'overview'
  | 'detect'
  | 'assess'
  | 'decide'
  | 'prepare'
  | 'map'
  | 'fleet'
  | 'analytics'
  | 'demo';

const NAV_ITEMS: { id: NavTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Command Centre', icon: LayoutDashboard },
  { id: 'detect', label: '01. Detect', icon: Radio },
  { id: 'assess', label: '02. Assess', icon: ClipboardCheck },
  { id: 'decide', label: '03. Decide (TTDC)', icon: Compass },
  { id: 'prepare', label: '04. Prepare', icon: Building2 },
  { id: 'map', label: 'City GIS Map', icon: MapIcon },
  { id: 'fleet', label: 'Ambulance Fleet', icon: Truck },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'demo', label: 'Demo Mode', icon: PlayCircle },
];

function Workspace() {
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [sessionUser, setSessionUser] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [summary, setSummary] = useState<ExtendedDashboardSummary | null>(null);
  const [accidents, setAccidents] = useState<AccidentWithAssignment[]>([]);
  const [ambulances, setAmbulances] = useState<AmbulanceRecord[]>([]);
  const [hospitals, setHospitals] = useState<HospitalWithResources[]>([]);
  const [prealerts, setPrealerts] = useState<PreAlertRecord[]>([]);
  const [dataError, setDataError] = useState<string | null>(null);
  const [loadingData, setLoadingData] = useState(false);

  const [selectedAccidentId, setSelectedAccidentId] = useState<number | null>(null);
  const [drawerAccidentId, setDrawerAccidentId] = useState<number | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFbUser(user);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const isSignedIn = Boolean(sessionUser || fbUser);

  const refreshAll = useCallback(async () => {
    if (!getSessionToken() && !auth.currentUser) return;
    setDataError(null);
    try {
      const [sumRes, accRes, ambRes, hospRes, paRes] = await Promise.all([
        api.getDashboardSummary(),
        api.getAccidents(),
        api.getAmbulances(),
        api.getHospitals(),
        api.getPrealerts(),
      ]);
      setSummary(sumRes);
      setAccidents(accRes.accidents);
      setAmbulances(ambRes.ambulances);
      setHospitals(hospRes.hospitals);
      setPrealerts(paRes.prealerts);
      setSelectedAccidentId((prev) => prev ?? accRes.accidents[0]?.id ?? null);
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Unable to sync operational data');
    }
  }, []);

  useEffect(() => {
    if (!isSignedIn) {
      setProfile(null);
      setSummary(null);
      return;
    }
    let cancelled = false;
    setLoadingData(true);
    api
      .getMe()
      .then(async (res) => {
        if (cancelled) return;
        setProfile(res.user);
        await refreshAll();
      })
      .catch((err) => {
        if (cancelled) return;
        setDataError(err instanceof Error ? err.message : 'Failed to initialise workspace');
      })
      .finally(() => {
        if (!cancelled) setLoadingData(false);
      });

    // Reliable polling fallback (serverless-compatible, no persistent WebSocket needed)
    const timer = window.setInterval(() => {
      void refreshAll();
    }, 20_000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [isSignedIn, refreshAll]);

  const handleSignOut = async () => {
    setSessionUser(null);
    setProfile(null);
    setSummary(null);
    await logOut();
  };

  const handleRoleChange = async (role: UserRole) => {
    try {
      const res = await api.updateRole(role);
      setProfile(res.user);
      if (role === 'hospital') setActiveTab('prepare');
      else if (role === 'ambulance') setActiveTab('fleet');
      else setActiveTab('overview');
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Role switch failed');
    }
  };

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B111B] text-sm text-slate-400">
        Initialising GoldenHour AI…
      </div>
    );
  }

  if (!isSignedIn) {
    return (
      <>
        <LandingPage onOpenAuth={() => setAuthModalOpen(true)} />
        <AuthModal
          open={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          onAuthenticated={(user) => {
            setSessionUser(user);
            setProfile(user);
          }}
        />
      </>
    );
  }

  const currentTitle = NAV_ITEMS.find((n) => n.id === activeTab)?.label ?? 'Command Centre';

  return (
    <div className="flex min-h-screen bg-[#0B111B] text-[#E8EDF4]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-800 bg-[#0E1522] lg:flex">
        <div className="flex h-16 items-center border-b border-slate-800 px-6">
          <span className="font-[family-name:var(--font-display)] text-lg font-semibold tracking-tight text-white whitespace-nowrap">
            GoldenHour AI
          </span>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex w-full items-center gap-3 whitespace-nowrap rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#14B8A6]' : 'text-slate-500'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="space-y-3 border-t border-slate-800 p-4 text-xs">
          <div>
            <label className="mb-1 block text-slate-500">Operational Role</label>
            <select
              value={profile?.role ?? 'control_room'}
              onChange={(e) => void handleRoleChange(e.target.value as UserRole)}
              className="w-full rounded-md border border-slate-700 bg-[#0B111B] px-2.5 py-1.5 text-xs text-white focus:border-[#14B8A6] focus:outline-none"
            >
              <option value="control_room">Emergency Control Room</option>
              <option value="ambulance">Ambulance Operator</option>
              <option value="hospital">Hospital Administrator</option>
            </select>
          </div>
          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="min-w-0">
              <p className="truncate font-medium text-slate-200">
                {profile?.displayName ?? sessionUser?.displayName ?? fbUser?.displayName ?? 'Operator'}
              </p>
              <p className="truncate text-[11px] text-slate-500">
                {profile?.email ?? sessionUser?.email ?? fbUser?.email}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              aria-label="Sign out"
              className="shrink-0 rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64 border-r border-slate-800 bg-[#0E1522] p-4 flex flex-col">
            <div className="mb-4 flex items-center justify-between">
              <span className="font-[family-name:var(--font-display)] text-base font-semibold text-white">
                GoldenHour AI
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm ${
                      activeTab === item.id ? 'bg-slate-800 text-white' : 'text-slate-400'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="mt-4 flex items-center gap-2 rounded-md border border-slate-700 px-3 py-2 text-xs text-slate-200"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
          <div className="flex-1 bg-black/60" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-800 bg-[#0B111B] px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="rounded-md p-1.5 text-slate-400 hover:text-white lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="truncate text-base font-semibold text-white">{currentTitle}</h1>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setActiveTab('detect')}
              className="whitespace-nowrap shrink-0 rounded-md bg-[#DC2626] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#B91C1C] cursor-pointer"
            >
              Report Incident
            </button>
            <button
              type="button"
              onClick={() => void refreshAll()}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-500 cursor-pointer"
            >
              <Activity className="h-3.5 w-3.5 text-[#14B8A6]" />
              Refresh
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          {dataError && (
            <div className="mb-4 rounded-md border border-[#DC2626]/40 bg-[#DC2626]/10 px-4 py-3 text-xs text-red-200">
              {dataError}
            </div>
          )}

          {loadingData && !summary ? (
            <div className="rounded-xl border border-slate-800 bg-[#111926] p-12 text-center text-sm text-slate-400">
              Loading emergency database records…
            </div>
          ) : (
            <>
              {activeTab === 'overview' && summary && (
                <CommandOverview
                  summary={summary}
                  accidents={accidents}
                  onOpenIncident={(id) => setDrawerAccidentId(id)}
                  onJumpToDecide={(id) => {
                    setSelectedAccidentId(id);
                    setActiveTab('decide');
                  }}
                  onNavigateTab={(tab) => setActiveTab(tab as NavTab)}
                />
              )}

              {activeTab === 'detect' && (
                <DetectModule
                  accidents={accidents}
                  ambulances={ambulances}
                  hospitals={hospitals}
                  onCreated={async (id) => {
                    setSelectedAccidentId(id);
                    await refreshAll();
                  }}
                  onSelectIncident={(id) => setDrawerAccidentId(id)}
                />
              )}

              {activeTab === 'assess' && (
                <AssessModule
                  accidents={accidents}
                  selectedAccidentId={selectedAccidentId}
                  onSelectAccident={(id) => setSelectedAccidentId(id)}
                  onAssessed={refreshAll}
                  onProceedToDecide={(id) => {
                    setSelectedAccidentId(id);
                    setActiveTab('decide');
                  }}
                />
              )}

              {activeTab === 'decide' && (
                <DecideModule
                  accidents={accidents}
                  ambulances={ambulances}
                  hospitals={hospitals}
                  selectedAccidentId={selectedAccidentId}
                  onSelectAccident={(id) => setSelectedAccidentId(id)}
                  onCommitted={refreshAll}
                />
              )}

              {activeTab === 'prepare' && (
                <PrepareModule
                  hospitals={hospitals}
                  prealerts={prealerts}
                  onRefresh={refreshAll}
                  onOpenIncident={(id) => setDrawerAccidentId(id)}
                  onJumpToDecide={(id) => {
                    setSelectedAccidentId(id);
                    setActiveTab('decide');
                  }}
                />
              )}

              {activeTab === 'map' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#111926] px-4 py-3 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="text-slate-400">Focus Incident Route:</span>
                      <select
                        value={selectedAccidentId ?? ''}
                        onChange={(e) => setSelectedAccidentId(Number(e.target.value) || null)}
                        className="rounded border border-slate-700 bg-[#0B111B] px-2.5 py-1 text-white"
                      >
                        <option value="">All markers</option>
                        {accidents.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.incidentCode} — {a.locationLabel}
                          </option>
                        ))}
                      </select>
                    </div>
                    <span className="text-slate-400">
                      Chennai coordinates · OpenStreetMap GIS
                    </span>
                  </div>
                  <EmergencyMap
                    accidents={accidents}
                    ambulances={ambulances}
                    hospitals={hospitals}
                    selectedAccidentId={selectedAccidentId}
                    onSelectAccident={(id) => {
                      setSelectedAccidentId(id);
                      setDrawerAccidentId(id);
                    }}
                    heightClass="h-[600px]"
                  />
                </div>
              )}

              {activeTab === 'fleet' && (
                <FleetModule
                  ambulances={ambulances}
                  accidents={accidents}
                  role={profile?.role ?? 'control_room'}
                  onRefresh={refreshAll}
                  onOpenIncident={(id) => setDrawerAccidentId(id)}
                />
              )}

              {activeTab === 'analytics' && (
                <AnalyticsModule
                  accidents={accidents}
                  ambulances={ambulances}
                  hospitals={hospitals}
                  onSelectAccident={(id) => setDrawerAccidentId(id)}
                />
              )}

              {activeTab === 'demo' && (
                <DemoModeModule
                  accidents={accidents}
                  ambulances={ambulances}
                  hospitals={hospitals}
                  role={profile?.role ?? 'control_room'}
                  onRefresh={refreshAll}
                  onOpenIncident={(id) => setDrawerAccidentId(id)}
                />
              )}
            </>
          )}
        </main>
      </div>

      <IncidentDetailDrawer
        accidentId={drawerAccidentId}
        role={profile?.role ?? 'control_room'}
        onClose={() => setDrawerAccidentId(null)}
        onUpdated={refreshAll}
        onOpenDecide={(id) => {
          setSelectedAccidentId(id);
          setActiveTab('decide');
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <Workspace />
    </ErrorBoundary>
  );
}
