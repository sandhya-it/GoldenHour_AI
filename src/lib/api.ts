import {
  getActiveSessionUser,
  localStore,
  updateActiveUserRole,
  type AccidentWithAssignment,
  type HospitalWithResources,
  type ReoptimizationAlert,
} from './local-store.ts';
import type {
  AmbulanceRecord,
  DashboardSummary,
  LifecycleStage,
  PreAlertRecord,
  PreAlertStatus,
  UserProfile,
  UserRole,
} from '../shared/types.ts';
import type { SeverityAssessmentResult } from '../engine/severity.ts';
import type { TtdcOptimizationResult } from '../engine/ttdc.ts';

export type { ReoptimizationAlert, AccidentWithAssignment, HospitalWithResources };
export type TtdcApiResult = TtdcOptimizationResult;
export type SeverityResult = SeverityAssessmentResult;

export interface ExtendedDashboardSummary extends DashboardSummary {
  reoptimizationAlerts: ReoptimizationAlert[];
}

export const api = {
  getMe: async (): Promise<{ user: UserProfile }> => {
    const user = getActiveSessionUser();
    if (!user) throw new Error('Authentication required. Please sign in.');
    return { user };
  },
  updateRole: async (role: UserRole): Promise<{ user: UserProfile }> => ({
    user: updateActiveUserRole(role),
  }),
  getDashboardSummary: async (): Promise<ExtendedDashboardSummary> =>
    localStore.getDashboardSummary(),
  getAccidents: async (filters?: {
    status?: string;
    severity?: string;
    zone?: string;
  }): Promise<{ accidents: AccidentWithAssignment[] }> => localStore.getAccidents(filters),
  getAccidentDetail: async (id: number) => localStore.getAccidentDetail(id),
  createAccident: async (payload: Record<string, unknown>) => localStore.createAccident(payload),
  assessAccident: async (id: number, payload: Record<string, unknown>) =>
    localStore.assessAccident(id, payload),
  optimizeAccident: async (id: number, opts: { commit: boolean; trafficMultiplier?: number }) =>
    localStore.optimizeAccident(id, opts),
  updateAccidentStatus: async (id: number, status: LifecycleStage, note?: string) =>
    localStore.updateAccidentStatus(id, status, note),
  getAmbulances: async (): Promise<{ ambulances: AmbulanceRecord[] }> =>
    localStore.getAmbulances(),
  updateAmbulance: async (id: number, payload: Partial<AmbulanceRecord>) =>
    localStore.updateAmbulance(id, payload),
  getHospitals: async (): Promise<{ hospitals: HospitalWithResources[] }> =>
    localStore.getHospitals(),
  updateHospital: async (id: number, payload: Record<string, unknown>) =>
    localStore.updateHospital(id, payload),
  getPrealerts: async (hospitalId?: number): Promise<{ prealerts: PreAlertRecord[] }> =>
    localStore.getPrealerts(hospitalId),
  updatePrealert: async (
    id: number,
    payload: { status?: PreAlertStatus; hospitalPrepMinutes?: number; notes?: string },
  ) => localStore.updatePrealert(id, payload),
  getAnalyticsZones: async () => localStore.getAnalyticsZones(),
  triggerDemoScenario: async (scenarioIndex: number) =>
    localStore.triggerDemoScenario(scenarioIndex),
  resetDemo: async () => localStore.resetDemo(),
};
