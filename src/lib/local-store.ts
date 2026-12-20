import { assessIncidentSeverity, type SeverityAssessmentResult } from '../engine/severity.ts';
import { haversineKm, optimizeTtdc, type TtdcOptimizationResult } from '../engine/ttdc.ts';
import type {
  AccidentRecord,
  AmbulanceCapability,
  AmbulanceRecord,
  AmbulanceStatus,
  AssignmentRecord,
  DetectionSource,
  EmergencyEventRecord,
  HospitalRecord,
  HospitalResourceRecord,
  LifecycleStage,
  PreAlertRecord,
  PreAlertStatus,
  SeverityLevel,
  UserProfile,
  UserRole,
  VitalsInput,
  ZoneAnalyticsRecord,
} from '../shared/types.ts';

const DB_KEY = 'goldenhour_ai_data_v1';
const USERS_KEY = 'goldenhour_ai_users_v1';
const ACTIVE_USER_KEY = 'goldenhour_ai_active_user_v1';

interface StoredUser extends UserProfile {
  passwordHash: string;
}

interface PatientRecord {
  id: number;
  accidentId: number;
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
}

interface LocalDatabase {
  nextIds: {
    user: number;
    hospital: number;
    resource: number;
    ambulance: number;
    accident: number;
    patient: number;
    assignment: number;
    prealert: number;
    event: number;
  };
  hospitals: HospitalRecord[];
  hospitalResources: HospitalResourceRecord[];
  ambulances: AmbulanceRecord[];
  accidents: AccidentRecord[];
  patients: PatientRecord[];
  assignments: AssignmentRecord[];
  prealerts: PreAlertRecord[];
  events: EmergencyEventRecord[];
}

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

export interface AccidentWithAssignment extends AccidentRecord {
  activeAssignment: AssignmentRecord | null;
}

export interface HospitalWithResources extends HospitalRecord {
  resources: HospitalResourceRecord[];
}

const CHENNAI_HOSPITALS = [
  {
    code: 'HOSP-RGGGH',
    name: 'Rajiv Gandhi Govt General Hospital',
    zone: 'Central Chennai',
    latitude: 13.0819,
    longitude: 80.2768,
    traumaBedsTotal: 14,
    traumaBedsAvailable: 4,
    icuBedsTotal: 22,
    icuBedsAvailable: 5,
    edCapacityPct: 48,
    bloodBankAvailable: true,
    imagingAvailable: true,
    traumaTeamReady: true,
    prepDelayMinutes: 11.5,
    capabilityLevel: 'Level 1 Trauma',
    phone: '+91-44-25305000',
  },
  {
    code: 'HOSP-APOLLO',
    name: 'Apollo Main Hospital, Greams Rd',
    zone: 'Thousand Lights',
    latitude: 13.0631,
    longitude: 80.2516,
    traumaBedsTotal: 12,
    traumaBedsAvailable: 5,
    icuBedsTotal: 18,
    icuBedsAvailable: 6,
    edCapacityPct: 72,
    bloodBankAvailable: true,
    imagingAvailable: true,
    traumaTeamReady: true,
    prepDelayMinutes: 4.5,
    capabilityLevel: 'Level 1 Trauma',
    phone: '+91-44-28290200',
  },
  {
    code: 'HOSP-MIOT',
    name: 'MIOT International, Manapakkam',
    zone: 'Guindy West',
    latitude: 13.0213,
    longitude: 80.1846,
    traumaBedsTotal: 10,
    traumaBedsAvailable: 4,
    icuBedsTotal: 16,
    icuBedsAvailable: 4,
    edCapacityPct: 68,
    bloodBankAvailable: true,
    imagingAvailable: true,
    traumaTeamReady: true,
    prepDelayMinutes: 5.5,
    capabilityLevel: 'Level 1 Trauma',
    phone: '+91-44-42002288',
  },
  {
    code: 'HOSP-STANLEY',
    name: 'Stanley Medical College Hospital',
    zone: 'North Chennai',
    latitude: 13.1067,
    longitude: 80.2877,
    traumaBedsTotal: 10,
    traumaBedsAvailable: 2,
    icuBedsTotal: 12,
    icuBedsAvailable: 1,
    edCapacityPct: 34,
    bloodBankAvailable: false,
    imagingAvailable: true,
    traumaTeamReady: false,
    prepDelayMinutes: 14.0,
    capabilityLevel: 'Level 2 Trauma',
    phone: '+91-44-25281351',
  },
  {
    code: 'HOSP-FORTIS',
    name: 'Fortis Malar Hospital, Adyar',
    zone: 'South Chennai',
    latitude: 13.0067,
    longitude: 80.2571,
    traumaBedsTotal: 8,
    traumaBedsAvailable: 3,
    icuBedsTotal: 10,
    icuBedsAvailable: 3,
    edCapacityPct: 60,
    bloodBankAvailable: true,
    imagingAvailable: true,
    traumaTeamReady: true,
    prepDelayMinutes: 6.5,
    capabilityLevel: 'Level 2 Trauma',
    phone: '+91-44-42892222',
  },
  {
    code: 'HOSP-SRMC',
    name: 'Sri Ramachandra Medical Centre',
    zone: 'Porur West',
    latitude: 13.0382,
    longitude: 80.1444,
    traumaBedsTotal: 12,
    traumaBedsAvailable: 6,
    icuBedsTotal: 18,
    icuBedsAvailable: 7,
    edCapacityPct: 78,
    bloodBankAvailable: true,
    imagingAvailable: true,
    traumaTeamReady: true,
    prepDelayMinutes: 5.0,
    capabilityLevel: 'Level 1 Trauma',
    phone: '+91-44-24768027',
  },
];

const CHENNAI_AMBULANCES: Omit<AmbulanceRecord, 'id' | 'isSimulated' | 'updatedAt'>[] = [
  {
    unitCode: 'AMB-101',
    callsign: 'Apex-1 Central',
    capability: 'ALS',
    status: 'available',
    zone: 'Central Chennai',
    latitude: 13.0732,
    longitude: 80.2609,
    mobilisationMinutes: 1.8,
    equipment: ['Ventilator', 'Defibrillator', 'Blood Cooler', 'Spinal Board', 'Trauma Kit'],
    crewName: 'Dr. Kavitha R. / EMT Selvam',
  },
  {
    unitCode: 'AMB-102',
    callsign: 'Corridor-2 Guindy',
    capability: 'ALS',
    status: 'available',
    zone: 'Guindy West',
    latitude: 13.0102,
    longitude: 80.2156,
    mobilisationMinutes: 2.0,
    equipment: ['Ventilator', 'Defibrillator', 'Airway Kit', 'Spinal Board'],
    crewName: 'Paramedic Karthik N. / EMT Bala',
  },
  {
    unitCode: 'AMB-103',
    callsign: 'Coastal-3 Adyar',
    capability: 'BLS',
    status: 'available',
    zone: 'South Chennai',
    latitude: 13.0012,
    longitude: 80.2565,
    mobilisationMinutes: 1.6,
    equipment: ['Oxygen Cylinder', 'AED', 'Splinting Kit', 'First Aid'],
    crewName: 'EMT Suresh P. / Driver Manoj',
  },
  {
    unitCode: 'AMB-104',
    callsign: 'Harbour-4 North',
    capability: 'ALS',
    status: 'available',
    zone: 'North Chennai',
    latitude: 13.1185,
    longitude: 80.2812,
    mobilisationMinutes: 2.4,
    equipment: ['Ventilator', 'Defibrillator', 'Suction Unit', 'Trauma Kit'],
    crewName: 'Paramedic Deepa V. / EMT Arul',
  },
  {
    unitCode: 'AMB-105',
    callsign: 'Express-5 OMR',
    capability: 'ALS',
    status: 'available',
    zone: 'OMR Corridor',
    latitude: 12.9516,
    longitude: 80.2412,
    mobilisationMinutes: 2.2,
    equipment: ['Ventilator', 'Defibrillator', 'Cardiac Monitor', 'Trauma Kit'],
    crewName: 'Dr. Vignesh K. / EMT Surya',
  },
  {
    unitCode: 'AMB-106',
    callsign: 'Bypass-6 Porur',
    capability: 'ALS',
    status: 'available',
    zone: 'Porur West',
    latitude: 13.0358,
    longitude: 80.1567,
    mobilisationMinutes: 2.1,
    equipment: ['Ventilator', 'Defibrillator', 'Airway Kit', 'Spinal Board'],
    crewName: 'Paramedic Nithya S. / EMT Vijay',
  },
  {
    unitCode: 'AMB-107',
    callsign: 'Metro-7 Koyambedu',
    capability: 'BLS',
    status: 'available',
    zone: 'Koyambedu Hub',
    latitude: 13.0694,
    longitude: 80.1948,
    mobilisationMinutes: 1.9,
    equipment: ['Oxygen Cylinder', 'AED', 'Immobilisation Kit'],
    crewName: 'EMT Prakash D. / Driver Kumar',
  },
  {
    unitCode: 'AMB-108',
    callsign: 'South-8 Velachery',
    capability: 'BLS',
    status: 'available',
    zone: 'Velachery',
    latitude: 12.9815,
    longitude: 80.218,
    mobilisationMinutes: 2.0,
    equipment: ['Oxygen Cylinder', 'AED', 'Burn Dressing', 'Splinting Kit'],
    crewName: 'EMT Meena L. / Driver Ravi',
  },
  {
    unitCode: 'AMB-109',
    callsign: 'Reserve-9 Tambaram',
    capability: 'ALS',
    status: 'maintenance',
    zone: 'South GST',
    latitude: 12.9249,
    longitude: 80.1275,
    mobilisationMinutes: 3.5,
    equipment: ['Ventilator', 'Defibrillator', 'Trauma Kit'],
    crewName: 'Standby Crew C',
  },
];

const CHENNAI_ACCIDENTS: Array<{
  incidentCode: string;
  source: DetectionSource;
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
  vitalsSummary: VitalsInput;
  reporterContact: string;
  status: LifecycleStage;
  minutesAgo: number;
  actualTtdcMin?: number;
}> = [
  {
    incidentCode: 'INC-2026-001',
    source: 'cctv_simulated',
    confidenceScore: 0.94,
    accidentType: 'head_on',
    locationLabel: 'Kathipara Flyover North Ramp, Guindy',
    zone: 'Guindy West',
    latitude: 13.0079,
    longitude: 80.2032,
    victimCount: 2,
    vehicleCondition: 'severe_deformation',
    injuryCategory: 'head_spinal',
    consciousnessStatus: 'unresponsive',
    vitalsSummary: { systolicBp: 86, heartRate: 128, spo2: 89 },
    reporterContact: 'Sim-CCTV CAM-GUINDY-04',
    status: 'dispatched',
    minutesAgo: 18,
  },
  {
    incidentCode: 'INC-2026-002',
    source: 'iot_simulated',
    confidenceScore: 0.91,
    accidentType: 'rollover',
    locationLabel: 'OMR IT Corridor near Sholinganallur Signal',
    zone: 'OMR Corridor',
    latitude: 12.901,
    longitude: 80.2279,
    victimCount: 3,
    vehicleCondition: 'trapped',
    injuryCategory: 'polytrauma',
    consciousnessStatus: 'confused',
    vitalsSummary: { systolicBp: 94, heartRate: 118, spo2: 92 },
    reporterContact: 'Sim-IoT Crash-Sensor #8821',
    status: 'prealert_sent',
    minutesAgo: 14,
  },
  {
    incidentCode: 'INC-2026-003',
    source: 'manual',
    confidenceScore: null,
    accidentType: 'two_wheeler',
    locationLabel: 'Anna Salai near LIC Metro Junction',
    zone: 'Thousand Lights',
    latitude: 13.0604,
    longitude: 80.2647,
    victimCount: 1,
    vehicleCondition: 'moderate_damage',
    injuryCategory: 'fracture',
    consciousnessStatus: 'conscious',
    vitalsSummary: { systolicBp: 118, heartRate: 92, spo2: 97 },
    reporterContact: '+91-98401-22019',
    status: 'detected',
    minutesAgo: 5,
  },
  {
    incidentCode: 'INC-2026-004',
    source: 'gps',
    confidenceScore: null,
    accidentType: 'pedestrian',
    locationLabel: 'Koyambedu CMBT Arterial Crossing',
    zone: 'Koyambedu Hub',
    latitude: 13.0714,
    longitude: 80.2006,
    victimCount: 1,
    vehicleCondition: 'moderate_damage',
    injuryCategory: 'hemorrhage',
    consciousnessStatus: 'semi_conscious',
    vitalsSummary: { systolicBp: 88, heartRate: 124, spo2: 91 },
    reporterContact: '+91-94440-11820',
    status: 'assessed',
    minutesAgo: 9,
  },
  {
    incidentCode: 'INC-2026-005',
    source: 'manual',
    confidenceScore: null,
    accidentType: 'highway_collision',
    locationLabel: 'Velachery Bypass near Vijayanagar',
    zone: 'Velachery',
    latitude: 12.9788,
    longitude: 80.2208,
    victimCount: 2,
    vehicleCondition: 'severe_deformation',
    injuryCategory: 'chest_trauma',
    consciousnessStatus: 'confused',
    vitalsSummary: { systolicBp: 98, heartRate: 114, spo2: 93 },
    reporterContact: '+91-97890-44512',
    status: 'definitive_care',
    minutesAgo: 92,
    actualTtdcMin: 31.4,
  },
  {
    incidentCode: 'INC-2026-006',
    source: 'cctv_simulated',
    confidenceScore: 0.89,
    accidentType: 'two_wheeler',
    locationLabel: 'Marina Beach Service Road, Triplicane',
    zone: 'Central Chennai',
    latitude: 13.0537,
    longitude: 80.2819,
    victimCount: 1,
    vehicleCondition: 'minor_damage',
    injuryCategory: 'minor_laceration',
    consciousnessStatus: 'conscious',
    vitalsSummary: { systolicBp: 122, heartRate: 84, spo2: 98 },
    reporterContact: 'Sim-CCTV CAM-MARINA-11',
    status: 'definitive_care',
    minutesAgo: 120,
    actualTtdcMin: 24.8,
  },
  {
    incidentCode: 'INC-2026-007',
    source: 'iot_simulated',
    confidenceScore: 0.96,
    accidentType: 'head_on',
    locationLabel: 'Porur Mount-Poonamallee High Road',
    zone: 'Porur West',
    latitude: 13.0345,
    longitude: 80.1631,
    victimCount: 2,
    vehicleCondition: 'severe_deformation',
    injuryCategory: 'head_spinal',
    consciousnessStatus: 'unresponsive',
    vitalsSummary: { systolicBp: 84, heartRate: 134, spo2: 88 },
    reporterContact: 'Sim-IoT Airbag-Telemetry #4410',
    status: 'definitive_care',
    minutesAgo: 145,
    actualTtdcMin: 34.2,
  },
  {
    incidentCode: 'INC-2026-008',
    source: 'manual',
    confidenceScore: null,
    accidentType: 'bus_collision',
    locationLabel: 'Royapuram Kamarajar Salai Port Gate',
    zone: 'North Chennai',
    latitude: 13.1121,
    longitude: 80.2951,
    victimCount: 4,
    vehicleCondition: 'severe_deformation',
    injuryCategory: 'polytrauma',
    consciousnessStatus: 'confused',
    vitalsSummary: { systolicBp: 92, heartRate: 121, spo2: 90 },
    reporterContact: '+91-98409-33108',
    status: 'definitive_care',
    minutesAgo: 185,
    actualTtdcMin: 52.6,
  },
  {
    incidentCode: 'INC-2026-009',
    source: 'gps',
    confidenceScore: null,
    accidentType: 'rear_end',
    locationLabel: 'Adyar LB Road Signal',
    zone: 'South Chennai',
    latitude: 13.0044,
    longitude: 80.2528,
    victimCount: 1,
    vehicleCondition: 'moderate_damage',
    injuryCategory: 'fracture',
    consciousnessStatus: 'conscious',
    vitalsSummary: { systolicBp: 116, heartRate: 89, spo2: 98 },
    reporterContact: '+91-99402-77611',
    status: 'definitive_care',
    minutesAgo: 215,
    actualTtdcMin: 27.5,
  },
  {
    incidentCode: 'INC-2026-010',
    source: 'cctv_simulated',
    confidenceScore: 0.87,
    accidentType: 'two_wheeler',
    locationLabel: 'T. Nagar Usman Road Flyover Approach',
    zone: 'Thousand Lights',
    latitude: 13.0418,
    longitude: 80.2341,
    victimCount: 2,
    vehicleCondition: 'moderate_damage',
    injuryCategory: 'polytrauma',
    consciousnessStatus: 'semi_conscious',
    vitalsSummary: { systolicBp: 99, heartRate: 109, spo2: 94 },
    reporterContact: 'Sim-CCTV CAM-TNAGAR-07',
    status: 'definitive_care',
    minutesAgo: 245,
    actualTtdcMin: 29.1,
  },
  {
    incidentCode: 'INC-2026-011',
    source: 'iot_simulated',
    confidenceScore: 0.92,
    accidentType: 'highway_collision',
    locationLabel: 'Ambattur Industrial Estate Main Road',
    zone: 'Koyambedu Hub',
    latitude: 13.0982,
    longitude: 80.1618,
    victimCount: 2,
    vehicleCondition: 'severe_deformation',
    injuryCategory: 'chest_trauma',
    consciousnessStatus: 'confused',
    vitalsSummary: { systolicBp: 91, heartRate: 117, spo2: 92 },
    reporterContact: 'Sim-IoT Impact-Node #2093',
    status: 'definitive_care',
    minutesAgo: 280,
    actualTtdcMin: 63.4,
  },
  {
    incidentCode: 'INC-2026-012',
    source: 'manual',
    confidenceScore: null,
    accidentType: 'rear_end',
    locationLabel: 'OMR Perungudi Toll Plaza Southbound',
    zone: 'OMR Corridor',
    latitude: 12.9612,
    longitude: 80.2441,
    victimCount: 1,
    vehicleCondition: 'minor_damage',
    injuryCategory: 'minor_laceration',
    consciousnessStatus: 'conscious',
    vitalsSummary: { systolicBp: 124, heartRate: 81, spo2: 99 },
    reporterContact: '+91-98840-66201',
    status: 'definitive_care',
    minutesAgo: 310,
    actualTtdcMin: 38.0,
  },
];

const DEMO_SCENARIOS = [
  {
    source: 'cctv_simulated' as const,
    confidenceScore: 0.95,
    accidentType: 'head_on',
    locationLabel: 'Anna Salai Teynampet Signal (Live Demo Trigger)',
    zone: 'Thousand Lights',
    latitude: 13.0419,
    longitude: 80.2508,
    victimCount: 2,
    vehicleCondition: 'severe_deformation',
    injuryCategory: 'head_spinal',
    consciousnessStatus: 'unresponsive',
    vitalsSummary: { systolicBp: 85, heartRate: 131, spo2: 88 },
    reporterContact: 'Sim-CCTV CAM-TEYNAMPET-02',
  },
  {
    source: 'iot_simulated' as const,
    confidenceScore: 0.93,
    accidentType: 'rollover',
    locationLabel: 'OMR Thiruvanmiyur Junction (Live Demo Trigger)',
    zone: 'South Chennai',
    latitude: 12.9834,
    longitude: 80.2591,
    victimCount: 3,
    vehicleCondition: 'trapped',
    injuryCategory: 'polytrauma',
    consciousnessStatus: 'semi_conscious',
    vitalsSummary: { systolicBp: 92, heartRate: 122, spo2: 91 },
    reporterContact: 'Sim-IoT Impact-Node #7742',
  },
];

function checkNeedsBloodBank(resources: string[]): boolean {
  return resources.some((r) => r.toLowerCase().includes('blood'));
}

function checkNeedsImaging(resources: string[]): boolean {
  return resources.some((r) => r.toLowerCase().includes('imaging') || r.toLowerCase().includes('ct'));
}

function checkNeedsIcu(resources: string[]): boolean {
  return resources.some((r) => r.toLowerCase().includes('icu'));
}

function generateIncidentCode(): string {
  const suffix = String(Date.now()).slice(-5);
  const rand = Math.floor(10 + Math.random() * 89);
  return `INC-2026-${suffix}${rand}`;
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function randomSaltHex(): string {
  const arr = new Uint8Array(16);
  crypto.getRandomValues(arr);
  return Array.from(arr)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hashPasswordLocal(password: string, existingSalt?: string): Promise<string> {
  const salt = existingSalt ?? randomSaltHex();
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: encoder.encode(salt),
      iterations: 100_000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256,
  );
  return `pbkdf2:${salt}:${toHex(bits)}`;
}

async function verifyPasswordLocal(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'pbkdf2') return false;
  const [, salt, originalHex] = parts;
  const candidate = await hashPasswordLocal(password, salt);
  const candidateHex = candidate.split(':')[2];
  if (!candidateHex || candidateHex.length !== originalHex.length) return false;
  let diff = 0;
  for (let i = 0; i < candidateHex.length; i++) {
    diff |= candidateHex.charCodeAt(i) ^ originalHex.charCodeAt(i);
  }
  return diff === 0;
}

function toPublicUser(u: StoredUser): UserProfile {
  return {
    id: u.id,
    uid: u.uid,
    email: u.email,
    displayName: u.displayName,
    role: u.role,
    assignedHospitalId: u.assignedHospitalId,
    assignedAmbulanceId: u.assignedAmbulanceId,
  };
}

function loadUsers(): StoredUser[] {
  try {
    const raw = localStorage.getItem(USERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveUsers(users: StoredUser[]): void {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

export function getActiveSessionUser(): UserProfile | null {
  try {
    const uid = localStorage.getItem(ACTIVE_USER_KEY);
    if (!uid) return null;
    const found = loadUsers().find((u) => u.uid === uid);
    return found ? toPublicUser(found) : null;
  } catch {
    return null;
  }
}

export function clearActiveSession(): void {
  localStorage.removeItem(ACTIVE_USER_KEY);
}

export async function registerLocalUser(input: {
  displayName: string;
  email: string;
  password: string;
  role: UserRole;
}): Promise<UserProfile> {
  const displayName = input.displayName.trim();
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (displayName.length < 2) {
    throw new Error('Name must be at least 2 characters.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Enter a valid email address.');
  }
  if (password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }

  const users = loadUsers();
  if (users.some((u) => u.email === email)) {
    throw new Error('An account with this email already exists. Switch to Sign In instead.');
  }

  const passwordHash = await hashPasswordLocal(password);
  const newUser: StoredUser = {
    id: users.length > 0 ? Math.max(...users.map((u) => u.id)) + 1 : 1,
    uid: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    email,
    displayName,
    role: input.role,
    assignedHospitalId: null,
    assignedAmbulanceId: null,
    passwordHash,
  };

  users.push(newUser);
  saveUsers(users);
  localStorage.setItem(ACTIVE_USER_KEY, newUser.uid);
  ensureSeededDb();
  return toPublicUser(newUser);
}

export async function loginLocalUser(input: {
  email: string;
  password: string;
}): Promise<UserProfile> {
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Enter a valid email address.');
  }
  if (!password) {
    throw new Error('Enter your password.');
  }

  const users = loadUsers();
  const account = users.find((u) => u.email === email);
  if (!account) {
    throw new Error('No account found with this email. Switch to Create Account to sign up.');
  }
  const ok = await verifyPasswordLocal(password, account.passwordHash);
  if (!ok) {
    throw new Error('Incorrect password. Please try again.');
  }

  localStorage.setItem(ACTIVE_USER_KEY, account.uid);
  ensureSeededDb();
  return toPublicUser(account);
}

export function updateActiveUserRole(role: UserRole): UserProfile {
  const current = getActiveSessionUser();
  if (!current) throw new Error('Please sign in first.');
  const users = loadUsers();
  const idx = users.findIndex((u) => u.uid === current.uid);
  if (idx < 0) throw new Error('Account not found.');
  users[idx] = { ...users[idx], role };
  saveUsers(users);
  return toPublicUser(users[idx]);
}

function buildSeededDb(): LocalDatabase {
  const nowIso = new Date().toISOString();
  const nowMs = Date.now();
  const db: LocalDatabase = {
    nextIds: {
      user: 1,
      hospital: 1,
      resource: 1,
      ambulance: 1,
      accident: 1,
      patient: 1,
      assignment: 1,
      prealert: 1,
      event: 1,
    },
    hospitals: [],
    hospitalResources: [],
    ambulances: [],
    accidents: [],
    patients: [],
    assignments: [],
    prealerts: [],
    events: [],
  };

  for (const h of CHENNAI_HOSPITALS) {
    const id = db.nextIds.hospital++;
    db.hospitals.push({ id, ...h, isSimulated: true, updatedAt: nowIso });
    db.hospitalResources.push(
      {
        id: db.nextIds.resource++,
        hospitalId: id,
        resourceType: 'trauma_bay',
        label: 'Trauma Resuscitation Bays',
        totalCount: h.traumaBedsTotal,
        availableCount: h.traumaBedsAvailable,
        status: h.traumaBedsAvailable > 0 ? 'ready' : 'full',
        updatedAt: nowIso,
      },
      {
        id: db.nextIds.resource++,
        hospitalId: id,
        resourceType: 'icu',
        label: 'ICU Ventilator Beds',
        totalCount: h.icuBedsTotal,
        availableCount: h.icuBedsAvailable,
        status: h.icuBedsAvailable > 0 ? 'ready' : 'full',
        updatedAt: nowIso,
      },
      {
        id: db.nextIds.resource++,
        hospitalId: id,
        resourceType: 'blood_bank',
        label: 'Blood Bank (O- / Cross-Match)',
        totalCount: 1,
        availableCount: h.bloodBankAvailable ? 1 : 0,
        status: h.bloodBankAvailable ? 'ready' : 'unavailable',
        updatedAt: nowIso,
      },
      {
        id: db.nextIds.resource++,
        hospitalId: id,
        resourceType: 'imaging',
        label: 'CT / Trauma Imaging Suite',
        totalCount: 1,
        availableCount: h.imagingAvailable ? 1 : 0,
        status: h.imagingAvailable ? 'ready' : 'unavailable',
        updatedAt: nowIso,
      },
    );
  }

  for (const a of CHENNAI_AMBULANCES) {
    db.ambulances.push({
      id: db.nextIds.ambulance++,
      ...a,
      isSimulated: true,
      updatedAt: nowIso,
    });
  }

  for (let i = 0; i < CHENNAI_ACCIDENTS.length; i++) {
    const raw = CHENNAI_ACCIDENTS[i];
    const assessment = assessIncidentSeverity({
      victimCount: raw.victimCount,
      injuryCategory: raw.injuryCategory,
      accidentType: raw.accidentType,
      vehicleCondition: raw.vehicleCondition,
      consciousnessStatus: raw.consciousnessStatus,
      vitals: raw.vitalsSummary,
    });

    const occurredAt = new Date(nowMs - raw.minutesAgo * 60_000);
    const detectedAt = new Date(occurredAt.getTime() + 30_000);
    const isPastDetected = raw.status !== 'detected';
    const isCompleted = raw.status === 'definitive_care';
    const isActiveAssigned = raw.status === 'dispatched' || raw.status === 'prealert_sent';

    const opt = optimizeTtdc(
      {
        latitude: raw.latitude,
        longitude: raw.longitude,
        victimCount: raw.victimCount,
        severityLevel: assessment.severityLevel,
        recommendedCapability: assessment.recommendedCapability,
        requiresBloodBank: assessment.requiresBloodBank,
        requiresImaging: assessment.requiresImaging,
        requiresIcu: assessment.requiresIcu,
      },
      db.ambulances.map((a) => ({
        id: a.id,
        unitCode: a.unitCode,
        capability: a.capability,
        status: isCompleted ? 'available' : a.status,
        latitude: a.latitude,
        longitude: a.longitude,
        mobilisationMinutes: a.mobilisationMinutes,
        equipment: a.equipment,
      })),
      db.hospitals.map((h) => ({
        id: h.id,
        name: h.name,
        latitude: h.latitude,
        longitude: h.longitude,
        traumaBedsAvailable: h.traumaBedsAvailable,
        icuBedsAvailable: h.icuBedsAvailable,
        edCapacityPct: h.edCapacityPct,
        bloodBankAvailable: h.bloodBankAvailable,
        imagingAvailable: h.imagingAvailable,
        traumaTeamReady: h.traumaTeamReady,
        prepDelayMinutes: h.prepDelayMinutes,
        capabilityLevel: h.capabilityLevel,
      })),
    );

    const accId = db.nextIds.accident++;
    const actualTtdc = raw.actualTtdcMin ?? null;
    const estTtdc = opt.optimal?.totalTtdcMin ?? null;

    db.accidents.push({
      id: accId,
      incidentCode: raw.incidentCode,
      dedupeKey: `seed-${raw.incidentCode}`,
      source: raw.source,
      isSimulated: true,
      confidenceScore: raw.confidenceScore,
      accidentType: raw.accidentType,
      locationLabel: raw.locationLabel,
      zone: raw.zone,
      latitude: raw.latitude,
      longitude: raw.longitude,
      victimCount: raw.victimCount,
      vehicleCondition: raw.vehicleCondition,
      injuryCategory: raw.injuryCategory,
      consciousnessStatus: raw.consciousnessStatus,
      vitalsSummary: raw.vitalsSummary,
      reporterContact: raw.reporterContact,
      imageDataUrl: null,
      severityLevel: assessment.severityLevel,
      severityScore: assessment.severityScore,
      recommendedCapability: assessment.recommendedCapability,
      requiredResources: assessment.requiredResources,
      assessmentExplanation: assessment.assessmentExplanation,
      status: raw.status,
      occurredAt: occurredAt.toISOString(),
      detectedAt: detectedAt.toISOString(),
      assessedAt: isPastDetected ? new Date(detectedAt.getTime() + 45_000).toISOString() : null,
      dispatchedAt:
        raw.status === 'dispatched' || isCompleted
          ? new Date(detectedAt.getTime() + 120_000).toISOString()
          : null,
      pickedUpAt: isCompleted ? new Date(detectedAt.getTime() + 11 * 60_000).toISOString() : null,
      arrivedAt: isCompleted ? new Date(detectedAt.getTime() + 24 * 60_000).toISOString() : null,
      definitiveCareAt: isCompleted
        ? new Date(detectedAt.getTime() + (actualTtdc ?? 30) * 60_000).toISOString()
        : null,
      estimatedTtdcMin: estTtdc,
      actualTtdcMin: actualTtdc,
      createdAt: detectedAt.toISOString(),
      updatedAt: detectedAt.toISOString(),
    });

    db.patients.push({
      id: db.nextIds.patient++,
      accidentId: accId,
      triageTag:
        assessment.severityLevel === 'critical'
          ? 'RED'
          : assessment.severityLevel === 'high'
            ? 'ORANGE'
            : assessment.severityLevel === 'moderate'
              ? 'YELLOW'
              : 'GREEN',
      estimatedAgeGroup: i % 2 === 0 ? 'Adult (25-45)' : 'Young Adult (18-30)',
      injurySummary: `${raw.injuryCategory.replace(/_/g, ' ')} (${raw.accidentType.replace(/_/g, ' ')})`,
      consciousness: raw.consciousnessStatus,
      systolicBp: raw.vitalsSummary.systolicBp ?? null,
      heartRate: raw.vitalsSummary.heartRate ?? null,
      spo2: raw.vitalsSummary.spo2 ?? null,
      requiresBloodBank: assessment.requiresBloodBank,
      requiresImaging: assessment.requiresImaging,
      requiresIcu: assessment.requiresIcu,
      severityLevel: assessment.severityLevel,
    });

    db.events.push({
      id: db.nextIds.event++,
      accidentId: accId,
      stage: 'detected',
      actorRole: 'control_room',
      actorName: raw.source.includes('simulated')
        ? 'Simulated Detection Feed'
        : 'Emergency Control Room',
      message: `Incident ${raw.incidentCode} detected at ${raw.locationLabel} (${raw.source.replace(/_/g, ' ')}).`,
      metadataJson: { source: raw.source, confidenceScore: raw.confidenceScore },
      createdAt: detectedAt.toISOString(),
    });

    if (isPastDetected) {
      db.events.push({
        id: db.nextIds.event++,
        accidentId: accId,
        stage: 'assessed',
        actorRole: 'control_room',
        actorName: 'GoldenHour Severity Engine',
        message: `Assessed as ${assessment.severityLevel.toUpperCase()} (${assessment.severityScore}/100) — ${assessment.recommendedCapability} recommended.`,
        metadataJson: { severityScore: assessment.severityScore },
        createdAt: new Date(detectedAt.getTime() + 45_000).toISOString(),
      });
    }

    if ((isActiveAssigned || isCompleted) && opt.optimal) {
      const assignCreated = new Date(detectedAt.getTime() + 90_000).toISOString();
      const assignmentId = db.nextIds.assignment++;
      db.assignments.push({
        id: assignmentId,
        accidentId: accId,
        ambulanceId: opt.optimal.ambulanceId,
        hospitalId: opt.optimal.hospitalId,
        tDispatchMin: opt.optimal.tDispatchMin,
        tSceneMin: opt.optimal.tSceneMin,
        tTransportMin: opt.optimal.tTransportMin,
        tReadinessMin: opt.optimal.tReadinessMin,
        totalTtdcMin: opt.optimal.totalTtdcMin,
        isActive: true,
        selectionReason: opt.selectionReason,
        alternativesJson: opt.alternatives,
        rejectedJson: opt.rejected,
        reoptimizedFromId: null,
        createdAt: assignCreated,
        updatedAt: assignCreated,
      });

      const paCreated = new Date(detectedAt.getTime() + 100_000).toISOString();
      db.prealerts.push({
        id: db.nextIds.prealert++,
        accidentId: accId,
        assignmentId,
        hospitalId: opt.optimal.hospitalId,
        ambulanceId: opt.optimal.ambulanceId,
        severityLevel: assessment.severityLevel,
        victimCount: raw.victimCount,
        preliminaryInfo: `${raw.victimCount} victim(s) · ${raw.injuryCategory.replace(/_/g, ' ')} · ${raw.consciousnessStatus.replace(/_/g, ' ')}`,
        etaMinutes:
          Math.round((opt.optimal.tDispatchMin + opt.optimal.tSceneMin + opt.optimal.tTransportMin) * 10) / 10,
        requiredResources: assessment.requiredResources,
        requiresBloodBank: assessment.requiresBloodBank,
        requiresImaging: assessment.requiresImaging,
        status: isCompleted ? 'arrived' : raw.status === 'dispatched' ? 'accepted' : 'pending',
        hospitalPrepMinutes: opt.optimal.tReadinessMin,
        notes: isCompleted
          ? 'Definitive trauma care initiated.'
          : 'Trauma bay alerted via GoldenHour AI.',
        createdAt: paCreated,
        updatedAt: paCreated,
      });

      if (raw.status === 'dispatched') {
        const amb = db.ambulances.find((a) => a.id === opt.optimal!.ambulanceId);
        if (amb) amb.status = 'dispatched';
      }

      if (isCompleted) {
        db.events.push({
          id: db.nextIds.event++,
          accidentId: accId,
          stage: 'definitive_care',
          actorRole: 'hospital',
          actorName: opt.optimal.hospitalName,
          message: `Definitive care initiated. Recorded TTDC: ${actualTtdc} min (${(actualTtdc ?? 0) <= 60 ? 'Within Golden Hour' : 'Exceeded 60m'}).`,
          metadataJson: { actualTtdcMin: actualTtdc },
          createdAt: new Date(detectedAt.getTime() + (actualTtdc ?? 30) * 60_000).toISOString(),
        });
      }
    }
  }

  return db;
}

function ensureSeededDb(): LocalDatabase {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) {
      return JSON.parse(raw) as LocalDatabase;
    }
  } catch {
    // Re-seed if corrupted
  }
  const seeded = buildSeededDb();
  localStorage.setItem(DB_KEY, JSON.stringify(seeded));
  return seeded;
}

function saveDb(db: LocalDatabase): void {
  localStorage.setItem(DB_KEY, JSON.stringify(db));
}

function computeReoptimizationAlerts(db: LocalDatabase): ReoptimizationAlert[] {
  const alerts: ReoptimizationAlert[] = [];
  const activeAccidents = db.accidents.filter((a) => a.status === 'prealert_sent');

  for (const acc of activeAccidents) {
    const activeAssign = [...db.assignments]
      .reverse()
      .find((asgn) => asgn.accidentId === acc.id && asgn.isActive);
    if (!activeAssign) continue;

    const opt = optimizeTtdc(
      {
        latitude: acc.latitude,
        longitude: acc.longitude,
        victimCount: acc.victimCount,
        severityLevel: acc.severityLevel,
        recommendedCapability: acc.recommendedCapability,
        requiresBloodBank: checkNeedsBloodBank(acc.requiredResources),
        requiresImaging: checkNeedsImaging(acc.requiredResources),
        requiresIcu: checkNeedsIcu(acc.requiredResources),
      },
      db.ambulances,
      db.hospitals,
      { allowCurrentAmbulanceId: activeAssign.ambulanceId },
    );

    if (
      opt.optimal &&
      (opt.optimal.hospitalId !== activeAssign.hospitalId ||
        opt.optimal.ambulanceId !== activeAssign.ambulanceId) &&
      activeAssign.totalTtdcMin - opt.optimal.totalTtdcMin >= 1.0
    ) {
      alerts.push({
        accidentId: acc.id,
        incidentCode: acc.incidentCode,
        currentHospitalId: activeAssign.hospitalId,
        currentTtdcMin: activeAssign.totalTtdcMin,
        suggestedHospitalName: opt.optimal.hospitalName,
        suggestedAmbulanceCode: opt.optimal.ambulanceCode,
        suggestedTtdcMin: opt.optimal.totalTtdcMin,
        savedMinutes: Math.round((activeAssign.totalTtdcMin - opt.optimal.totalTtdcMin) * 10) / 10,
      });
    }
  }

  return alerts;
}

function currentActor() {
  const u = getActiveSessionUser();
  return {
    role: u?.role ?? ('control_room' as UserRole),
    displayName: u?.displayName ?? 'Operator',
  };
}

export const localStore = {
  getDashboardSummary() {
    const db = ensureSeededDb();
    const accById = new Map(db.accidents.map((a) => [a.id, a]));
    const activeEmergencies = db.accidents.filter((a) => a.status !== 'definitive_care').length;
    const completed = db.accidents.filter((a) => a.status === 'definitive_care');
    const availableAmbulances = db.ambulances.filter((a) => a.status === 'available').length;
    const respondingAmbulances = db.ambulances.filter(
      (a) => a.status !== 'available' && a.status !== 'maintenance',
    ).length;
    const availableHospitals = db.hospitals.filter(
      (h) => h.traumaBedsAvailable > 0 && h.edCapacityPct >= 15,
    ).length;
    const criticalPatients = db.accidents
      .filter((a) => a.severityLevel === 'critical' && a.status !== 'definitive_care')
      .reduce((sum, a) => sum + a.victimCount, 0);

    const ttdcValues = completed
      .map((a) => a.actualTtdcMin)
      .filter((v): v is number => typeof v === 'number');
    const fallbackTtdc = db.accidents
      .map((a) => a.actualTtdcMin ?? a.estimatedTtdcMin)
      .filter((v): v is number => typeof v === 'number');
    const samples = ttdcValues.length > 0 ? ttdcValues : fallbackTtdc;
    const avgTtdcMin =
      samples.length > 0
        ? Math.round((samples.reduce((s, v) => s + v, 0) / samples.length) * 10) / 10
        : 0;
    const goldenHourSuccessRate =
      samples.length > 0
        ? Math.round((samples.filter((v) => v <= 60).length / samples.length) * 100)
        : 0;

    const severityMap = new Map<string, number>([
      ['critical', 0],
      ['high', 0],
      ['moderate', 0],
      ['low', 0],
    ]);
    for (const a of db.accidents) {
      severityMap.set(a.severityLevel, (severityMap.get(a.severityLevel) ?? 0) + 1);
    }

    const ambMap = new Map<string, number>([
      ['available', 0],
      ['responding', 0],
      ['maintenance', 0],
    ]);
    for (const amb of db.ambulances) {
      if (amb.status === 'available') ambMap.set('available', (ambMap.get('available') ?? 0) + 1);
      else if (amb.status === 'maintenance')
        ambMap.set('maintenance', (ambMap.get('maintenance') ?? 0) + 1);
      else ambMap.set('responding', (ambMap.get('responding') ?? 0) + 1);
    }

    const recentEvents = [...db.events]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 18)
      .map((ev) => ({
        ...ev,
        incidentCode: accById.get(ev.accidentId)?.incidentCode,
      }));

    return {
      totalAccidents: db.accidents.length,
      activeEmergencies,
      availableAmbulances,
      respondingAmbulances,
      totalAmbulances: db.ambulances.length,
      availableHospitals,
      totalHospitals: db.hospitals.length,
      criticalPatients,
      avgTtdcMin,
      goldenHourSuccessRate,
      completedIncidents: completed.length,
      severityDistribution: Array.from(severityMap.entries()).map(([severity, count]) => ({
        severity,
        count,
      })),
      ambulanceBreakdown: Array.from(ambMap.entries()).map(([status, count]) => ({
        status,
        count,
      })),
      hospitalReadiness: [...db.hospitals].sort((a, b) => a.name.localeCompare(b.name)),
      recentEvents,
      reoptimizationAlerts: computeReoptimizationAlerts(db),
    };
  },

  getAccidents(filters?: { status?: string; severity?: string; zone?: string }): {
    accidents: AccidentWithAssignment[];
  } {
    const db = ensureSeededDb();
    let rows = [...db.accidents].sort(
      (a, b) => new Date(b.detectedAt).getTime() - new Date(a.detectedAt).getTime(),
    );
    if (filters?.status && filters.status !== 'all') {
      if (filters.status === 'active') rows = rows.filter((r) => r.status !== 'definitive_care');
      else rows = rows.filter((r) => r.status === filters.status);
    }
    if (filters?.severity && filters.severity !== 'all') {
      rows = rows.filter((r) => r.severityLevel === filters.severity);
    }
    if (filters?.zone && filters.zone !== 'all') {
      rows = rows.filter((r) => r.zone === filters.zone);
    }

    const ambById = new Map(db.ambulances.map((a) => [a.id, a]));
    const hospById = new Map(db.hospitals.map((h) => [h.id, h]));

    return {
      accidents: rows.map((r) => {
        const activeAssign = db.assignments.find((a) => a.accidentId === r.id && a.isActive);
        return {
          ...r,
          activeAssignment: activeAssign
            ? {
                ...activeAssign,
                ambulance: ambById.get(activeAssign.ambulanceId),
                hospital: hospById.get(activeAssign.hospitalId),
              }
            : null,
        };
      }),
    };
  },

  getAccidentDetail(id: number) {
    const db = ensureSeededDb();
    const accident = db.accidents.find((a) => a.id === id);
    if (!accident) throw new Error('Incident not found');

    const ambById = new Map(db.ambulances.map((a) => [a.id, a]));
    const hospById = new Map(db.hospitals.map((h) => [h.id, h]));

    return {
      accident,
      patients: db.patients.filter((p) => p.accidentId === id),
      assignments: db.assignments
        .filter((a) => a.accidentId === id)
        .sort((a, b) => b.id - a.id)
        .map((asgn) => ({
          ...asgn,
          ambulance: ambById.get(asgn.ambulanceId),
          hospital: hospById.get(asgn.hospitalId),
        })),
      prealerts: db.prealerts
        .filter((p) => p.accidentId === id)
        .sort((a, b) => b.id - a.id)
        .map((p) => ({
          ...p,
          ambulanceCode: ambById.get(p.ambulanceId)?.unitCode,
          hospitalName: hospById.get(p.hospitalId)?.name,
        })),
      events: db.events
        .filter((e) => e.accidentId === id)
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()),
    };
  },

  createAccident(payload: Record<string, unknown>): {
    accident: AccidentRecord;
    assessment: SeverityAssessmentResult;
  } {
    const db = ensureSeededDb();
    const source = (payload.source as DetectionSource) || 'manual';
    const latitude = Number(payload.latitude);
    const longitude = Number(payload.longitude);
    if (Number.isNaN(latitude) || Number.isNaN(longitude)) {
      throw new Error('Valid latitude and longitude coordinates are required.');
    }
    const dedupeKey =
      typeof payload.dedupeKey === 'string' && payload.dedupeKey.trim()
        ? payload.dedupeKey.trim()
        : `${source}-${latitude.toFixed(4)}-${longitude.toFixed(4)}-${Math.floor(Date.now() / 60_000)}`;

    const existing = db.accidents.find((a) => a.dedupeKey === dedupeKey);
    if (existing) {
      throw new Error(
        `Duplicate incident suppressed (${existing.incidentCode}). Identical alert already registered within the active window.`,
      );
    }

    const victimCount = Math.max(1, Number(payload.victimCount ?? 1));
    const injuryCategory = String(payload.injuryCategory ?? 'polytrauma');
    const accidentType = String(payload.accidentType ?? 'highway_collision');
    const vehicleCondition = String(payload.vehicleCondition ?? 'moderate_damage');
    const consciousnessStatus = String(payload.consciousnessStatus ?? 'conscious');
    const vitalsSummary = (payload.vitalsSummary as VitalsInput | null) ?? null;

    const assessment = assessIncidentSeverity({
      victimCount,
      injuryCategory,
      accidentType,
      vehicleCondition,
      consciousnessStatus,
      vitals: vitalsSummary,
    });

    const isSimulated = source === 'cctv_simulated' || source === 'iot_simulated';
    const nowIso = new Date().toISOString();
    const occurredAt =
      typeof payload.occurredAt === 'string' && !Number.isNaN(Date.parse(payload.occurredAt))
        ? new Date(payload.occurredAt).toISOString()
        : nowIso;
    const incidentCode = generateIncidentCode();

    const row: AccidentRecord = {
      id: db.nextIds.accident++,
      incidentCode,
      dedupeKey,
      source,
      isSimulated,
      confidenceScore:
        typeof payload.confidenceScore === 'number'
          ? payload.confidenceScore
          : isSimulated
            ? 0.91
            : null,
      accidentType,
      locationLabel: String(payload.locationLabel ?? 'Reported Location'),
      zone: String(payload.zone ?? 'Central Chennai'),
      latitude,
      longitude,
      victimCount,
      vehicleCondition,
      injuryCategory,
      consciousnessStatus,
      vitalsSummary,
      reporterContact: payload.reporterContact ? String(payload.reporterContact) : null,
      imageDataUrl: payload.imageDataUrl ? String(payload.imageDataUrl) : null,
      severityLevel: assessment.severityLevel,
      severityScore: assessment.severityScore,
      recommendedCapability: assessment.recommendedCapability,
      requiredResources: assessment.requiredResources,
      assessmentExplanation: assessment.assessmentExplanation,
      status: 'detected',
      occurredAt,
      detectedAt: nowIso,
      assessedAt: null,
      dispatchedAt: null,
      pickedUpAt: null,
      arrivedAt: null,
      definitiveCareAt: null,
      estimatedTtdcMin: null,
      actualTtdcMin: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    db.accidents.push(row);
    db.patients.push({
      id: db.nextIds.patient++,
      accidentId: row.id,
      triageTag:
        assessment.severityLevel === 'critical'
          ? 'RED'
          : assessment.severityLevel === 'high'
            ? 'ORANGE'
            : assessment.severityLevel === 'moderate'
              ? 'YELLOW'
              : 'GREEN',
      estimatedAgeGroup: 'Adult',
      injurySummary: `${injuryCategory.replace(/_/g, ' ')} (${accidentType.replace(/_/g, ' ')})`,
      consciousness: consciousnessStatus,
      systolicBp: vitalsSummary?.systolicBp ?? null,
      heartRate: vitalsSummary?.heartRate ?? null,
      spo2: vitalsSummary?.spo2 ?? null,
      requiresBloodBank: assessment.requiresBloodBank,
      requiresImaging: assessment.requiresImaging,
      requiresIcu: assessment.requiresIcu,
      severityLevel: assessment.severityLevel,
    });

    const actor = currentActor();
    db.events.push({
      id: db.nextIds.event++,
      accidentId: row.id,
      stage: 'detected',
      actorRole: actor.role,
      actorName: actor.displayName,
      message: `Incident ${incidentCode} logged via ${source.replace(/_/g, ' ')} at ${row.locationLabel}.`,
      metadataJson: { source, victimCount, isSimulated },
      createdAt: nowIso,
    });

    saveDb(db);
    return { accident: row, assessment };
  },

  assessAccident(id: number, payload: Record<string, unknown>) {
    const db = ensureSeededDb();
    const acc = db.accidents.find((a) => a.id === id);
    if (!acc) throw new Error('Incident not found');

    const victimCount = payload.victimCount !== undefined ? Number(payload.victimCount) : acc.victimCount;
    const injuryCategory = payload.injuryCategory ? String(payload.injuryCategory) : acc.injuryCategory;
    const accidentType = payload.accidentType ? String(payload.accidentType) : acc.accidentType;
    const vehicleCondition = payload.vehicleCondition ? String(payload.vehicleCondition) : acc.vehicleCondition;
    const consciousnessStatus = payload.consciousnessStatus
      ? String(payload.consciousnessStatus)
      : acc.consciousnessStatus;
    const vitalsSummary =
      payload.vitalsSummary !== undefined
        ? (payload.vitalsSummary as VitalsInput | null)
        : acc.vitalsSummary;

    const assessment = assessIncidentSeverity({
      victimCount,
      injuryCategory,
      accidentType,
      vehicleCondition,
      consciousnessStatus,
      vitals: vitalsSummary,
    });

    const nowIso = new Date().toISOString();
    acc.victimCount = victimCount;
    acc.injuryCategory = injuryCategory;
    acc.accidentType = accidentType;
    acc.vehicleCondition = vehicleCondition;
    acc.consciousnessStatus = consciousnessStatus;
    acc.vitalsSummary = vitalsSummary;
    acc.severityLevel = assessment.severityLevel;
    acc.severityScore = assessment.severityScore;
    acc.recommendedCapability = assessment.recommendedCapability;
    acc.requiredResources = assessment.requiredResources;
    acc.assessmentExplanation = assessment.assessmentExplanation;
    acc.status = acc.status === 'detected' ? 'assessed' : acc.status;
    acc.assessedAt = nowIso;
    acc.updatedAt = nowIso;

    const actor = currentActor();
    db.events.push({
      id: db.nextIds.event++,
      accidentId: id,
      stage: 'assessed',
      actorRole: actor.role,
      actorName: actor.displayName,
      message: `Severity assessed: ${assessment.severityLevel.toUpperCase()} (${assessment.severityScore}/100). Recommended ${assessment.recommendedCapability}.`,
      metadataJson: {
        severityLevel: assessment.severityLevel,
        severityScore: assessment.severityScore,
        recommendedCapability: assessment.recommendedCapability,
      },
      createdAt: nowIso,
    });

    saveDb(db);
    return { accident: acc, assessment };
  },

  optimizeAccident(
    id: number,
    opts: { commit: boolean; trafficMultiplier?: number },
  ): {
    optimization: TtdcOptimizationResult;
    committed: boolean;
    assignment?: AssignmentRecord;
    prealert?: PreAlertRecord;
    accident?: AccidentRecord;
  } {
    const db = ensureSeededDb();
    const acc = db.accidents.find((a) => a.id === id);
    if (!acc) throw new Error('Incident not found');

    const prevActive = db.assignments.find((a) => a.accidentId === id && a.isActive);
    const result = optimizeTtdc(
      {
        latitude: acc.latitude,
        longitude: acc.longitude,
        victimCount: acc.victimCount,
        severityLevel: acc.severityLevel,
        recommendedCapability: acc.recommendedCapability,
        requiresBloodBank: checkNeedsBloodBank(acc.requiredResources),
        requiresImaging: checkNeedsImaging(acc.requiredResources),
        requiresIcu: checkNeedsIcu(acc.requiredResources),
      },
      db.ambulances,
      db.hospitals,
      {
        allowCurrentAmbulanceId: prevActive?.ambulanceId,
        trafficMultiplier: opts.trafficMultiplier ?? 1.0,
      },
    );

    if (!opts.commit || !result.optimal) {
      return { optimization: result, committed: false };
    }

    const optimal = result.optimal;
    const nowIso = new Date().toISOString();

    if (prevActive) {
      prevActive.isActive = false;
      prevActive.updatedAt = nowIso;
      if (prevActive.ambulanceId !== optimal.ambulanceId) {
        const oldAmb = db.ambulances.find((a) => a.id === prevActive.ambulanceId);
        if (oldAmb) {
          oldAmb.status = 'available';
          oldAmb.updatedAt = nowIso;
        }
      }
    }

    const assignment: AssignmentRecord = {
      id: db.nextIds.assignment++,
      accidentId: id,
      ambulanceId: optimal.ambulanceId,
      hospitalId: optimal.hospitalId,
      tDispatchMin: optimal.tDispatchMin,
      tSceneMin: optimal.tSceneMin,
      tTransportMin: optimal.tTransportMin,
      tReadinessMin: optimal.tReadinessMin,
      totalTtdcMin: optimal.totalTtdcMin,
      isActive: true,
      selectionReason: result.selectionReason,
      alternativesJson: result.alternatives,
      rejectedJson: result.rejected,
      reoptimizedFromId: prevActive?.id ?? null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    db.assignments.push(assignment);

    const assignedAmb = db.ambulances.find((a) => a.id === optimal.ambulanceId);
    if (assignedAmb) {
      assignedAmb.status = 'dispatched';
      assignedAmb.updatedAt = nowIso;
    }

    const etaMinutes =
      Math.round((optimal.tDispatchMin + optimal.tSceneMin + optimal.tTransportMin) * 10) / 10;

    const prealert: PreAlertRecord = {
      id: db.nextIds.prealert++,
      accidentId: id,
      assignmentId: assignment.id,
      hospitalId: optimal.hospitalId,
      ambulanceId: optimal.ambulanceId,
      severityLevel: acc.severityLevel,
      victimCount: acc.victimCount,
      preliminaryInfo: `${acc.victimCount} victim(s) · ${acc.injuryCategory.replace(/_/g, ' ')} · ${acc.consciousnessStatus.replace(/_/g, ' ')}`,
      etaMinutes,
      requiredResources: acc.requiredResources,
      requiresBloodBank: checkNeedsBloodBank(acc.requiredResources),
      requiresImaging: checkNeedsImaging(acc.requiredResources),
      status: 'pending',
      hospitalPrepMinutes: optimal.tReadinessMin,
      notes: prevActive
        ? 'Re-optimised assignment pre-alert updated.'
        : 'Auto-generated by TTDC optimisation engine.',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    db.prealerts.push(prealert);

    acc.status = 'prealert_sent';
    acc.estimatedTtdcMin = optimal.totalTtdcMin;
    acc.assessedAt = acc.assessedAt ?? nowIso;
    acc.updatedAt = nowIso;

    const actor = currentActor();
    db.events.push(
      {
        id: db.nextIds.event++,
        accidentId: id,
        stage: 'ambulance_assigned',
        actorRole: actor.role,
        actorName: actor.displayName,
        message: `TTDC engine assigned ${optimal.ambulanceCode} (${optimal.ambulanceCapability}) for ${acc.incidentCode}.`,
        metadataJson: { ambulanceId: optimal.ambulanceId, ttdc: optimal.totalTtdcMin },
        createdAt: nowIso,
      },
      {
        id: db.nextIds.event++,
        accidentId: id,
        stage: 'hospital_selected',
        actorRole: actor.role,
        actorName: actor.displayName,
        message: `Selected ${optimal.hospitalName} (readiness delay ${optimal.tReadinessMin} min, total TTDC ${optimal.totalTtdcMin} min).`,
        metadataJson: { hospitalId: optimal.hospitalId },
        createdAt: nowIso,
      },
      {
        id: db.nextIds.event++,
        accidentId: id,
        stage: 'prealert_sent',
        actorRole: actor.role,
        actorName: 'GoldenHour Pre-Alert System',
        message: `Hospital pre-alert transmitted to ${optimal.hospitalName}. Incoming ETA ${etaMinutes} min.`,
        metadataJson: { prealertId: prealert.id, etaMinutes },
        createdAt: nowIso,
      },
    );

    saveDb(db);
    return { optimization: result, committed: true, assignment, prealert, accident: acc };
  },

  updateAccidentStatus(id: number, targetStatus: LifecycleStage, note?: string) {
    const db = ensureSeededDb();
    const acc = db.accidents.find((a) => a.id === id);
    if (!acc) throw new Error('Incident not found');

    const actor = currentActor();
    const ambulanceAllowed: LifecycleStage[] = ['dispatched', 'picked_up', 'arrived'];
    const hospitalAllowed: LifecycleStage[] = ['arrived', 'definitive_care'];

    if (actor.role === 'ambulance' && !ambulanceAllowed.includes(targetStatus)) {
      throw new Error(
        'Ambulance operators may update dispatched, picked up, or arrived stages only.',
      );
    }
    if (actor.role === 'hospital' && !hospitalAllowed.includes(targetStatus)) {
      throw new Error(
        'Hospital administrators may confirm arrived or definitive care initiation stages only.',
      );
    }

    const now = new Date();
    const nowIso = now.toISOString();
    acc.status = targetStatus;
    acc.updatedAt = nowIso;

    if (targetStatus === 'assessed' && !acc.assessedAt) acc.assessedAt = nowIso;
    if (targetStatus === 'dispatched' && !acc.dispatchedAt) acc.dispatchedAt = nowIso;
    if (targetStatus === 'picked_up' && !acc.pickedUpAt) acc.pickedUpAt = nowIso;
    if (targetStatus === 'arrived' && !acc.arrivedAt) acc.arrivedAt = nowIso;
    if (targetStatus === 'definitive_care') {
      acc.definitiveCareAt = nowIso;
      const recordedMin =
        Math.round(((now.getTime() - new Date(acc.detectedAt).getTime()) / 60_000) * 10) / 10;
      acc.actualTtdcMin = Math.max(0.1, recordedMin);
    }

    const activeAssign = db.assignments.find((a) => a.accidentId === id && a.isActive);
    if (activeAssign) {
      const amb = db.ambulances.find((a) => a.id === activeAssign.ambulanceId);
      if (targetStatus === 'dispatched' && amb) {
        amb.status = 'en_route_scene';
        amb.updatedAt = nowIso;
      } else if (targetStatus === 'picked_up' && amb) {
        amb.status = 'transporting';
        amb.updatedAt = nowIso;
      } else if (targetStatus === 'arrived' || targetStatus === 'definitive_care') {
        if (amb) {
          amb.status = 'available';
          amb.updatedAt = nowIso;
        }
        for (const pa of db.prealerts) {
          if (pa.assignmentId === activeAssign.id) {
            pa.status = 'arrived';
            pa.updatedAt = nowIso;
          }
        }
      }
    }

    db.events.push({
      id: db.nextIds.event++,
      accidentId: id,
      stage: targetStatus,
      actorRole: actor.role,
      actorName: actor.displayName,
      message:
        note ||
        `Lifecycle advanced to ${targetStatus.replace(/_/g, ' ')} for ${acc.incidentCode}.`,
      metadataJson: { actualTtdcMin: acc.actualTtdcMin },
      createdAt: nowIso,
    });

    saveDb(db);
    return { accident: acc };
  },

  getAmbulances() {
    const db = ensureSeededDb();
    return { ambulances: [...db.ambulances].sort((a, b) => a.unitCode.localeCompare(b.unitCode)) };
  },

  updateAmbulance(id: number, payload: Partial<AmbulanceRecord>) {
    const db = ensureSeededDb();
    const amb = db.ambulances.find((a) => a.id === id);
    if (!amb) throw new Error('Ambulance not found');

    if (payload.status) amb.status = payload.status as AmbulanceStatus;
    if (typeof payload.latitude === 'number') amb.latitude = payload.latitude;
    if (typeof payload.longitude === 'number') amb.longitude = payload.longitude;
    if (typeof payload.mobilisationMinutes === 'number')
      amb.mobilisationMinutes = payload.mobilisationMinutes;
    if (payload.zone) amb.zone = payload.zone;
    amb.updatedAt = new Date().toISOString();

    saveDb(db);
    return { ambulance: amb, reoptimizationAlerts: computeReoptimizationAlerts(db) };
  },

  getHospitals(): { hospitals: HospitalWithResources[] } {
    const db = ensureSeededDb();
    const sorted = [...db.hospitals].sort((a, b) => a.name.localeCompare(b.name));
    return {
      hospitals: sorted.map((h) => ({
        ...h,
        resources: db.hospitalResources.filter((r) => r.hospitalId === h.id),
      })),
    };
  },

  updateHospital(id: number, payload: Record<string, unknown>) {
    const db = ensureSeededDb();
    const h = db.hospitals.find((x) => x.id === id);
    if (!h) throw new Error('Hospital not found');

    const nowIso = new Date().toISOString();
    if (typeof payload.traumaBedsAvailable === 'number') {
      h.traumaBedsAvailable = payload.traumaBedsAvailable;
      const res = db.hospitalResources.find(
        (r) => r.hospitalId === id && r.resourceType === 'trauma_bay',
      );
      if (res) {
        res.availableCount = payload.traumaBedsAvailable;
        res.status = payload.traumaBedsAvailable > 0 ? 'ready' : 'full';
        res.updatedAt = nowIso;
      }
    }
    if (typeof payload.icuBedsAvailable === 'number') {
      h.icuBedsAvailable = payload.icuBedsAvailable;
      const res = db.hospitalResources.find((r) => r.hospitalId === id && r.resourceType === 'icu');
      if (res) {
        res.availableCount = payload.icuBedsAvailable;
        res.status = payload.icuBedsAvailable > 0 ? 'ready' : 'full';
        res.updatedAt = nowIso;
      }
    }
    if (typeof payload.edCapacityPct === 'number') h.edCapacityPct = payload.edCapacityPct;
    if (typeof payload.bloodBankAvailable === 'boolean') {
      h.bloodBankAvailable = payload.bloodBankAvailable;
      const res = db.hospitalResources.find(
        (r) => r.hospitalId === id && r.resourceType === 'blood_bank',
      );
      if (res) {
        res.availableCount = payload.bloodBankAvailable ? 1 : 0;
        res.status = payload.bloodBankAvailable ? 'ready' : 'unavailable';
        res.updatedAt = nowIso;
      }
    }
    if (typeof payload.imagingAvailable === 'boolean') {
      h.imagingAvailable = payload.imagingAvailable;
      const res = db.hospitalResources.find(
        (r) => r.hospitalId === id && r.resourceType === 'imaging',
      );
      if (res) {
        res.availableCount = payload.imagingAvailable ? 1 : 0;
        res.status = payload.imagingAvailable ? 'ready' : 'unavailable';
        res.updatedAt = nowIso;
      }
    }
    if (typeof payload.traumaTeamReady === 'boolean') h.traumaTeamReady = payload.traumaTeamReady;
    if (typeof payload.prepDelayMinutes === 'number') h.prepDelayMinutes = payload.prepDelayMinutes;
    h.updatedAt = nowIso;

    saveDb(db);
    return { hospital: h, reoptimizationAlerts: computeReoptimizationAlerts(db) };
  },

  getPrealerts(hospitalId?: number) {
    const db = ensureSeededDb();
    const accById = new Map(db.accidents.map((a) => [a.id, a]));
    const ambById = new Map(db.ambulances.map((a) => [a.id, a]));
    const hospById = new Map(db.hospitals.map((h) => [h.id, h]));

    let list = [...db.prealerts].sort((a, b) => b.id - a.id);
    if (hospitalId) list = list.filter((p) => p.hospitalId === hospitalId);

    return {
      prealerts: list.map((p) => {
        const acc = accById.get(p.accidentId);
        return {
          ...p,
          incidentCode: acc?.incidentCode,
          locationLabel: acc?.locationLabel,
          accidentStatus: acc?.status,
          ambulanceCode: ambById.get(p.ambulanceId)?.unitCode,
          hospitalName: hospById.get(p.hospitalId)?.name,
        };
      }),
    };
  },

  updatePrealert(
    id: number,
    payload: { status?: PreAlertStatus; hospitalPrepMinutes?: number; notes?: string },
  ) {
    const db = ensureSeededDb();
    const pa = db.prealerts.find((p) => p.id === id);
    if (!pa) throw new Error('Pre-alert not found');

    const nowIso = new Date().toISOString();
    if (payload.status) pa.status = payload.status;
    if (typeof payload.hospitalPrepMinutes === 'number') {
      pa.hospitalPrepMinutes = payload.hospitalPrepMinutes;
      const hosp = db.hospitals.find((h) => h.id === pa.hospitalId);
      if (hosp) {
        hosp.prepDelayMinutes = payload.hospitalPrepMinutes;
        hosp.updatedAt = nowIso;
      }
    }
    if (payload.notes !== undefined) pa.notes = payload.notes;
    pa.updatedAt = nowIso;

    saveDb(db);
    return { prealert: pa, reoptimizationAlerts: computeReoptimizationAlerts(db) };
  },

  getAnalyticsZones(): {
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
  } {
    const db = ensureSeededDb();
    const grouped = new Map<string, AccidentRecord[]>();
    for (const acc of db.accidents) {
      const list = grouped.get(acc.zone) ?? [];
      list.push(acc);
      grouped.set(acc.zone, list);
    }

    const zones: ZoneAnalyticsRecord[] = Array.from(grouped.entries()).map(([zone, rows]) => {
      const centerLat = rows.reduce((s, r) => s + r.latitude, 0) / rows.length;
      const centerLng = rows.reduce((s, r) => s + r.longitude, 0) / rows.length;
      const criticalCount = rows.filter((r) => r.severityLevel === 'critical').length;
      const ttdcSamples = rows
        .map((r) => r.actualTtdcMin ?? r.estimatedTtdcMin)
        .filter((v): v is number => typeof v === 'number');
      const avgTtdcMin =
        ttdcSamples.length > 0
          ? Math.round((ttdcSamples.reduce((s, v) => s + v, 0) / ttdcSamples.length) * 10) / 10
          : 32;
      const compliant = ttdcSamples.filter((v) => v <= 60).length;
      const goldenHourCompliancePct =
        ttdcSamples.length > 0 ? Math.round((compliant / ttdcSamples.length) * 100) : 100;
      const nearestHospitalKm =
        db.hospitals.length > 0
          ? Math.round(
              Math.min(
                ...db.hospitals.map((h) => haversineKm(centerLat, centerLng, h.latitude, h.longitude)),
              ) * 10,
            ) / 10
          : 10;
      const nearestAmbulanceKm =
        db.ambulances.length > 0
          ? Math.round(
              Math.min(
                ...db.ambulances.map((a) =>
                  haversineKm(centerLat, centerLng, a.latitude, a.longitude),
                ),
              ) * 10,
            ) / 10
          : 8;
      const coverageGapScore = Math.min(
        100,
        Math.round(
          nearestHospitalKm * 6.5 + nearestAmbulanceKm * 5.0 + criticalCount * 8 + (avgTtdcMin > 45 ? 18 : 0),
        ),
      );
      const recommendedAction =
        coverageGapScore >= 65
          ? `High priority: Stage dedicated ALS standby unit & evaluate satellite trauma stabilization post in ${zone}.`
          : coverageGapScore >= 40
            ? `Moderate gap: Pre-position peak-hour ALS unit along main ${zone} arterial corridor.`
            : `Adequate coverage: Maintain current dispatch readiness and hospital pre-alert protocol.`;

      return {
        zone,
        centerLat,
        centerLng,
        incidentCount: rows.length,
        criticalCount,
        avgTtdcMin,
        goldenHourCompliancePct,
        nearestHospitalKm,
        nearestAmbulanceKm,
        coverageGapScore,
        recommendedAction,
      };
    });

    zones.sort((a, b) => b.coverageGapScore - a.coverageGapScore);

    const responseTrend = db.accidents
      .filter((a) => a.actualTtdcMin !== null || a.estimatedTtdcMin !== null)
      .sort((a, b) => new Date(a.detectedAt).getTime() - new Date(b.detectedAt).getTime())
      .map((a) => ({
        incidentCode: a.incidentCode,
        zone: a.zone,
        ttdcMin: (a.actualTtdcMin ?? a.estimatedTtdcMin) as number,
        targetMin: 60,
        severity: a.severityLevel,
        isActual: a.actualTtdcMin !== null,
      }));

    return {
      zones,
      responseTrend,
      totalSimulated: db.accidents.filter((a) => a.isSimulated).length,
      totalLive: db.accidents.filter((a) => !a.isSimulated).length,
    };
  },

  triggerDemoScenario(scenarioIndex: number) {
    const scenario = DEMO_SCENARIOS[Math.max(0, scenarioIndex) % DEMO_SCENARIOS.length];
    return this.createAccident({
      ...scenario,
      dedupeKey: `demo-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    });
  },

  resetDemo(): { seeded: boolean; message: string } {
    const fresh = buildSeededDb();
    saveDb(fresh);
    return {
      seeded: true,
      message: `Reset complete: loaded ${fresh.hospitals.length} hospitals, ${fresh.ambulances.length} ambulances, and ${fresh.accidents.length} Chennai emergency records.`,
    };
  },
};
