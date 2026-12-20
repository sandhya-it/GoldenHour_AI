import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, type AccidentWithAssignment } from '../lib/api.ts';
import type { AmbulanceRecord, HospitalRecord, ZoneAnalyticsRecord } from '../shared/types.ts';
import { EmergencyMap } from './EmergencyMap.tsx';

interface AnalyticsModuleProps {
  accidents: AccidentWithAssignment[];
  ambulances: AmbulanceRecord[];
  hospitals: HospitalRecord[];
  onSelectAccident: (id: number) => void;
}

export function AnalyticsModule({
  accidents,
  ambulances,
  hospitals,
  onSelectAccident,
}: AnalyticsModuleProps) {
  const [zones, setZones] = useState<ZoneAnalyticsRecord[]>([]);
  const [trend, setTrend] = useState<
    { incidentCode: string; zone: string; ttdcMin: number; targetMin: number; severity: string; isActual: boolean }[]
  >([]);
  const [counts, setCounts] = useState({ simulated: 0, live: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getAnalyticsZones()
      .then((res) => {
        if (!active) return;
        setZones(res.zones);
        setTrend(res.responseTrend);
        setCounts({ simulated: res.totalSimulated, live: res.totalLive });
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load analytics');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accidents.length]);

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-800 bg-[#111926] p-8 text-center text-sm text-slate-400">
        Calculating Chennai zone intelligence from database records…
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-[#DC2626]/40 bg-[#DC2626]/10 p-6 text-sm text-red-200">
        {error}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-[#111926] px-5 py-3.5 text-xs">
        <span className="text-slate-300">
          City-Level Strategic Planning · Computed from <strong className="text-white">{counts.simulated}</strong> simulated Chennai records and{' '}
          <strong className="text-white">{counts.live}</strong> manual/GPS entries.
        </span>
        <span className="text-[#D97706]">Golden Hour threshold: 60 min</span>
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-800 bg-[#111926] p-5 lg:col-span-6">
          <h3 className="mb-4 text-sm font-semibold text-white">
            TTDC Trend vs. 60-Min Golden Hour Benchmark
          </h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trend} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="incidentCode" stroke="#64748B" fontSize={11} />
                <YAxis stroke="#64748B" fontSize={11} unit="m" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    color: '#F1F5F9',
                    fontSize: '12px',
                  }}
                />
                <ReferenceLine y={60} stroke="#DC2626" strokeDasharray="4 4" label={{ value: '60m', fill: '#DC2626', fontSize: 11 }} />
                <Line
                  type="monotone"
                  dataKey="ttdcMin"
                  name="TTDC (min)"
                  stroke="#14B8A6"
                  strokeWidth={2.5}
                  dot={{ r: 3.5, fill: '#14B8A6' }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#111926] p-5 lg:col-span-6">
          <h3 className="mb-4 text-sm font-semibold text-white">
            Ambulance &amp; Trauma Coverage Gap Score by Zone
          </h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={zones} layout="vertical" margin={{ top: 4, right: 20, left: 20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis type="number" domain={[0, 100]} stroke="#64748B" fontSize={11} />
                <YAxis type="category" dataKey="zone" stroke="#94A3B8" fontSize={11} width={110} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    color: '#F1F5F9',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="coverageGapScore" name="Gap Score" radius={[0, 6, 6, 0]} maxBarSize={24}>
                  {zones.map((z) => (
                    <Cell
                      key={z.zone}
                      fill={z.coverageGapScore >= 65 ? '#DC2626' : z.coverageGapScore >= 40 ? '#D97706' : '#14B8A6'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Accident-Prone Zone Heatmap */}
      <div>
        <h3 className="mb-3 text-sm font-semibold text-white">
          Accident-Prone Zone Density &amp; Coverage Map (Chennai Corridors)
        </h3>
        <EmergencyMap
          accidents={accidents}
          ambulances={ambulances}
          hospitals={hospitals}
          zones={zones}
          showHeatZones
          heightClass="h-[420px]"
          onSelectAccident={onSelectAccident}
        />
      </div>

      {/* Recommended Station & Trauma Unit Table */}
      <div className="rounded-xl border border-slate-800 bg-[#111926]">
        <div className="border-b border-slate-800 px-5 py-4">
          <h3 className="text-sm font-semibold text-white">
            Recommended Ambulance Stations &amp; Trauma Capacity Actions
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-slate-400">
              <tr>
                <th className="px-5 py-3 font-medium">Zone</th>
                <th className="px-3 py-3 text-right font-medium">Incidents</th>
                <th className="px-3 py-3 text-right font-medium">Avg TTDC</th>
                <th className="px-3 py-3 text-right font-medium">≤60m Rate</th>
                <th className="px-3 py-3 text-right font-medium">Nearest Hosp</th>
                <th className="px-3 py-3 text-right font-medium">Gap Score</th>
                <th className="px-5 py-3 font-medium">Strategic Recommendation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {zones.map((z) => (
                <tr key={z.zone} className="hover:bg-slate-800/35">
                  <td className="px-5 py-3 font-medium text-white">{z.zone}</td>
                  <td className="px-3 py-3 text-right font-[family-name:var(--font-mono)] tabular-nums text-slate-200">
                    {z.incidentCount} ({z.criticalCount} crit)
                  </td>
                  <td className="px-3 py-3 text-right font-[family-name:var(--font-mono)] tabular-nums text-slate-200">
                    {z.avgTtdcMin}m
                  </td>
                  <td className="px-3 py-3 text-right font-[family-name:var(--font-mono)] tabular-nums text-slate-200">
                    {z.goldenHourCompliancePct}%
                  </td>
                  <td className="px-3 py-3 text-right font-[family-name:var(--font-mono)] tabular-nums text-slate-400">
                    {z.nearestHospitalKm} km
                  </td>
                  <td
                    className={`px-3 py-3 text-right font-[family-name:var(--font-mono)] font-semibold tabular-nums ${
                      z.coverageGapScore >= 65
                        ? 'text-[#DC2626]'
                        : z.coverageGapScore >= 40
                          ? 'text-[#D97706]'
                          : 'text-[#14B8A6]'
                    }`}
                  >
                    {z.coverageGapScore}/100
                  </td>
                  <td className="px-5 py-3 text-slate-300">{z.recommendedAction}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
