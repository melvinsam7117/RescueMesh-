import { GoogleGenAI, Type } from '@google/genai';
import * as turf from '@turf/turf';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db, DISASTER_PROFILES } from './db.ts';
import type {
  AgentExecutionResult,
  DetectedObject,
  DisasterType,
  PriorityLevel,
} from '../src/types/rescue.ts';

function getGeminiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function saveAgentRun(result: AgentExecutionResult): AgentExecutionResult {
  db.prepare(`
    INSERT INTO agent_runs (
      id, incident_id, agent_number, agent_name, execution_status,
      input_summary, output_json, evidence_json, confidence,
      uncertainty_note, error_message, timestamp
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    result.id,
    result.incidentId,
    result.agentNumber,
    result.agentName,
    result.executionStatus,
    result.inputSummary,
    JSON.stringify(result.output),
    JSON.stringify(result.evidence),
    result.confidence,
    result.uncertaintyNote,
    result.errorMessage,
    result.timestamp
  );
  return result;
}

function resolveLocalMediaFile(filePath: string): { fullPath: string; mimeType: string } | null {
  const cwd = process.cwd();
  const normalized = filePath.replace(/^\/+/, '');
  const candidate = path.resolve(cwd, normalized);
  const allowedRoots = [
    path.resolve(cwd, 'uploads') + path.sep,
    path.resolve(cwd, 'src', 'assets', 'images') + path.sep,
  ];
  const isAllowed = allowedRoots.some((root) => candidate.startsWith(root));
  if (!isAllowed || !fs.existsSync(candidate)) return null;
  const ext = path.extname(candidate).toLowerCase();
  const mimeType =
    ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  return { fullPath: candidate, mimeType };
}

interface IncidentRow {
  id: string;
  title: string;
  disaster_type: DisasterType;
  status: string;
  priority: PriorityLevel;
  latitude: number | null;
  longitude: number | null;
  location_accuracy_m: number | null;
  location_source: string;
  location_verified: number;
  area_name: string;
  description: string;
  is_demo: number;
  assigned_team_id: string | null;
  selected_hospital_id: string | null;
  hospital_status: string;
  coordinator_approved: number;
  created_at: string;
  updated_at: string;
}

interface SosRow {
  id: string;
  incident_id: string | null;
  disaster_type: DisasterType;
  latitude: number | null;
  longitude: number | null;
  location_accuracy_m: number | null;
  location_source: string;
  message: string;
  status: string;
  safety_checkin: number;
  created_at: string;
}

interface MediaRow {
  id: string;
  incident_id: string;
  filename: string;
  file_path: string;
  media_type: string;
  gnss_lat: number | null;
  gnss_lng: number | null;
  camera_orientation: string | null;
  georef_status: string;
  detections_json: string;
  damage_level: string;
  damage_summary: string;
  created_at: string;
}

export async function analyzeMediaWithGemini(
  filePath: string,
  disasterType: DisasterType
): Promise<{
  detections: DetectedObject[];
  damageLevel: 'low' | 'moderate' | 'severe' | 'requires_manual_assessment';
  damageSummary: string;
  evidence: string[];
  uncertaintyNote: string;
}> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error(
      'GEMINI_API_KEY is not configured in server environment. Please configure it in Settings > Secrets.'
    );
  }
  const resolved = resolveLocalMediaFile(filePath);
  if (!resolved) {
    throw new Error('Uploaded media file could not be accessed securely on server.');
  }
  const base64Data = fs.readFileSync(resolved.fullPath).toString('base64');

  const prompt = `You are a disaster assessment vision engine analysing imagery for a ${disasterType} event.
Identify visible objects (classes allowed: person, vehicle, building, floodwater, debris_obstruction, damaged_structure, road_blockage, smoke_fire).
Return normalized bounding boxes [ymin, xmin, ymax, xmax] scaled 0 to 1000.
CRITICAL SAFETY RULES:
- Never claim a person detected in an image is a confirmed disaster victim or trapped individual. Label people strictly as neutral visual observations requiring human verification.
- Never present an AI visual estimate as an official structural safety certification.
- If visibility, angle, or occlusion causes uncertainty, classify damageLevel as 'requires_manual_assessment' and explain what is uncertain.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        { inlineData: { mimeType: resolved.mimeType, data: base64Data } },
        { text: prompt },
      ],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          detections: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                objectClass: { type: Type.STRING },
                ymin: { type: Type.INTEGER },
                xmin: { type: Type.INTEGER },
                ymax: { type: Type.INTEGER },
                xmax: { type: Type.INTEGER },
                confidence: { type: Type.NUMBER },
                note: { type: Type.STRING },
              },
              required: ['objectClass', 'ymin', 'xmin', 'ymax', 'xmax', 'confidence', 'note'],
            },
          },
          damageLevel: {
            type: Type.STRING,
            description: 'One of: low, moderate, severe, requires_manual_assessment',
          },
          damageSummary: { type: Type.STRING },
          evidence: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          uncertaintyNote: { type: Type.STRING },
        },
        required: ['detections', 'damageLevel', 'damageSummary', 'evidence', 'uncertaintyNote'],
      },
    },
  });

  const raw = (response.text ?? '{}').trim();
  const parsed = JSON.parse(raw) as {
    detections: Array<{
      objectClass: string;
      ymin: number;
      xmin: number;
      ymax: number;
      xmax: number;
      confidence: number;
      note: string;
    }>;
    damageLevel: string;
    damageSummary: string;
    evidence: string[];
    uncertaintyNote: string;
  };

  const allowedLevels = ['low', 'moderate', 'severe', 'requires_manual_assessment'] as const;
  const damageLevel = (allowedLevels as readonly string[]).includes(parsed.damageLevel)
    ? (parsed.damageLevel as 'low' | 'moderate' | 'severe' | 'requires_manual_assessment')
    : 'requires_manual_assessment';

  const detections: DetectedObject[] = (parsed.detections ?? []).slice(0, 20).map((d) => ({
    objectClass: d.objectClass,
    boundingBox: [
      Math.max(0, Math.min(1000, d.ymin)),
      Math.max(0, Math.min(1000, d.xmin)),
      Math.max(0, Math.min(1000, d.ymax)),
      Math.max(0, Math.min(1000, d.xmax)),
    ],
    confidence: Math.max(0, Math.min(1, Number(d.confidence) || 0.5)),
    note: d.note,
  }));

  return {
    detections,
    damageLevel,
    damageSummary: `${parsed.damageSummary} (Visual AI estimate only — not an official structural safety certification.)`,
    evidence: parsed.evidence ?? [],
    uncertaintyNote:
      parsed.uncertaintyNote ||
      'Remote visual imagery cannot confirm interior damage or structural load capacity without on-site engineering inspection.',
  };
}

export async function runAgent1Validation(incidentId: string): Promise<AgentExecutionResult> {
  const now = new Date().toISOString();
  const incident = db.prepare('SELECT * FROM incidents WHERE id = ?').get(incidentId) as
    | IncidentRow
    | undefined;
  if (!incident) {
    throw new Error(`Incident ${incidentId} not found.`);
  }

  const sosReports = db
    .prepare('SELECT * FROM sos_reports WHERE incident_id = ? OR disaster_type = ?')
    .all(incidentId, incident.disaster_type) as SosRow[];

  const mediaList = db
    .prepare('SELECT * FROM media_analyses WHERE incident_id = ?')
    .all(incidentId) as MediaRow[];

  const sixHoursMs = 6 * 3600 * 1000;
  const staleReports: string[] = [];
  const duplicatePairs: Array<{ primaryId: string; duplicateId: string; distanceMeters: number }> = [];
  const missingFields: string[] = [];
  const verifiedReports: string[] = [];
  const unverifiedReports: string[] = [];

  if (incident.latitude === null || incident.longitude === null) {
    missingFields.push('Incident coordinates missing');
  }
  if (!incident.location_accuracy_m) {
    missingFields.push('Incident location accuracy unknown');
  }

  for (let i = 0; i < sosReports.length; i++) {
    const r = sosReports[i];
    const ageMs = Date.now() - new Date(r.created_at).getTime();
    if (ageMs > sixHoursMs) {
      staleReports.push(r.id);
    }
    const hasCoords = r.latitude !== null && r.longitude !== null;
    const accuracyOk = r.location_accuracy_m !== null && r.location_accuracy_m <= 150;
    if (hasCoords && accuracyOk && r.status !== 'duplicate') {
      verifiedReports.push(r.id);
    } else {
      unverifiedReports.push(r.id);
    }

    for (let j = i + 1; j < sosReports.length; j++) {
      const other = sosReports[j];
      if (
        r.latitude !== null &&
        r.longitude !== null &&
        other.latitude !== null &&
        other.longitude !== null
      ) {
        const distKm = turf.distance(
          turf.point([r.longitude, r.latitude]),
          turf.point([other.longitude, other.latitude]),
          { units: 'kilometers' }
        );
        if (distKm <= 0.15) {
          duplicatePairs.push({
            primaryId: r.id,
            duplicateId: other.id,
            distanceMeters: Math.round(distKm * 1000),
          });
        }
      }
    }
  }

  const locationQuality =
    incident.location_accuracy_m === null
      ? 'Unknown accuracy — requires manual verification'
      : incident.location_accuracy_m <= 50
      ? `High (${incident.location_accuracy_m}m via ${incident.location_source})`
      : incident.location_accuracy_m <= 250
      ? `Moderate (${incident.location_accuracy_m}m via ${incident.location_source})`
      : `Coarse (${incident.location_accuracy_m}m via ${incident.location_source})`;

  const verificationStatus =
    incident.location_verified && missingFields.length === 0
      ? 'Verified baseline record'
      : 'Partially verified — human review required';

  return saveAgentRun({
    id: `RUN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    incidentId,
    agentNumber: 1,
    agentName: 'Data Validation Agent',
    executionStatus: 'completed',
    inputSummary: `1 incident record, ${sosReports.length} SOS/community reports, ${mediaList.length} media attachments`,
    output: {
      incidentId,
      source: incident.location_source,
      timestamp: incident.updated_at,
      locationQuality,
      verificationStatus,
      verifiedReportIds: verifiedReports,
      unverifiedReportIds: unverifiedReports,
      staleReportIds: staleReports,
      duplicateCandidates: duplicatePairs,
      missingInformation: missingFields,
    },
    evidence: [
      `Checked ${sosReports.length} linked SOS/community reports for timestamp freshness (<6h) and spatial duplicates (<150m).`,
      `Location source recorded as: ${incident.location_source}.`,
      duplicatePairs.length > 0
        ? `Detected ${duplicatePairs.length} potential duplicate report pair(s) within 150m radius.`
        : 'No spatial duplicate reports detected within 150m threshold.',
    ],
    confidence: missingFields.length === 0 ? 0.92 : 0.71,
    uncertaintyNote:
      unverifiedReports.length > 0
        ? `${unverifiedReports.length} report(s) lack high-accuracy GNSS coordinates or contain unconfirmed field text.`
        : 'All attached reports meet baseline coordinate completeness checks.',
    errorMessage: null,
    timestamp: now,
  });
}

export async function runAgent2Detection(
  incidentId: string,
  simulateFailure = false
): Promise<AgentExecutionResult> {
  const now = new Date().toISOString();
  if (simulateFailure) {
    return saveAgentRun({
      id: `RUN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      incidentId,
      agentNumber: 2,
      agentName: 'AI Image and Video Detection Agent',
      executionStatus: 'failed',
      inputSummary: 'Simulated agent failure test',
      output: {},
      evidence: [],
      confidence: null,
      uncertaintyNote: 'Execution halted due to simulated upstream model timeout.',
      errorMessage: 'Simulated detection model failure. Use Retry to re-execute this agent.',
      timestamp: now,
    });
  }

  const media = db
    .prepare('SELECT * FROM media_analyses WHERE incident_id = ? ORDER BY created_at DESC LIMIT 1')
    .get(incidentId) as MediaRow | undefined;

  if (!media) {
    return saveAgentRun({
      id: `RUN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      incidentId,
      agentNumber: 2,
      agentName: 'AI Image and Video Detection Agent',
      executionStatus: 'skipped',
      inputSummary: 'No image or video frame attached to this incident',
      output: {
        detections: [],
        note: 'Upload JPG, PNG, or MP4 video frame in AI Agents or Incident view to run visual detection.',
      },
      evidence: ['No media record found for incident.'],
      confidence: null,
      uncertaintyNote: 'Visual object detection skipped until imagery is provided.',
      errorMessage: null,
      timestamp: now,
    });
  }

  const incident = db.prepare('SELECT disaster_type FROM incidents WHERE id = ?').get(incidentId) as {
    disaster_type: DisasterType;
  };

  try {
    const result = await analyzeMediaWithGemini(media.file_path, incident.disaster_type);
    db.prepare(
      `UPDATE media_analyses SET detections_json = ?, damage_level = ?, damage_summary = ?, ai_provider = ?, ai_error = NULL WHERE id = ?`
    ).run(
      JSON.stringify(result.detections),
      result.damageLevel,
      result.damageSummary,
      'Gemini Vision (gemini-4-hydrogen)',
      media.id
    );

    const avgConf =
      result.detections.length > 0
        ? result.detections.reduce((acc, d) => acc + d.confidence, 0) / result.detections.length
        : 0.65;

    return saveAgentRun({
      id: `RUN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      incidentId,
      agentNumber: 2,
      agentName: 'AI Image and Video Detection Agent',
      executionStatus: 'completed',
      inputSummary: `Analysed ${media.filename} (${media.media_type}) · GNSS: ${
        media.gnss_lat !== null ? `${media.gnss_lat.toFixed(4)}, ${media.gnss_lng?.toFixed(4)}` : 'Not embedded'
      }`,
      output: {
        mediaId: media.id,
        imageReference: media.file_path,
        model: 'gemini-4-hydrogen',
        georefStatus: media.georef_status,
        detections: result.detections,
        guardrailNote:
          'Detected persons are visual observations only and are NOT classified as confirmed disaster victims.',
      },
      evidence: [
        `Identified ${result.detections.length} bounding-box visual observation(s) in ${media.filename}.`,
        ...result.evidence.slice(0, 3),
      ],
      confidence: Number(avgConf.toFixed(2)),
      uncertaintyNote: `${result.uncertaintyNote} Drone/camera coordinates do not represent the exact location of every detected object.`,
      errorMessage: null,
      timestamp: now,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Vision model call failed';
    db.prepare('UPDATE media_analyses SET ai_error = ? WHERE id = ?').run(message, media.id);
    return saveAgentRun({
      id: `RUN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      incidentId,
      agentNumber: 2,
      agentName: 'AI Image and Video Detection Agent',
      executionStatus: 'failed',
      inputSummary: `Attempted analysis of ${media.filename}`,
      output: {},
      evidence: [],
      confidence: null,
      uncertaintyNote: 'Visual AI analysis could not complete; existing baseline detections preserved if present.',
      errorMessage: message,
      timestamp: now,
    });
  }
}

export async function runAgent3DamageAssessment(incidentId: string): Promise<AgentExecutionResult> {
  const now = new Date().toISOString();
  const incident = db.prepare('SELECT * FROM incidents WHERE id = ?').get(incidentId) as
    | IncidentRow
    | undefined;
  if (!incident) throw new Error(`Incident ${incidentId} not found.`);

  const media = db
    .prepare('SELECT * FROM media_analyses WHERE incident_id = ? ORDER BY created_at DESC LIMIT 1')
    .get(incidentId) as MediaRow | undefined;

  const ai = getGeminiClient();
  if (!ai) {
    return saveAgentRun({
      id: `RUN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      incidentId,
      agentNumber: 3,
      agentName: 'Damage Assessment Agent',
      executionStatus: 'failed',
      inputSummary: `Incident ${incident.id} (${incident.disaster_type})`,
      output: {},
      evidence: [],
      confidence: null,
      uncertaintyNote: 'Cannot generate AI damage synthesis without GEMINI_API_KEY.',
      errorMessage: 'GEMINI_API_KEY is not configured in server environment.',
      timestamp: now,
    });
  }

  try {
    const profile = DISASTER_PROFILES[incident.disaster_type];
    const prompt = `Assess disaster damage for incident "${incident.title}" (${incident.disaster_type}).
Description: ${incident.description}
Assessment focus areas: ${profile.assessmentFocus.join(', ')}.
Latest media detections: ${media ? media.detections_json : 'No imagery attached'}.
Latest media damage summary: ${media ? media.damage_summary : 'None'}.
Rules:
- Categorise severity strictly as one of: low, moderate, severe, requires_manual_assessment.
- Highlight uncertain observations clearly.
- NEVER present this visual/report estimate as an official structural safety certification.`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            category: { type: Type.STRING },
            buildingDamage: { type: Type.STRING },
            roadDamage: { type: Type.STRING },
            affectedInfrastructure: { type: Type.ARRAY, items: { type: Type.STRING } },
            visualEvidence: { type: Type.ARRAY, items: { type: Type.STRING } },
            uncertainAssessments: { type: Type.ARRAY, items: { type: Type.STRING } },
            confidence: { type: Type.NUMBER },
          },
          required: [
            'category',
            'buildingDamage',
            'roadDamage',
            'affectedInfrastructure',
            'visualEvidence',
            'uncertainAssessments',
            'confidence',
          ],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      category: string;
      buildingDamage: string;
      roadDamage: string;
      affectedInfrastructure: string[];
      visualEvidence: string[];
      uncertainAssessments: string[];
      confidence: number;
    };

    return saveAgentRun({
      id: `RUN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      incidentId,
      agentNumber: 3,
      agentName: 'Damage Assessment Agent',
      executionStatus: 'completed',
      inputSummary: `Synthesised ${incident.disaster_type} incident description + ${
        media ? media.filename : 'text reports only'
      }`,
      output: {
        ...parsed,
        verificationStatus: 'Preliminary AI visual estimate — requires field engineering inspection',
        certificationDisclaimer: profile.safetyDisclaimer,
      },
      evidence: parsed.visualEvidence ?? [],
      confidence: Math.max(0, Math.min(1, Number(parsed.confidence) || 0.72)),
      uncertaintyNote:
        (parsed.uncertainAssessments ?? []).join(' ') ||
        'Interior structural integrity cannot be verified from surface imagery.',
      errorMessage: null,
      timestamp: now,
    });
  } catch (err) {
    return saveAgentRun({
      id: `RUN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      incidentId,
      agentNumber: 3,
      agentName: 'Damage Assessment Agent',
      executionStatus: 'failed',
      inputSummary: `Incident ${incident.id}`,
      output: {},
      evidence: [],
      confidence: null,
      uncertaintyNote: 'Damage assessment model call failed.',
      errorMessage: err instanceof Error ? err.message : 'Damage assessment failed',
      timestamp: now,
    });
  }
}

export async function runAgent4Geospatial(incidentId: string): Promise<AgentExecutionResult> {
  const now = new Date().toISOString();
  const incident = db.prepare('SELECT * FROM incidents WHERE id = ?').get(incidentId) as
    | IncidentRow
    | undefined;
  if (!incident) throw new Error(`Incident ${incidentId} not found.`);

  if (incident.latitude === null || incident.longitude === null) {
    return saveAgentRun({
      id: `RUN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      incidentId,
      agentNumber: 4,
      agentName: 'Geospatial Intelligence Agent',
      executionStatus: 'failed',
      inputSummary: `Incident ${incident.id} lacks coordinates`,
      output: {},
      evidence: ['Latitude/longitude missing; cannot compute GeoJSON impact buffer or facility distances.'],
      confidence: null,
      uncertaintyNote: 'Manual coordinate entry or verified GNSS lock required.',
      errorMessage: 'Missing coordinates for geospatial analysis.',
      timestamp: now,
    });
  }

  const origin = turf.point([incident.longitude, incident.latitude]);
  const impactBuffer = turf.buffer(origin, 0.8, { units: 'kilometers' });

  const hospitals = db.prepare('SELECT * FROM hospitals').all() as Array<{
    id: string;
    name: string;
    latitude: number;
    longitude: number;
  }>;
  const shelters = db.prepare('SELECT * FROM shelters').all() as Array<{
    id: string;
    name: string;
    latitude: number;
    longitude: number;
  }>;
  const teams = db.prepare('SELECT * FROM rescue_teams').all() as Array<{
    id: string;
    name: string;
    latitude: number;
    longitude: number;
    status: string;
  }>;
  const blockedRoads = db
    .prepare('SELECT * FROM blocked_roads WHERE incident_id = ?')
    .all(incidentId) as Array<{ id: string; name: string; status: string }>;

  const hospitalDistances = hospitals
    .map((h) => ({
      id: h.id,
      name: h.name,
      distanceKm: Number(
        turf.distance(origin, turf.point([h.longitude, h.latitude]), { units: 'kilometers' }).toFixed(2)
      ),
    }))
    .sort((a, b) => a.distanceKm - b.distanceKm);

  const shelterDistances = shelters
    .map((s) => ({
      id: s.id,
      name: s.name,
      distanceKm: Number(
        turf.distance(origin, turf.point([s.longitude, s.latitude]), { units: 'kilometers' }).toFixed(2)
      ),
    }))
    .sort((a, b) => a.distanceKm - b.distanceKm);

  const teamDistances = teams
    .map((t) => ({
      id: t.id,
      name: t.name,
      status: t.status,
      distanceKm: Number(
        turf.distance(origin, turf.point([t.longitude, t.latitude]), { units: 'kilometers' }).toFixed(2)
      ),
    }))
    .sort((a, b) => a.distanceKm - b.distanceKm);

  const geojsonFeatures: Parameters<typeof turf.featureCollection>[0] = [
    turf.point([incident.longitude, incident.latitude], {
      layer: 'incident',
      id: incident.id,
      title: incident.title,
      source: incident.location_source,
      accuracyM: incident.location_accuracy_m,
    }),
  ];
  if (impactBuffer) {
    geojsonFeatures.push(impactBuffer);
  }
  const geojson = turf.featureCollection(geojsonFeatures);

  return saveAgentRun({
    id: `RUN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    incidentId,
    agentNumber: 4,
    agentName: 'Geospatial Intelligence Agent',
    executionStatus: 'completed',
    inputSummary: `Coordinates (${incident.latitude.toFixed(4)}, ${incident.longitude.toFixed(4)}) · Source: ${incident.location_source}`,
    output: {
      coordinates: { lat: incident.latitude, lng: incident.longitude },
      accuracyMeters: incident.location_accuracy_m,
      locationSource: incident.location_source,
      verificationStatus: incident.location_verified ? 'Verified' : 'Requires verification',
      affectedAreaRadiusKm: 0.8,
      blockedRoadSegments: blockedRoads,
      nearestHospitals: hospitalDistances,
      nearestShelters: shelterDistances,
      nearestTeams: teamDistances,
      geojson,
    },
    evidence: [
      `Computed 800m impact perimeter GeoJSON around (${incident.latitude.toFixed(4)}, ${incident.longitude.toFixed(4)}).`,
      `Nearest hospital: ${hospitalDistances[0]?.name ?? 'None'} (${hospitalDistances[0]?.distanceKm ?? '?'} km geodesic).`,
      `Identified ${blockedRoads.length} reported road obstruction segment(s) near incident.`,
    ],
    confidence: incident.location_accuracy_m && incident.location_accuracy_m <= 100 ? 0.94 : 0.68,
    uncertaintyNote:
      incident.location_accuracy_m === null
        ? 'Location accuracy is unknown; coordinates must not be assumed exact.'
        : `Reported accuracy ±${incident.location_accuracy_m}m via ${incident.location_source}. Distances are straight-line geodesic approximations.`,
    errorMessage: null,
    timestamp: now,
  });
}

export async function runAgent5Prioritisation(incidentId: string): Promise<AgentExecutionResult> {
  const now = new Date().toISOString();
  const incident = db.prepare('SELECT * FROM incidents WHERE id = ?').get(incidentId) as
    | IncidentRow
    | undefined;
  if (!incident) throw new Error(`Incident ${incidentId} not found.`);

  const sosReports = db
    .prepare('SELECT * FROM sos_reports WHERE incident_id = ?')
    .all(incidentId) as SosRow[];
  const blockedCount = (
    db.prepare('SELECT COUNT(*) as c FROM blocked_roads WHERE incident_id = ?').get(incidentId) as {
      c: number;
    }
  ).c;

  const missingOrStale = sosReports.filter(
    (s) =>
      s.latitude === null ||
      s.longitude === null ||
      (s.location_accuracy_m !== null && s.location_accuracy_m > 250)
  );

  const ai = getGeminiClient();
  let recommendedPriority: PriorityLevel = incident.priority;
  let explanation = '';
  let isolatedFlag = blockedCount > 0;

  if (ai) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Prioritise emergency response for incident "${incident.title}" (${incident.disaster_type}).
SOS count: ${sosReports.length}. Reports with missing/coarse locations: ${missingOrStale.length}. Blocked roads: ${blockedCount}.
Messages summary: ${sosReports.map((s) => `[${s.id} status=${s.status}] ${s.message}`).join(' | ')}
Rules:
- Priority must be one of: Critical, High, Medium, Low, Requires verification.
- Provide an explicit explanation for the priority.
- NEVER infer personal identity, NEVER declare someone confirmed trapped from imagery alone.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              priority: { type: Type.STRING },
              explanation: { type: Type.STRING },
              isolatedCommunityRisk: { type: Type.BOOLEAN },
              urgentHumanVerificationIds: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ['priority', 'explanation', 'isolatedCommunityRisk', 'urgentHumanVerificationIds'],
          },
        },
      });
      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        priority: string;
        explanation: string;
        isolatedCommunityRisk: boolean;
        urgentHumanVerificationIds: string[];
      };
      const allowed: PriorityLevel[] = ['Critical', 'High', 'Medium', 'Low', 'Requires verification'];
      if (allowed.includes(parsed.priority as PriorityLevel)) {
        recommendedPriority = parsed.priority as PriorityLevel;
      }
      explanation = parsed.explanation;
      isolatedFlag = parsed.isolatedCommunityRisk;
    } catch (err) {
      return saveAgentRun({
        id: `RUN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        incidentId,
        agentNumber: 5,
        agentName: 'Victim Prioritisation Agent',
        executionStatus: 'failed',
        inputSummary: `${sosReports.length} SOS reports evaluated`,
        output: {},
        evidence: [],
        confidence: null,
        uncertaintyNote: 'Prioritisation reasoning call failed.',
        errorMessage: err instanceof Error ? err.message : 'Prioritisation API failed',
        timestamp: now,
      });
    }
  } else {
    return saveAgentRun({
      id: `RUN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      incidentId,
      agentNumber: 5,
      agentName: 'Victim Prioritisation Agent',
      executionStatus: 'failed',
      inputSummary: `${sosReports.length} SOS reports`,
      output: {},
      evidence: [],
      confidence: null,
      uncertaintyNote: 'GEMINI_API_KEY required for Victim Prioritisation Agent reasoning.',
      errorMessage: 'GEMINI_API_KEY is not configured in server environment.',
      timestamp: now,
    });
  }

  return saveAgentRun({
    id: `RUN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    incidentId,
    agentNumber: 5,
    agentName: 'Victim Prioritisation Agent',
    executionStatus: 'completed',
    inputSummary: `Analysed ${sosReports.length} SOS request(s), ${blockedCount} blocked road(s)`,
    output: {
      priority: recommendedPriority,
      explanation,
      isolatedCommunityRisk: isolatedFlag,
      reportsRequiringVerification: missingOrStale.map((r) => ({
        id: r.id,
        reason:
          r.latitude === null
            ? 'Missing coordinates'
            : `Coarse accuracy (±${r.location_accuracy_m}m)`,
      })),
    },
    evidence: [
      explanation,
      `${missingOrStale.length} report(s) flagged for urgent human verification due to coarse or missing location.`,
    ],
    confidence: missingOrStale.length === 0 ? 0.88 : 0.72,
    uncertaintyNote:
      'Priority reflects incoming reports and imagery cues only; does not confirm trapped individuals or identities.',
    errorMessage: null,
    timestamp: now,
  });
}

export async function runAgent6RescuePlanning(incidentId: string): Promise<AgentExecutionResult> {
  const now = new Date().toISOString();
  const incident = db.prepare('SELECT * FROM incidents WHERE id = ?').get(incidentId) as
    | IncidentRow
    | undefined;
  if (!incident) throw new Error(`Incident ${incidentId} not found.`);

  const teams = db.prepare('SELECT * FROM rescue_teams').all() as Array<{
    id: string;
    name: string;
    specialty: string;
    status: string;
    latitude: number;
    longitude: number;
    equipment_json: string;
  }>;
  const shelters = db.prepare('SELECT * FROM shelters').all() as Array<{
    id: string;
    name: string;
    latitude: number;
    longitude: number;
  }>;
  const blocked = db
    .prepare('SELECT name, reason FROM blocked_roads WHERE incident_id = ?')
    .all(incidentId) as Array<{ name: string; reason: string }>;

  const profile = DISASTER_PROFILES[incident.disaster_type];
  const rankedTeams = teams
    .map((t) => ({
      ...t,
      distanceKm:
        incident.latitude !== null && incident.longitude !== null
          ? Number(
              turf
                .distance(
                  turf.point([incident.longitude, incident.latitude]),
                  turf.point([t.longitude, t.latitude]),
                  { units: 'kilometers' }
                )
                .toFixed(2)
            )
          : null,
    }))
    .sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999));

  const recommendedTeam = rankedTeams[0];
  const nearestShelter = shelters[0];

  const ai = getGeminiClient();
  if (!ai) {
    return saveAgentRun({
      id: `RUN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      incidentId,
      agentNumber: 6,
      agentName: 'Rescue Planning Agent',
      executionStatus: 'failed',
      inputSummary: `${teams.length} teams, ${shelters.length} shelters`,
      output: {},
      evidence: [],
      confidence: null,
      uncertaintyNote: 'GEMINI_API_KEY required for Rescue Planning Agent synthesis.',
      errorMessage: 'GEMINI_API_KEY is not configured in server environment.',
      timestamp: now,
    });
  }

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Generate an explainable rescue plan recommendation for ${incident.title} (${incident.disaster_type}).
Recommended candidate team: ${recommendedTeam?.name ?? 'None'} (${recommendedTeam?.specialty ?? ''}, ${recommendedTeam?.distanceKm ?? '?'} km away).
Blocked roads: ${blocked.map((b) => `${b.name}: ${b.reason}`).join('; ') || 'None reported'}.
Nearest shelter: ${nearestShelter?.name ?? 'None'}.
Rules:
- NEVER state a route is verified safe unless confirmed by current field verification; label routes as 'Candidate access route (requires field verification)'.
- State clearly that an authorised human coordinator must approve before dispatch.`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            candidateRoute: { type: Type.STRING },
            routeVerificationWarning: { type: Type.STRING },
            recommendedResources: { type: Type.ARRAY, items: { type: Type.STRING } },
            rationale: { type: Type.STRING },
            responsePrioritySummary: { type: Type.STRING },
          },
          required: [
            'candidateRoute',
            'routeVerificationWarning',
            'recommendedResources',
            'rationale',
            'responsePrioritySummary',
          ],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      candidateRoute: string;
      routeVerificationWarning: string;
      recommendedResources: string[];
      rationale: string;
      responsePrioritySummary: string;
    };

    return saveAgentRun({
      id: `RUN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      incidentId,
      agentNumber: 6,
      agentName: 'Rescue Planning Agent',
      executionStatus: 'completed',
      inputSummary: `Evaluated ${teams.length} teams, ${blocked.length} blocked road(s), ${shelters.length} shelter(s)`,
      output: {
        incidentId,
        suggestedResponseTeam: recommendedTeam
          ? { id: recommendedTeam.id, name: recommendedTeam.name, distanceKm: recommendedTeam.distanceKm }
          : null,
        requiredResources: parsed.recommendedResources ?? profile.requiredResources,
        candidateRoute: parsed.candidateRoute,
        routeVerificationWarning: parsed.routeVerificationWarning,
        nearbyShelter: nearestShelter ? nearestShelter.name : 'None in sector',
        supportingEvidence: [parsed.rationale],
        dataFreshness: `Evaluated at ${now}`,
        humanApprovalStatus: incident.coordinator_approved
          ? 'Approved by Coordinator'
          : 'Pending Human Coordinator Approval (no autonomous dispatch)',
      },
      evidence: [
        parsed.rationale,
        `Nearest suitable unit: ${recommendedTeam?.name ?? 'None'} (${recommendedTeam?.distanceKm ?? '?'} km).`,
        `Blocked routes avoided: ${blocked.map((b) => b.name).join(', ') || 'None reported'}.`,
      ],
      confidence: 0.81,
      uncertaintyNote:
        parsed.routeVerificationWarning ||
        'Route passability is not verified safe until field scout or traffic authority confirmation.',
      errorMessage: null,
      timestamp: now,
    });
  } catch (err) {
    return saveAgentRun({
      id: `RUN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      incidentId,
      agentNumber: 6,
      agentName: 'Rescue Planning Agent',
      executionStatus: 'failed',
      inputSummary: `Incident ${incident.id}`,
      output: {},
      evidence: [],
      confidence: null,
      uncertaintyNote: 'Rescue planning model call failed.',
      errorMessage: err instanceof Error ? err.message : 'Rescue planning failed',
      timestamp: now,
    });
  }
}

export async function runAgent7HospitalIntelligence(
  incidentId: string
): Promise<AgentExecutionResult> {
  const now = new Date().toISOString();
  const incident = db.prepare('SELECT * FROM incidents WHERE id = ?').get(incidentId) as
    | IncidentRow
    | undefined;
  if (!incident) throw new Error(`Incident ${incidentId} not found.`);

  const hospitals = db.prepare('SELECT * FROM hospitals').all() as Array<{
    id: string;
    name: string;
    address: string;
    latitude: number;
    longitude: number;
    phone: string | null;
    emergency_dept: string | null;
    specialties_json: string;
    bed_availability: string | null;
    ambulance_availability: string | null;
    availability_source: string;
    last_updated: string;
    is_demo: number;
  }>;

  const ranked = hospitals
    .map((h) => {
      const distKm =
        incident.latitude !== null && incident.longitude !== null
          ? Number(
              turf
                .distance(
                  turf.point([incident.longitude, incident.latitude]),
                  turf.point([h.longitude, h.latitude]),
                  { units: 'kilometers' }
                )
                .toFixed(2)
            )
          : null;

      const missingFields: string[] = [];
      if (!h.bed_availability) missingFields.push('bed_availability');
      if (!h.ambulance_availability) missingFields.push('ambulance_availability');
      if (!h.phone) missingFields.push('phone');

      return {
        id: h.id,
        name: h.name,
        address: h.address,
        distanceKm: distKm,
        emergencyDept: h.emergency_dept ?? 'Not verified',
        specialties: JSON.parse(h.specialties_json) as string[],
        bedAvailability: h.bed_availability ?? 'Availability not verified',
        ambulanceAvailability: h.ambulance_availability ?? 'Availability not verified',
        availabilitySource: h.availability_source,
        lastUpdated: h.last_updated,
        missingOrUnverifiedFields: missingFields,
        isDemo: Boolean(h.is_demo),
      };
    })
    .sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999));

  const recommended = ranked[0] ?? null;

  return saveAgentRun({
    id: `RUN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    incidentId,
    agentNumber: 7,
    agentName: 'Emergency Hospital Intelligence Agent',
    executionStatus: 'completed',
    inputSummary: `Evaluated ${hospitals.length} regional hospitals against incident coordinates`,
    output: {
      incidentId,
      recommendedHospital: recommended,
      candidateHospitals: ranked,
      coordinationStatus: incident.hospital_status,
      selectedHospitalId: incident.selected_hospital_id,
      verificationNotice:
        'Unconnected hospitals explicitly report "Availability not verified". Coordinators must confirm receiving readiness before patient transfer.',
    },
    evidence: [
      recommended
        ? `Closest hospital identified: ${recommended.name} (${recommended.distanceKm ?? '?'} km).`
        : 'No hospitals found in registry.',
      `Hospitals with unverified live bed availability: ${
        ranked.filter((h) => h.bedAvailability === 'Availability not verified').length
      }/${ranked.length}.`,
    ],
    confidence: recommended ? 0.89 : 0.4,
    uncertaintyNote:
      'Live bed and ambulance telemetry requires hospital HMI integration; unverified fields are flagged explicitly.',
    errorMessage: null,
    timestamp: now,
  });
}

export async function runFullOrchestration(
  incidentId: string,
  options: { simulateAgent2Failure?: boolean } = {}
): Promise<AgentExecutionResult[]> {
  const results: AgentExecutionResult[] = [];
  results.push(await runAgent1Validation(incidentId));
  results.push(await runAgent2Detection(incidentId, options.simulateAgent2Failure));
  results.push(await runAgent3DamageAssessment(incidentId));
  results.push(await runAgent4Geospatial(incidentId));
  results.push(await runAgent5Prioritisation(incidentId));
  results.push(await runAgent6RescuePlanning(incidentId));
  results.push(await runAgent7HospitalIntelligence(incidentId));
  return results;
}

export async function runSingleAgent(
  incidentId: string,
  agentNumber: number,
  options: { simulateAgent2Failure?: boolean } = {}
): Promise<AgentExecutionResult> {
  switch (agentNumber) {
    case 1:
      return runAgent1Validation(incidentId);
    case 2:
      return runAgent2Detection(incidentId, options.simulateAgent2Failure);
    case 3:
      return runAgent3DamageAssessment(incidentId);
    case 4:
      return runAgent4Geospatial(incidentId);
    case 5:
      return runAgent5Prioritisation(incidentId);
    case 6:
      return runAgent6RescuePlanning(incidentId);
    case 7:
      return runAgent7HospitalIntelligence(incidentId);
    default:
      throw new Error(`Invalid agent number: ${agentNumber}`);
  }
}
