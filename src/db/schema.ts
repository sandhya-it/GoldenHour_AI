import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import type { TtdcCandidate, VitalsInput } from '../shared/types.ts';

export const hospitals = pgTable('hospitals', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  zone: text('zone').notNull(),
  latitude: real('latitude').notNull(),
  longitude: real('longitude').notNull(),
  traumaBedsTotal: integer('trauma_beds_total').notNull(),
  traumaBedsAvailable: integer('trauma_beds_available').notNull(),
  icuBedsTotal: integer('icu_beds_total').notNull(),
  icuBedsAvailable: integer('icu_beds_available').notNull(),
  edCapacityPct: integer('ed_capacity_pct').notNull(),
  bloodBankAvailable: boolean('blood_bank_available').notNull().default(true),
  imagingAvailable: boolean('imaging_available').notNull().default(true),
  traumaTeamReady: boolean('trauma_team_ready').notNull().default(true),
  prepDelayMinutes: real('prep_delay_minutes').notNull().default(6),
  capabilityLevel: text('capability_level').notNull().default('Level 1 Trauma'),
  phone: text('phone').notNull().default('+91-44-25305000'),
  isSimulated: boolean('is_simulated').notNull().default(true),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const hospitalResources = pgTable(
  'hospital_resources',
  {
    id: serial('id').primaryKey(),
    hospitalId: integer('hospital_id')
      .notNull()
      .references(() => hospitals.id, { onDelete: 'cascade' }),
    resourceType: text('resource_type').notNull(),
    label: text('label').notNull(),
    totalCount: integer('total_count').notNull(),
    availableCount: integer('available_count').notNull(),
    status: text('status').notNull().default('ready'),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    hospitalIdx: index('idx_hospital_resources_hospital').on(table.hospitalId),
  }),
);

export const ambulances = pgTable('ambulances', {
  id: serial('id').primaryKey(),
  unitCode: text('unit_code').notNull().unique(),
  callsign: text('callsign').notNull(),
  capability: text('capability').notNull(), // ALS | BLS
  status: text('status').notNull().default('available'),
  zone: text('zone').notNull(),
  latitude: real('latitude').notNull(),
  longitude: real('longitude').notNull(),
  mobilisationMinutes: real('mobilisation_minutes').notNull().default(2.5),
  equipment: jsonb('equipment').$type<string[]>().notNull().default([]),
  crewName: text('crew_name').notNull(),
  isSimulated: boolean('is_simulated').notNull().default(true),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull(),
  passwordHash: text('password_hash'),
  role: text('role').notNull().default('control_room'), // control_room | ambulance | hospital
  assignedHospitalId: integer('assigned_hospital_id').references(() => hospitals.id, {
    onDelete: 'set null',
  }),
  assignedAmbulanceId: integer('assigned_ambulance_id').references(() => ambulances.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const accidents = pgTable(
  'accidents',
  {
    id: serial('id').primaryKey(),
    incidentCode: text('incident_code').notNull().unique(),
    dedupeKey: text('dedupe_key').unique(),
    source: text('source').notNull().default('manual'),
    isSimulated: boolean('is_simulated').notNull().default(false),
    confidenceScore: real('confidence_score'),
    accidentType: text('accident_type').notNull(),
    locationLabel: text('location_label').notNull(),
    zone: text('zone').notNull(),
    latitude: real('latitude').notNull(),
    longitude: real('longitude').notNull(),
    victimCount: integer('victim_count').notNull().default(1),
    vehicleCondition: text('vehicle_condition').notNull().default('moderate_damage'),
    injuryCategory: text('injury_category').notNull().default('polytrauma'),
    consciousnessStatus: text('consciousness_status').notNull().default('conscious'),
    vitalsSummary: jsonb('vitals_summary').$type<VitalsInput | null>(),
    reporterContact: text('reporter_contact'),
    imageDataUrl: text('image_data_url'),
    severityLevel: text('severity_level').notNull().default('moderate'),
    severityScore: integer('severity_score').notNull().default(50),
    recommendedCapability: text('recommended_capability').notNull().default('BLS'),
    requiredResources: jsonb('required_resources').$type<string[]>().notNull().default([]),
    assessmentExplanation: text('assessment_explanation').notNull().default(''),
    status: text('status').notNull().default('detected'),
    occurredAt: timestamp('occurred_at').notNull().defaultNow(),
    detectedAt: timestamp('detected_at').notNull().defaultNow(),
    assessedAt: timestamp('assessed_at'),
    dispatchedAt: timestamp('dispatched_at'),
    pickedUpAt: timestamp('picked_up_at'),
    arrivedAt: timestamp('arrived_at'),
    definitiveCareAt: timestamp('definitive_care_at'),
    estimatedTtdcMin: real('estimated_ttdc_min'),
    actualTtdcMin: real('actual_ttdc_min'),
    createdByUserId: integer('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    statusIdx: index('idx_accidents_status').on(table.status),
    severityIdx: index('idx_accidents_severity').on(table.severityLevel),
    zoneIdx: index('idx_accidents_zone').on(table.zone),
  }),
);

export const patients = pgTable(
  'patients',
  {
    id: serial('id').primaryKey(),
    accidentId: integer('accident_id')
      .notNull()
      .references(() => accidents.id, { onDelete: 'cascade' }),
    triageTag: text('triage_tag').notNull(),
    estimatedAgeGroup: text('estimated_age_group').notNull().default('Adult'),
    injurySummary: text('injury_summary').notNull(),
    consciousness: text('consciousness').notNull(),
    systolicBp: integer('systolic_bp'),
    heartRate: integer('heart_rate'),
    spo2: integer('spo2'),
    requiresBloodBank: boolean('requires_blood_bank').notNull().default(false),
    requiresImaging: boolean('requires_imaging').notNull().default(false),
    requiresIcu: boolean('requires_icu').notNull().default(false),
    severityLevel: text('severity_level').notNull().default('moderate'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => ({
    accidentIdx: index('idx_patients_accident').on(table.accidentId),
  }),
);

export const ambulanceAssignments = pgTable(
  'ambulance_assignments',
  {
    id: serial('id').primaryKey(),
    accidentId: integer('accident_id')
      .notNull()
      .references(() => accidents.id, { onDelete: 'cascade' }),
    ambulanceId: integer('ambulance_id')
      .notNull()
      .references(() => ambulances.id, { onDelete: 'cascade' }),
    hospitalId: integer('hospital_id')
      .notNull()
      .references(() => hospitals.id, { onDelete: 'cascade' }),
    tDispatchMin: real('t_dispatch_min').notNull(),
    tSceneMin: real('t_scene_min').notNull(),
    tTransportMin: real('t_transport_min').notNull(),
    tReadinessMin: real('t_readiness_min').notNull(),
    totalTtdcMin: real('total_ttdc_min').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    selectionReason: text('selection_reason').notNull(),
    alternativesJson: jsonb('alternatives_json').$type<TtdcCandidate[]>().notNull().default([]),
    rejectedJson: jsonb('rejected_json').$type<TtdcCandidate[]>().notNull().default([]),
    reoptimizedFromId: integer('reoptimized_from_id'),
    assignedByUserId: integer('assigned_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    accidentIdx: index('idx_assignments_accident').on(table.accidentId),
    activeIdx: index('idx_assignments_active').on(table.isActive),
  }),
);

export const hospitalPrealerts = pgTable(
  'hospital_prealerts',
  {
    id: serial('id').primaryKey(),
    accidentId: integer('accident_id')
      .notNull()
      .references(() => accidents.id, { onDelete: 'cascade' }),
    assignmentId: integer('assignment_id')
      .notNull()
      .references(() => ambulanceAssignments.id, { onDelete: 'cascade' }),
    hospitalId: integer('hospital_id')
      .notNull()
      .references(() => hospitals.id, { onDelete: 'cascade' }),
    ambulanceId: integer('ambulance_id')
      .notNull()
      .references(() => ambulances.id, { onDelete: 'cascade' }),
    severityLevel: text('severity_level').notNull(),
    victimCount: integer('victim_count').notNull(),
    preliminaryInfo: text('preliminary_info').notNull(),
    etaMinutes: real('eta_minutes').notNull(),
    requiredResources: jsonb('required_resources').$type<string[]>().notNull().default([]),
    requiresBloodBank: boolean('requires_blood_bank').notNull().default(false),
    requiresImaging: boolean('requires_imaging').notNull().default(false),
    status: text('status').notNull().default('pending'),
    hospitalPrepMinutes: real('hospital_prep_minutes').notNull().default(6),
    notes: text('notes'),
    acceptedByUserId: integer('accepted_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    hospitalIdx: index('idx_prealerts_hospital').on(table.hospitalId),
    accidentIdx: index('idx_prealerts_accident').on(table.accidentId),
  }),
);

export const emergencyEvents = pgTable(
  'emergency_events',
  {
    id: serial('id').primaryKey(),
    accidentId: integer('accident_id')
      .notNull()
      .references(() => accidents.id, { onDelete: 'cascade' }),
    stage: text('stage').notNull(),
    actorRole: text('actor_role').notNull(),
    actorName: text('actor_name').notNull(),
    message: text('message').notNull(),
    metadataJson: jsonb('metadata_json').$type<Record<string, unknown> | null>(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => ({
    accidentIdx: index('idx_events_accident').on(table.accidentId),
  }),
);

export const incidentAnalytics = pgTable('incident_analytics', {
  id: serial('id').primaryKey(),
  zone: text('zone').notNull().unique(),
  centerLat: real('center_lat').notNull(),
  centerLng: real('center_lng').notNull(),
  incidentCount: integer('incident_count').notNull().default(0),
  criticalCount: integer('critical_count').notNull().default(0),
  avgTtdcMin: real('avg_ttdc_min').notNull().default(0),
  goldenHourCompliancePct: real('golden_hour_compliance_pct').notNull().default(0),
  coverageGapScore: real('coverage_gap_score').notNull().default(0),
  recommendedAction: text('recommended_action').notNull(),
  recordedAt: timestamp('recorded_at').notNull().defaultNow(),
});
