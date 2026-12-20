import { useEffect, useState } from 'react';
import { api, type AccidentWithAssignment, type SeverityResult } from '../lib/api.ts';
import { assessIncidentSeverity } from '../engine/severity.ts';

interface AssessModuleProps {
  accidents: AccidentWithAssignment[];
  selectedAccidentId: number | null;
  onSelectAccident: (id: number) => void;
  onAssessed: () => Promise<void>;
  onProceedToDecide: (id: number) => void;
}

export function AssessModule({
  accidents,
  selectedAccidentId,
  onSelectAccident,
  onAssessed,
  onProceedToDecide,
}: AssessModuleProps) {
  const active = accidents.find((a) => a.id === selectedAccidentId) ?? accidents[0] ?? null;

  const [victimCount, setVictimCount] = useState(1);
  const [injuryCategory, setInjuryCategory] = useState('polytrauma');
  const [accidentType, setAccidentType] = useState('head_on');
  const [vehicleCondition, setVehicleCondition] = useState('moderate_damage');
  const [consciousnessStatus, setConsciousnessStatus] = useState('confused');
  const [systolicBp, setSystolicBp] = useState<string>('');
  const [heartRate, setHeartRate] = useState<string>('');
  const [spo2, setSpo2] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [savedResult, setSavedResult] = useState<SeverityResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!active) return;
    setVictimCount(active.victimCount);
    setInjuryCategory(active.injuryCategory);
    setAccidentType(active.accidentType);
    setVehicleCondition(active.vehicleCondition);
    setConsciousnessStatus(active.consciousnessStatus);
    setSystolicBp(active.vitalsSummary?.systolicBp != null ? String(active.vitalsSummary.systolicBp) : '');
    setHeartRate(active.vitalsSummary?.heartRate != null ? String(active.vitalsSummary.heartRate) : '');
    setSpo2(active.vitalsSummary?.spo2 != null ? String(active.vitalsSummary.spo2) : '');
    setSavedResult(null);
    setError(null);
  }, [active?.id]);

  const preview = assessIncidentSeverity({
    victimCount,
    injuryCategory,
    accidentType,
    vehicleCondition,
    consciousnessStatus,
    vitals: {
      systolicBp: systolicBp ? Number(systolicBp) : null,
      heartRate: heartRate ? Number(heartRate) : null,
      spo2: spo2 ? Number(spo2) : null,
    },
  });

  const handleSave = async () => {
    if (!active) return;
    setSaving(true);
    setError(null);
    try {
      const res = await api.assessAccident(active.id, {
        victimCount,
        injuryCategory,
        accidentType,
        vehicleCondition,
        consciousnessStatus,
        vitalsSummary: {
          systolicBp: systolicBp ? Number(systolicBp) : null,
          heartRate: heartRate ? Number(heartRate) : null,
          spo2: spo2 ? Number(spo2) : null,
        },
      });
      setSavedResult(res.assessment);
      await onAssessed();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save assessment');
    } finally {
      setSaving(false);
    }
  };

  if (!active) {
    return (
      <div className="rounded-xl border border-slate-800 bg-[#111926] p-8 text-center text-sm text-slate-400">
        No incidents registered yet. Log an incident in Module 1 (Detect) first.
      </div>
    );
  }

  const levelColor =
    preview.severityLevel === 'critical'
      ? 'text-[#DC2626]'
      : preview.severityLevel === 'high'
        ? 'text-[#D97706]'
        : preview.severityLevel === 'moderate'
          ? 'text-sky-400'
          : 'text-[#14B8A6]';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-[#111926] p-4">
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-xs text-slate-400">Select Incident</label>
          <select
            value={active.id}
            onChange={(e) => onSelectAccident(Number(e.target.value))}
            className="rounded-md border border-slate-700 bg-[#0B111B] px-3 py-1.5 text-sm text-white focus:border-[#14B8A6] focus:outline-none"
          >
            {accidents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.incidentCode} — {a.locationLabel} ({a.severityLevel})
              </option>
            ))}
          </select>
        </div>
        <span className="text-xs text-slate-400">
          Decision support only — does not replace clinical assessment
        </span>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 rounded-xl border border-slate-800 bg-[#111926] p-6 lg:col-span-6">
          <h2 className="border-b border-slate-800 pb-3 text-base font-semibold text-white">
            Preliminary Clinical Inputs
          </h2>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-400">Victims</label>
              <input
                type="number"
                min={1}
                max={50}
                value={victimCount}
                onChange={(e) => setVictimCount(Math.max(1, Number(e.target.value)))}
                className="w-full rounded-md border border-slate-700 bg-[#0B111B] px-3 py-2 font-[family-name:var(--font-mono)] text-sm tabular-nums text-white focus:border-[#14B8A6] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Consciousness</label>
              <select
                value={consciousnessStatus}
                onChange={(e) => setConsciousnessStatus(e.target.value)}
                className="w-full rounded-md border border-slate-700 bg-[#0B111B] px-3 py-2 text-sm text-white focus:border-[#14B8A6] focus:outline-none"
              >
                <option value="unresponsive">Unresponsive</option>
                <option value="semi_conscious">Semi-conscious</option>
                <option value="confused">Confused</option>
                <option value="conscious">Conscious / alert</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Visible Injury</label>
              <select
                value={injuryCategory}
                onChange={(e) => setInjuryCategory(e.target.value)}
                className="w-full rounded-md border border-slate-700 bg-[#0B111B] px-3 py-2 text-sm text-white focus:border-[#14B8A6] focus:outline-none"
              >
                <option value="head_spinal">Head / Spinal</option>
                <option value="hemorrhage">Severe Hemorrhage</option>
                <option value="polytrauma">Polytrauma</option>
                <option value="chest_trauma">Chest Trauma</option>
                <option value="fracture">Fracture</option>
                <option value="minor_laceration">Minor Laceration</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Vehicle Condition</label>
              <select
                value={vehicleCondition}
                onChange={(e) => setVehicleCondition(e.target.value)}
                className="w-full rounded-md border border-slate-700 bg-[#0B111B] px-3 py-2 text-sm text-white focus:border-[#14B8A6] focus:outline-none"
              >
                <option value="trapped">Occupant Trapped</option>
                <option value="severe_deformation">Severe Deformation</option>
                <option value="moderate_damage">Moderate Damage</option>
                <option value="minor_damage">Minor Damage</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs text-slate-400">Accident Mechanism</label>
              <select
                value={accidentType}
                onChange={(e) => setAccidentType(e.target.value)}
                className="w-full rounded-md border border-slate-700 bg-[#0B111B] px-3 py-2 text-sm text-white focus:border-[#14B8A6] focus:outline-none"
              >
                <option value="head_on">Head-on collision</option>
                <option value="rollover">Rollover</option>
                <option value="pedestrian">Pedestrian strike</option>
                <option value="two_wheeler">Two-wheeler crash</option>
                <option value="highway_collision">Highway collision</option>
                <option value="bus_collision">Bus collision</option>
                <option value="rear_end">Rear-end impact</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Systolic BP (mmHg)</label>
              <input
                type="number"
                placeholder="e.g. 92"
                value={systolicBp}
                onChange={(e) => setSystolicBp(e.target.value)}
                className="w-full rounded-md border border-slate-700 bg-[#0B111B] px-3 py-2 font-[family-name:var(--font-mono)] text-sm tabular-nums text-white focus:border-[#14B8A6] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Heart Rate (bpm)</label>
              <input
                type="number"
                placeholder="e.g. 122"
                value={heartRate}
                onChange={(e) => setHeartRate(e.target.value)}
                className="w-full rounded-md border border-slate-700 bg-[#0B111B] px-3 py-2 font-[family-name:var(--font-mono)] text-sm tabular-nums text-white focus:border-[#14B8A6] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs text-slate-400">Oxygen Saturation SpO2 (%)</label>
              <input
                type="number"
                placeholder="e.g. 91"
                value={spo2}
                onChange={(e) => setSpo2(e.target.value)}
                className="w-full rounded-md border border-slate-700 bg-[#0B111B] px-3 py-2 font-[family-name:var(--font-mono)] text-sm tabular-nums text-white focus:border-[#14B8A6] focus:outline-none"
              />
            </div>
          </div>

          {error && <p className="text-xs text-red-400">{error}</p>}

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="flex-1 whitespace-nowrap rounded-md bg-[#14B8A6] px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-teal-400 disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Saving assessment…' : 'Confirm Assessment'}
            </button>
            <button
              type="button"
              onClick={() => onProceedToDecide(active.id)}
              className="whitespace-nowrap rounded-md bg-[#DC2626] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#B91C1C] cursor-pointer"
            >
              Run TTDC Optimisation
            </button>
          </div>
        </div>

        {/* Transparent Severity Output Panel */}
        <div className="space-y-5 rounded-xl border border-slate-800 bg-[#111926] p-6 lg:col-span-6">
          <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
            <div>
              <p className="text-xs text-slate-400">Preliminary Severity Classification</p>
              <h3 className={`mt-1 text-3xl font-semibold uppercase tracking-tight ${levelColor}`}>
                {preview.severityLevel}
              </h3>
            </div>
            <div className="text-right">
              <p className="text-xs text-slate-400">Score</p>
              <p className="mt-1 font-[family-name:var(--font-mono)] text-3xl font-semibold tabular-nums text-white">
                {preview.severityScore}
                <span className="text-sm text-slate-500">/100</span>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="text-xs text-slate-400">Recommended Ambulance</p>
              <p className="mt-1 font-semibold text-white">
                {preview.recommendedCapability} ({preview.recommendedCapability === 'ALS' ? 'Advanced Life Support' : 'Basic Life Support'})
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Model Engine</p>
              <p className="mt-1 font-[family-name:var(--font-mono)] text-xs text-slate-300">
                {preview.modelVersion}
              </p>
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs text-slate-400">Required Medical Resources</p>
            <p className="text-sm text-slate-200">{preview.requiredResources.join(' · ')}</p>
          </div>

          <div>
            <p className="mb-2 text-xs text-slate-400">Scoring Factor Breakdown</p>
            <div className="divide-y divide-slate-800/80 rounded-lg border border-slate-800 bg-[#0B111B]">
              {preview.factors.map((f) => (
                <div key={f.label} className="flex items-start justify-between gap-4 px-3.5 py-2.5 text-xs">
                  <div>
                    <p className="font-medium text-slate-100">{f.label}</p>
                    <p className="mt-0.5 text-slate-400">{f.reason}</p>
                  </div>
                  <span className="shrink-0 font-[family-name:var(--font-mono)] font-semibold tabular-nums text-[#14B8A6]">
                    +{f.points}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <p className="text-xs leading-relaxed text-slate-400">
            {savedResult ? `Saved: ${savedResult.assessmentExplanation}` : preview.assessmentExplanation}
          </p>
        </div>
      </div>
    </div>
  );
}
