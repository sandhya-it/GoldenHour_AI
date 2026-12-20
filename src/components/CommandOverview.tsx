import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, ArrowRight } from 'lucide-react';
import type { AccidentWithAssignment, ExtendedDashboardSummary } from '../lib/api.ts';

interface CommandOverviewProps {
  summary: ExtendedDashboardSummary;
  accidents: AccidentWithAssignment[];
  onOpenIncident: (id: number) => void;
  onJumpToDecide: (id: number) => void;
  onNavigateTab: (tab: string) => void;
}

const SEVERITY_COLORS: Record<string, string> = {
  critical: '#DC2626',
  high: '#D97706',
  moderate: '#38BDF8',
  low: '#14B8A6',
};

const AMB_COLORS: Record<string, string> = {
  available: '#14B8A6',
  responding: '#D97706',
  maintenance: '#475569',
};

export function CommandOverview({
  summary,
  accidents,
  onOpenIncident,
  onJumpToDecide,
  onNavigateTab,
}: CommandOverviewProps) {
  const kpis = [
    { label: 'Total Accidents', value: String(summary.totalAccidents), note: 'Logged records' },
    { label: 'Active Emergencies', value: String(summary.activeEmergencies), note: 'In progress', accent: summary.activeEmergencies > 0 ? 'text-[#DC2626]' : 'text-white' },
    { label: 'Available Ambulances', value: `${summary.availableAmbulances}/${summary.totalAmbulances}`, note: `${summary.respondingAmbulances} responding`, accent: 'text-[#14B8A6]' },
    { label: 'Available Hospitals', value: `${summary.availableHospitals}/${summary.totalHospitals}`, note: 'Open trauma bays', accent: 'text-[#14B8A6]' },
    { label: 'Critical Patients', value: String(summary.criticalPatients), note: 'Active critical load', accent: summary.criticalPatients > 0 ? 'text-[#D97706]' : 'text-white' },
    { label: 'Average TTDC', value: `${summary.avgTtdcMin} min`, note: 'Calculated from DB' },
    { label: 'Golden Hour Rate', value: `${summary.goldenHourSuccessRate}%`, note: '≤ 60 min target', accent: summary.goldenHourSuccessRate >= 80 ? 'text-[#14B8A6]' : 'text-[#D97706]' },
    { label: 'Completed Cases', value: String(summary.completedIncidents), note: 'Care initiated' },
  ];

  return (
    <div className="space-y-6">
      {/* Dynamic Re-optimisation Banner */}
      {summary.reoptimizationAlerts.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#D97706]/50 bg-[#D97706]/10 px-5 py-3.5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
            <div className="text-sm">
              <span className="font-semibold text-amber-200">
                Faster feasible response identified for {summary.reoptimizationAlerts[0].incidentCode}
              </span>
              <span className="text-slate-300">
                {' '}
                — switch to {summary.reoptimizationAlerts[0].suggestedAmbulanceCode} →{' '}
                {summary.reoptimizationAlerts[0].suggestedHospitalName} to save{' '}
                <strong className="tabular-nums text-amber-200">
                  {summary.reoptimizationAlerts[0].savedMinutes} min
                </strong>{' '}
                TTDC.
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onJumpToDecide(summary.reoptimizationAlerts[0].accidentId)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-[#D97706] px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-amber-500 cursor-pointer"
          >
            Review Re-optimisation
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 8 Live KPI Grid */}
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-800 bg-slate-800 lg:grid-cols-4">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="bg-[#111926] p-5">
            <p className="text-xs text-slate-400">{kpi.label}</p>
            <p
              className={`mt-2 font-[family-name:var(--font-mono)] text-2xl font-semibold tabular-nums ${
                kpi.accent ?? 'text-white'
              }`}
            >
              {kpi.value}
            </p>
            <p className="mt-1 text-xs text-slate-500">{kpi.note}</p>
          </div>
        ))}
      </div>

      {/* Charts Row */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-800 bg-[#111926] p-5 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between gap-4">
            <h3 className="text-sm font-semibold text-white">Accident Severity Distribution</h3>
            <span className="text-xs text-slate-400">Live calculated metrics</span>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={summary.severityDistribution} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <XAxis
                  dataKey="severity"
                  stroke="#64748B"
                  fontSize={12}
                  tickFormatter={(v) => String(v).charAt(0).toUpperCase() + String(v).slice(1)}
                />
                <YAxis stroke="#64748B" fontSize={12} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    color: '#F1F5F9',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={54}>
                  {summary.severityDistribution.map((entry) => (
                    <Cell key={entry.severity} fill={SEVERITY_COLORS[entry.severity] ?? '#64748B'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#111926] p-5 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between gap-4">
            <h3 className="text-sm font-semibold text-white">Ambulance Fleet Availability</h3>
            <button
              type="button"
              onClick={() => onNavigateTab('fleet')}
              className="text-xs font-medium text-[#14B8A6] hover:text-teal-300 cursor-pointer"
            >
              Manage Fleet
            </button>
          </div>
          <div className="flex h-56 items-center gap-4">
            <div className="h-full w-1/2">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={summary.ambulanceBreakdown}
                    dataKey="count"
                    nameKey="status"
                    innerRadius={48}
                    outerRadius={76}
                    paddingAngle={3}
                  >
                    {summary.ambulanceBreakdown.map((entry) => (
                      <Cell key={entry.status} fill={AMB_COLORS[entry.status] ?? '#64748B'} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0F172A',
                      borderColor: '#334155',
                      borderRadius: '8px',
                      color: '#F1F5F9',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="flex-1 space-y-3">
              {summary.ambulanceBreakdown.map((item) => (
                <div key={item.status} className="flex items-center justify-between text-xs">
                  <span className="capitalize text-slate-300">{item.status}</span>
                  <span className="font-[family-name:var(--font-mono)] font-semibold tabular-nums text-white">
                    {item.count} units
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Hospital Readiness + Live Activity Feed */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-800 bg-[#111926] lg:col-span-7">
          <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
            <h3 className="text-sm font-semibold text-white">Hospital Readiness Indicators</h3>
            <button
              type="button"
              onClick={() => onNavigateTab('prepare')}
              className="text-xs font-medium text-[#14B8A6] hover:text-teal-300 cursor-pointer"
            >
              Open Pre-Alerts
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="px-5 py-3 font-medium">Hospital</th>
                  <th className="px-3 py-3 text-right font-medium">Trauma</th>
                  <th className="px-3 py-3 text-right font-medium">ICU</th>
                  <th className="px-3 py-3 text-right font-medium">Prep Delay</th>
                  <th className="px-5 py-3 text-right font-medium">Capabilities</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {summary.hospitalReadiness.map((h) => (
                  <tr key={h.id} className="hover:bg-slate-800/35">
                    <td className="px-5 py-3">
                      <p className="font-medium text-slate-100">{h.name}</p>
                      <p className="text-[11px] text-slate-500">
                        {h.zone} · {h.capabilityLevel}
                      </p>
                    </td>
                    <td className="px-3 py-3 text-right font-[family-name:var(--font-mono)] tabular-nums text-slate-200">
                      {h.traumaBedsAvailable}/{h.traumaBedsTotal}
                    </td>
                    <td className="px-3 py-3 text-right font-[family-name:var(--font-mono)] tabular-nums text-slate-200">
                      {h.icuBedsAvailable}/{h.icuBedsTotal}
                    </td>
                    <td
                      className={`px-3 py-3 text-right font-[family-name:var(--font-mono)] tabular-nums ${
                        h.prepDelayMinutes <= 6
                          ? 'text-[#14B8A6]'
                          : h.prepDelayMinutes <= 10
                            ? 'text-[#D97706]'
                            : 'text-[#DC2626]'
                      }`}
                    >
                      {h.prepDelayMinutes}m
                    </td>
                    <td className="px-5 py-3 text-right text-[11px] text-slate-400">
                      {h.bloodBankAvailable ? 'Blood OK' : 'No Blood'} ·{' '}
                      {h.traumaTeamReady ? 'Team Ready' : 'Standby'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#111926] lg:col-span-5">
          <div className="border-b border-slate-800 px-5 py-4">
            <h3 className="text-sm font-semibold text-white">Emergency Activity Feed</h3>
          </div>
          <div className="max-h-[340px] divide-y divide-slate-800/70 overflow-y-auto">
            {summary.recentEvents.length === 0 ? (
              <p className="p-5 text-xs text-slate-500">No emergency events recorded yet.</p>
            ) : (
              summary.recentEvents.map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => onOpenIncident(ev.accidentId)}
                  className="block w-full px-5 py-3 text-left transition-colors hover:bg-slate-800/40 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-[family-name:var(--font-mono)] font-medium text-[#14B8A6]">
                      {ev.incidentCode} · {ev.stage.replace(/_/g, ' ')}
                    </span>
                    <span className="tabular-nums text-slate-500">
                      {new Date(ev.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">{ev.message}</p>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Recent Emergency History */}
      <div className="rounded-xl border border-slate-800 bg-[#111926]">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <h3 className="text-sm font-semibold text-white">Recent Emergency Response History</h3>
          <span className="text-xs text-slate-500">Select any row for full lifecycle timeline</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-slate-400">
              <tr>
                <th className="px-5 py-3 font-medium">Incident</th>
                <th className="px-3 py-3 font-medium">Location &amp; Source</th>
                <th className="px-3 py-3 font-medium">Severity</th>
                <th className="px-3 py-3 font-medium">Stage</th>
                <th className="px-3 py-3 text-right font-medium">TTDC</th>
                <th className="px-5 py-3 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {accidents.slice(0, 8).map((acc) => (
                <tr key={acc.id} className="hover:bg-slate-800/35">
                  <td className="px-5 py-3 font-[family-name:var(--font-mono)] font-medium text-slate-100">
                    {acc.incidentCode}
                  </td>
                  <td className="px-3 py-3">
                    <p className="text-slate-200">{acc.locationLabel}</p>
                    <p className="text-[11px] text-slate-500">
                      {acc.zone} · {acc.source.replace(/_/g, ' ')}
                      {acc.isSimulated ? ' (simulated)' : ''}
                    </p>
                  </td>
                  <td className="px-3 py-3">
                    <span
                      className="font-medium capitalize"
                      style={{ color: SEVERITY_COLORS[acc.severityLevel] ?? '#CBD5E1' }}
                    >
                      {acc.severityLevel} ({acc.severityScore})
                    </span>
                  </td>
                  <td className="px-3 py-3 capitalize text-slate-300">
                    {acc.status.replace(/_/g, ' ')}
                  </td>
                  <td className="px-3 py-3 text-right font-[family-name:var(--font-mono)] tabular-nums text-slate-200">
                    {acc.actualTtdcMin !== null
                      ? `${acc.actualTtdcMin}m actual`
                      : acc.estimatedTtdcMin !== null
                        ? `${acc.estimatedTtdcMin}m est.`
                        : '—'}
                  </td>
                  <td className="px-5 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => onOpenIncident(acc.id)}
                      className="whitespace-nowrap text-xs font-medium text-[#14B8A6] hover:text-teal-300 cursor-pointer"
                    >
                      Inspect
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
