import { useState } from 'react';
import { CheckCircle2, Play, RotateCcw } from 'lucide-react';
import { api, type AccidentWithAssignment, type TtdcApiResult } from '../lib/api.ts';
import type { AmbulanceRecord, HospitalRecord, UserRole } from '../shared/types.ts';
import { EmergencyMap } from './EmergencyMap.tsx';

interface DemoModeModuleProps {
  accidents: AccidentWithAssignment[];
  ambulances: AmbulanceRecord[];
  hospitals: HospitalRecord[];
  role: UserRole;
  onRefresh: () => Promise<void>;
  onOpenIncident: (id: number) => void;
}

const STEPS = [
  'Trigger a simulated CCTV / IoT accident event',
  'Detect and register the incident in PostgreSQL',
  'Assess patient severity with rule-based scoring',
  'Run the TTDC optimisation engine',
  'Confirm optimal ambulance and hospital pair',
  'Transmit automated hospital pre-alert',
  'Advance ambulance dispatch & hospital arrival',
  'Initiate definitive care and record actual TTDC',
];

export function DemoModeModule({
  accidents,
  ambulances,
  hospitals,
  role,
  onRefresh,
  onOpenIncident,
}: DemoModeModuleProps) {
  const [currentStep, setCurrentStep] = useState(0);
  const [demoIncidentId, setDemoIncidentId] = useState<number | null>(null);
  const [demoOpt, setDemoOpt] = useState<TtdcApiResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [simProgress, setSimProgress] = useState<number | undefined>(undefined);
  const [log, setLog] = useState<string[]>([]);

  const appendLog = (msg: string) => setLog((prev) => [`${new Date().toLocaleTimeString()} · ${msg}`, ...prev]);

  const runNextStep = async () => {
    setBusy(true);
    try {
      if (currentStep === 0 || currentStep === 1) {
        const res = await api.triggerDemoScenario(0);
        setDemoIncidentId(res.accident.id);
        setSimProgress(0);
        appendLog(
          `Step 1–2 complete: Registered ${res.accident.incidentCode} at ${res.accident.locationLabel} (${res.accident.source}).`,
        );
        setCurrentStep(2);
      } else if (currentStep === 2 && demoIncidentId) {
        const res = await api.assessAccident(demoIncidentId, {});
        appendLog(
          `Step 3 complete: Severity ${res.assessment.severityLevel.toUpperCase()} (${res.assessment.severityScore}/100) — recommends ${res.assessment.recommendedCapability}.`,
        );
        setCurrentStep(3);
      } else if (currentStep === 3 && demoIncidentId) {
        const res = await api.optimizeAccident(demoIncidentId, { commit: false });
        setDemoOpt(res.optimization);
        appendLog(
          `Step 4 complete: Optimal pair is ${res.optimization.optimal?.ambulanceCode} → ${res.optimization.optimal?.hospitalName} (${res.optimization.optimal?.totalTtdcMin} min TTDC).`,
        );
        setCurrentStep(4);
      } else if ((currentStep === 4 || currentStep === 5) && demoIncidentId) {
        const res = await api.optimizeAccident(demoIncidentId, { commit: true });
        setDemoOpt(res.optimization);
        setSimProgress(0.2);
        appendLog(
          `Step 5–6 complete: Assigned ${res.optimization.optimal?.ambulanceCode} and transmitted pre-alert to ${res.optimization.optimal?.hospitalName}.`,
        );
        setCurrentStep(6);
      } else if (currentStep === 6 && demoIncidentId) {
        await api.updateAccidentStatus(demoIncidentId, 'dispatched');
        await api.updateAccidentStatus(demoIncidentId, 'picked_up');
        await api.updateAccidentStatus(demoIncidentId, 'arrived');
        setSimProgress(1.0);
        appendLog('Step 7 complete: Ambulance dispatched → patient picked up → arrived at trauma bay.');
        setCurrentStep(7);
      } else if (currentStep === 7 && demoIncidentId) {
        const res = await api.updateAccidentStatus(demoIncidentId, 'definitive_care');
        appendLog(
          `Step 8 complete: Definitive care initiated! Recorded elapsed TTDC: ${res.accident.actualTtdcMin} min.`,
        );
        setCurrentStep(8);
      }
      await onRefresh();
    } catch (err) {
      appendLog(`Error: ${err instanceof Error ? err.message : 'Demo step failed'}`);
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    setBusy(true);
    try {
      const res = await api.resetDemo();
      setCurrentStep(0);
      setDemoIncidentId(null);
      setDemoOpt(null);
      setSimProgress(undefined);
      setLog([`${new Date().toLocaleTimeString()} · ${res.message}`]);
      await onRefresh();
    } catch (err) {
      appendLog(`Reset failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-[#111926] p-5">
        <div>
          <h2 className="text-base font-semibold text-white">
            Hackathon Live Demonstration Mode (Chennai Dataset)
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Execute the full 8-step GoldenHour AI emergency lifecycle end-to-end against live
            PostgreSQL tables with zero external sensors required.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={busy || role !== 'control_room'}
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-slate-500 disabled:opacity-50 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Demo
          </button>
          <button
            type="button"
            disabled={busy || currentStep >= 8}
            onClick={runNextStep}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-[#DC2626] px-4 py-2 text-xs font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-50 cursor-pointer"
          >
            <Play className="h-3.5 w-3.5" />
            {currentStep >= 8 ? 'Demo Completed' : `Run Step ${currentStep + 1}`}
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-2.5 rounded-xl border border-slate-800 bg-[#111926] p-5 lg:col-span-5">
          {STEPS.map((label, idx) => {
            const done = idx < currentStep;
            const active = idx === currentStep;
            return (
              <div
                key={label}
                className={`flex items-center gap-3 rounded-lg border px-3.5 py-2.5 text-xs ${
                  done
                    ? 'border-[#14B8A6]/40 bg-[#14B8A6]/10 text-white'
                    : active
                      ? 'border-[#DC2626]/60 bg-[#DC2626]/10 text-white'
                      : 'border-slate-800 bg-[#0B111B] text-slate-400'
                }`}
              >
                <CheckCircle2
                  className={`h-4 w-4 shrink-0 ${
                    done ? 'text-[#14B8A6]' : active ? 'text-[#DC2626]' : 'text-slate-600'
                  }`}
                />
                <span>
                  Step {idx + 1}: {label}
                </span>
              </div>
            );
          })}

          {demoIncidentId && (
            <button
              type="button"
              onClick={() => onOpenIncident(demoIncidentId)}
              className="mt-3 w-full rounded-md border border-slate-700 px-3 py-2 text-xs font-medium text-[#14B8A6] hover:border-[#14B8A6] cursor-pointer"
            >
              Inspect Demo Incident Lifecycle Timeline
            </button>
          )}
        </div>

        <div className="space-y-4 lg:col-span-7">
          <EmergencyMap
            accidents={accidents}
            ambulances={ambulances}
            hospitals={hospitals}
            selectedAccidentId={demoIncidentId}
            simulatedProgress={simProgress}
            heightClass="h-[310px]"
            onSelectAccident={onOpenIncident}
          />

          {demoOpt?.optimal && (
            <div className="rounded-xl border border-[#14B8A6]/40 bg-[#111926] p-4 text-xs text-slate-300">
              <strong className="text-white">TTDC Result:</strong> {demoOpt.selectionReason}
            </div>
          )}

          <div className="rounded-xl border border-slate-800 bg-[#111926] p-4">
            <p className="mb-2 text-xs font-semibold text-white">Walkthrough Execution Log</p>
            <div className="max-h-36 space-y-1 overflow-y-auto font-[family-name:var(--font-mono)] text-[11px] text-slate-400">
              {log.length === 0 ? (
                <p>Click &quot;Run Step 1&quot; to begin the live hackathon demonstration.</p>
              ) : (
                log.map((entry, i) => <p key={i}>{entry}</p>)
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
