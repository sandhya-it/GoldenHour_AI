-- GoldenHour AI — Standalone PostgreSQL Schema (Supabase / Neon compatible)
-- Paste into Supabase SQL Editor or Neon SQL Editor once before deploying on Vercel.

CREATE TABLE IF NOT EXISTS "hospitals" (
  "id" serial PRIMARY KEY NOT NULL,
  "code" text NOT NULL UNIQUE,
  "name" text NOT NULL,
  "zone" text NOT NULL,
  "latitude" real NOT NULL,
  "longitude" real NOT NULL,
  "trauma_beds_total" integer NOT NULL,
  "trauma_beds_available" integer NOT NULL,
  "icu_beds_total" integer NOT NULL,
  "icu_beds_available" integer NOT NULL,
  "ed_capacity_pct" integer NOT NULL,
  "blood_bank_available" boolean DEFAULT true NOT NULL,
  "imaging_available" boolean DEFAULT true NOT NULL,
  "trauma_team_ready" boolean DEFAULT true NOT NULL,
  "prep_delay_minutes" real DEFAULT 6 NOT NULL,
  "capability_level" text DEFAULT 'Level 1 Trauma' NOT NULL,
  "phone" text DEFAULT '+91-44-25305000' NOT NULL,
  "is_simulated" boolean DEFAULT true NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "hospital_resources" (
  "id" serial PRIMARY KEY NOT NULL,
  "hospital_id" integer NOT NULL REFERENCES "hospitals"("id") ON DELETE CASCADE,
  "resource_type" text NOT NULL,
  "label" text NOT NULL,
  "total_count" integer NOT NULL,
  "available_count" integer NOT NULL,
  "status" text DEFAULT 'ready' NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "ambulances" (
  "id" serial PRIMARY KEY NOT NULL,
  "unit_code" text NOT NULL UNIQUE,
  "callsign" text NOT NULL,
  "capability" text NOT NULL,
  "status" text DEFAULT 'available' NOT NULL,
  "zone" text NOT NULL,
  "latitude" real NOT NULL,
  "longitude" real NOT NULL,
  "mobilisation_minutes" real DEFAULT 2.5 NOT NULL,
  "equipment" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "crew_name" text NOT NULL,
  "is_simulated" boolean DEFAULT true NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "users" (
  "id" serial PRIMARY KEY NOT NULL,
  "uid" text NOT NULL UNIQUE,
  "email" text NOT NULL,
  "display_name" text NOT NULL,
  "role" text DEFAULT 'control_room' NOT NULL,
  "assigned_hospital_id" integer REFERENCES "hospitals"("id") ON DELETE SET NULL,
  "assigned_ambulance_id" integer REFERENCES "ambulances"("id") ON DELETE SET NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "accidents" (
  "id" serial PRIMARY KEY NOT NULL,
  "incident_code" text NOT NULL UNIQUE,
  "dedupe_key" text UNIQUE,
  "source" text DEFAULT 'manual' NOT NULL,
  "is_simulated" boolean DEFAULT false NOT NULL,
  "confidence_score" real,
  "accident_type" text NOT NULL,
  "location_label" text NOT NULL,
  "zone" text NOT NULL,
  "latitude" real NOT NULL,
  "longitude" real NOT NULL,
  "victim_count" integer DEFAULT 1 NOT NULL,
  "vehicle_condition" text DEFAULT 'moderate_damage' NOT NULL,
  "injury_category" text DEFAULT 'polytrauma' NOT NULL,
  "consciousness_status" text DEFAULT 'conscious' NOT NULL,
  "vitals_summary" jsonb,
  "reporter_contact" text,
  "image_data_url" text,
  "severity_level" text DEFAULT 'moderate' NOT NULL,
  "severity_score" integer DEFAULT 50 NOT NULL,
  "recommended_capability" text DEFAULT 'BLS' NOT NULL,
  "required_resources" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "assessment_explanation" text DEFAULT '' NOT NULL,
  "status" text DEFAULT 'detected' NOT NULL,
  "occurred_at" timestamp DEFAULT now() NOT NULL,
  "detected_at" timestamp DEFAULT now() NOT NULL,
  "assessed_at" timestamp,
  "dispatched_at" timestamp,
  "picked_up_at" timestamp,
  "arrived_at" timestamp,
  "definitive_care_at" timestamp,
  "estimated_ttdc_min" real,
  "actual_ttdc_min" real,
  "created_by_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "patients" (
  "id" serial PRIMARY KEY NOT NULL,
  "accident_id" integer NOT NULL REFERENCES "accidents"("id") ON DELETE CASCADE,
  "triage_tag" text NOT NULL,
  "estimated_age_group" text DEFAULT 'Adult' NOT NULL,
  "injury_summary" text NOT NULL,
  "consciousness" text NOT NULL,
  "systolic_bp" integer,
  "heart_rate" integer,
  "spo2" integer,
  "requires_blood_bank" boolean DEFAULT false NOT NULL,
  "requires_imaging" boolean DEFAULT false NOT NULL,
  "requires_icu" boolean DEFAULT false NOT NULL,
  "severity_level" text DEFAULT 'moderate' NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "ambulance_assignments" (
  "id" serial PRIMARY KEY NOT NULL,
  "accident_id" integer NOT NULL REFERENCES "accidents"("id") ON DELETE CASCADE,
  "ambulance_id" integer NOT NULL REFERENCES "ambulances"("id") ON DELETE CASCADE,
  "hospital_id" integer NOT NULL REFERENCES "hospitals"("id") ON DELETE CASCADE,
  "t_dispatch_min" real NOT NULL,
  "t_scene_min" real NOT NULL,
  "t_transport_min" real NOT NULL,
  "t_readiness_min" real NOT NULL,
  "total_ttdc_min" real NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "selection_reason" text NOT NULL,
  "alternatives_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "rejected_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "reoptimized_from_id" integer,
  "assigned_by_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "hospital_prealerts" (
  "id" serial PRIMARY KEY NOT NULL,
  "accident_id" integer NOT NULL REFERENCES "accidents"("id") ON DELETE CASCADE,
  "assignment_id" integer NOT NULL REFERENCES "ambulance_assignments"("id") ON DELETE CASCADE,
  "hospital_id" integer NOT NULL REFERENCES "hospitals"("id") ON DELETE CASCADE,
  "ambulance_id" integer NOT NULL REFERENCES "ambulances"("id") ON DELETE CASCADE,
  "severity_level" text NOT NULL,
  "victim_count" integer NOT NULL,
  "preliminary_info" text NOT NULL,
  "eta_minutes" real NOT NULL,
  "required_resources" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "requires_blood_bank" boolean DEFAULT false NOT NULL,
  "requires_imaging" boolean DEFAULT false NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "hospital_prep_minutes" real DEFAULT 6 NOT NULL,
  "notes" text,
  "accepted_by_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "emergency_events" (
  "id" serial PRIMARY KEY NOT NULL,
  "accident_id" integer NOT NULL REFERENCES "accidents"("id") ON DELETE CASCADE,
  "stage" text NOT NULL,
  "actor_role" text NOT NULL,
  "actor_name" text NOT NULL,
  "message" text NOT NULL,
  "metadata_json" jsonb,
  "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "incident_analytics" (
  "id" serial PRIMARY KEY NOT NULL,
  "zone" text NOT NULL UNIQUE,
  "center_lat" real NOT NULL,
  "center_lng" real NOT NULL,
  "incident_count" integer DEFAULT 0 NOT NULL,
  "critical_count" integer DEFAULT 0 NOT NULL,
  "avg_ttdc_min" real DEFAULT 0 NOT NULL,
  "golden_hour_compliance_pct" real DEFAULT 0 NOT NULL,
  "coverage_gap_score" real DEFAULT 0 NOT NULL,
  "recommended_action" text NOT NULL,
  "recorded_at" timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "idx_hospital_resources_hospital" ON "hospital_resources" ("hospital_id");
CREATE INDEX IF NOT EXISTS "idx_accidents_status" ON "accidents" ("status");
CREATE INDEX IF NOT EXISTS "idx_accidents_severity" ON "accidents" ("severity_level");
CREATE INDEX IF NOT EXISTS "idx_accidents_zone" ON "accidents" ("zone");
CREATE INDEX IF NOT EXISTS "idx_patients_accident" ON "patients" ("accident_id");
CREATE INDEX IF NOT EXISTS "idx_assignments_accident" ON "ambulance_assignments" ("accident_id");
CREATE INDEX IF NOT EXISTS "idx_assignments_active" ON "ambulance_assignments" ("is_active");
CREATE INDEX IF NOT EXISTS "idx_prealerts_hospital" ON "hospital_prealerts" ("hospital_id");
CREATE INDEX IF NOT EXISTS "idx_prealerts_accident" ON "hospital_prealerts" ("accident_id");
CREATE INDEX IF NOT EXISTS "idx_events_accident" ON "emergency_events" ("accident_id");
