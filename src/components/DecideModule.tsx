import { useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, XCircle } from 'lucide-react';
import { api, type AccidentWithAssignment, type TtdcApiResult } from '../lib/api.ts';
import type { AmbulanceRecord, HospitalRecord } from '../shared/types.ts';
import { EmergencyMap } from './EmergencyMap.tsx';

interface DecideModuleProps {
  accidents: AccidentWithAssignment[];
  ambulances: AmbulanceRecord[];
  hospitals: HospitalRecord[];
  selectedAccidentId: number | null;
  onSelectAccident: (id: number) => void;
  onCommitted: () => Promise<void>;
}

export function DecideModule({
  accidents,
  ambulances,
  hospitals,
  selectedAccidentId,
  onSelectAccident,
  onCommitted,
}: DecideModuleProps) {
  const active =
    accidents.find((a) => a.id === selectedAccidentId) ??
    accidents.find((a) => a.status !== 'definitive_care') ??
    accidents[0] ??
    null;

  const [trafficMultiplier, setTrafficMultiplier] = useState(1.0);
  const [result, setResult] = useState<TtdcApiResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runPreview = async (id: number, traffic = trafficMultiplier) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.optimizeAccident(id, { commit: false, trafficMultiplier: traffic });
      setResult(res.optimization);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to compute TTDC optimisation');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (active) {
      void runPreview(active.id, trafficMultiplier);
    }
  }, [active?.id]);

  const handleCommit = async () => {
    if (!active || !result?.optimal) return;
    setCommitting(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await api.optimizeAccident(active.id, { commit: true, trafficMultiplier });
      setResult(res.optimization);
      setFeedback(
        `Confirmed ${res.optimization.optimal?.ambulanceCode} → ${res.optimization.optimal?.hospitalName}. Hospital pre-alert transmitted automatically.`,
      );
      await onCommitted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to confirm assignment');
    } finally {
      setCommitting(false);
    }
  };

  if (!active) {
    return (
      <div className="rounded-xl border border-slate-800 bg-[#111926] p-8 text-center text-sm text-slate-400">
        No incidents available to optimise.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-[#111926] p-4">
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-xs text-slate-400">Incident</label>
          <select
            value={active.id}
            onChange={(e) => {
              setFeedback(null);
              onSelectAccident(Number(e.target.value));
            }}
            className="rounded-md border border-slate-700 bg-[#0B111B] px-3 py-1.5 text-sm text-white focus:border-[#14B8A6] focus:outline-none"
          >
            {accidents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.incidentCode} · {a.severityLevel.toUpperCase()} · {a.locationLabel}
              </option>
            ))}
          </select>

          <label className="ml-2 text-xs text-slate-400">Traffic Factor</label>
          <select
            value={trafficMultiplier}
            onChange={(e) => {
              const val = Number(e.target.value);
              setTrafficMultiplier(val);
              void runPreview(active.id, val);
            }}
            className="rounded-md border border-slate-700 bg-[#0B111B] px-2.5 py-1.5 font-[family-name:var(--font-mono)] text-xs text-white focus:border-[#14B8A6] focus:outline-none"
          >
            <option value={0.85}>0.85× Clear</option>
            <option value={1.0}>1.00× Normal</option>
            <option value={1.35}>1.35× Peak Hour</option>
            <option value={1.7}>1.70× Heavy Congestion</option>
          </select>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={loading}
            onClick={() => void runPreview(active.id, trafficMultiplier)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-slate-500 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Recalculate
          </button>
          <button
            type="button"
            disabled={committing || loading || !result?.optimal}
            onClick={handleCommit}
            className="whitespace-nowrap rounded-md bg-[#DC2626] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#B91C1C] disabled:opacity-60 cursor-pointer"
          >
            {committing ? 'Dispatching…' : 'Confirm Assignment & Send Pre-Alert'}
          </button>
        </div>
      </div>

      {feedback && (
        <div className="rounded-md border border-[#14B8A6]/40 bg-[#14B8A6]/10 px-4 py-3 text-xs text-teal-200">
          {feedback}
        </div>
      )}
      {error && (
        <div className="rounded-md border border-[#DC2626]/40 bg-[#DC2626]/10 px-4 py-3 text-xs text-red-200">
          {error}
        </div>
      )}

      {/* Optimal Selection Hero Panel */}
      {result?.optimal ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="flex flex-col justify-between rounded-xl border border-[#14B8A6]/40 bg-[#111926] p-6 lg:col-span-6">
            <div>
              <p className="text-xs font-medium text-[#14B8A6]">Optimal Feasible Combination</p>
              <h2 className="mt-2 text-2xl font-semibold text-white">
                {result.optimal.ambulanceCode} ({result.optimal.ambulanceCapability}) →{' '}
                {result.optimal.hospitalName}
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-300">{result.selectionReason}</p>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-slate-800 bg-slate-800 sm:grid-cols-5">
              {[
                { label: 'Tdispatch', value: `${result.optimal.tDispatchMin}m` },
                { label: 'Tscene', value: `${result.optimal.tSceneMin}m` },
                { label: 'Ttransport', value: `${result.optimal.tTransportMin}m` },
                { label: 'Treadiness', value: `${result.optimal.tReadinessMin}m` },
                { label: 'Total TTDC', value: `${result.optimal.totalTtdcMin}m`, highlight: true },
              ].map((m) => (
                <div key={m.label} className="bg-[#0B111B] p-3 text-center">
                  <p className="font-[family-name:var(--font-mono)] text-[10px] text-slate-400">
                    {m.label}
                  </p>
                  <p
                    className={`mt-1 font-[family-name:var(--font-mono)] text-base font-semibold tabular-nums ${
                      m.highlight ? 'text-[#14B8A6]' : 'text-white'
                    }`}
                  >
                    {m.value}
                  </p>
                </div>
              ))}
            </div>

            {result.nearestNaiveComparison && (
              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-4 text-xs text-slate-400">
                <span>
                  Naive nearest: {result.nearestNaiveComparison.nearestAmbulanceCode} →{' '}
                  {result.nearestNaiveComparison.nearestHospitalName} (
                  <strong className="tabular-nums text-slate-200">
                    {result.nearestNaiveComparison.naiveTtdcMin}m
                  </strong>
                  )
                </span>
                <span className="font-[family-name:var(--font-mono)] font-semibold text-[#14B8A6]">
                  {result.nearestNaiveComparison.savedMinutes > 0
                    ? `Saves ${result.nearestNaiveComparison.savedMinutes} min`
                    : 'Matches nearest'}
                </span>
              </div>
            )}
          </div>

          <div className="lg:col-span-6">
            <EmergencyMap
              accidents={accidents}
              ambulances={ambulances}
              hospitals={hospitals}
              selectedAccidentId={active.id}
              onSelectAccident={onSelectAccident}
              heightClass="h-[340px]"
            />
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-[#DC2626]/40 bg-[#DC2626]/10 p-6 text-sm text-red-200">
          No feasible ambulance-hospital combination satisfied all mandatory constraints. Check
          ambulance availability or hospital readiness in Prepare / Fleet tabs.
        </div>
      )}

      {/* Decision Comparison Table */}
      <div className="rounded-xl border border-slate-800 bg-[#111926]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-5 py-4">
          <h3 className="text-sm font-semibold text-white">
            Decision Explanation Matrix (Feasible Alternatives vs. Rejected Pairs)
          </h3>
          <span className="font-[family-name:var(--font-mono)] text-[11px] text-slate-400">
            {result?.solver}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-slate-400">
              <tr>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-3 py-3 font-medium">Ambulance</th>
                <th className="px-3 py-3 font-medium">Hospital</th>
                <th className="px-3 py-3 text-right font-medium">Disp.</th>
                <th className="px-3 py-3 text-right font-medium">Scene</th>
                <th className="px-3 py-3 text-right font-medium">Trans.</th>
                <th className="px-3 py-3 text-right font-medium">Ready</th>
                <th className="px-3 py-3 text-right font-medium">Total TTDC</th>
                <th className="px-5 py-3 font-medium">Notes / Rejection Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {result?.optimal && (
                <tr className="bg-[#14B8A6]/10">
                  <td className="px-5 py-3 font-medium text-[#14B8A6]">
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Selected
                    </span>
                  </td>
                  <td className="px-3 py-3 font-[family-name:var(--font-mono)] text-white">
                    {result.optimal.ambulanceCode} ({result.optimal.ambulanceCapability})
                  </td>
                  <td className="px-3 py-3 font-medium text-white">{result.optimal.hospitalName}</td>
                  <td className="px-3 py-3 text-right font-[family-name:var(--font-mono)] tabular-nums text-slate-200">{result.optimal.tDispatchMin}m</td>
                  <td className="px-3 py-3 text-right font-[family-name:var(--font-mono)] tabular-nums text-slate-200">{result.optimal.tSceneMin}m</td>
                  <td className="px-3 py-3 text-right font-[family-name:var(--font-mono)] tabular-nums text-slate-200">{result.optimal.tTransportMin}m</td>
                  <td className="px-3 py-3 text-right font-[family-name:var(--font-mono)] tabular-nums text-slate-200">{result.optimal.tReadinessMin}m</td>
                  <td className="px-3 py-3 text-right font-[family-name:var(--font-mono)] font-semibold tabular-nums text-[#14B8A6]">{result.optimal.totalTtdcMin}m</td>
                  <td className="px-5 py-3 text-teal-200">Minimum feasible TTDC</td>
                </tr>
              )}
              {result?.alternatives.map((c) => (
                <tr key={`alt-${c.ambulanceId}-${c.hospitalId}`} className="hover:bg-slate-800/35">
                  <td className="px-5 py-3 text-slate-300">Alternative</td>
                  <td className="px-3 py-3 font-[family-name:var(--font-mono)] text-slate-200">
                    {c.ambulanceCode} ({c.ambulanceCapability})
                  </td>
                  <td className="px-3 py-3 text-slate-200">{c.hospitalName}</td>
                  <td className="px-3 py-3 text-right font-[family-name:var(--font-mono)] tabular-nums text-slate-400">{c.tDispatchMin}m</td>
                  <td className="px-3 py-3 text-right font-[family-name:var(--font-mono)] tabular-nums text-slate-400">{c.tSceneMin}m</td>
                  <td className="px-3 py-3 text-right font-[family-name:var(--font-mono)] tabular-nums text-slate-400">{c.tTransportMin}m</td>
                  <td className="px-3 py-3 text-right font-[family-name:var(--font-mono)] tabular-nums text-slate-400">{c.tReadinessMin}m</td>
                  <td className="px-3 py-3 text-right font-[family-name:var(--font-mono)] tabular-nums text-white">{c.totalTtdcMin}m</td>
                  <td className="px-5 py-3 text-slate-400">
                    +{Math.round((c.totalTtdcMin - (result.optimal?.totalTtdcMin ?? 0)) * 10) / 10}m slower
                  </td>
                </tr>
              ))}
              {result?.rejected.map((c) => (
                <tr key={`rej-${c.ambulanceId}-${c.hospitalId}`} className="opacity-75 hover:bg-slate-800/35">
                  <td className="px-5 py-3 text-[#DC2626]">
                    <span className="inline-flex items-center gap-1">
                      <XCircle className="h-3.5 w-3.5" /> Rejected
                    </span>
                  </td>
                  <td className="px-3 py-3 font-[family-name:var(--font-mono)] text-slate-400">
                    {c.ambulanceCode} ({c.ambulanceCapability})
                  </td>
                  <td className="px-3 py-3 text-slate-400">{c.hospitalName}</td>
                  <td className="px-3 py-3 text-right font-[family-name:var(--font-mono)] tabular-nums text-slate-500">{c.tDispatchMin}m</td>
                  <td className="px-3 py-3 text-right font-[family-name:var(--font-mono)] tabular-nums text-slate-500">{c.tSceneMin}m</td>
                  <td className="px-3 py-3 text-right font-[family-name:var(--font-mono)] tabular-nums text-slate-500">{c.tTransportMin}m</td>
                  <td className="px-3 py-3 text-right font-[family-name:var(--font-mono)] tabular-nums text-slate-500">{c.tReadinessMin}m</td>
                  <td className="px-3 py-3 text-right font-[family-name:var(--font-mono)] tabular-nums text-slate-500">{c.totalTtdcMin}m</td>
                  <td className="px-5 py-3 text-red-300">{c.rejectionReason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {result?.assumptions && (
          <div className="border-t border-slate-800 px-5 py-3 text-[11px] text-slate-500">
            Assumptions: {result.assumptions.join(' · ')}
          </div>
        )}
      </div>
    </div>
  );
}
