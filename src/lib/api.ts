import { authFetch } from './auth-client.ts';
import type {
  AccidentRecord,
  AmbulanceRecord,
  AssignmentRecord,
  DashboardSummary,
  EmergencyEventRecord,
  HospitalRecord,
  HospitalResourceRecord,
  LifecycleStage,
  PreAlertRecord,
  PreAlertStatus,
  TtdcCandidate,
  UserProfile,
  UserRole,
  ZoneAnalyticsRecord,
} from '../shared/types.ts';

export interface ReoptimizationAlert {
  accidentId: number;
  incidentCode: string;
  currentHospitalId: number;
  currentTtdcMin: number;
  suggestedHospitalName: string;
  suggestedAmbulanceCode: string;
  suggestedTtdcMin: number;
  savedMinutes: number;
}

export interface ExtendedDashboardSummary extends DashboardSummary {
  reoptimizationAlerts: ReoptimizationAlert[];
}

export interface AccidentWithAssignment extends AccidentRecord {
  activeAssignment: AssignmentRecord | null;
}

export interface HospitalWithResources extends HospitalRecord {
  resources: HospitalResourceRecord[];
}

export interface TtdcApiResult {
  optimal: TtdcCandidate | null;
  alternatives: TtdcCandidate[];
  rejected: TtdcCandidate[];
  selectionReason: string;
  nearestNaiveComparison: {
    nearestAmbulanceCode: string;
    nearestHospitalName: string;
    naiveTtdcMin: number;
    savedMinutes: number;
  } | null;
  solver: string;
  assumptions: string[];
}

export interface SeverityResult {
  severityLevel: 'critical' | 'high' | 'moderate' | 'low';
  severityScore: number;
  recommendedCapability: 'ALS' | 'BLS';
  requiredResources: string[];
  requiresBloodBank: boolean;
  requiresImaging: boolean;
  requiresIcu: boolean;
  assessmentExplanation: string;
  factors: { label: string; points: number; reason: string }[];
  modelVersion: string;
}

async function handleJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getMe: async () => handleJson<{ user: UserProfile }>(await authFetch('/api/auth/me')),
  updateRole: async (role: UserRole) =>
    handleJson<{ user: UserProfile }>(
      await authFetch('/api/auth/role', {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      }),
    ),
  getDashboardSummary: async () =>
    handleJson<ExtendedDashboardSummary>(await authFetch('/api/dashboard/summary')),
  getAccidents: async (filters?: { status?: string; severity?: string; zone?: string }) => {
    const params = new URLSearchParams();
    if (filters?.status) params.set('status', filters.status);
    if (filters?.severity) params.set('severity', filters.severity);
    if (filters?.zone) params.set('zone', filters.zone);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return handleJson<{ accidents: AccidentWithAssignment[] }>(await authFetch(`/api/accidents${qs}`));
  },
  getAccidentDetail: async (id: number) =>
    handleJson<{
      accident: AccidentRecord;
      patients: Array<{
        id: number;
        triageTag: string;
        estimatedAgeGroup: string;
        injurySummary: string;
        consciousness: string;
        systolicBp: number | null;
        heartRate: number | null;
        spo2: number | null;
        requiresBloodBank: boolean;
        requiresImaging: boolean;
        requiresIcu: boolean;
        severityLevel: string;
      }>;
      assignments: AssignmentRecord[];
      prealerts: PreAlertRecord[];
      events: EmergencyEventRecord[];
    }>(await authFetch(`/api/accidents/${id}`)),
  createAccident: async (payload: Record<string, unknown>) =>
    handleJson<{ accident: AccidentRecord; assessment: SeverityResult }>(
      await authFetch('/api/accidents', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    ),
  assessAccident: async (id: number, payload: Record<string, unknown>) =>
    handleJson<{ accident: AccidentRecord; assessment: SeverityResult }>(
      await authFetch(`/api/accidents/${id}/assess`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    ),
  optimizeAccident: async (id: number, opts: { commit: boolean; trafficMultiplier?: number }) =>
    handleJson<{
      optimization: TtdcApiResult;
      committed: boolean;
      assignment?: AssignmentRecord;
      prealert?: PreAlertRecord;
      accident?: AccidentRecord;
    }>(
      await authFetch(`/api/accidents/${id}/optimize`, {
        method: 'POST',
        body: JSON.stringify(opts),
      }),
    ),
  updateAccidentStatus: async (id: number, status: LifecycleStage, note?: string) =>
    handleJson<{ accident: AccidentRecord }>(
      await authFetch(`/api/accidents/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, note }),
      }),
    ),
  getAmbulances: async () =>
    handleJson<{ ambulances: AmbulanceRecord[] }>(await authFetch('/api/ambulances')),
  updateAmbulance: async (id: number, payload: Partial<AmbulanceRecord>) =>
    handleJson<{ ambulance: AmbulanceRecord; reoptimizationAlerts: ReoptimizationAlert[] }>(
      await authFetch(`/api/ambulances/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    ),
  getHospitals: async () =>
    handleJson<{ hospitals: HospitalWithResources[] }>(await authFetch('/api/hospitals')),
  updateHospital: async (id: number, payload: Record<string, unknown>) =>
    handleJson<{ hospital: HospitalRecord; reoptimizationAlerts: ReoptimizationAlert[] }>(
      await authFetch(`/api/hospitals/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    ),
  getPrealerts: async (hospitalId?: number) => {
    const qs = hospitalId ? `?hospitalId=${hospitalId}` : '';
    return handleJson<{ prealerts: PreAlertRecord[] }>(await authFetch(`/api/prealerts${qs}`));
  },
  updatePrealert: async (
    id: number,
    payload: { status?: PreAlertStatus; hospitalPrepMinutes?: number; notes?: string },
  ) =>
    handleJson<{ prealert: PreAlertRecord; reoptimizationAlerts: ReoptimizationAlert[] }>(
      await authFetch(`/api/prealerts/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    ),
  getAnalyticsZones: async () =>
    handleJson<{
      zones: ZoneAnalyticsRecord[];
      responseTrend: {
        incidentCode: string;
        zone: string;
        ttdcMin: number;
        targetMin: number;
        severity: string;
        isActual: boolean;
      }[];
      totalSimulated: number;
      totalLive: number;
    }>(await authFetch('/api/analytics/zones')),
  triggerDemoScenario: async (scenarioIndex: number) =>
    handleJson<{ accident: AccidentRecord; assessment: SeverityResult }>(
      await authFetch('/api/demo/trigger-scenario', {
        method: 'POST',
        body: JSON.stringify({ scenarioIndex }),
      }),
    ),
  resetDemo: async () =>
    handleJson<{ seeded: boolean; message: string }>(
      await authFetch('/api/demo/reset', {
        method: 'POST',
      }),
    ),
};
