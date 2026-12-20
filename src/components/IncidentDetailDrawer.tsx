import { useEffect, useState } from 'react';
import { CheckCircle2, X } from 'lucide-react';
import { api } from '../lib/api.ts';
import {
  LIFECYCLE_STAGES,
  type AccidentRecord,
  type AssignmentRecord,
  type EmergencyEventRecord,
  type LifecycleStage,
  type PreAlertRecord,
  type UserRole,
} from '../shared/types.ts';

interface IncidentDetailDrawerProps {
  accidentId: number | null;
  role: UserRole;
  onClose: () => void;
  onUpdated: () => Promise<void>;
  onOpenDecide: (id: number) => void;
}

export function IncidentDetailDrawer({
  accidentId,
  role,
  onClose,
  onUpdated,
  onOpenDecide,
}: IncidentDetailDrawerProps) {
  const [data, setData] = useState<{
    accident: AccidentRecord;
    assignments: AssignmentRecord[];
    prealerts: PreAlertRecord[];
    events: EmergencyEventRecord[];
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async (id: number) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getAccidentDetail(id);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load incident');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (accidentId) {
      void load(accidentId);
    } else {
      setData(null);
    }
  }, [accidentId]);

  if (!accidentId) return null;

  const advance = async (status: LifecycleStage) => {
    if (!data) return;
    setUpdating(true);
    setError(null);
    try {
      await api.updateAccidentStatus(data.accident.id, status);
      await load(data.accident.id);
      await onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Permission or status update error');
    } finally {
      setUpdating(false);
    }
  };

  const currentIdx = data
    ? LIFECYCLE_STAGES.findIndex((s) => s.key === data.accident.status)
    : -1;
  const activeAssignment = data?.assignments.find((a) => a.isActive) ?? null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-[2px]">
      <div className="flex h-full w-full max-w-xl flex-col border-l border-slate-800 bg-[#0F1724] shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div>
            <p className="font-[family-name:var(--font-mono)] text-xs text-[#14B8A6]">
              {data?.accident.incidentCode ?? 'Loading…'}
            </p>
            <h2 className="text-base font-semibold text-white">Emergency Lifecycle Timeline</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close incident panel"
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto p-6">
          {loading && <p className="text-xs text-slate-400">Loading incident record…</p>}
          {error && (
            <div className="rounded-md border border-[#DC2626]/40 bg-[#DC2626]/10 px-3.5 py-2.5 text-xs text-red-200">
              {error}
            </div>
          )}

          {data && (
            <>
              <div className="space-y-2 border-b border-slate-800 pb-5">
                <h3 className="text-lg font-semibold text-white">{data.accident.locationLabel}</h3>
                <p className="text-xs text-slate-400">
                  {data.accident.zone} · {data.accident.source.replace(/_/g, ' ')}
                  {data.accident.isSimulated ? ' (simulated)' : ''} · {data.accident.victimCount}{' '}
                  victim(s)
                </p>
                <div className="grid grid-cols-3 gap-3 pt-3 text-xs">
                  <div className="rounded-lg border border-slate-800 bg-[#111926] p-3">
                    <p className="text-slate-400">Severity</p>
                    <p className="mt-1 font-semibold uppercase text-white">
                      {data.accident.severityLevel} ({data.accident.severityScore})
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-[#111926] p-3">
                    <p className="text-slate-400">Estimated TTDC</p>
                    <p className="mt-1 font-[family-name:var(--font-mono)] font-semibold tabular-nums text-[#14B8A6]">
                      {data.accident.estimatedTtdcMin !== null
                        ? `${data.accident.estimatedTtdcMin} min`
                        : 'Pending'}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-[#111926] p-3">
                    <p className="text-slate-400">Actual TTDC</p>
                    <p className="mt-1 font-[family-name:var(--font-mono)] font-semibold tabular-nums text-white">
                      {data.accident.actualTtdcMin !== null
                        ? `${data.accident.actualTtdcMin} min`
                        : 'In progress'}
                    </p>
                  </div>
                </div>
              </div>

              {activeAssignment && (
                <div className="rounded-lg border border-slate-800 bg-[#111926] p-4 text-xs">
                  <p className="font-semibold text-white">
                    Assigned: {activeAssignment.ambulance?.unitCode} →{' '}
                    {activeAssignment.hospital?.name}
                  </p>
                  <p className="mt-1 text-slate-400">{activeAssignment.selectionReason}</p>
                </div>
              )}

              {/* 9-Stage Visual Lifecycle */}
              <div>
                <h4 className="mb-3 text-xs font-semibold text-slate-300">
                  9-Stage Response Lifecycle
                </h4>
                <div className="space-y-2.5">
                  {LIFECYCLE_STAGES.map((stage, idx) => {
                    const completed = idx <= currentIdx;
                    const eventMatch = data.events.find((ev) => ev.stage === stage.key);
                    return (
                      <div
                        key={stage.key}
                        className={`flex items-start justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-xs ${
                          completed
                            ? 'border-[#14B8A6]/40 bg-[#14B8A6]/10'
                            : 'border-slate-800 bg-[#111926]'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <CheckCircle2
                            className={`mt-0.5 h-4 w-4 shrink-0 ${
                              completed ? 'text-[#14B8A6]' : 'text-slate-600'
                            }`}
                          />
                          <div>
                            <p className={completed ? 'font-medium text-white' : 'text-slate-400'}>
                              {stage.step}. {stage.label}
                            </p>
                            {eventMatch && (
                              <p className="mt-0.5 text-[11px] text-slate-400">
                                {eventMatch.actorName}
                              </p>
                            )}
                          </div>
                        </div>
                        <span className="shrink-0 font-[family-name:var(--font-mono)] text-[10px] tabular-nums text-slate-400">
                          {eventMatch
                            ? new Date(eventMatch.createdAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                                second: '2-digit',
                              })
                            : '—'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Authorised Stage Advancement */}
              {data.accident.status !== 'definitive_care' && (
                <div className="space-y-2 border-t border-slate-800 pt-4">
                  <p className="text-xs text-slate-400">
                    Update stage (active role: <strong className="text-slate-200">{role.replace(/_/g, ' ')}</strong>)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenDecide(data.accident.id);
                      }}
                      className="rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-white hover:border-[#14B8A6] cursor-pointer"
                    >
                      Open TTDC Optimiser
                    </button>
                    {currentIdx < 5 && (
                      <button
                        type="button"
                        disabled={updating}
                        onClick={() => void advance('dispatched')}
                        className="rounded-md bg-[#D97706] px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-500 cursor-pointer"
                      >
                        Mark Dispatched
                      </button>
                    )}
                    {currentIdx < 6 && (
                      <button
                        type="button"
                        disabled={updating}
                        onClick={() => void advance('picked_up')}
                        className="rounded-md bg-[#14B8A6] px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-teal-400 cursor-pointer"
                      >
                        Patient Picked Up
                      </button>
                    )}
                    {currentIdx < 7 && (
                      <button
                        type="button"
                        disabled={updating}
                        onClick={() => void advance('arrived')}
                        className="rounded-md bg-[#14B8A6] px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-teal-400 cursor-pointer"
                      >
                        Patient Arrived
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={updating}
                      onClick={() => void advance('definitive_care')}
                      className="rounded-md bg-[#DC2626] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#B91C1C] cursor-pointer"
                    >
                      Definitive Care Initiated
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
