import express from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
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
  users,
} from '../db/schema.ts';
import { recomputeZoneAnalytics, seedDatabase } from '../db/seed.ts';
import { assessIncidentSeverity } from '../engine/severity.ts';
import { haversineKm, optimizeTtdc } from '../engine/ttdc.ts';
import { requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';
import { hashPassword, signSessionToken, verifyPassword } from '../lib/session.ts';
import type {
  AmbulanceCapability,
  LifecycleStage,
  SeverityLevel,
  UserRole,
} from '../shared/types.ts';

export function createApiApp() {
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '4mb' }));

// Disable leaky header
app.disable('x-powered-by');

const ALLOWED_ROLES = ['control_room', 'ambulance', 'hospital'] as const;
const ALLOWED_SOURCES = ['manual', 'gps', 'cctv_simulated', 'iot_simulated'] as const;
const ALLOWED_STAGES = [
  'detected',
  'assessed',
  'ambulance_assigned',
  'hospital_selected',
  'prealert_sent',
  'dispatched',
  'picked_up',
  'arrived',
  'definitive_care',
] as const;

const ALLOWED_AMBULANCE_STATUSES = [
  'available',
  'dispatched',
  'en_route_scene',
  'at_scene',
  'transporting',
  'maintenance',
] as const;

const ALLOWED_PREALERT_STATUSES = [
  'pending',
  'accepted',
  'preparing',
  'ready',
  'arrived',
] as const;

const vitalsSchema = z
  .object({
    systolicBp: z.number().int().min(30).max(260).nullable().optional(),
    heartRate: z.number().int().min(20).max(240).nullable().optional(),
    spo2: z.number().int().min(40).max(100).nullable().optional(),
    respiratoryRate: z.number().int().min(4).max(60).nullable().optional(),
  })
  .nullable()
  .optional();

const createAccidentSchema = z.object({
  source: z.enum(ALLOWED_SOURCES).default('manual'),
  dedupeKey: z.string().max(120).optional(),
  confidenceScore: z.number().min(0).max(1).nullable().optional(),
  accidentType: z.string().min(2).max(60),
  locationLabel: z.string().min(3).max(180),
  zone: z.string().min(2).max(80).default('Central Chennai'),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  victimCount: z.number().int().min(1).max(50).default(1),
  vehicleCondition: z.string().min(2).max(60).default('moderate_damage'),
  injuryCategory: z.string().min(2).max(60).default('polytrauma'),
  consciousnessStatus: z.string().min(2).max(60).default('conscious'),
  vitalsSummary: vitalsSchema,
  reporterContact: z.string().max(120).nullable().optional(),
  imageDataUrl: z
    .string()
    .max(2_500_000)
    .refine(
      (val) =>
        val === '' ||
        /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(val),
      'Only base64 PNG/JPEG/WebP image previews are permitted',
    )
    .nullable()
    .optional(),
  occurredAt: z.string().optional(),
});

const assessSchema = z.object({
  victimCount: z.number().int().min(1).max(50).optional(),
  injuryCategory: z.string().min(2).max(60).optional(),
  accidentType: z.string().min(2).max(60).optional(),
  vehicleCondition: z.string().min(2).max(60).optional(),
  consciousnessStatus: z.string().min(2).max(60).optional(),
  vitalsSummary: vitalsSchema,
});

const optimizeSchema = z.object({
  commit: z.boolean().default(false),
  trafficMultiplier: z.number().min(0.6).max(2.5).default(1.0),
});

const statusUpdateSchema = z.object({
  status: z.enum(ALLOWED_STAGES),
  note: z.string().max(300).optional(),
});

const ambulanceUpdateSchema = z.object({
  status: z.enum(ALLOWED_AMBULANCE_STATUSES).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  mobilisationMinutes: z.number().min(0.5).max(30).optional(),
  zone: z.string().min(2).max(80).optional(),
});

const hospitalUpdateSchema = z.object({
  traumaBedsAvailable: z.number().int().min(0).max(100).optional(),
  icuBedsAvailable: z.number().int().min(0).max(100).optional(),
  edCapacityPct: z.number().int().min(0).max(100).optional(),
  bloodBankAvailable: z.boolean().optional(),
  imagingAvailable: z.boolean().optional(),
  traumaTeamReady: z.boolean().optional(),
  prepDelayMinutes: z.number().min(1).max(90).optional(),
});

const prealertUpdateSchema = z.object({
  status: z.enum(ALLOWED_PREALERT_STATUSES).optional(),
  hospitalPrepMinutes: z.number().min(1).max(90).optional(),
  notes: z.string().max(400).optional(),
});

function parseId(raw: string): number | null {
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) return null;
  return num;
}

function generateIncidentCode(): string {
  const suffix = String(Date.now()).slice(-5);
  const rand = Math.floor(10 + Math.random() * 89);
  return `INC-2026-${suffix}${rand}`;
}

function checkNeedsBloodBank(resources: string[]): boolean {
  return resources.some((r) => r.toLowerCase().includes('blood'));
}

function checkNeedsImaging(resources: string[]): boolean {
  return resources.some((r) => r.toLowerCase().includes('imaging') || r.toLowerCase().includes('ct'));
}

function checkNeedsIcu(resources: string[]): boolean {
  return resources.some((r) => r.toLowerCase().includes('icu'));
}

async function detectReoptimizationAlerts() {
  const activeAccidents = await db
    .select()
    .from(accidents)
    .where(eq(accidents.status, 'prealert_sent'));
  const allAmbs = await db.select().from(ambulances);
  const allHosps = await db.select().from(hospitals);

  const alerts: {
    accidentId: number;
    incidentCode: string;
    currentHospitalId: number;
    currentTtdcMin: number;
    suggestedHospitalName: string;
    suggestedAmbulanceCode: string;
    suggestedTtdcMin: number;
    savedMinutes: number;
  }[] = [];

  for (const acc of activeAccidents) {
    const [activeAssign] = await db
      .select()
      .from(ambulanceAssignments)
      .where(and(eq(ambulanceAssignments.accidentId, acc.id), eq(ambulanceAssignments.isActive, true)))
      .orderBy(desc(ambulanceAssignments.id))
      .limit(1);
    if (!activeAssign) continue;

    const opt = optimizeTtdc(
      {
        latitude: acc.latitude,
        longitude: acc.longitude,
        victimCount: acc.victimCount,
        severityLevel: acc.severityLevel as SeverityLevel,
        recommendedCapability: acc.recommendedCapability as AmbulanceCapability,
        requiresBloodBank: checkNeedsBloodBank(acc.requiredResources),
        requiresImaging: checkNeedsImaging(acc.requiredResources),
        requiresIcu: checkNeedsIcu(acc.requiredResources),
      },
      allAmbs.map((a) => ({
        id: a.id,
        unitCode: a.unitCode,
        capability: a.capability as AmbulanceCapability,
        status: a.status,
        latitude: a.latitude,
        longitude: a.longitude,
        mobilisationMinutes: a.mobilisationMinutes,
        equipment: a.equipment,
      })),
      allHosps.map((h) => ({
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

// ---------- Public Health Check ----------
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// ---------- Email / Password Auth Routes (PostgreSQL-backed, zero Firebase toggle required) ----------
const registerSchema = z.object({
  displayName: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(140),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
  role: z.enum(ALLOWED_ROLES).default('control_room'),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(140),
  password: z.string().min(1, 'Enter your password').max(128),
});

function isDbConfigMissing(): boolean {
  return !process.env['SQL_HOST'] || !process.env['SQL_DB_NAME'] || !process.env['SQL_USER'];
}

function formatAuthDbError(error: unknown): string {
  const errObj = error as { code?: string; cause?: { code?: string } } | null;
  const code = errObj?.code ?? errObj?.cause?.code ?? '';
  if (code === '42P01') {
    return 'Database tables are missing. Run drizzle/supabase_neon_schema.sql in your PostgreSQL SQL Editor and try again.';
  }
  if (code === '28P01') {
    return 'Database password or username was rejected. Check SQL_USER and SQL_PASSWORD in your hosting settings.';
  }
  if (code === 'ENOTFOUND' || code === 'ECONNREFUSED' || code === 'ETIMEDOUT') {
    return 'Could not connect to PostgreSQL. Check SQL_HOST, SQL_PORT, and SQL_SSL=true in your hosting settings.';
  }
  return 'Unable to complete authentication right now. Please try again.';
}

app.post('/api/auth/register', async (req, res) => {
  try {
    if (isDbConfigMissing()) {
      res.status(503).json({
        error:
          'Database is not configured on this server yet. Set SQL_HOST, SQL_PORT, SQL_DB_NAME, SQL_USER, SQL_PASSWORD, and SQL_SSL=true in your hosting settings.',
      });
      return;
    }

    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstErr = Object.values(parsed.error.flatten().fieldErrors).flat()[0];
      res.status(400).json({ error: firstErr || 'Invalid registration details' });
      return;
    }

    const { displayName, email, password, role } = parsed.data;
    const existing = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (existing.length > 0) {
      res.status(409).json({
        error: 'An account with this email already exists. Switch to Sign In instead.',
      });
      return;
    }

    const passwordHash = hashPassword(password);
    const uid = `local-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    const [created] = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName,
        passwordHash,
        role,
      })
      .returning();

    await seedDatabase({ reset: false });
    const token = signSessionToken({ id: created.id, uid: created.uid, email: created.email });

    res.status(201).json({
      token,
      user: {
        id: created.id,
        uid: created.uid,
        email: created.email,
        displayName: created.displayName,
        role: created.role as UserRole,
        assignedHospitalId: created.assignedHospitalId ?? null,
        assignedAmbulanceId: created.assignedAmbulanceId ?? null,
      },
    });
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ error: formatAuthDbError(error) });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    if (isDbConfigMissing()) {
      res.status(503).json({
        error:
          'Database is not configured on this server yet. Set SQL_HOST, SQL_PORT, SQL_DB_NAME, SQL_USER, SQL_PASSWORD, and SQL_SSL=true in your hosting settings.',
      });
      return;
    }

    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstErr = Object.values(parsed.error.flatten().fieldErrors).flat()[0];
      res.status(400).json({ error: firstErr || 'Enter a valid email and password' });
      return;
    }

    const { email, password } = parsed.data;
    const rows = await db.select().from(users).where(eq(users.email, email)).limit(1);
    const account = rows[0];

    if (!account) {
      res.status(401).json({
        error: 'No account found with this email. Switch to Create Account to sign up.',
      });
      return;
    }

    if (!account.passwordHash) {
      res.status(401).json({
        error: 'This account does not have a password set. Please create a new account with a different email.',
      });
      return;
    }

    if (!verifyPassword(password, account.passwordHash)) {
      res.status(401).json({ error: 'Incorrect password. Please try again.' });
      return;
    }

    await seedDatabase({ reset: false });
    const token = signSessionToken({ id: account.id, uid: account.uid, email: account.email });

    res.json({
      token,
      user: {
        id: account.id,
        uid: account.uid,
        email: account.email,
        displayName: account.displayName,
        role: account.role as UserRole,
        assignedHospitalId: account.assignedHospitalId ?? null,
        assignedAmbulanceId: account.assignedAmbulanceId ?? null,
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: formatAuthDbError(error) });
  }
});

// ---------- Auth & Role Routes ----------
app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    // Auto-seed Chennai dataset on first authenticated entry so dashboard is immediately populated
    await seedDatabase({ reset: false });
    res.json({ user: req.userProfile });
  } catch (error) {
    console.error('Failed to load profile:', error);
    res.status(500).json({ error: 'Unable to load user profile' });
  }
});

app.patch('/api/auth/role', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        role: z.enum(ALLOWED_ROLES),
        assignedHospitalId: z.number().int().positive().nullable().optional(),
        assignedAmbulanceId: z.number().int().positive().nullable().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid role selection', details: parsed.error.flatten() });
      return;
    }

    const updated = await db
      .update(users)
      .set({
        role: parsed.data.role,
        assignedHospitalId: parsed.data.assignedHospitalId ?? req.userProfile!.assignedHospitalId,
        assignedAmbulanceId: parsed.data.assignedAmbulanceId ?? req.userProfile!.assignedAmbulanceId,
        updatedAt: new Date(),
      })
      .where(eq(users.id, req.userProfile!.id))
      .returning();

    const u = updated[0];
    res.json({
      user: {
        id: u.id,
        uid: u.uid,
        email: u.email,
        displayName: u.displayName,
        role: u.role as UserRole,
        assignedHospitalId: u.assignedHospitalId,
        assignedAmbulanceId: u.assignedAmbulanceId,
      },
    });
  } catch (error) {
    console.error('Role update failed:', error);
    res.status(500).json({ error: 'Failed to update role' });
  }
});

// ---------- Command Centre Dashboard Summary ----------
app.get('/api/dashboard/summary', requireAuth, async (_req, res) => {
  try {
    const [allAccidents, allAmbulances, allHospitals, recentEventsRaw] = await Promise.all([
      db.select().from(accidents).orderBy(desc(accidents.detectedAt)),
      db.select().from(ambulances).orderBy(ambulances.unitCode),
      db.select().from(hospitals).orderBy(hospitals.name),
      db
        .select({
          id: emergencyEvents.id,
          accidentId: emergencyEvents.accidentId,
          stage: emergencyEvents.stage,
          actorRole: emergencyEvents.actorRole,
          actorName: emergencyEvents.actorName,
          message: emergencyEvents.message,
          metadataJson: emergencyEvents.metadataJson,
          createdAt: emergencyEvents.createdAt,
          incidentCode: accidents.incidentCode,
        })
        .from(emergencyEvents)
        .innerJoin(accidents, eq(emergencyEvents.accidentId, accidents.id))
        .orderBy(desc(emergencyEvents.createdAt))
        .limit(18),
    ]);

    const activeEmergencies = allAccidents.filter((a) => a.status !== 'definitive_care').length;
    const completed = allAccidents.filter((a) => a.status === 'definitive_care');
    const availableAmbulances = allAmbulances.filter((a) => a.status === 'available').length;
    const respondingAmbulances = allAmbulances.filter(
      (a) => a.status !== 'available' && a.status !== 'maintenance',
    ).length;
    const availableHospitals = allHospitals.filter(
      (h) => h.traumaBedsAvailable > 0 && h.edCapacityPct >= 15,
    ).length;
    const criticalPatients = allAccidents
      .filter((a) => a.severityLevel === 'critical' && a.status !== 'definitive_care')
      .reduce((sum, a) => sum + a.victimCount, 0);

    const ttdcValues = completed
      .map((a) => a.actualTtdcMin)
      .filter((v): v is number => typeof v === 'number');
    const fallbackTtdc = allAccidents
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
    for (const a of allAccidents) {
      severityMap.set(a.severityLevel, (severityMap.get(a.severityLevel) ?? 0) + 1);
    }

    const ambMap = new Map<string, number>([
      ['available', 0],
      ['responding', 0],
      ['maintenance', 0],
    ]);
    for (const amb of allAmbulances) {
      if (amb.status === 'available') ambMap.set('available', (ambMap.get('available') ?? 0) + 1);
      else if (amb.status === 'maintenance')
        ambMap.set('maintenance', (ambMap.get('maintenance') ?? 0) + 1);
      else ambMap.set('responding', (ambMap.get('responding') ?? 0) + 1);
    }

    const reoptimizationAlerts = await detectReoptimizationAlerts();

    res.json({
      totalAccidents: allAccidents.length,
      activeEmergencies,
      availableAmbulances,
      respondingAmbulances,
      totalAmbulances: allAmbulances.length,
      availableHospitals,
      totalHospitals: allHospitals.length,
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
      hospitalReadiness: allHospitals,
      recentEvents: recentEventsRaw,
      reoptimizationAlerts,
    });
  } catch (error) {
    console.error('Dashboard summary error:', error);
    res.status(500).json({ error: 'Failed to calculate dashboard metrics' });
  }
});

// ---------- Accidents CRUD & Lifecycle ----------
app.get('/api/accidents', requireAuth, async (req, res) => {
  try {
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : '';
    const severityFilter = typeof req.query.severity === 'string' ? req.query.severity : '';
    const zoneFilter = typeof req.query.zone === 'string' ? req.query.zone : '';

    let rows = await db.select().from(accidents).orderBy(desc(accidents.detectedAt));
    if (statusFilter && statusFilter !== 'all') {
      if (statusFilter === 'active') rows = rows.filter((r) => r.status !== 'definitive_care');
      else rows = rows.filter((r) => r.status === statusFilter);
    }
    if (severityFilter && severityFilter !== 'all') {
      rows = rows.filter((r) => r.severityLevel === severityFilter);
    }
    if (zoneFilter && zoneFilter !== 'all') {
      rows = rows.filter((r) => r.zone === zoneFilter);
    }

    const activeAssignments = await db
      .select()
      .from(ambulanceAssignments)
      .where(eq(ambulanceAssignments.isActive, true));
    const allAmbs = await db.select().from(ambulances);
    const allHosps = await db.select().from(hospitals);
    const ambById = new Map(allAmbs.map((a) => [a.id, a]));
    const hospById = new Map(allHosps.map((h) => [h.id, h]));

    const assignmentByAccident = new Map(
      activeAssignments.map((asgn) => [
        asgn.accidentId,
        {
          ...asgn,
          ambulance: ambById.get(asgn.ambulanceId),
          hospital: hospById.get(asgn.hospitalId),
        },
      ]),
    );

    res.json({
      accidents: rows.map((r) => ({
        ...r,
        activeAssignment: assignmentByAccident.get(r.id) ?? null,
      })),
    });
  } catch (error) {
    console.error('Failed to list accidents:', error);
    res.status(500).json({ error: 'Failed to load incidents' });
  }
});

app.get('/api/accidents/:id', requireAuth, async (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid accident ID' });
      return;
    }

    const [accident] = await db.select().from(accidents).where(eq(accidents.id, id));
    if (!accident) {
      res.status(404).json({ error: 'Incident not found' });
      return;
    }

    const [patientRows, assignmentRows, prealertRows, eventRows, allAmbs, allHosps] =
      await Promise.all([
        db.select().from(patients).where(eq(patients.accidentId, id)),
        db
          .select()
          .from(ambulanceAssignments)
          .where(eq(ambulanceAssignments.accidentId, id))
          .orderBy(desc(ambulanceAssignments.id)),
        db
          .select()
          .from(hospitalPrealerts)
          .where(eq(hospitalPrealerts.accidentId, id))
          .orderBy(desc(hospitalPrealerts.id)),
        db
          .select()
          .from(emergencyEvents)
          .where(eq(emergencyEvents.accidentId, id))
          .orderBy(emergencyEvents.createdAt),
        db.select().from(ambulances),
        db.select().from(hospitals),
      ]);

    const ambById = new Map(allAmbs.map((a) => [a.id, a]));
    const hospById = new Map(allHosps.map((h) => [h.id, h]));

    res.json({
      accident,
      patients: patientRows,
      assignments: assignmentRows.map((asgn) => ({
        ...asgn,
        ambulance: ambById.get(asgn.ambulanceId),
        hospital: hospById.get(asgn.hospitalId),
      })),
      prealerts: prealertRows.map((p) => ({
        ...p,
        ambulanceCode: ambById.get(p.ambulanceId)?.unitCode,
        hospitalName: hospById.get(p.hospitalId)?.name,
      })),
      events: eventRows,
    });
  } catch (error) {
    console.error('Failed to fetch accident details:', error);
    res.status(500).json({ error: 'Failed to load incident details' });
  }
});

app.post('/api/accidents', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = createAccidentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const dedupeKey =
      d.dedupeKey ||
      `${d.source}-${d.latitude.toFixed(4)}-${d.longitude.toFixed(4)}-${Math.floor(Date.now() / 60_000)}`;

    const existing = await db
      .select()
      .from(accidents)
      .where(eq(accidents.dedupeKey, dedupeKey))
      .limit(1);
    if (existing.length > 0) {
      res.status(409).json({
        error: `Duplicate incident suppressed (${existing[0].incidentCode}). Identical alert already registered within the active window.`,
        existingAccident: existing[0],
      });
      return;
    }

    const assessment = assessIncidentSeverity({
      victimCount: d.victimCount,
      injuryCategory: d.injuryCategory,
      accidentType: d.accidentType,
      vehicleCondition: d.vehicleCondition,
      consciousnessStatus: d.consciousnessStatus,
      vitals: d.vitalsSummary ?? null,
    });

    const incidentCode = generateIncidentCode();
    const occurredAt = d.occurredAt && !Number.isNaN(Date.parse(d.occurredAt))
      ? new Date(d.occurredAt)
      : new Date();

    const isSimulated = d.source === 'cctv_simulated' || d.source === 'iot_simulated';

    const created = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(accidents)
        .values({
          incidentCode,
          dedupeKey,
          source: d.source,
          isSimulated,
          confidenceScore: d.confidenceScore ?? (isSimulated ? 0.91 : null),
          accidentType: d.accidentType,
          locationLabel: d.locationLabel,
          zone: d.zone,
          latitude: d.latitude,
          longitude: d.longitude,
          victimCount: d.victimCount,
          vehicleCondition: d.vehicleCondition,
          injuryCategory: d.injuryCategory,
          consciousnessStatus: d.consciousnessStatus,
          vitalsSummary: d.vitalsSummary ?? null,
          reporterContact: d.reporterContact ?? null,
          imageDataUrl: d.imageDataUrl || null,
          severityLevel: assessment.severityLevel,
          severityScore: assessment.severityScore,
          recommendedCapability: assessment.recommendedCapability,
          requiredResources: assessment.requiredResources,
          assessmentExplanation: assessment.assessmentExplanation,
          status: 'detected',
          occurredAt,
          detectedAt: new Date(),
          createdByUserId: req.userProfile!.id,
        })
        .returning();

      await tx.insert(patients).values({
        accidentId: row.id,
        triageTag:
          assessment.severityLevel === 'critical'
            ? 'RED'
            : assessment.severityLevel === 'high'
              ? 'ORANGE'
              : assessment.severityLevel === 'moderate'
                ? 'YELLOW'
                : 'GREEN',
        injurySummary: `${d.injuryCategory.replace(/_/g, ' ')} (${d.accidentType.replace(/_/g, ' ')})`,
        consciousness: d.consciousnessStatus,
        systolicBp: d.vitalsSummary?.systolicBp ?? null,
        heartRate: d.vitalsSummary?.heartRate ?? null,
        spo2: d.vitalsSummary?.spo2 ?? null,
        requiresBloodBank: assessment.requiresBloodBank,
        requiresImaging: assessment.requiresImaging,
        requiresIcu: assessment.requiresIcu,
        severityLevel: assessment.severityLevel,
      });

      await tx.insert(emergencyEvents).values({
        accidentId: row.id,
        stage: 'detected',
        actorRole: req.userProfile!.role,
        actorName: req.userProfile!.displayName,
        message: `Incident ${incidentCode} logged via ${d.source.replace(/_/g, ' ')} at ${d.locationLabel}.`,
        metadataJson: { source: d.source, victimCount: d.victimCount, isSimulated },
      });

      return row;
    });

    await recomputeZoneAnalytics();
    res.status(201).json({ accident: created, assessment });
  } catch (error) {
    console.error('Failed to create accident:', error);
    res.status(500).json({ error: 'Failed to register emergency incident' });
  }
});

app.post('/api/accidents/:id/assess', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid accident ID' });
      return;
    }
    const parsed = assessSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid assessment input', details: parsed.error.flatten() });
      return;
    }

    const [acc] = await db.select().from(accidents).where(eq(accidents.id, id));
    if (!acc) {
      res.status(404).json({ error: 'Incident not found' });
      return;
    }

    const victimCount = parsed.data.victimCount ?? acc.victimCount;
    const injuryCategory = parsed.data.injuryCategory ?? acc.injuryCategory;
    const accidentType = parsed.data.accidentType ?? acc.accidentType;
    const vehicleCondition = parsed.data.vehicleCondition ?? acc.vehicleCondition;
    const consciousnessStatus = parsed.data.consciousnessStatus ?? acc.consciousnessStatus;
    const vitalsSummary = parsed.data.vitalsSummary !== undefined ? parsed.data.vitalsSummary : acc.vitalsSummary;

    const assessment = assessIncidentSeverity({
      victimCount,
      injuryCategory,
      accidentType,
      vehicleCondition,
      consciousnessStatus,
      vitals: vitalsSummary,
    });

    const nextStatus = acc.status === 'detected' ? 'assessed' : acc.status;

    const [updated] = await db
      .update(accidents)
      .set({
        victimCount,
        injuryCategory,
        accidentType,
        vehicleCondition,
        consciousnessStatus,
        vitalsSummary,
        severityLevel: assessment.severityLevel,
        severityScore: assessment.severityScore,
        recommendedCapability: assessment.recommendedCapability,
        requiredResources: assessment.requiredResources,
        assessmentExplanation: assessment.assessmentExplanation,
        status: nextStatus,
        assessedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(accidents.id, id))
      .returning();

    await db.insert(emergencyEvents).values({
      accidentId: id,
      stage: 'assessed',
      actorRole: req.userProfile!.role,
      actorName: req.userProfile!.displayName,
      message: `Severity assessed: ${assessment.severityLevel.toUpperCase()} (${assessment.severityScore}/100). Recommended ${assessment.recommendedCapability}.`,
      metadataJson: {
        severityLevel: assessment.severityLevel,
        severityScore: assessment.severityScore,
        recommendedCapability: assessment.recommendedCapability,
      },
    });

    await recomputeZoneAnalytics();
    res.json({ accident: updated, assessment });
  } catch (error) {
    console.error('Assessment failed:', error);
    res.status(500).json({ error: 'Failed to assess incident severity' });
  }
});

// ---------- TTDC Optimisation & Transactional Assignment ----------
app.post('/api/accidents/:id/optimize', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid accident ID' });
      return;
    }

    const parsed = optimizeSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid optimization request' });
      return;
    }

    const [acc] = await db.select().from(accidents).where(eq(accidents.id, id));
    if (!acc) {
      res.status(404).json({ error: 'Incident not found' });
      return;
    }

    const [allAmbs, allHosps, prevActive] = await Promise.all([
      db.select().from(ambulances),
      db.select().from(hospitals),
      db
        .select()
        .from(ambulanceAssignments)
        .where(and(eq(ambulanceAssignments.accidentId, id), eq(ambulanceAssignments.isActive, true)))
        .limit(1),
    ]);

    const currentAmbId = prevActive[0]?.ambulanceId;

    const result = optimizeTtdc(
      {
        latitude: acc.latitude,
        longitude: acc.longitude,
        victimCount: acc.victimCount,
        severityLevel: acc.severityLevel as SeverityLevel,
        recommendedCapability: acc.recommendedCapability as AmbulanceCapability,
        requiresBloodBank: checkNeedsBloodBank(acc.requiredResources),
        requiresImaging: checkNeedsImaging(acc.requiredResources),
        requiresIcu: checkNeedsIcu(acc.requiredResources),
      },
      allAmbs.map((a) => ({
        id: a.id,
        unitCode: a.unitCode,
        capability: a.capability as AmbulanceCapability,
        status: a.status,
        latitude: a.latitude,
        longitude: a.longitude,
        mobilisationMinutes: a.mobilisationMinutes,
        equipment: a.equipment,
      })),
      allHosps.map((h) => ({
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
      {
        allowCurrentAmbulanceId: currentAmbId,
        trafficMultiplier: parsed.data.trafficMultiplier,
      },
    );

    if (!parsed.data.commit || !result.optimal) {
      res.json({ optimization: result, committed: false });
      return;
    }

    const optimal = result.optimal;

    const committed = await db.transaction(async (tx) => {
      // Deactivate previous assignment if re-optimising
      if (prevActive[0]) {
        await tx
          .update(ambulanceAssignments)
          .set({ isActive: false, updatedAt: new Date() })
          .where(eq(ambulanceAssignments.id, prevActive[0].id));

        if (prevActive[0].ambulanceId !== optimal.ambulanceId) {
          await tx
            .update(ambulances)
            .set({ status: 'available', updatedAt: new Date() })
            .where(eq(ambulances.id, prevActive[0].ambulanceId));
        }
      }

      const [assignment] = await tx
        .insert(ambulanceAssignments)
        .values({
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
          reoptimizedFromId: prevActive[0]?.id ?? null,
          assignedByUserId: req.userProfile!.id,
        })
        .returning();

      await tx
        .update(ambulances)
        .set({ status: 'dispatched', updatedAt: new Date() })
        .where(eq(ambulances.id, optimal.ambulanceId));

      const etaMinutes = Math.round((optimal.tDispatchMin + optimal.tSceneMin + optimal.tTransportMin) * 10) / 10;

      const [prealert] = await tx
        .insert(hospitalPrealerts)
        .values({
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
          notes: prevActive[0] ? 'Re-optimised assignment pre-alert updated.' : 'Auto-generated by TTDC optimisation engine.',
        })
        .returning();

      const [updatedAccident] = await tx
        .update(accidents)
        .set({
          status: 'prealert_sent',
          estimatedTtdcMin: optimal.totalTtdcMin,
          assessedAt: acc.assessedAt ?? new Date(),
          updatedAt: new Date(),
        })
        .where(eq(accidents.id, id))
        .returning();

      await tx.insert(emergencyEvents).values([
        {
          accidentId: id,
          stage: 'ambulance_assigned',
          actorRole: req.userProfile!.role,
          actorName: req.userProfile!.displayName,
          message: `TTDC engine assigned ${optimal.ambulanceCode} (${optimal.ambulanceCapability}) for ${acc.incidentCode}.`,
          metadataJson: { ambulanceId: optimal.ambulanceId, ttdc: optimal.totalTtdcMin },
        },
        {
          accidentId: id,
          stage: 'hospital_selected',
          actorRole: req.userProfile!.role,
          actorName: req.userProfile!.displayName,
          message: `Selected ${optimal.hospitalName} (readiness delay ${optimal.tReadinessMin} min, total TTDC ${optimal.totalTtdcMin} min).`,
          metadataJson: { hospitalId: optimal.hospitalId },
        },
        {
          accidentId: id,
          stage: 'prealert_sent',
          actorRole: req.userProfile!.role,
          actorName: 'GoldenHour Pre-Alert System',
          message: `Hospital pre-alert transmitted to ${optimal.hospitalName}. Incoming ETA ${etaMinutes} min.`,
          metadataJson: { prealertId: prealert.id, etaMinutes },
        },
      ]);

      return { assignment, prealert, accident: updatedAccident };
    });

    await recomputeZoneAnalytics();
    res.json({ optimization: result, committed: true, ...committed });
  } catch (error) {
    console.error('TTDC optimization error:', error);
    res.status(500).json({ error: 'Failed to execute TTDC optimisation' });
  }
});

app.patch('/api/accidents/:id/status', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid accident ID' });
      return;
    }

    const parsed = statusUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status update' });
      return;
    }

    const [acc] = await db.select().from(accidents).where(eq(accidents.id, id));
    if (!acc) {
      res.status(404).json({ error: 'Incident not found' });
      return;
    }

    const targetStatus: LifecycleStage = parsed.data.status;
    const role = req.userProfile!.role;
    const ambulanceAllowed: LifecycleStage[] = ['dispatched', 'picked_up', 'arrived'];
    const hospitalAllowed: LifecycleStage[] = ['arrived', 'definitive_care'];

    if (role === 'ambulance' && !ambulanceAllowed.includes(targetStatus)) {
      res.status(403).json({
        error: 'Ambulance operators may update dispatched, picked up, or arrived stages only.',
      });
      return;
    }
    if (role === 'hospital' && !hospitalAllowed.includes(targetStatus)) {
      res.status(403).json({
        error: 'Hospital administrators may confirm arrived or definitive care initiation stages only.',
      });
      return;
    }

    const now = new Date();
    const updates: Partial<typeof accidents.$inferInsert> = {
      status: targetStatus,
      updatedAt: now,
    };

    if (targetStatus === 'assessed' && !acc.assessedAt) updates.assessedAt = now;
    if (targetStatus === 'dispatched' && !acc.dispatchedAt) updates.dispatchedAt = now;
    if (targetStatus === 'picked_up' && !acc.pickedUpAt) updates.pickedUpAt = now;
    if (targetStatus === 'arrived' && !acc.arrivedAt) updates.arrivedAt = now;
    if (targetStatus === 'definitive_care') {
      updates.definitiveCareAt = now;
      const recordedMin = Math.round(((now.getTime() - new Date(acc.detectedAt).getTime()) / 60_000) * 10) / 10;
      // Preserve meaningful elapsed time (if demo finishes in < 1m, display actual measured elapsed time honestly)
      updates.actualTtdcMin = Math.max(0.1, recordedMin);
    }

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(accidents)
        .set(updates)
        .where(eq(accidents.id, id))
        .returning();

      const [activeAssign] = await tx
        .select()
        .from(ambulanceAssignments)
        .where(and(eq(ambulanceAssignments.accidentId, id), eq(ambulanceAssignments.isActive, true)))
        .limit(1);

      if (activeAssign) {
        if (targetStatus === 'dispatched') {
          await tx
            .update(ambulances)
            .set({ status: 'en_route_scene', updatedAt: now })
            .where(eq(ambulances.id, activeAssign.ambulanceId));
        } else if (targetStatus === 'picked_up') {
          await tx
            .update(ambulances)
            .set({ status: 'transporting', updatedAt: now })
            .where(eq(ambulances.id, activeAssign.ambulanceId));
        } else if (targetStatus === 'arrived' || targetStatus === 'definitive_care') {
          await tx
            .update(ambulances)
            .set({ status: 'available', updatedAt: now })
            .where(eq(ambulances.id, activeAssign.ambulanceId));
          await tx
            .update(hospitalPrealerts)
            .set({ status: 'arrived', updatedAt: now })
            .where(eq(hospitalPrealerts.assignmentId, activeAssign.id));
        }
      }

      await tx.insert(emergencyEvents).values({
        accidentId: id,
        stage: targetStatus,
        actorRole: role,
        actorName: req.userProfile!.displayName,
        message:
          parsed.data.note ||
          `Lifecycle advanced to ${targetStatus.replace(/_/g, ' ')} for ${acc.incidentCode}.`,
        metadataJson: {
          actualTtdcMin: updates.actualTtdcMin ?? null,
        },
      });

      return row;
    });

    await recomputeZoneAnalytics();
    res.json({ accident: updated });
  } catch (error) {
    console.error('Failed to update lifecycle status:', error);
    res.status(500).json({ error: 'Failed to update incident status' });
  }
});

// ---------- Ambulances ----------
app.get('/api/ambulances', requireAuth, async (_req, res) => {
  try {
    const rows = await db.select().from(ambulances).orderBy(ambulances.unitCode);
    res.json({ ambulances: rows });
  } catch (error) {
    console.error('Failed to list ambulances:', error);
    res.status(500).json({ error: 'Failed to load ambulances' });
  }
});

app.patch('/api/ambulances/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid ambulance ID' });
      return;
    }
    const parsed = ambulanceUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid ambulance update', details: parsed.error.flatten() });
      return;
    }

    const [updated] = await db
      .update(ambulances)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(ambulances.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Ambulance not found' });
      return;
    }

    const reoptimizationAlerts = await detectReoptimizationAlerts();
    res.json({ ambulance: updated, reoptimizationAlerts });
  } catch (error) {
    console.error('Failed to update ambulance:', error);
    res.status(500).json({ error: 'Failed to update ambulance' });
  }
});

// ---------- Hospitals ----------
app.get('/api/hospitals', requireAuth, async (_req, res) => {
  try {
    const [hospRows, resourceRows] = await Promise.all([
      db.select().from(hospitals).orderBy(hospitals.name),
      db.select().from(hospitalResources),
    ]);
    const resMap = new Map<number, typeof resourceRows>();
    for (const r of resourceRows) {
      const list = resMap.get(r.hospitalId) ?? [];
      list.push(r);
      resMap.set(r.hospitalId, list);
    }
    res.json({
      hospitals: hospRows.map((h) => ({
        ...h,
        resources: resMap.get(h.id) ?? [],
      })),
    });
  } catch (error) {
    console.error('Failed to list hospitals:', error);
    res.status(500).json({ error: 'Failed to load hospitals' });
  }
});

app.patch('/api/hospitals/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid hospital ID' });
      return;
    }
    const parsed = hospitalUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid hospital update', details: parsed.error.flatten() });
      return;
    }

    const [updated] = await db
      .update(hospitals)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(hospitals.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Hospital not found' });
      return;
    }

    // Sync granular resource rows
    if (parsed.data.traumaBedsAvailable !== undefined) {
      await db
        .update(hospitalResources)
        .set({
          availableCount: parsed.data.traumaBedsAvailable,
          status: parsed.data.traumaBedsAvailable > 0 ? 'ready' : 'full',
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(hospitalResources.hospitalId, id),
            eq(hospitalResources.resourceType, 'trauma_bay'),
          ),
        );
    }
    if (parsed.data.icuBedsAvailable !== undefined) {
      await db
        .update(hospitalResources)
        .set({
          availableCount: parsed.data.icuBedsAvailable,
          status: parsed.data.icuBedsAvailable > 0 ? 'ready' : 'full',
          updatedAt: new Date(),
        })
        .where(
          and(eq(hospitalResources.hospitalId, id), eq(hospitalResources.resourceType, 'icu')),
        );
    }
    if (parsed.data.bloodBankAvailable !== undefined) {
      await db
        .update(hospitalResources)
        .set({
          availableCount: parsed.data.bloodBankAvailable ? 1 : 0,
          status: parsed.data.bloodBankAvailable ? 'ready' : 'unavailable',
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(hospitalResources.hospitalId, id),
            eq(hospitalResources.resourceType, 'blood_bank'),
          ),
        );
    }
    if (parsed.data.imagingAvailable !== undefined) {
      await db
        .update(hospitalResources)
        .set({
          availableCount: parsed.data.imagingAvailable ? 1 : 0,
          status: parsed.data.imagingAvailable ? 'ready' : 'unavailable',
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(hospitalResources.hospitalId, id),
            eq(hospitalResources.resourceType, 'imaging'),
          ),
        );
    }

    const reoptimizationAlerts = await detectReoptimizationAlerts();
    res.json({ hospital: updated, reoptimizationAlerts });
  } catch (error) {
    console.error('Failed to update hospital:', error);
    res.status(500).json({ error: 'Failed to update hospital readiness' });
  }
});

// ---------- Hospital Pre-Alerts ----------
app.get('/api/prealerts', requireAuth, async (req, res) => {
  try {
    const hospitalIdParam = typeof req.query.hospitalId === 'string' ? parseId(req.query.hospitalId) : null;
    const rows = await db
      .select({
        id: hospitalPrealerts.id,
        accidentId: hospitalPrealerts.accidentId,
        assignmentId: hospitalPrealerts.assignmentId,
        hospitalId: hospitalPrealerts.hospitalId,
        ambulanceId: hospitalPrealerts.ambulanceId,
        severityLevel: hospitalPrealerts.severityLevel,
        victimCount: hospitalPrealerts.victimCount,
        preliminaryInfo: hospitalPrealerts.preliminaryInfo,
        etaMinutes: hospitalPrealerts.etaMinutes,
        requiredResources: hospitalPrealerts.requiredResources,
        requiresBloodBank: hospitalPrealerts.requiresBloodBank,
        requiresImaging: hospitalPrealerts.requiresImaging,
        status: hospitalPrealerts.status,
        hospitalPrepMinutes: hospitalPrealerts.hospitalPrepMinutes,
        notes: hospitalPrealerts.notes,
        createdAt: hospitalPrealerts.createdAt,
        updatedAt: hospitalPrealerts.updatedAt,
        incidentCode: accidents.incidentCode,
        locationLabel: accidents.locationLabel,
        accidentStatus: accidents.status,
        ambulanceCode: ambulances.unitCode,
        hospitalName: hospitals.name,
      })
      .from(hospitalPrealerts)
      .innerJoin(accidents, eq(hospitalPrealerts.accidentId, accidents.id))
      .innerJoin(ambulances, eq(hospitalPrealerts.ambulanceId, ambulances.id))
      .innerJoin(hospitals, eq(hospitalPrealerts.hospitalId, hospitals.id))
      .orderBy(desc(hospitalPrealerts.createdAt));

    const filtered = hospitalIdParam ? rows.filter((r) => r.hospitalId === hospitalIdParam) : rows;
    res.json({ prealerts: filtered });
  } catch (error) {
    console.error('Failed to list prealerts:', error);
    res.status(500).json({ error: 'Failed to load hospital pre-alerts' });
  }
});

app.patch('/api/prealerts/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid pre-alert ID' });
      return;
    }

    const parsed = prealertUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid pre-alert update' });
      return;
    }

    const [existing] = await db.select().from(hospitalPrealerts).where(eq(hospitalPrealerts.id, id));
    if (!existing) {
      res.status(404).json({ error: 'Pre-alert not found' });
      return;
    }

    const [updated] = await db
      .update(hospitalPrealerts)
      .set({
        status: parsed.data.status ?? existing.status,
        hospitalPrepMinutes: parsed.data.hospitalPrepMinutes ?? existing.hospitalPrepMinutes,
        notes: parsed.data.notes ?? existing.notes,
        acceptedByUserId: req.userProfile!.id,
        updatedAt: new Date(),
      })
      .where(eq(hospitalPrealerts.id, id))
      .returning();

    if (parsed.data.hospitalPrepMinutes !== undefined) {
      await db
        .update(hospitals)
        .set({ prepDelayMinutes: parsed.data.hospitalPrepMinutes, updatedAt: new Date() })
        .where(eq(hospitals.id, existing.hospitalId));
    }

    await db.insert(emergencyEvents).values({
      accidentId: existing.accidentId,
      stage: 'prealert_sent',
      actorRole: req.userProfile!.role,
      actorName: req.userProfile!.displayName,
      message: `Hospital pre-alert updated to '${updated.status}' (prep time ${updated.hospitalPrepMinutes} min).`,
      metadataJson: { prealertId: id, status: updated.status },
    });

    const reoptimizationAlerts = await detectReoptimizationAlerts();
    res.json({ prealert: updated, reoptimizationAlerts });
  } catch (error) {
    console.error('Failed to update pre-alert:', error);
    res.status(500).json({ error: 'Failed to update hospital pre-alert' });
  }
});

// ---------- City-Level Predictive Analytics ----------
app.get('/api/analytics/zones', requireAuth, async (_req, res) => {
  try {
    await recomputeZoneAnalytics();
    const [zoneRows, allAccidents, allHospitals, allAmbulances] = await Promise.all([
      db.select().from(incidentAnalytics).orderBy(desc(incidentAnalytics.coverageGapScore)),
      db.select().from(accidents),
      db.select().from(hospitals),
      db.select().from(ambulances),
    ]);

    const zones = zoneRows.map((z) => {
      const nearestHospitalKm =
        allHospitals.length > 0
          ? Math.round(
              Math.min(
                ...allHospitals.map((h) => haversineKm(z.centerLat, z.centerLng, h.latitude, h.longitude)),
              ) * 10,
            ) / 10
          : 0;
      const nearestAmbulanceKm =
        allAmbulances.length > 0
          ? Math.round(
              Math.min(
                ...allAmbulances.map((a) => haversineKm(z.centerLat, z.centerLng, a.latitude, a.longitude)),
              ) * 10,
            ) / 10
          : 0;
      return { ...z, nearestHospitalKm, nearestAmbulanceKm };
    });

    const responseTrend = allAccidents
      .slice()
      .sort((a, b) => new Date(a.detectedAt).getTime() - new Date(b.detectedAt).getTime())
      .map((a) => ({
        incidentCode: a.incidentCode.replace('INC-2026-', '#'),
        zone: a.zone,
        ttdcMin: a.actualTtdcMin ?? a.estimatedTtdcMin ?? 0,
        targetMin: 60,
        severity: a.severityLevel,
        isActual: a.actualTtdcMin !== null,
      }));

    res.json({
      zones,
      responseTrend,
      totalSimulated: allAccidents.filter((a) => a.isSimulated).length,
      totalLive: allAccidents.filter((a) => !a.isSimulated).length,
    });
  } catch (error) {
    console.error('Analytics query failed:', error);
    res.status(500).json({ error: 'Failed to load predictive analytics' });
  }
});

// ---------- Hackathon Demo Mode ----------
app.post('/api/demo/bootstrap', requireAuth, async (_req, res) => {
  try {
    const result = await seedDatabase({ reset: false });
    res.json(result);
  } catch (error) {
    console.error('Demo bootstrap failed:', error);
    res.status(500).json({ error: 'Failed to initialise demo dataset' });
  }
});

app.post(
  '/api/demo/reset',
  requireAuth,
  requireRole(['control_room']),
  async (_req, res) => {
    try {
      const result = await seedDatabase({ reset: true });
      res.json(result);
    } catch (error) {
      console.error('Demo reset failed:', error);
      res.status(500).json({ error: 'Failed to reset demo dataset' });
    }
  },
);

const DEMO_SCENARIOS = [
  {
    source: 'cctv_simulated' as const,
    confidenceScore: 0.95,
    accidentType: 'head_on',
    locationLabel: 'OMR Thoraipakkam Junction (Simulated CCTV Feed)',
    zone: 'OMR Corridor',
    latitude: 12.9416,
    longitude: 80.2362,
    victimCount: 2,
    vehicleCondition: 'severe_deformation',
    injuryCategory: 'head_spinal',
    consciousnessStatus: 'unresponsive',
    vitalsSummary: { systolicBp: 82, heartRate: 132, spo2: 88 },
    reporterContact: 'Sim-CCTV CAM-OMR-09',
  },
  {
    source: 'iot_simulated' as const,
    confidenceScore: 0.93,
    accidentType: 'rollover',
    locationLabel: 'Guindy Inner Ring Road Flyover (Simulated Vehicle Sensor)',
    zone: 'Guindy West',
    latitude: 13.0148,
    longitude: 80.2089,
    victimCount: 3,
    vehicleCondition: 'trapped',
    injuryCategory: 'hemorrhage',
    consciousnessStatus: 'confused',
    vitalsSummary: { systolicBp: 90, heartRate: 122, spo2: 91 },
    reporterContact: 'Sim-IoT Impact-Node #7742',
  },
];

app.post('/api/demo/trigger-scenario', requireAuth, async (req: AuthRequest, res) => {
  try {
    const idx = Number(req.body?.scenarioIndex ?? 0) % DEMO_SCENARIOS.length;
    const scenario = DEMO_SCENARIOS[Math.max(0, idx)];
    const assessment = assessIncidentSeverity({
      victimCount: scenario.victimCount,
      injuryCategory: scenario.injuryCategory,
      accidentType: scenario.accidentType,
      vehicleCondition: scenario.vehicleCondition,
      consciousnessStatus: scenario.consciousnessStatus,
      vitals: scenario.vitalsSummary,
    });

    const incidentCode = generateIncidentCode();
    const dedupeKey = `demo-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    const [created] = await db
      .insert(accidents)
      .values({
        incidentCode,
        dedupeKey,
        source: scenario.source,
        isSimulated: true,
        confidenceScore: scenario.confidenceScore,
        accidentType: scenario.accidentType,
        locationLabel: scenario.locationLabel,
        zone: scenario.zone,
        latitude: scenario.latitude,
        longitude: scenario.longitude,
        victimCount: scenario.victimCount,
        vehicleCondition: scenario.vehicleCondition,
        injuryCategory: scenario.injuryCategory,
        consciousnessStatus: scenario.consciousnessStatus,
        vitalsSummary: scenario.vitalsSummary,
        reporterContact: scenario.reporterContact,
        severityLevel: assessment.severityLevel,
        severityScore: assessment.severityScore,
        recommendedCapability: assessment.recommendedCapability,
        requiredResources: assessment.requiredResources,
        assessmentExplanation: assessment.assessmentExplanation,
        status: 'detected',
        occurredAt: new Date(),
        detectedAt: new Date(),
        createdByUserId: req.userProfile!.id,
      })
      .returning();

    await db.insert(patients).values({
      accidentId: created.id,
      triageTag: assessment.severityLevel === 'critical' ? 'RED' : 'ORANGE',
      injurySummary: `${scenario.injuryCategory.replace(/_/g, ' ')} (${scenario.accidentType.replace(/_/g, ' ')})`,
      consciousness: scenario.consciousnessStatus,
      systolicBp: scenario.vitalsSummary.systolicBp,
      heartRate: scenario.vitalsSummary.heartRate,
      spo2: scenario.vitalsSummary.spo2,
      requiresBloodBank: assessment.requiresBloodBank,
      requiresImaging: assessment.requiresImaging,
      requiresIcu: assessment.requiresIcu,
      severityLevel: assessment.severityLevel,
    });

    await db.insert(emergencyEvents).values({
      accidentId: created.id,
      stage: 'detected',
      actorRole: req.userProfile!.role,
      actorName: 'Simulated Detection Feed',
      message: `Simulated ${scenario.source === 'cctv_simulated' ? 'CCTV collision' : 'IoT impact sensor'} alert registered as ${incidentCode} (${Math.round(scenario.confidenceScore * 100)}% confidence).`,
      metadataJson: { isSimulated: true, confidenceScore: scenario.confidenceScore },
    });

    await recomputeZoneAnalytics();
    res.status(201).json({ accident: created, assessment });
  } catch (error) {
    console.error('Demo scenario trigger failed:', error);
    res.status(500).json({ error: 'Failed to trigger simulated scenario' });
  }
});

// Unknown /api route handler
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

// Global error fallback (never leak stack traces)
app.use(
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    console.error('Unhandled server error:', err);
    res.status(500).json({ error: 'Internal server error' });
  },
);


return app;
}
