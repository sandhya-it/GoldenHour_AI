export type UserRole = 'control_room' | 'ambulance' | 'hospital';

export type SeverityLevel = 'critical' | 'high' | 'moderate' | 'low';

export type DetectionSource = 'manual' | 'gps' | 'cctv_simulated' | 'iot_simulated';

export type LifecycleStage =
  | 'detected'
  | 'assessed'
  | 'ambulance_assigned'
  | 'hospital_selected'
  | 'prealert_sent'
  | 'dispatched'
  | 'picked_up'
  | 'arrived'
  | 'definitive_care';

export const LIFECYCLE_STAGES: { key: LifecycleStage; label: string; shortLabel: string; step: number }[] = [
  { key: 'detected', label: 'Accident Detected', shortLabel: 'Detected', step: 1 },
  { key: 'assessed', label: 'Incident Assessed', shortLabel: 'Assessed', step: 2 },
  { key: 'ambulance_assigned', label: 'Ambulance Assigned', shortLabel: 'Ambulance', step: 3 },
  { key: 'hospital_selected', label: 'Hospital Selected', shortLabel: 'Hospital', step: 4 },
  { key: 'prealert_sent', label: 'Hospital Pre-Alert Sent', shortLabel: 'Pre-Alert', step: 5 },
  { key: 'dispatched', label: 'Ambulance Dispatched', shortLabel: 'Dispatched', step: 6 },
  { key: 'picked_up', label: 'Patient Picked Up', shortLabel: 'Picked Up', step: 7 },
  { key: 'arrived', label: 'Patient Arrived', shortLabel: 'Arrived', step: 8 },
  { key: 'definitive_care', label: 'Definitive Care Initiated', shortLabel: 'Care Started', step: 9 },
];

export type AmbulanceCapability = 'ALS' | 'BLS';
export type AmbulanceStatus =
  | 'available'
  | 'dispatched'
  | 'en_route_scene'
  | 'at_scene'
  | 'transporting'
  | 'maintenance';

export type PreAlertStatus = 'pending' | 'accepted' | 'preparing' | 'ready' | 'arrived';

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  assignedHospitalId: number | null;
  assignedAmbulanceId: number | null;
}

export interface HospitalRecord {
  id: number;
  code: string;
  name: string;
  zone: string;
  latitude: number;
  longitude: number;
  traumaBedsTotal: number;
  traumaBedsAvailable: number;
  icuBedsTotal: number;
  icuBedsAvailable: number;
  edCapacityPct: number;
  bloodBankAvailable: boolean;
  imagingAvailable: boolean;
  traumaTeamReady: boolean;
  prepDelayMinutes: number;
  capabilityLevel: string;
  phone: string;
  isSimulated: boolean;
  updatedAt: string;
}

export interface HospitalResourceRecord {
  id: number;
  hospitalId: number;
  resourceType: string;
  label: string;
  totalCount: number;
  availableCount: number;
  status: string;
  updatedAt: string;
}

export interface AmbulanceRecord {
  id: number;
  unitCode: string;
  callsign: string;
  capability: AmbulanceCapability;
  status: AmbulanceStatus;
  zone: string;
  latitude: number;
  longitude: number;
  mobilisationMinutes: number;
  equipment: string[];
  crewName: string;
  isSimulated: boolean;
  updatedAt: string;
}

export interface VitalsInput {
  systolicBp?: number | null;
  heartRate?: number | null;
  spo2?: number | null;
  respiratoryRate?: number | null;
}

export interface AccidentRecord {
  id: number;
  incidentCode: string;
  dedupeKey: string | null;
  source: DetectionSource;
  isSimulated: boolean;
  confidenceScore: number | null;
  accidentType: string;
  locationLabel: string;
  zone: string;
  latitude: number;
  longitude: number;
  victimCount: number;
  vehicleCondition: string;
  injuryCategory: string;
  consciousnessStatus: string;
  vitalsSummary: VitalsInput | null;
  reporterContact: string | null;
  imageDataUrl: string | null;
  severityLevel: SeverityLevel;
  severityScore: number;
  recommendedCapability: AmbulanceCapability;
  requiredResources: string[];
  assessmentExplanation: string;
  status: LifecycleStage;
  occurredAt: string;
  detectedAt: string;
  assessedAt: string | null;
  dispatchedAt: string | null;
  pickedUpAt: string | null;
  arrivedAt: string | null;
  definitiveCareAt: string | null;
  estimatedTtdcMin: number | null;
  actualTtdcMin: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface TtdcCandidate {
  ambulanceId: number;
  ambulanceCode: string;
  ambulanceCapability: AmbulanceCapability;
  hospitalId: number;
  hospitalName: string;
  hospitalCapability: string;
  distanceToSceneKm: number;
  distanceToHospitalKm: number;
  tDispatchMin: number;
  tSceneMin: number;
  tTransportMin: number;
  tReadinessMin: number;
  totalTtdcMin: number;
  feasible: boolean;
  rejectionReason?: string;
  equipmentMatch: boolean;
}

export interface AssignmentRecord {
  id: number;
  accidentId: number;
  ambulanceId: number;
  hospitalId: number;
  tDispatchMin: number;
  tSceneMin: number;
  tTransportMin: number;
  tReadinessMin: number;
  totalTtdcMin: number;
  isActive: boolean;
  selectionReason: string;
  alternativesJson: TtdcCandidate[];
  rejectedJson: TtdcCandidate[];
  reoptimizedFromId: number | null;
  createdAt: string;
  updatedAt: string;
  ambulance?: AmbulanceRecord;
  hospital?: HospitalRecord;
}

export interface PreAlertRecord {
  id: number;
  accidentId: number;
  assignmentId: number;
  hospitalId: number;
  ambulanceId: number;
  severityLevel: SeverityLevel;
  victimCount: number;
  preliminaryInfo: string;
  etaMinutes: number;
  requiredResources: string[];
  requiresBloodBank: boolean;
  requiresImaging: boolean;
  status: PreAlertStatus;
  hospitalPrepMinutes: number;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  incidentCode?: string;
  locationLabel?: string;
  accidentStatus?: LifecycleStage;
  ambulanceCode?: string;
  hospitalName?: string;
}

export interface EmergencyEventRecord {
  id: number;
  accidentId: number;
  stage: string;
  actorRole: string;
  actorName: string;
  message: string;
  metadataJson: Record<string, unknown> | null;
  createdAt: string;
  incidentCode?: string;
}

export interface ZoneAnalyticsRecord {
  zone: string;
  centerLat: number;
  centerLng: number;
  incidentCount: number;
  criticalCount: number;
  avgTtdcMin: number;
  goldenHourCompliancePct: number;
  nearestHospitalKm: number;
  nearestAmbulanceKm: number;
  coverageGapScore: number;
  recommendedAction: string;
}

export interface DashboardSummary {
  totalAccidents: number;
  activeEmergencies: number;
  availableAmbulances: number;
  respondingAmbulances: number;
  totalAmbulances: number;
  availableHospitals: number;
  totalHospitals: number;
  criticalPatients: number;
  avgTtdcMin: number;
  goldenHourSuccessRate: number;
  completedIncidents: number;
  severityDistribution: { severity: string; count: number }[];
  ambulanceBreakdown: { status: string; count: number }[];
  hospitalReadiness: HospitalRecord[];
  recentEvents: EmergencyEventRecord[];
}
