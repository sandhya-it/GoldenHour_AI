import { sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  accidents,
  ambulanceAssignments,
  ambulances,
  emergencyEvents,
  hospitalPrealerts,
  hospitalResources,
  hospitals,
  incidentAnalytics,
  patients,
} from './schema.ts';
import { assessIncidentSeverity } from '../engine/severity.ts';
import { haversineKm, optimizeTtdc } from '../engine/ttdc.ts';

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

const CHENNAI_AMBULANCES = [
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

const CHENNAI_ACCIDENTS = [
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

export async function recomputeZoneAnalytics(): Promise<void> {
  const allAccidents = await db.select().from(accidents);
  const allHospitals = await db.select().from(hospitals);
  const allAmbulances = await db.select().from(ambulances);

  const grouped = new Map<string, typeof allAccidents>();
  for (const acc of allAccidents) {
    const list = grouped.get(acc.zone) ?? [];
    list.push(acc);
    grouped.set(acc.zone, list);
  }

  await db.delete(incidentAnalytics);

  for (const [zone, rows] of grouped.entries()) {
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

    const nearestHospKm =
      allHospitals.length > 0
        ? Math.min(...allHospitals.map((h) => haversineKm(centerLat, centerLng, h.latitude, h.longitude)))
        : 10;
    const nearestAmbKm =
      allAmbulances.length > 0
        ? Math.min(...allAmbulances.map((a) => haversineKm(centerLat, centerLng, a.latitude, a.longitude)))
        : 8;

    const coverageGapScore = Math.min(
      100,
      Math.round(nearestHospKm * 6.5 + nearestAmbKm * 5.0 + criticalCount * 8 + (avgTtdcMin > 45 ? 18 : 0)),
    );

    const recommendedAction =
      coverageGapScore >= 65
        ? `High priority: Stage dedicated ALS standby unit & evaluate satellite trauma stabilization post in ${zone}.`
        : coverageGapScore >= 40
          ? `Moderate gap: Pre-position peak-hour ALS unit along main ${zone} arterial corridor.`
          : `Adequate coverage: Maintain current dispatch readiness and hospital pre-alert protocol.`;

    await db.insert(incidentAnalytics).values({
      zone,
      centerLat,
      centerLng,
      incidentCount: rows.length,
      criticalCount,
      avgTtdcMin,
      goldenHourCompliancePct,
      coverageGapScore,
      recommendedAction,
      recordedAt: new Date(),
    });
  }
}

export async function seedDatabase(options: { reset?: boolean } = {}): Promise<{ seeded: boolean; message: string }> {
  if (options.reset) {
    await db.execute(
      sql`TRUNCATE TABLE emergency_events, hospital_prealerts, ambulance_assignments, patients, accidents, hospital_resources, ambulances, hospitals, incident_analytics RESTART IDENTITY CASCADE`,
    );
  } else {
    const existing = await db.select({ id: hospitals.id }).from(hospitals).limit(1);
    if (existing.length > 0) {
      return { seeded: false, message: 'Database already seeded.' };
    }
  }

  const insertedHospitals = await db
    .insert(hospitals)
    .values(
      CHENNAI_HOSPITALS.map((h) => ({
        ...h,
        isSimulated: true,
        updatedAt: new Date(),
      })),
    )
    .returning();

  for (const h of insertedHospitals) {
    await db.insert(hospitalResources).values([
      {
        hospitalId: h.id,
        resourceType: 'trauma_bay',
        label: 'Trauma Resuscitation Bays',
        totalCount: h.traumaBedsTotal,
        availableCount: h.traumaBedsAvailable,
        status: h.traumaBedsAvailable > 0 ? 'ready' : 'full',
      },
      {
        hospitalId: h.id,
        resourceType: 'icu',
        label: 'ICU Ventilator Beds',
        totalCount: h.icuBedsTotal,
        availableCount: h.icuBedsAvailable,
        status: h.icuBedsAvailable > 0 ? 'ready' : 'full',
      },
      {
        hospitalId: h.id,
        resourceType: 'blood_bank',
        label: 'Blood Bank (O- / Cross-Match)',
        totalCount: 1,
        availableCount: h.bloodBankAvailable ? 1 : 0,
        status: h.bloodBankAvailable ? 'ready' : 'unavailable',
      },
      {
        hospitalId: h.id,
        resourceType: 'imaging',
        label: 'CT / Trauma Imaging Suite',
        totalCount: 1,
        availableCount: h.imagingAvailable ? 1 : 0,
        status: h.imagingAvailable ? 'ready' : 'unavailable',
      },
    ]);
  }

  const insertedAmbulances = await db
    .insert(ambulances)
    .values(
      CHENNAI_AMBULANCES.map((a) => ({
        ...a,
        isSimulated: true,
        updatedAt: new Date(),
      })),
    )
    .returning();

  const now = Date.now();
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

    const occurredAt = new Date(now - raw.minutesAgo * 60_000);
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
      insertedAmbulances.map((a) => ({
        id: a.id,
        unitCode: a.unitCode,
        capability: a.capability as 'ALS' | 'BLS',
        status: isCompleted ? 'available' : a.status,
        latitude: a.latitude,
        longitude: a.longitude,
        mobilisationMinutes: a.mobilisationMinutes,
        equipment: a.equipment,
      })),
      insertedHospitals.map((h) => ({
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

    const actualTtdc = raw.actualTtdcMin ?? null;
    const estTtdc = opt.optimal?.totalTtdcMin ?? null;

    const [createdAccident] = await db
      .insert(accidents)
      .values({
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
        severityLevel: assessment.severityLevel,
        severityScore: assessment.severityScore,
        recommendedCapability: assessment.recommendedCapability,
        requiredResources: assessment.requiredResources,
        assessmentExplanation: assessment.assessmentExplanation,
        status: raw.status,
        occurredAt,
        detectedAt,
        assessedAt: isPastDetected ? new Date(detectedAt.getTime() + 45_000) : null,
        dispatchedAt:
          raw.status === 'dispatched' || isCompleted
            ? new Date(detectedAt.getTime() + 120_000)
            : null,
        pickedUpAt: isCompleted ? new Date(detectedAt.getTime() + 11 * 60_000) : null,
        arrivedAt: isCompleted ? new Date(detectedAt.getTime() + 24 * 60_000) : null,
        definitiveCareAt: isCompleted
          ? new Date(detectedAt.getTime() + (actualTtdc ?? 30) * 60_000)
          : null,
        estimatedTtdcMin: estTtdc,
        actualTtdcMin: actualTtdc,
      })
      .returning();

    await db.insert(patients).values({
      accidentId: createdAccident.id,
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
      systolicBp: raw.vitalsSummary.systolicBp,
      heartRate: raw.vitalsSummary.heartRate,
      spo2: raw.vitalsSummary.spo2,
      requiresBloodBank: assessment.requiresBloodBank,
      requiresImaging: assessment.requiresImaging,
      requiresIcu: assessment.requiresIcu,
      severityLevel: assessment.severityLevel,
    });

    await db.insert(emergencyEvents).values({
      accidentId: createdAccident.id,
      stage: 'detected',
      actorRole: 'control_room',
      actorName: raw.source.includes('simulated') ? 'Simulated Detection Feed' : 'Emergency Control Room',
      message: `Incident ${raw.incidentCode} detected at ${raw.locationLabel} (${raw.source.replace(/_/g, ' ')}).`,
      metadataJson: { source: raw.source, confidenceScore: raw.confidenceScore },
      createdAt: detectedAt,
    });

    if (isPastDetected) {
      await db.insert(emergencyEvents).values({
        accidentId: createdAccident.id,
        stage: 'assessed',
        actorRole: 'control_room',
        actorName: 'GoldenHour Severity Engine',
        message: `Assessed as ${assessment.severityLevel.toUpperCase()} (${assessment.severityScore}/100) — ${assessment.recommendedCapability} recommended.`,
        metadataJson: { severityScore: assessment.severityScore },
        createdAt: new Date(detectedAt.getTime() + 45_000),
      });
    }

    if ((isActiveAssigned || isCompleted) && opt.optimal) {
      const [assignment] = await db
        .insert(ambulanceAssignments)
        .values({
          accidentId: createdAccident.id,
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
          createdAt: new Date(detectedAt.getTime() + 90_000),
        })
        .returning();

      await db.insert(hospitalPrealerts).values({
        accidentId: createdAccident.id,
        assignmentId: assignment.id,
        hospitalId: opt.optimal.hospitalId,
        ambulanceId: opt.optimal.ambulanceId,
        severityLevel: assessment.severityLevel,
        victimCount: raw.victimCount,
        preliminaryInfo: `${raw.victimCount} victim(s) · ${raw.injuryCategory.replace(/_/g, ' ')} · ${raw.consciousnessStatus.replace(/_/g, ' ')}`,
        etaMinutes: Math.round((opt.optimal.tDispatchMin + opt.optimal.tSceneMin + opt.optimal.tTransportMin) * 10) / 10,
        requiredResources: assessment.requiredResources,
        requiresBloodBank: assessment.requiresBloodBank,
        requiresImaging: assessment.requiresImaging,
        status: isCompleted ? 'arrived' : raw.status === 'dispatched' ? 'accepted' : 'pending',
        hospitalPrepMinutes: opt.optimal.tReadinessMin,
        notes: isCompleted ? 'Definitive trauma care initiated.' : 'Trauma bay alerted via GoldenHour AI.',
        createdAt: new Date(detectedAt.getTime() + 100_000),
      });

      if (raw.status === 'dispatched') {
        const ambIdx = insertedAmbulances.findIndex((a) => a.id === opt.optimal!.ambulanceId);
        if (ambIdx >= 0) {
          insertedAmbulances[ambIdx].status = 'dispatched';
          await db
            .update(ambulances)
            .set({ status: 'dispatched', updatedAt: new Date() })
            .where(sql`${ambulances.id} = ${opt.optimal.ambulanceId}`);
        }
      }

      if (isCompleted) {
        await db.insert(emergencyEvents).values({
          accidentId: createdAccident.id,
          stage: 'definitive_care',
          actorRole: 'hospital',
          actorName: opt.optimal.hospitalName,
          message: `Definitive care initiated. Recorded TTDC: ${actualTtdc} min (${(actualTtdc ?? 0) <= 60 ? 'Within Golden Hour' : 'Exceeded 60m'}).`,
          metadataJson: { actualTtdcMin: actualTtdc },
          createdAt: new Date(detectedAt.getTime() + (actualTtdc ?? 30) * 60_000),
        });
      }
    }
  }

  await recomputeZoneAnalytics();
  return {
    seeded: true,
    message: `Seeded ${insertedHospitals.length} hospitals, ${insertedAmbulances.length} ambulances, and ${CHENNAI_ACCIDENTS.length} Chennai emergency records.`,
  };
}
