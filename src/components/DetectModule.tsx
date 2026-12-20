import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, Crosshair, Radio, Upload } from 'lucide-react';
import { api, type AccidentWithAssignment } from '../lib/api.ts';
import type { AmbulanceRecord, HospitalRecord } from '../shared/types.ts';
import { EmergencyMap } from './EmergencyMap.tsx';

interface DetectModuleProps {
  accidents: AccidentWithAssignment[];
  ambulances: AmbulanceRecord[];
  hospitals: HospitalRecord[];
  onCreated: (accidentId: number) => Promise<void>;
  onSelectIncident: (id: number) => void;
}

const CHENNAI_ZONES = [
  'Central Chennai',
  'Thousand Lights',
  'Guindy West',
  'OMR Corridor',
  'South Chennai',
  'North Chennai',
  'Porur West',
  'Koyambedu Hub',
  'Velachery',
];

export function DetectModule({
  accidents,
  ambulances,
  hospitals,
  onCreated,
  onSelectIncident,
}: DetectModuleProps) {
  const [locationLabel, setLocationLabel] = useState('');
  const [zone, setZone] = useState('Central Chennai');
  const [latitude, setLatitude] = useState(13.0587);
  const [longitude, setLongitude] = useState(80.2496);
  const [accidentType, setAccidentType] = useState('two_wheeler');
  const [victimCount, setVictimCount] = useState(1);
  const [injuryCategory, setInjuryCategory] = useState('polytrauma');
  const [vehicleCondition, setVehicleCondition] = useState('moderate_damage');
  const [consciousnessStatus, setConsciousnessStatus] = useState('confused');
  const [reporterContact, setReporterContact] = useState('');
  const [occurredAt, setOccurredAt] = useState(() => {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  });
  const [imageDataUrl, setImageDataUrl] = useState<string>('');
  const [gpsStatus, setGpsStatus] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; message: string } | null>(null);
  const [sourceMode, setSourceMode] = useState<'manual' | 'gps'>('manual');

  const handleCaptureGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('Geolocation unavailable in this browser. Click the map to pin coordinates.');
      return;
    }
    setGpsStatus('Requesting device GPS coordinates…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(Number(pos.coords.latitude.toFixed(6)));
        setLongitude(Number(pos.coords.longitude.toFixed(6)));
        setSourceMode('gps');
        setGpsStatus(`Captured GPS: ${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`);
      },
      () => {
        setGpsStatus('Location access denied. Click anywhere on the map to place a manual pin.');
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const handleImageChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setFeedback({ type: 'error', message: 'Please upload a PNG, JPEG, or WebP image.' });
      return;
    }
    if (file.size > 1_500_000) {
      setFeedback({ type: 'error', message: 'Image must be under 1.5 MB for instant transmission.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!locationLabel.trim()) {
      setFeedback({ type: 'error', message: 'Enter an accident location description.' });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await api.createAccident({
        source: sourceMode,
        accidentType,
        locationLabel: locationLabel.trim(),
        zone,
        latitude,
        longitude,
        victimCount,
        vehicleCondition,
        injuryCategory,
        consciousnessStatus,
        reporterContact: reporterContact.trim() || null,
        imageDataUrl: imageDataUrl || null,
        occurredAt: new Date(occurredAt).toISOString(),
      });
      setFeedback({
        type: 'ok',
        message: `Registered ${res.accident.incidentCode} · Preliminary severity: ${res.assessment.severityLevel.toUpperCase()} (${res.assessment.severityScore}/100).`,
      });
      setLocationLabel('');
      setReporterContact('');
      setImageDataUrl('');
      await onCreated(res.accident.id);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to register incident',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const triggerSimulated = async (source: 'cctv_simulated' | 'iot_simulated') => {
    setSubmitting(true);
    setFeedback(null);
    const isCctv = source === 'cctv_simulated';
    const fixedDedupe = isCctv
      ? `sim-cctv-guindy-${Math.floor(Date.now() / 60_000)}`
      : `sim-iot-omr-${Math.floor(Date.now() / 60_000)}`;
    try {
      const res = await api.createAccident({
        source,
        dedupeKey: fixedDedupe,
        confidenceScore: isCctv ? 0.94 : 0.92,
        accidentType: isCctv ? 'head_on' : 'rollover',
        locationLabel: isCctv
          ? 'Guindy Anna Salai Flyover (Simulated CCTV Event)'
          : 'OMR Navalur Expressway (Simulated Vehicle Impact Sensor)',
        zone: isCctv ? 'Guindy West' : 'OMR Corridor',
        latitude: isCctv ? 13.0085 : 12.848,
        longitude: isCctv ? 80.2118 : 80.2266,
        victimCount: isCctv ? 2 : 3,
        vehicleCondition: isCctv ? 'severe_deformation' : 'trapped',
        injuryCategory: isCctv ? 'head_spinal' : 'hemorrhage',
        consciousnessStatus: isCctv ? 'unresponsive' : 'confused',
        vitalsSummary: isCctv
          ? { systolicBp: 85, heartRate: 130, spo2: 88 }
          : { systolicBp: 92, heartRate: 120, spo2: 91 },
        reporterContact: isCctv ? 'Sim-CCTV CAM-GUINDY-08' : 'Sim-IoT Crash-Sensor #5502',
      });
      setFeedback({
        type: 'ok',
        message: `Simulated ${isCctv ? 'CCTV' : 'IoT'} alert logged as ${res.accident.incidentCode} (${Math.round((res.accident.confidenceScore ?? 0.9) * 100)}% confidence). Duplicate window guard active.`,
      });
      await onCreated(res.accident.id);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Simulation trigger failed',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Manual & GPS Report Form */}
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-xl border border-slate-800 bg-[#111926] p-6 lg:col-span-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-4">
            <div>
              <h2 className="text-base font-semibold text-white">Manual &amp; GPS Incident Report</h2>
              <p className="text-xs text-slate-400">
                Capture device coordinates or click the map to pin exact crash location.
              </p>
            </div>
            <button
              type="button"
              onClick={handleCaptureGps}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-[#14B8A6] hover:text-white cursor-pointer"
            >
              <Crosshair className="h-3.5 w-3.5 text-[#14B8A6]" />
              Use GPS
            </button>
          </div>

          {gpsStatus && <p className="text-xs text-[#14B8A6]">{gpsStatus}</p>}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs text-slate-400">Location Description</label>
              <input
                type="text"
                required
                value={locationLabel}
                onChange={(e) => setLocationLabel(e.target.value)}
                placeholder="e.g., Anna Salai near Gemini Flyover"
                className="w-full rounded-md border border-slate-700 bg-[#0B111B] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-[#14B8A6] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Zone</label>
              <select
                value={zone}
                onChange={(e) => setZone(e.target.value)}
                className="w-full rounded-md border border-slate-700 bg-[#0B111B] px-3 py-2 text-sm text-white focus:border-[#14B8A6] focus:outline-none"
              >
                {CHENNAI_ZONES.map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Time of Incident</label>
              <input
                type="datetime-local"
                value={occurredAt}
                onChange={(e) => setOccurredAt(e.target.value)}
                className="w-full rounded-md border border-slate-700 bg-[#0B111B] px-3 py-2 text-sm text-white focus:border-[#14B8A6] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Latitude</label>
              <input
                type="number"
                step="0.000001"
                value={latitude}
                onChange={(e) => setLatitude(Number(e.target.value))}
                className="w-full rounded-md border border-slate-700 bg-[#0B111B] px-3 py-2 font-[family-name:var(--font-mono)] text-sm tabular-nums text-white focus:border-[#14B8A6] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Longitude</label>
              <input
                type="number"
                step="0.000001"
                value={longitude}
                onChange={(e) => setLongitude(Number(e.target.value))}
                className="w-full rounded-md border border-slate-700 bg-[#0B111B] px-3 py-2 font-[family-name:var(--font-mono)] text-sm tabular-nums text-white focus:border-[#14B8A6] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Accident Type</label>
              <select
                value={accidentType}
                onChange={(e) => setAccidentType(e.target.value)}
                className="w-full rounded-md border border-slate-700 bg-[#0B111B] px-3 py-2 text-sm text-white focus:border-[#14B8A6] focus:outline-none"
              >
                <option value="head_on">Head-on collision</option>
                <option value="rollover">Vehicle rollover</option>
                <option value="two_wheeler">Two-wheeler crash</option>
                <option value="pedestrian">Pedestrian strike</option>
                <option value="highway_collision">Highway multi-vehicle</option>
                <option value="bus_collision">Bus / heavy vehicle</option>
                <option value="rear_end">Rear-end impact</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Number of Victims</label>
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
              <label className="mb-1 block text-xs text-slate-400">Visible Injury Category</label>
              <select
                value={injuryCategory}
                onChange={(e) => setInjuryCategory(e.target.value)}
                className="w-full rounded-md border border-slate-700 bg-[#0B111B] px-3 py-2 text-sm text-white focus:border-[#14B8A6] focus:outline-none"
              >
                <option value="head_spinal">Head / Spinal trauma</option>
                <option value="hemorrhage">Severe hemorrhage</option>
                <option value="polytrauma">Polytrauma / multi-system</option>
                <option value="chest_trauma">Chest / thoracic injury</option>
                <option value="fracture">Fracture / limb trauma</option>
                <option value="minor_laceration">Minor laceration</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Consciousness Status</label>
              <select
                value={consciousnessStatus}
                onChange={(e) => setConsciousnessStatus(e.target.value)}
                className="w-full rounded-md border border-slate-700 bg-[#0B111B] px-3 py-2 text-sm text-white focus:border-[#14B8A6] focus:outline-none"
              >
                <option value="unresponsive">Unresponsive / unconscious</option>
                <option value="semi_conscious">Semi-conscious</option>
                <option value="confused">Confused / disoriented</option>
                <option value="conscious">Conscious / alert</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Vehicle Condition</label>
              <select
                value={vehicleCondition}
                onChange={(e) => setVehicleCondition(e.target.value)}
                className="w-full rounded-md border border-slate-700 bg-[#0B111B] px-3 py-2 text-sm text-white focus:border-[#14B8A6] focus:outline-none"
              >
                <option value="trapped">Occupant trapped</option>
                <option value="severe_deformation">Severe deformation</option>
                <option value="moderate_damage">Moderate damage</option>
                <option value="minor_damage">Minor damage</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Reporter Contact (optional)</label>
              <input
                type="text"
                value={reporterContact}
                onChange={(e) => setReporterContact(e.target.value)}
                placeholder="+91-98XXX-XXXXX"
                className="w-full rounded-md border border-slate-700 bg-[#0B111B] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-[#14B8A6] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs text-slate-400">Optional Scene Image</label>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-500">
                  <Upload className="h-3.5 w-3.5" />
                  Choose Image
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleImageChange}
                    className="hidden"
                  />
                </label>
                {imageDataUrl && (
                  <span className="text-xs text-[#14B8A6]">Image attached (ready to log)</span>
                )}
              </div>
            </div>
          </div>

          {feedback && (
            <div
              role="alert"
              className={`rounded-md border px-3.5 py-2.5 text-xs ${
                feedback.type === 'ok'
                  ? 'border-[#14B8A6]/40 bg-[#14B8A6]/10 text-teal-200'
                  : 'border-[#DC2626]/40 bg-[#DC2626]/10 text-red-200'
              }`}
            >
              {feedback.message}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-md bg-[#DC2626] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#B91C1C] disabled:opacity-60 cursor-pointer"
          >
            {submitting ? 'Registering incident…' : 'Register Accident Incident'}
          </button>
        </form>

        {/* Map Pin Picker + Simulated CCTV/IoT Feeds */}
        <div className="flex flex-col gap-6 lg:col-span-6">
          <div className="rounded-xl border border-slate-800 bg-[#111926] p-5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">
                Simulated Detection Feeds (Hackathon Demo Only)
              </h3>
              <span className="text-[11px] font-medium text-[#D97706]">Not live hardware</span>
            </div>
            <p className="mb-4 text-xs leading-relaxed text-slate-400">
              No physical CCTV cameras or vehicle impact sensors are connected. These triggers
              demonstrate automated multi-source intake with confidence scoring and 60-second
              duplicate suppression.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => triggerSimulated('cctv_simulated')}
                className="flex items-center justify-center gap-2 rounded-md border border-slate-700 bg-[#0B111B] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:border-[#D97706] disabled:opacity-60 cursor-pointer"
              >
                <Camera className="h-4 w-4 text-[#D97706]" />
                Trigger Simulated CCTV
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => triggerSimulated('iot_simulated')}
                className="flex items-center justify-center gap-2 rounded-md border border-slate-700 bg-[#0B111B] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:border-[#14B8A6] disabled:opacity-60 cursor-pointer"
              >
                <Radio className="h-4 w-4 text-[#14B8A6]" />
                Trigger Simulated IoT Sensor
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs text-slate-400">
              Click anywhere on the map to pin coordinates:{' '}
              <span className="font-[family-name:var(--font-mono)] tabular-nums text-white">
                {latitude.toFixed(5)}, {longitude.toFixed(5)}
              </span>
            </p>
            <EmergencyMap
              accidents={accidents}
              ambulances={ambulances}
              hospitals={hospitals}
              heightClass="h-[370px]"
              pickLocationMode
              pickedCoords={{ lat: latitude, lng: longitude }}
              onPickCoords={(lat, lng) => {
                setLatitude(lat);
                setLongitude(lng);
                setSourceMode('gps');
              }}
              onSelectAccident={onSelectIncident}
              showFilters={false}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
