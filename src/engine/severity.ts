import type { AmbulanceCapability, SeverityLevel, VitalsInput } from '../shared/types.ts';

export interface SeverityAssessmentInput {
  victimCount: number;
  injuryCategory: string;
  accidentType: string;
  vehicleCondition: string;
  consciousnessStatus: string;
  vitals?: VitalsInput | null;
}

export interface SeverityAssessmentResult {
  severityLevel: SeverityLevel;
  severityScore: number;
  recommendedCapability: AmbulanceCapability;
  requiredResources: string[];
  requiresBloodBank: boolean;
  requiresImaging: boolean;
  requiresIcu: boolean;
  assessmentExplanation: string;
  factors: { label: string; points: number; reason: string }[];
  modelVersion: string;
}

/**
 * Transparent rule-based preliminary trauma assessment engine.
 * Designed behind a clean interface so a trained ML triage classifier
 * (e.g. XGBoost / clinical neural network) can replace the scorer without
 * changing API or UI contracts.
 *
 * NOTE: Decision support only — does not replace clinical assessment.
 */
export function assessIncidentSeverity(input: SeverityAssessmentInput): SeverityAssessmentResult {
  const factors: { label: string; points: number; reason: string }[] = [];
  let score = 0;

  // 1. Consciousness status (strongest triage discriminator)
  const consciousness = input.consciousnessStatus.toLowerCase();
  if (consciousness.includes('unresponsive') || consciousness.includes('unconscious')) {
    score += 36;
    factors.push({
      label: 'Consciousness',
      points: 36,
      reason: 'Unresponsive patient indicates potential severe TBI, airway compromise, or shock.',
    });
  } else if (consciousness.includes('confused') || consciousness.includes('semi')) {
    score += 22;
    factors.push({
      label: 'Consciousness',
      points: 22,
      reason: 'Altered mental status requires rapid neurological and hemodynamic evaluation.',
    });
  } else {
    score += 5;
    factors.push({
      label: 'Consciousness',
      points: 5,
      reason: 'Patient reported alert and responsive at scene.',
    });
  }

  // 2. Visible injury category
  const injury = input.injuryCategory.toLowerCase();
  if (injury.includes('head') || injury.includes('spinal') || injury.includes('hemorrhage')) {
    score += 28;
    factors.push({
      label: 'Injury pattern',
      points: 28,
      reason: `High-risk trauma category (${input.injuryCategory}) carries acute mortality risk.`,
    });
  } else if (injury.includes('polytrauma') || injury.includes('chest') || injury.includes('burn')) {
    score += 22;
    factors.push({
      label: 'Injury pattern',
      points: 22,
      reason: `Multi-system or thoracic injury (${input.injuryCategory}) typically needs Level 1/2 trauma bay.`,
    });
  } else if (injury.includes('fracture')) {
    score += 12;
    factors.push({
      label: 'Injury pattern',
      points: 12,
      reason: 'Orthopaedic trauma requiring stabilisation and imaging.',
    });
  } else {
    score += 5;
    factors.push({
      label: 'Injury pattern',
      points: 5,
      reason: 'Minor soft-tissue injury reported.',
    });
  }

  // 3. Accident mechanism & vehicle condition
  const accType = input.accidentType.toLowerCase();
  if (accType.includes('rollover') || accType.includes('head_on') || accType.includes('pedestrian')) {
    score += 14;
    factors.push({
      label: 'Mechanism',
      points: 14,
      reason: `High-energy collision mechanism (${input.accidentType.replace(/_/g, ' ')}).`,
    });
  } else if (accType.includes('two_wheeler') || accType.includes('bus') || accType.includes('highway')) {
    score += 10;
    factors.push({
      label: 'Mechanism',
      points: 10,
      reason: `Vulnerable occupant or elevated speed mechanism (${input.accidentType.replace(/_/g, ' ')}).`,
    });
  } else {
    score += 4;
    factors.push({
      label: 'Mechanism',
      points: 4,
      reason: 'Lower-energy urban collision mechanism.',
    });
  }

  const vehicle = input.vehicleCondition.toLowerCase();
  if (vehicle.includes('trapped') || vehicle.includes('severe') || vehicle.includes('fire')) {
    score += 12;
    factors.push({
      label: 'Vehicle state',
      points: 12,
      reason: `Severe deformation or entrapment (${input.vehicleCondition.replace(/_/g, ' ')}) adds scene complexity.`,
    });
  } else if (vehicle.includes('moderate')) {
    score += 6;
    factors.push({
      label: 'Vehicle state',
      points: 6,
      reason: 'Moderate structural damage observed.',
    });
  }

  // 4. Victim count multiplier
  if (input.victimCount >= 4) {
    score += 14;
    factors.push({
      label: 'Multi-casualty load',
      points: 14,
      reason: `${input.victimCount} victims reported — mass casualty surge protocol advised.`,
    });
  } else if (input.victimCount >= 2) {
    score += 8;
    factors.push({
      label: 'Multiple victims',
      points: 8,
      reason: `${input.victimCount} victims require expanded triage and bed capacity.`,
    });
  }

  // 5. Preliminary vitals (when available)
  const v = input.vitals;
  if (v) {
    if (typeof v.spo2 === 'number' && v.spo2 > 0) {
      if (v.spo2 < 90) {
        score += 16;
        factors.push({ label: 'SpO2', points: 16, reason: `Hypoxia detected (${v.spo2}%). Immediate airway support.` });
      } else if (v.spo2 < 94) {
        score += 8;
        factors.push({ label: 'SpO2', points: 8, reason: `Borderline oxygenation (${v.spo2}%).` });
      }
    }
    if (typeof v.systolicBp === 'number' && v.systolicBp > 0) {
      if (v.systolicBp < 90) {
        score += 16;
        factors.push({ label: 'Blood pressure', points: 16, reason: `Hypotension (SBP ${v.systolicBp} mmHg) flags hemorrhagic shock.` });
      } else if (v.systolicBp < 105) {
        score += 7;
        factors.push({ label: 'Blood pressure', points: 7, reason: `Low-normal systolic pressure (${v.systolicBp} mmHg).` });
      }
    }
    if (typeof v.heartRate === 'number' && v.heartRate > 0) {
      if (v.heartRate > 120 || v.heartRate < 50) {
        score += 10;
        factors.push({ label: 'Heart rate', points: 10, reason: `Abnormal heart rate (${v.heartRate} bpm) suggests hemodynamic stress.` });
      }
    }
  }

  const clampedScore = Math.max(5, Math.min(100, score));

  let severityLevel: SeverityLevel = 'low';
  if (clampedScore >= 72) severityLevel = 'critical';
  else if (clampedScore >= 50) severityLevel = 'high';
  else if (clampedScore >= 30) severityLevel = 'moderate';

  const recommendedCapability: AmbulanceCapability =
    severityLevel === 'critical' || severityLevel === 'high' ? 'ALS' : 'BLS';

  const requiresBloodBank =
    severityLevel === 'critical' ||
    injury.includes('hemorrhage') ||
    injury.includes('polytrauma') ||
    (v?.systolicBp != null && v.systolicBp < 95);

  const requiresImaging =
    severityLevel === 'critical' ||
    severityLevel === 'high' ||
    injury.includes('head') ||
    injury.includes('spinal') ||
    injury.includes('fracture') ||
    injury.includes('chest');

  const requiresIcu = severityLevel === 'critical' || (severityLevel === 'high' && input.victimCount >= 2);

  const requiredResources: string[] = [];
  if (recommendedCapability === 'ALS') {
    requiredResources.push('Ventilator & Airway Kit', 'Cardiac Monitor / Defibrillator');
  } else {
    requiredResources.push('Oxygen Delivery & Splinting');
  }
  if (requiresBloodBank) requiredResources.push('Blood Bank Cross-Match');
  if (requiresImaging) requiredResources.push('CT / Trauma Imaging');
  if (requiresIcu) requiredResources.push('ICU Resuscitation Bed');
  if (severityLevel === 'critical' || severityLevel === 'high') {
    requiredResources.push('Trauma Surgery Team');
  }

  const topReasons = [...factors]
    .sort((a, b) => b.points - a.points)
    .slice(0, 3)
    .map((f) => `${f.label} (+${f.points})`)
    .join(', ');

  const assessmentExplanation =
    `Preliminary rule-based score ${clampedScore}/100 (${severityLevel.toUpperCase()}). ` +
    `Primary drivers: ${topReasons}. ` +
    `Recommends ${recommendedCapability} dispatch${requiresBloodBank ? ' with blood bank readiness' : ''}${requiresImaging ? ' and immediate imaging access' : ''}. ` +
    `Decision support only — confirm clinically on scene.`;

  return {
    severityLevel,
    severityScore: clampedScore,
    recommendedCapability,
    requiredResources,
    requiresBloodBank,
    requiresImaging,
    requiresIcu,
    assessmentExplanation,
    factors,
    modelVersion: 'rule-engine-v1 (ML-ready interface)',
  };
}
