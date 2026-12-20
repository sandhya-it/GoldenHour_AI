import { useState } from 'react';
import { api, type AccidentWithAssignment } from '../lib/api.ts';
import type { AmbulanceRecord, AmbulanceStatus, UserRole } from '../shared/types.ts';

interface FleetModuleProps {
  ambulances: AmbulanceRecord[];
  accidents: AccidentWithAssignment[];
  role: UserRole;
  onRefresh: () => Promise<void>;
  onOpenIncident: (id: number) => void;
}

export function FleetModule({
  ambulances,
  accidents,
  role,
  onRefresh,
  onOpenIncident,
}: FleetModuleProps) {
  const [busyId, setBusyId] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const activeDispatches = accidents.filter(
    (a) =>
      a.activeAssignment &&
      a.status !== 'definitive_care' &&
      ['prealert_sent', 'dispatched', 'picked_up', 'arrived'].includes(a.status),
  );

  const updateStatus = async (id: number, status: AmbulanceStatus, code: string) => {
    setBusyId(id);
    setMessage(null);
    try {
      await api.updateAmbulance(id, { status });
      setMessage(`Unit ${code} status updated to ${status.replace(/_/g, ' ')}.`);
      await onRefresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Failed to update ambulance status');
    } finally {
      setBusyId(null);
    }
  };

  const advanceDispatch = async (
    accId: number,
    code: string,
    next: 'dispatched' | 'picked_up' | 'arrived',
  ) => {
    setBusyId(accId);
    setMessage(null);
    try {
      await api.updateAccidentStatus(accId, next);
      setMessage(`Dispatch ${code} advanced to ${next.replace(/_/g, ' ')}.`);
      await onRefresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Failed to advance dispatch stage');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {message && (
        <div className="rounded-md border border-[#14B8A6]/40 bg-[#14B8A6]/10 px-4 py-2.5 text-xs text-teal-200">
          {message}
        </div>
      )}

      {/* Active Assigned Dispatches */}
      <div className="rounded-xl border border-slate-800 bg-[#111926]">
        <div className="border-b border-slate-800 px-5 py-4">
          <h2 className="text-base font-semibold text-white">Active Ambulance Dispatches</h2>
          <p className="text-xs text-slate-400">
            Active role: <strong className="text-slate-200">{role.replace(/_/g, ' ')}</strong>. Advance
            response milestones directly into PostgreSQL.
          </p>
        </div>

        <div className="divide-y divide-slate-800/80">
          {activeDispatches.length === 0 ? (
            <p className="p-6 text-xs text-slate-500">
              No active dispatches waiting for crew updates.
            </p>
          ) : (
            activeDispatches.map((acc) => (
              <div
                key={acc.id}
                className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => onOpenIncident(acc.id)}
                      className="font-[family-name:var(--font-mono)] font-semibold text-white hover:underline cursor-pointer"
                    >
                      {acc.incidentCode}
                    </button>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className="font-[family-name:var(--font-mono)] text-[#14B8A6]">
                      {acc.activeAssignment?.ambulance?.unitCode} → {acc.activeAssignment?.hospital?.name}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-slate-200">{acc.locationLabel}</p>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Stage: <strong className="capitalize text-slate-200">{acc.status.replace(/_/g, ' ')}</strong> · Est. TTDC:{' '}
                    <span className="font-[family-name:var(--font-mono)] tabular-nums">
                      {acc.estimatedTtdcMin ?? '—'} min
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {acc.status === 'prealert_sent' && (
                    <button
                      type="button"
                      disabled={busyId === acc.id || role === 'hospital'}
                      onClick={() => void advanceDispatch(acc.id, acc.incidentCode, 'dispatched')}
                      className="whitespace-nowrap rounded-md bg-[#D97706] px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-500 disabled:opacity-50 cursor-pointer"
                    >
                      Mark Dispatched
                    </button>
                  )}
                  {acc.status === 'dispatched' && (
                    <button
                      type="button"
                      disabled={busyId === acc.id || role === 'hospital'}
                      onClick={() => void advanceDispatch(acc.id, acc.incidentCode, 'picked_up')}
                      className="whitespace-nowrap rounded-md bg-[#14B8A6] px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-teal-400 disabled:opacity-50 cursor-pointer"
                    >
                      Patient Picked Up
                    </button>
                  )}
                  {acc.status === 'picked_up' && (
                    <button
                      type="button"
                      disabled={busyId === acc.id}
                      onClick={() => void advanceDispatch(acc.id, acc.incidentCode, 'arrived')}
                      className="whitespace-nowrap rounded-md bg-[#14B8A6] px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-teal-400 disabled:opacity-50 cursor-pointer"
                    >
                      Arrived at Hospital
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Fleet Inventory Table */}
      <div className="rounded-xl border border-slate-800 bg-[#111926]">
        <div className="border-b border-slate-800 px-5 py-4">
          <h2 className="text-base font-semibold text-white">Chennai Ambulance Fleet ({ambulances.length} Units)</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-slate-400">
              <tr>
                <th className="px-5 py-3 font-medium">Unit</th>
                <th className="px-3 py-3 font-medium">Class</th>
                <th className="px-3 py-3 font-medium">Zone &amp; Crew</th>
                <th className="px-3 py-3 font-medium">Equipment</th>
                <th className="px-3 py-3 text-right font-medium">Turnout</th>
                <th className="px-5 py-3 text-right font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {ambulances.map((a) => (
                <tr key={a.id} className="hover:bg-slate-800/35">
                  <td className="px-5 py-3">
                    <p className="font-[family-name:var(--font-mono)] font-semibold text-white">{a.unitCode}</p>
                    <p className="text-[11px] text-slate-500">{a.callsign}</p>
                  </td>
                  <td className={`px-3 py-3 font-semibold ${a.capability === 'ALS' ? 'text-[#14B8A6]' : 'text-sky-300'}`}>
                    {a.capability}
                  </td>
                  <td className="px-3 py-3">
                    <p className="text-slate-200">{a.zone}</p>
                    <p className="text-[11px] text-slate-500">{a.crewName}</p>
                  </td>
                  <td className="px-3 py-3 text-slate-400">{a.equipment.slice(0, 3).join(' · ')}</td>
                  <td className="px-3 py-3 text-right font-[family-name:var(--font-mono)] tabular-nums text-slate-200">
                    {a.mobilisationMinutes}m
                  </td>
                  <td className="px-5 py-3 text-right">
                    <select
                      disabled={busyId === a.id || role === 'hospital'}
                      value={a.status}
                      onChange={(e) => void updateStatus(a.id, e.target.value as AmbulanceStatus, a.unitCode)}
                      className="rounded border border-slate-700 bg-[#0B111B] px-2 py-1 text-xs text-white focus:border-[#14B8A6] focus:outline-none disabled:opacity-50"
                    >
                      <option value="available">available</option>
                      <option value="dispatched">dispatched</option>
                      <option value="en_route_scene">en route scene</option>
                      <option value="at_scene">at scene</option>
                      <option value="transporting">transporting</option>
                      <option value="maintenance">maintenance</option>
                    </select>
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
