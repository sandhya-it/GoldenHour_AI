import { useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { api, type HospitalWithResources, type ReoptimizationAlert } from '../lib/api.ts';
import type { PreAlertRecord, PreAlertStatus } from '../shared/types.ts';

interface PrepareModuleProps {
  hospitals: HospitalWithResources[];
  prealerts: PreAlertRecord[];
  onRefresh: () => Promise<void>;
  onOpenIncident: (id: number) => void;
  onJumpToDecide: (id: number) => void;
}

export function PrepareModule({
  hospitals,
  prealerts,
  onRefresh,
  onOpenIncident,
  onJumpToDecide,
}: PrepareModuleProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reoptAlerts, setReoptAlerts] = useState<ReoptimizationAlert[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  const handleHospitalUpdate = async (id: number, patch: Record<string, unknown>, label: string) => {
    setBusyId(`hosp-${id}`);
    setMessage(null);
    try {
      const res = await api.updateHospital(id, patch);
      setReoptAlerts(res.reoptimizationAlerts);
      setMessage(`Updated ${label} — decision engine now reflects live readiness.`);
      await onRefresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Failed to update hospital');
    } finally {
      setBusyId(null);
    }
  };

  const handlePrealertAction = async (
    prealert: PreAlertRecord,
    status: PreAlertStatus,
    hospitalPrepMinutes?: number,
  ) => {
    setBusyId(`alert-${prealert.id}`);
    setMessage(null);
    try {
      const res = await api.updatePrealert(prealert.id, { status, hospitalPrepMinutes });
      setReoptAlerts(res.reoptimizationAlerts);
      setMessage(`Pre-alert for ${prealert.incidentCode} updated to '${status}'.`);
      await onRefresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Failed to update pre-alert');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {message && (
        <div className="flex items-center gap-2 rounded-md border border-[#14B8A6]/40 bg-[#14B8A6]/10 px-4 py-2.5 text-xs text-teal-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {reoptAlerts.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#D97706]/50 bg-[#D97706]/10 px-5 py-3.5">
          <div className="flex items-center gap-2.5 text-xs text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#D97706]" />
            <span>
              Readiness change triggered re-optimisation opportunity for{' '}
              <strong>{reoptAlerts[0].incidentCode}</strong> — saves{' '}
              {reoptAlerts[0].savedMinutes} min via {reoptAlerts[0].suggestedHospitalName}.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onJumpToDecide(reoptAlerts[0].accidentId)}
            className="whitespace-nowrap rounded-md bg-[#D97706] px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-500 cursor-pointer"
          >
            Re-optimise Now
          </button>
        </div>
      )}

      {/* Incoming Hospital Pre-Alerts */}
      <div className="rounded-xl border border-slate-800 bg-[#111926]">
        <div className="border-b border-slate-800 px-5 py-4">
          <h2 className="text-base font-semibold text-white">Incoming Emergency Pre-Alerts</h2>
          <p className="text-xs text-slate-400">
            Auto-transmitted whenever a TTDC ambulance-hospital assignment is confirmed.
          </p>
        </div>
        <div className="divide-y divide-slate-800/80">
          {prealerts.length === 0 ? (
            <p className="p-6 text-xs text-slate-500">No active pre-alerts transmitted yet.</p>
          ) : (
            prealerts.map((pa) => (
              <div key={pa.id} className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => onOpenIncident(pa.accidentId)}
                      className="font-[family-name:var(--font-mono)] font-semibold text-white underline-offset-2 hover:underline cursor-pointer"
                    >
                      {pa.incidentCode}
                    </button>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span
                      className={`font-semibold uppercase ${
                        pa.severityLevel === 'critical'
                          ? 'text-[#DC2626]'
                          : pa.severityLevel === 'high'
                            ? 'text-[#D97706]'
                            : 'text-[#14B8A6]'
                      }`}
                    >
                      {pa.severityLevel}
                    </span>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className="text-slate-300">{pa.hospitalName}</span>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className="font-[family-name:var(--font-mono)] tabular-nums text-[#14B8A6]">
                      ETA {pa.etaMinutes} min ({pa.ambulanceCode})
                    </span>
                  </div>
                  <p className="text-sm text-slate-200">{pa.preliminaryInfo}</p>
                  <p className="text-xs text-slate-400">
                    Required: {pa.requiredResources.join(' · ')}
                    {pa.requiresBloodBank ? ' · Blood bank standby' : ''}
                    {pa.requiresImaging ? ' · Imaging reserved' : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <span className="mr-2 text-xs capitalize text-slate-400">
                    Status: <strong className="text-slate-200">{pa.status}</strong>
                  </span>
                  {pa.status === 'pending' && (
                    <button
                      type="button"
                      disabled={busyId === `alert-${pa.id}`}
                      onClick={() => void handlePrealertAction(pa, 'accepted')}
                      className="whitespace-nowrap rounded-md bg-[#14B8A6] px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-teal-400 disabled:opacity-60 cursor-pointer"
                    >
                      Accept Emergency
                    </button>
                  )}
                  {(pa.status === 'accepted' || pa.status === 'pending') && (
                    <button
                      type="button"
                      disabled={busyId === `alert-${pa.id}`}
                      onClick={() => void handlePrealertAction(pa, 'ready', Math.max(3, pa.hospitalPrepMinutes - 1))}
                      className="whitespace-nowrap rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-white hover:border-[#14B8A6] disabled:opacity-60 cursor-pointer"
                    >
                      Confirm Team Ready
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Live Hospital Readiness Controls */}
      <div className="rounded-xl border border-slate-800 bg-[#111926]">
        <div className="border-b border-slate-800 px-5 py-4">
          <h2 className="text-base font-semibold text-white">Hospital Resource Readiness Controls</h2>
          <p className="text-xs text-slate-400">
            Adjust trauma beds, blood bank, imaging, team readiness, or prep delay (Treadiness).
            Changes immediately feed the TTDC solver.
          </p>
        </div>

        <div className="divide-y divide-slate-800/80">
          {hospitals.map((h) => (
            <div key={h.id} className="grid gap-4 p-5 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-4">
                <p className="text-sm font-semibold text-white">{h.name}</p>
                <p className="text-xs text-slate-400">
                  {h.zone} · {h.capabilityLevel} · {h.phone}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs lg:col-span-4">
                <div className="flex items-center gap-2">
                  <span className="text-slate-400">Trauma</span>
                  <button
                    type="button"
                    disabled={busyId === `hosp-${h.id}` || h.traumaBedsAvailable <= 0}
                    onClick={() =>
                      void handleHospitalUpdate(
                        h.id,
                        { traumaBedsAvailable: Math.max(0, h.traumaBedsAvailable - 1) },
                        h.name,
                      )
                    }
                    className="h-7 w-7 rounded border border-slate-700 bg-[#0B111B] text-white hover:border-slate-500 cursor-pointer"
                  >
                    -
                  </button>
                  <span className="w-9 text-center font-[family-name:var(--font-mono)] tabular-nums text-white">
                    {h.traumaBedsAvailable}/{h.traumaBedsTotal}
                  </span>
                  <button
                    type="button"
                    disabled={busyId === `hosp-${h.id}` || h.traumaBedsAvailable >= h.traumaBedsTotal}
                    onClick={() =>
                      void handleHospitalUpdate(
                        h.id,
                        { traumaBedsAvailable: Math.min(h.traumaBedsTotal, h.traumaBedsAvailable + 1) },
                        h.name,
                      )
                    }
                    className="h-7 w-7 rounded border border-slate-700 bg-[#0B111B] text-white hover:border-slate-500 cursor-pointer"
                  >
                    +
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-slate-400">Prep</span>
                  <button
                    type="button"
                    disabled={busyId === `hosp-${h.id}` || h.prepDelayMinutes <= 2}
                    onClick={() =>
                      void handleHospitalUpdate(
                        h.id,
                        { prepDelayMinutes: Math.max(2, h.prepDelayMinutes - 2) },
                        h.name,
                      )
                    }
                    className="h-7 w-7 rounded border border-slate-700 bg-[#0B111B] text-white hover:border-slate-500 cursor-pointer"
                  >
                    -
                  </button>
                  <span className="w-10 text-center font-[family-name:var(--font-mono)] tabular-nums text-white">
                    {h.prepDelayMinutes}m
                  </span>
                  <button
                    type="button"
                    disabled={busyId === `hosp-${h.id}`}
                    onClick={() =>
                      void handleHospitalUpdate(
                        h.id,
                        { prepDelayMinutes: Math.min(45, h.prepDelayMinutes + 2) },
                        h.name,
                      )
                    }
                    className="h-7 w-7 rounded border border-slate-700 bg-[#0B111B] text-white hover:border-slate-500 cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 lg:col-span-4 lg:justify-end">
                <button
                  type="button"
                  disabled={busyId === `hosp-${h.id}`}
                  onClick={() =>
                    void handleHospitalUpdate(
                      h.id,
                      { bloodBankAvailable: !h.bloodBankAvailable },
                      h.name,
                    )
                  }
                  className={`whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
                    h.bloodBankAvailable
                      ? 'bg-[#14B8A6]/20 text-teal-200'
                      : 'bg-[#DC2626]/20 text-red-200'
                  }`}
                >
                  Blood: {h.bloodBankAvailable ? 'Ready' : 'Out'}
                </button>
                <button
                  type="button"
                  disabled={busyId === `hosp-${h.id}`}
                  onClick={() =>
                    void handleHospitalUpdate(
                      h.id,
                      { imagingAvailable: !h.imagingAvailable },
                      h.name,
                    )
                  }
                  className={`whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
                    h.imagingAvailable
                      ? 'bg-[#14B8A6]/20 text-teal-200'
                      : 'bg-[#DC2626]/20 text-red-200'
                  }`}
                >
                  CT: {h.imagingAvailable ? 'Online' : 'Offline'}
                </button>
                <button
                  type="button"
                  disabled={busyId === `hosp-${h.id}`}
                  onClick={() =>
                    void handleHospitalUpdate(
                      h.id,
                      { traumaTeamReady: !h.traumaTeamReady },
                      h.name,
                    )
                  }
                  className={`whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
                    h.traumaTeamReady
                      ? 'bg-[#14B8A6]/20 text-teal-200'
                      : 'bg-[#D97706]/20 text-amber-200'
                  }`}
                >
                  Team: {h.traumaTeamReady ? 'Ready' : 'Standby'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
