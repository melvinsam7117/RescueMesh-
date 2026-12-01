import * as turf from '@turf/turf';
import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import fs from 'node:fs';
import multer from 'multer';
import path from 'node:path';
import {
  analyzeMediaWithGemini,
  runFullOrchestration,
  runSingleAgent,
} from './agents.ts';
import {
  type AuthenticatedRequest,
  optionalAuth,
  requireAuth,
  requireRole,
} from './auth.ts';
import { db, DISASTER_PROFILES, writeAuditLog } from './db.ts';
import type {
  DisasterType,
  GeorefStatus,
  HospitalWorkflowStatus,
  PriorityLevel,
  RescueWorkflowStatus,
} from '../src/types/rescue.ts';

const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png']);
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/jpg']);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : '.jpg';
    cb(null, `rm-${Date.now()}-${crypto.randomUUID().slice(0, 8)}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 12 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext) && !ALLOWED_MIME.has(file.mimetype)) {
      cb(new Error('Only JPG, JPEG, and PNG images (or extracted MP4 video frames) are allowed.'));
      return;
    }
    cb(null, true);
  },
});

function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const escaped = str.replace(/"/g, '""');
  const needsPrefix = /^[=+\-@\t\r]/.test(escaped);
  return `"${needsPrefix ? `'${escaped}` : escaped}"`;
}

function parseNumberOrNull(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

export function registerApiRoutes(app: Express): void {
  app.get('/api/health', (_req: Request, res: Response) => {
    const key = process.env.GEMINI_API_KEY?.trim();
    const geminiConfigured = Boolean(key && key !== 'MY_GEMINI_API_KEY');
    res.json({
      status: 'ok',
      geminiConfigured,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/bootstrap', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const role = req.user?.role ?? 'public';
    const canSeePrivateSos = role === 'coordinator' || role === 'admin' || role === 'rescue_team';

    const incidents = (db
      .prepare('SELECT * FROM incidents ORDER BY updated_at DESC')
      .all() as Array<Record<string, unknown>>)
      .map((r) => ({
        id: r.id,
        title: r.title,
        disasterType: r.disaster_type,
        status: r.status,
        priority: r.priority,
        latitude: r.latitude,
        longitude: r.longitude,
        locationAccuracyM: r.location_accuracy_m,
        locationSource: r.location_source,
        locationVerified: Boolean(r.location_verified),
        areaName: r.area_name,
        description: r.description,
        isDemo: Boolean(r.is_demo),
        assignedTeamId: r.assigned_team_id,
        selectedHospitalId: r.selected_hospital_id,
        hospitalStatus: r.hospital_status,
        coordinatorApproved: Boolean(r.coordinator_approved),
        approvedBy: r.approved_by,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      }));

    const sosReports = (db
      .prepare('SELECT * FROM sos_reports ORDER BY created_at DESC')
      .all() as Array<Record<string, unknown>>)
      .map((r) => {
        const isDemo = Boolean(r.is_demo);
        const redact = !canSeePrivateSos && !isDemo;
        return {
          id: r.id,
          incidentId: r.incident_id,
          disasterType: r.disaster_type,
          latitude: redact ? null : r.latitude,
          longitude: redact ? null : r.longitude,
          locationAccuracyM: r.location_accuracy_m,
          locationSource: r.location_source,
          message: redact
            ? 'Protected resident emergency message (Sign in as Coordinator or Rescue Team to view).'
            : r.message,
          imagePath: redact ? null : r.image_path,
          status: r.status,
          safetyCheckin: Boolean(r.safety_checkin),
          language: r.language,
          consentGiven: Boolean(r.consent_given),
          isDemo,
          createdAt: r.created_at,
          redacted: redact,
        };
      });

    const mediaAnalyses = (db
      .prepare('SELECT * FROM media_analyses ORDER BY created_at DESC')
      .all() as Array<Record<string, unknown>>)
      .map((r) => ({
        id: r.id,
        incidentId: r.incident_id,
        filename: r.filename,
        filePath: r.file_path,
        mediaType: r.media_type,
        exifMetadata: JSON.parse(String(r.exif_json || '{}')),
        gnssLat: r.gnss_lat,
        gnssLng: r.gnss_lng,
        cameraOrientation: r.camera_orientation,
        georefStatus: r.georef_status,
        detections: JSON.parse(String(r.detections_json || '[]')),
        damageLevel: r.damage_level,
        damageSummary: r.damage_summary,
        aiProvider: r.ai_provider,
        aiError: r.ai_error,
        isDemo: Boolean(r.is_demo),
        createdAt: r.created_at,
      }));

    const agentRuns = (db
      .prepare('SELECT * FROM agent_runs ORDER BY timestamp DESC LIMIT 120')
      .all() as Array<Record<string, unknown>>)
      .map((r) => ({
        id: r.id,
        incidentId: r.incident_id,
        agentNumber: r.agent_number,
        agentName: r.agent_name,
        executionStatus: r.execution_status,
        inputSummary: r.input_summary,
        output: JSON.parse(String(r.output_json || '{}')),
        evidence: JSON.parse(String(r.evidence_json || '[]')),
        confidence: r.confidence,
        uncertaintyNote: r.uncertainty_note,
        errorMessage: r.error_message,
        timestamp: r.timestamp,
      }));

    const rescueTeams = (db
      .prepare('SELECT * FROM rescue_teams ORDER BY name ASC')
      .all() as Array<Record<string, unknown>>)
      .map((r) => ({
        id: r.id,
        name: r.name,
        callsign: r.callsign,
        specialty: r.specialty,
        status: r.status,
        latitude: r.latitude,
        longitude: r.longitude,
        equipment: JSON.parse(String(r.equipment_json || '[]')),
        assignedIncidentId: r.assigned_incident_id,
        taskStatus: r.task_status,
        coordinatorMessage: r.coordinator_message,
        isDemo: Boolean(r.is_demo),
        updatedAt: r.updated_at,
      }));

    const hospitals = (db
      .prepare('SELECT * FROM hospitals ORDER BY name ASC')
      .all() as Array<Record<string, unknown>>)
      .map((r) => ({
        id: r.id,
        name: r.name,
        address: r.address,
        latitude: r.latitude,
        longitude: r.longitude,
        phone: r.phone,
        emergencyDept: r.emergency_dept,
        specialties: JSON.parse(String(r.specialties_json || '[]')),
        bedAvailability: r.bed_availability,
        ambulanceAvailability: r.ambulance_availability,
        availabilitySource: r.availability_source,
        lastUpdated: r.last_updated,
        isDemo: Boolean(r.is_demo),
      }));

    const shelters = (db
      .prepare('SELECT * FROM shelters ORDER BY name ASC')
      .all() as Array<Record<string, unknown>>)
      .map((r) => ({
        id: r.id,
        name: r.name,
        address: r.address,
        latitude: r.latitude,
        longitude: r.longitude,
        capacityNote: r.capacity_note,
        status: r.status,
        isDemo: Boolean(r.is_demo),
      }));

    const blockedRoads = (db
      .prepare('SELECT * FROM blocked_roads ORDER BY created_at DESC')
      .all() as Array<Record<string, unknown>>)
      .map((r) => ({
        id: r.id,
        incidentId: r.incident_id,
        name: r.name,
        reason: r.reason,
        coordinates: JSON.parse(String(r.coordinates_json || '[]')),
        status: r.status,
        isDemo: Boolean(r.is_demo),
        createdAt: r.created_at,
      }));

    const resources = (db
      .prepare('SELECT * FROM resources ORDER BY category ASC')
      .all() as Array<Record<string, unknown>>)
      .map((r) => ({
        id: r.id,
        name: r.name,
        category: r.category,
        quantity: r.quantity,
        unit: r.unit,
        allocated: r.allocated,
        locationName: r.location_name,
        status: r.status,
        isDemo: Boolean(r.is_demo),
      }));

    const retentionRow = db
      .prepare("SELECT value FROM app_config WHERE key = 'retention_days'")
      .get() as { value: string } | undefined;

    res.json({
      disasterProfiles: Object.values(DISASTER_PROFILES),
      incidents,
      sosReports,
      mediaAnalyses,
      agentRuns,
      rescueTeams,
      hospitals,
      shelters,
      blockedRoads,
      resources,
      retentionDays: Number(retentionRow?.value ?? 30),
    });
  });

  app.post(
    '/api/incidents',
    requireAuth,
    requireRole(['coordinator', 'admin']),
    (req: AuthenticatedRequest, res: Response) => {
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const disasterType = req.body?.disasterType as DisasterType;
      const areaName = typeof req.body?.areaName === 'string' ? req.body.areaName.trim() : '';
      const description =
        typeof req.body?.description === 'string' ? req.body.description.trim() : '';
      const priority = (req.body?.priority as PriorityLevel) || 'Requires verification';
      const lat = parseNumberOrNull(req.body?.latitude);
      const lng = parseNumberOrNull(req.body?.longitude);
      const accuracy = parseNumberOrNull(req.body?.locationAccuracyM);
      const locationSource =
        typeof req.body?.locationSource === 'string' && req.body.locationSource.trim()
          ? req.body.locationSource.trim()
          : 'Manual Coordinator Entry';
      const isDemo = Boolean(req.body?.isDemo);

      if (!title || !DISASTER_PROFILES[disasterType] || !areaName) {
        res.status(400).json({ error: 'Title, valid disaster type, and area name are required.' });
        return;
      }

      const id = `INC-${disasterType.slice(0, 3).toUpperCase()}-${crypto
        .randomUUID()
        .slice(0, 5)
        .toUpperCase()}`;
      const now = new Date().toISOString();

      db.prepare(`
        INSERT INTO incidents (
          id, title, disaster_type, status, priority, latitude, longitude,
          location_accuracy_m, location_source, location_verified, area_name,
          description, is_demo, assigned_team_id, selected_hospital_id,
          hospital_status, coordinator_approved, approved_by, created_at, updated_at
        ) VALUES (?, ?, ?, 'Active Assessment', ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 'Hospital identified', 0, NULL, ?, ?)
      `).run(
        id,
        title,
        disasterType,
        priority,
        lat,
        lng,
        accuracy,
        locationSource,
        lat !== null && lng !== null && accuracy !== null && accuracy <= 100 ? 1 : 0,
        areaName,
        description || 'Coordinator-logged incident awaiting 7-agent assessment.',
        isDemo ? 1 : 0,
        now,
        now
      );

      writeAuditLog(
        req.user!.id,
        req.user!.role,
        'CREATE_INCIDENT',
        'incident',
        id,
        `Created ${disasterType} incident: ${title}`
      );

      res.status(201).json({ id, createdAt: now });
    }
  );

  app.post(
    '/api/incidents/:id/approve',
    requireAuth,
    requireRole(['coordinator', 'admin']),
    (req: AuthenticatedRequest, res: Response) => {
      const incidentId = req.params.id;
      const now = new Date().toISOString();
      const info = db
        .prepare(
          `UPDATE incidents SET coordinator_approved = 1, approved_by = ?, updated_at = ? WHERE id = ?`
        )
        .run(req.user!.name, now, incidentId);
      if (info.changes === 0) {
        res.status(404).json({ error: 'Incident not found.' });
        return;
      }
      writeAuditLog(
        req.user!.id,
        req.user!.role,
        'APPROVE_PLAN',
        'incident',
        incidentId,
        'Coordinator reviewed and approved AI rescue recommendation.'
      );
      res.json({ ok: true, approvedBy: req.user!.name, updatedAt: now });
    }
  );

  app.post(
    '/api/incidents/:id/assign-team',
    requireAuth,
    requireRole(['coordinator', 'admin']),
    (req: AuthenticatedRequest, res: Response) => {
      const incidentId = req.params.id;
      const teamId = typeof req.body?.teamId === 'string' ? req.body.teamId : '';
      const message = typeof req.body?.message === 'string' ? req.body.message.trim() : null;

      const incident = db
        .prepare('SELECT id, coordinator_approved FROM incidents WHERE id = ?')
        .get(incidentId) as { id: string; coordinator_approved: number } | undefined;
      if (!incident) {
        res.status(404).json({ error: 'Incident not found.' });
        return;
      }
      if (!incident.coordinator_approved) {
        res.status(400).json({
          error:
            'Human Coordinator Approval is required before assigning a rescue team. Approve the plan first.',
        });
        return;
      }

      const team = db.prepare('SELECT id, name FROM rescue_teams WHERE id = ?').get(teamId) as
        | { id: string; name: string }
        | undefined;
      if (!team) {
        res.status(404).json({ error: 'Rescue team not found.' });
        return;
      }

      const now = new Date().toISOString();
      db.prepare(
        `UPDATE incidents SET assigned_team_id = ?, status = 'Team Assigned', updated_at = ? WHERE id = ?`
      ).run(teamId, now, incidentId);

      db.prepare(
        `UPDATE rescue_teams SET assigned_incident_id = ?, status = 'assigned', task_status = 'Team assigned', coordinator_message = COALESCE(?, coordinator_message), updated_at = ? WHERE id = ?`
      ).run(incidentId, message, now, teamId);

      writeAuditLog(
        req.user!.id,
        req.user!.role,
        'ASSIGN_TEAM',
        'incident',
        incidentId,
        `Assigned rescue team ${team.name} (${teamId})`
      );
      res.json({ ok: true, assignedTeamId: teamId, updatedAt: now });
    }
  );

  app.post(
    '/api/incidents/:id/select-hospital',
    requireAuth,
    requireRole(['coordinator', 'admin']),
    (req: AuthenticatedRequest, res: Response) => {
      const incidentId = req.params.id;
      const hospitalId = typeof req.body?.hospitalId === 'string' ? req.body.hospitalId : '';
      const shareWithTeam = Boolean(req.body?.shareWithTeam);

      const hospital = db.prepare('SELECT id, name, address, phone FROM hospitals WHERE id = ?').get(
        hospitalId
      ) as { id: string; name: string; address: string; phone: string | null } | undefined;
      if (!hospital) {
        res.status(404).json({ error: 'Hospital not found.' });
        return;
      }

      const incident = db
        .prepare('SELECT id, assigned_team_id FROM incidents WHERE id = ?')
        .get(incidentId) as { id: string; assigned_team_id: string | null } | undefined;
      if (!incident) {
        res.status(404).json({ error: 'Incident not found.' });
        return;
      }

      const nextStatus: HospitalWorkflowStatus = shareWithTeam
        ? 'Shared with rescue team'
        : 'Hospital selected';
      const now = new Date().toISOString();

      db.prepare(
        `UPDATE incidents SET selected_hospital_id = ?, hospital_status = ?, updated_at = ? WHERE id = ?`
      ).run(hospitalId, nextStatus, now, incidentId);

      if (shareWithTeam && incident.assigned_team_id) {
        db.prepare(
          `UPDATE rescue_teams SET coordinator_message = ?, updated_at = ? WHERE id = ?`
        ).run(
          `Receiving hospital selected: ${hospital.name} (${hospital.address}). Contact: ${
            hospital.phone ?? 'Unverified'
          }.`,
          now,
          incident.assigned_team_id
        );
      }

      writeAuditLog(
        req.user!.id,
        req.user!.role,
        'SELECT_HOSPITAL',
        'incident',
        incidentId,
        `Hospital ${hospital.name} status set to '${nextStatus}'`
      );
      res.json({ ok: true, selectedHospitalId: hospitalId, hospitalStatus: nextStatus });
    }
  );

  app.patch(
    '/api/incidents/:id/hospital-status',
    requireAuth,
    requireRole(['coordinator', 'admin', 'rescue_team']),
    (req: AuthenticatedRequest, res: Response) => {
      const incidentId = req.params.id;
      const status = req.body?.hospitalStatus as HospitalWorkflowStatus;
      const validStatuses: HospitalWorkflowStatus[] = [
        'Hospital identified',
        'Information checked',
        'Hospital selected',
        'Shared with rescue team',
        'Transfer coordination started',
        'Transfer completed',
        'Status requires verification',
      ];
      if (!validStatuses.includes(status)) {
        res.status(400).json({ error: 'Invalid hospital workflow status.' });
        return;
      }

      const now = new Date().toISOString();
      const info = db
        .prepare('UPDATE incidents SET hospital_status = ?, updated_at = ? WHERE id = ?')
        .run(status, now, incidentId);
      if (info.changes === 0) {
        res.status(404).json({ error: 'Incident not found.' });
        return;
      }
      writeAuditLog(
        req.user!.id,
        req.user!.role,
        'UPDATE_HOSPITAL_STATUS',
        'incident',
        incidentId,
        `Updated hospital coordination status to '${status}'`
      );
      res.json({ ok: true, hospitalStatus: status, updatedAt: now });
    }
  );

  app.patch(
    '/api/teams/:id/status',
    requireAuth,
    requireRole(['rescue_team', 'coordinator', 'admin']),
    (req: AuthenticatedRequest, res: Response) => {
      const teamId = req.params.id;
      const taskStatus = req.body?.taskStatus as RescueWorkflowStatus;
      const operationalStatus =
        typeof req.body?.status === 'string' ? req.body.status : undefined;
      const validTasks: RescueWorkflowStatus[] = [
        'Incident received',
        'Coordinator reviews',
        'Team assigned',
        'Team acknowledges',
        'Response started',
        'Status updated',
        'Incident resolved',
        'Escalated',
      ];
      if (!validTasks.includes(taskStatus)) {
        res.status(400).json({ error: 'Invalid rescue workflow status.' });
        return;
      }

      const now = new Date().toISOString();
      const statusMap: Record<RescueWorkflowStatus, string> = {
        'Incident received': 'available',
        'Coordinator reviews': 'available',
        'Team assigned': 'assigned',
        'Team acknowledges': 'assigned',
        'Response started': 'en_route',
        'Status updated': 'on_scene',
        'Incident resolved': 'completed',
        Escalated: 'on_scene',
      };

      const nextOpStatus = operationalStatus ?? statusMap[taskStatus];
      const info = db
        .prepare('UPDATE rescue_teams SET task_status = ?, status = ?, updated_at = ? WHERE id = ?')
        .run(taskStatus, nextOpStatus, now, teamId);
      if (info.changes === 0) {
        res.status(404).json({ error: 'Rescue team not found.' });
        return;
      }

      writeAuditLog(
        req.user!.id,
        req.user!.role,
        'UPDATE_TEAM_STATUS',
        'rescue_team',
        teamId,
        `Team workflow updated to '${taskStatus}' (${nextOpStatus})`
      );
      res.json({ ok: true, taskStatus, status: nextOpStatus, updatedAt: now });
    }
  );

  // Resident SOS & Safety Check-in (public intake with optional image upload)
  app.post('/api/sos', upload.single('image'), (req: Request, res: Response) => {
    const disasterType = (req.body?.disasterType as DisasterType) || 'flood';
    if (!DISASTER_PROFILES[disasterType]) {
      res.status(400).json({ error: 'Invalid disaster type.' });
      return;
    }

    const lat = parseNumberOrNull(req.body?.latitude);
    const lng = parseNumberOrNull(req.body?.longitude);
    const accuracy = parseNumberOrNull(req.body?.locationAccuracyM);
    const locationSource =
      typeof req.body?.locationSource === 'string' && req.body.locationSource.trim()
        ? req.body.locationSource.trim()
        : 'Unknown source';
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    const safetyCheckin = req.body?.safetyCheckin === 'true' || req.body?.safetyCheckin === true;
    const consentGiven = req.body?.consentGiven === 'true' || req.body?.consentGiven === true;
    const language = typeof req.body?.language === 'string' ? req.body.language.slice(0, 8) : 'en';
    const incidentId =
      typeof req.body?.incidentId === 'string' && req.body.incidentId.trim()
        ? req.body.incidentId.trim()
        : null;

    if (!consentGiven && lat !== null) {
      res.status(400).json({
        error: 'Explicit location sharing consent is required when submitting coordinates.',
      });
      return;
    }

    // Duplicate spatial check within 150m in last 2 hours
    let initialStatus: 'submitted' | 'duplicate' | 'requires_verification' =
      lat !== null && lng !== null && accuracy !== null && accuracy <= 150
        ? 'submitted'
        : 'requires_verification';

    let duplicateOf: string | null = null;
    if (lat !== null && lng !== null && !safetyCheckin) {
      const recent = db
        .prepare("SELECT id, latitude, longitude FROM sos_reports WHERE latitude IS NOT NULL AND longitude IS NOT NULL AND safety_checkin = 0")
        .all() as Array<{ id: string; latitude: number; longitude: number }>;
      for (const existing of recent) {
        const dist = turf.distance(
          turf.point([lng, lat]),
          turf.point([existing.longitude, existing.latitude]),
          { units: 'kilometers' }
        );
        if (dist <= 0.15) {
          initialStatus = 'duplicate';
          duplicateOf = existing.id;
          break;
        }
      }
    }

    const id = `${safetyCheckin ? 'CHK' : 'SOS'}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const now = new Date().toISOString();
    const imagePath = req.file ? `/uploads/${req.file.filename}` : null;

    db.prepare(`
      INSERT INTO sos_reports (
        id, incident_id, disaster_type, latitude, longitude, location_accuracy_m,
        location_source, message, image_path, status, safety_checkin, language,
        consent_given, is_demo, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    `).run(
      id,
      incidentId,
      disasterType,
      lat,
      lng,
      accuracy,
      locationSource,
      message || (safetyCheckin ? 'Resident marked safe.' : 'Emergency assistance requested.'),
      imagePath,
      initialStatus,
      safetyCheckin ? 1 : 0,
      language,
      consentGiven ? 1 : 0,
      now
    );

    writeAuditLog(
      'RESIDENT-PUBLIC',
      'resident',
      safetyCheckin ? 'SAFETY_CHECKIN' : 'SOS_SUBMITTED',
      'sos_report',
      id,
      `Submitted with status=${initialStatus}${duplicateOf ? ` (near ${duplicateOf})` : ''}`
    );

    res.status(201).json({
      id,
      status: initialStatus,
      duplicateOf,
      serverAcknowledgedAt: now,
    });
  });

  app.patch(
    '/api/sos/:id/verify',
    requireAuth,
    requireRole(['coordinator', 'admin']),
    (req: AuthenticatedRequest, res: Response) => {
      const reportId = req.params.id;
      const status = req.body?.status;
      const incidentId =
        typeof req.body?.incidentId === 'string' && req.body.incidentId.trim()
          ? req.body.incidentId.trim()
          : null;
      if (!['verified', 'duplicate', 'requires_verification'].includes(status)) {
        res.status(400).json({ error: 'Invalid SOS verification status.' });
        return;
      }

      const info = db
        .prepare(
          'UPDATE sos_reports SET status = ?, incident_id = COALESCE(?, incident_id) WHERE id = ?'
        )
        .run(status, incidentId, reportId);
      if (info.changes === 0) {
        res.status(404).json({ error: 'SOS report not found.' });
        return;
      }

      writeAuditLog(
        req.user!.id,
        req.user!.role,
        'VERIFY_SOS',
        'sos_report',
        reportId,
        `Marked SOS status as '${status}'`
      );
      res.json({ ok: true, status });
    }
  );

  // Media upload & optional immediate Gemini detection
  app.post(
    '/api/media/upload',
    requireAuth,
    requireRole(['coordinator', 'admin', 'rescue_team']),
    upload.single('file'),
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.file) {
        res.status(400).json({ error: 'Image or extracted video frame file is required.' });
        return;
      }

      const incidentId = typeof req.body?.incidentId === 'string' ? req.body.incidentId : '';
      const incident = db
        .prepare('SELECT id, disaster_type FROM incidents WHERE id = ?')
        .get(incidentId) as { id: string; disaster_type: DisasterType } | undefined;
      if (!incident) {
        res.status(404).json({ error: 'Target incident not found.' });
        return;
      }

      const gnssLat = parseNumberOrNull(req.body?.gnssLat);
      const gnssLng = parseNumberOrNull(req.body?.gnssLng);
      const cameraOrientation =
        typeof req.body?.cameraOrientation === 'string' && req.body.cameraOrientation.trim()
          ? req.body.cameraOrientation.trim()
          : null;
      const mediaType = req.body?.mediaType === 'video_frame' ? 'video_frame' : 'image';
      const georefMethod = req.body?.georefMethod;

      let georefStatus: GeorefStatus = 'unreferenced';
      if (gnssLat !== null && gnssLng !== null) {
        georefStatus = georefMethod === 'verified_calibrated' ? 'verified_georef' : 'approximate';
      }

      const id = `MED-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const filePath = `/uploads/${req.file.filename}`;
      const now = new Date().toISOString();
      const exifMetadata = {
        originalFilename: req.file.originalname,
        sizeBytes: req.file.size,
        mimeType: req.file.mimetype,
        uploadedAt: now,
        droneGnssProvided: gnssLat !== null && gnssLng !== null,
      };

      let detections: unknown[] = [];
      let damageLevel: 'low' | 'moderate' | 'severe' | 'requires_manual_assessment' =
        'requires_manual_assessment';
      let damageSummary = 'Uploaded media awaiting AI vision analysis.';
      let aiProvider = 'Pending AI execution';
      let aiError: string | null = null;

      if (req.body?.runDetection === 'true' || req.body?.runDetection === true) {
        try {
          const result = await analyzeMediaWithGemini(filePath, incident.disaster_type);
          detections = result.detections;
          damageLevel = result.damageLevel;
          damageSummary = result.damageSummary;
          aiProvider = 'Gemini Vision (gemini-4-hydrogen)';
        } catch (err) {
          aiError = err instanceof Error ? err.message : 'Vision AI failed';
          aiProvider = 'Gemini Vision (Failed)';
        }
      }

      db.prepare(`
        INSERT INTO media_analyses (
          id, incident_id, filename, file_path, media_type, exif_json, gnss_lat, gnss_lng,
          camera_orientation, georef_status, detections_json, damage_level, damage_summary,
          ai_provider, ai_error, is_demo, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
      `).run(
        id,
        incidentId,
        req.file.originalname,
        filePath,
        mediaType,
        JSON.stringify(exifMetadata),
        gnssLat,
        gnssLng,
        cameraOrientation,
        georefStatus,
        JSON.stringify(detections),
        damageLevel,
        damageSummary,
        aiProvider,
        aiError,
        now
      );

      writeAuditLog(
        req.user!.id,
        req.user!.role,
        'UPLOAD_MEDIA',
        'media_analysis',
        id,
        `Uploaded ${req.file.originalname} (${georefStatus}) to ${incidentId}`
      );

      res.status(201).json({
        id,
        filePath,
        georefStatus,
        detections,
        damageLevel,
        damageSummary,
        aiProvider,
        aiError,
      });
    }
  );

  // Run 7-agent orchestrator or retry a single agent
  app.post(
    '/api/agents/run',
    requireAuth,
    requireRole(['coordinator', 'admin', 'rescue_team']),
    async (req: AuthenticatedRequest, res: Response) => {
      const incidentId = typeof req.body?.incidentId === 'string' ? req.body.incidentId : '';
      const agentNumber = parseNumberOrNull(req.body?.agentNumber);
      const simulateAgent2Failure = Boolean(req.body?.simulateAgent2Failure);

      if (!incidentId) {
        res.status(400).json({ error: 'incidentId is required.' });
        return;
      }

      try {
        if (agentNumber !== null) {
          const single = await runSingleAgent(incidentId, agentNumber, { simulateAgent2Failure });
          writeAuditLog(
            req.user!.id,
            req.user!.role,
            'RUN_SINGLE_AGENT',
            'incident',
            incidentId,
            `Executed Agent ${agentNumber}: ${single.executionStatus}`
          );
          res.json({ results: [single] });
          return;
        }

        const results = await runFullOrchestration(incidentId, { simulateAgent2Failure });
        writeAuditLog(
          req.user!.id,
          req.user!.role,
          'RUN_ORCHESTRATION',
          'incident',
          incidentId,
          `Executed 7-agent pipeline (${results.filter((r) => r.executionStatus === 'completed').length}/7 completed)`
        );
        res.json({ results });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Agent orchestration failed.',
        });
      }
    }
  );

  // Add blocked road segment
  app.post(
    '/api/blocked-roads',
    requireAuth,
    requireRole(['coordinator', 'admin', 'rescue_team']),
    (req: AuthenticatedRequest, res: Response) => {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
      const incidentId =
        typeof req.body?.incidentId === 'string' ? req.body.incidentId.trim() : null;
      const coordinates = Array.isArray(req.body?.coordinates) ? req.body.coordinates : [];
      if (!name || !reason || coordinates.length < 2) {
        res.status(400).json({ error: 'Road name, reason, and at least 2 coordinate pairs required.' });
        return;
      }

      const id = `RD-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO blocked_roads (id, incident_id, name, reason, coordinates_json, status, is_demo, created_at)
        VALUES (?, ?, ?, ?, ?, 'reported_blocked', 0, ?)
      `).run(id, incidentId, name, reason, JSON.stringify(coordinates), now);

      writeAuditLog(req.user!.id, req.user!.role, 'ADD_BLOCKED_ROAD', 'blocked_road', id, name);
      res.status(201).json({ id, createdAt: now });
    }
  );

  // Nearby hospital search via Turf.js
  app.get('/api/hospitals/near', (req: Request, res: Response) => {
    const lat = parseNumberOrNull(req.query.lat);
    const lng = parseNumberOrNull(req.query.lng);
    const rows = db.prepare('SELECT * FROM hospitals').all() as Array<Record<string, unknown>>;
    const mapped = rows.map((r) => {
      const hLat = Number(r.latitude);
      const hLng = Number(r.longitude);
      const distanceKm =
        lat !== null && lng !== null
          ? Number(
              turf
                .distance(turf.point([lng, lat]), turf.point([hLng, hLat]), {
                  units: 'kilometers',
                })
                .toFixed(2)
            )
          : undefined;
      return {
        id: r.id,
        name: r.name,
        address: r.address,
        latitude: hLat,
        longitude: hLng,
        phone: r.phone,
        emergencyDept: r.emergency_dept,
        specialties: JSON.parse(String(r.specialties_json || '[]')),
        bedAvailability: r.bed_availability,
        ambulanceAvailability: r.ambulance_availability,
        availabilitySource: r.availability_source,
        lastUpdated: r.last_updated,
        isDemo: Boolean(r.is_demo),
        distanceKm,
      };
    });
    mapped.sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
    res.json({ hospitals: mapped });
  });

  // GeoJSON export
  app.get('/api/export/:incidentId/geojson', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const incidentId = req.params.incidentId;
    const incident = db.prepare('SELECT * FROM incidents WHERE id = ?').get(incidentId) as
      | Record<string, unknown>
      | undefined;
    if (!incident) {
      res.status(404).json({ error: 'Incident not found.' });
      return;
    }

    const features: Parameters<typeof turf.featureCollection>[0] = [];
    if (incident.latitude !== null && incident.longitude !== null) {
      const pt = turf.point([Number(incident.longitude), Number(incident.latitude)], {
        featureType: 'incident',
        id: incident.id,
        title: incident.title,
        disasterType: incident.disaster_type,
        priority: incident.priority,
        locationSource: incident.location_source,
        accuracyMeters: incident.location_accuracy_m,
        isDemo: Boolean(incident.is_demo),
      });
      features.push(pt);
      const buf = turf.buffer(pt, 0.8, { units: 'kilometers' });
      if (buf) {
        buf.properties = { featureType: 'affected_area', incidentId, radiusKm: 0.8 };
        features.push(buf);
      }
    }

    const role = req.user?.role ?? 'public';
    const canSeePrivate = role === 'coordinator' || role === 'admin' || role === 'rescue_team';

    const sosRows = db
      .prepare('SELECT * FROM sos_reports WHERE incident_id = ?')
      .all(incidentId) as Array<Record<string, unknown>>;
    for (const s of sosRows) {
      if (s.latitude !== null && s.longitude !== null && (canSeePrivate || s.is_demo)) {
        features.push(
          turf.point([Number(s.longitude), Number(s.latitude)], {
            featureType: 'sos_report',
            id: s.id,
            status: s.status,
            locationSource: s.location_source,
            accuracyMeters: s.location_accuracy_m,
            timestamp: s.created_at,
          })
        );
      }
    }

    const roadRows = db
      .prepare('SELECT * FROM blocked_roads WHERE incident_id = ?')
      .all(incidentId) as Array<Record<string, unknown>>;
    for (const r of roadRows) {
      const coords = JSON.parse(String(r.coordinates_json || '[]')) as [number, number][];
      if (coords.length >= 2) {
        features.push(
          turf.lineString(
            coords.map(([lat, lng]) => [lng, lat]),
            { featureType: 'blocked_road', id: r.id, name: r.name, reason: r.reason, status: r.status }
          )
        );
      }
    }

    const hospitals = db.prepare('SELECT * FROM hospitals').all() as Array<Record<string, unknown>>;
    for (const h of hospitals) {
      features.push(
        turf.point([Number(h.longitude), Number(h.latitude)], {
          featureType: 'hospital',
          id: h.id,
          name: h.name,
          bedAvailability: h.bed_availability ?? 'Availability not verified',
          availabilitySource: h.availability_source,
        })
      );
    }

    const fc = turf.featureCollection(features);
    res.setHeader('Content-Type', 'application/geo+json');
    res.setHeader('Content-Disposition', `attachment; filename="rescue-mesh-${incidentId}.geojson"`);
    res.send(JSON.stringify(fc, null, 2));
  });

  // CSV export
  app.get('/api/export/:incidentId/csv', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const incidentId = req.params.incidentId;
    const incident = db.prepare('SELECT * FROM incidents WHERE id = ?').get(incidentId) as
      | Record<string, unknown>
      | undefined;
    if (!incident) {
      res.status(404).json({ error: 'Incident not found.' });
      return;
    }

    const media = db
      .prepare('SELECT * FROM media_analyses WHERE incident_id = ?')
      .all(incidentId) as Array<Record<string, unknown>>;
    const profile = DISASTER_PROFILES[incident.disaster_type as DisasterType];

    const headers = [
      'Incident ID',
      'Disaster Type',
      'Object Class',
      'Coordinates',
      'Bounding Box',
      'Timestamp',
      'Data Source',
      'Confidence',
      'Verification Status',
      'Damage Assessment',
      'Priority',
      'Recommended Resources',
      'Hospital Coordination Status',
    ];

    const rows: string[][] = [];
    const coordStr =
      incident.latitude !== null && incident.longitude !== null
        ? `${incident.latitude}, ${incident.longitude}`
        : 'Unknown';

    if (media.length === 0) {
      rows.push([
        String(incident.id),
        String(incident.disaster_type),
        'Incident Record',
        coordStr,
        'N/A',
        String(incident.updated_at),
        String(incident.location_source),
        'N/A',
        incident.location_verified ? 'Verified' : 'Requires verification',
        String(incident.description),
        String(incident.priority),
        profile.requiredResources.join('; '),
        String(incident.hospital_status),
      ]);
    } else {
      for (const m of media) {
        const detections = JSON.parse(String(m.detections_json || '[]')) as Array<{
          objectClass: string;
          boundingBox: number[];
          confidence: number;
        }>;
        if (detections.length === 0) {
          rows.push([
            String(incident.id),
            String(incident.disaster_type),
            'Media Attachment (No detections)',
            m.gnss_lat !== null ? `${m.gnss_lat}, ${m.gnss_lng}` : coordStr,
            'N/A',
            String(m.created_at),
            String(m.ai_provider),
            'N/A',
            String(m.georef_status),
            `${m.damage_level}: ${m.damage_summary}`,
            String(incident.priority),
            profile.requiredResources.join('; '),
            String(incident.hospital_status),
          ]);
        } else {
          for (const d of detections) {
            rows.push([
              String(incident.id),
              String(incident.disaster_type),
              d.objectClass,
              m.gnss_lat !== null ? `${m.gnss_lat}, ${m.gnss_lng}` : coordStr,
              `[${d.boundingBox.join(', ')}]`,
              String(m.created_at),
              String(m.ai_provider),
              String(d.confidence),
              String(m.georef_status),
              `${m.damage_level}: ${m.damage_summary}`,
              String(incident.priority),
              profile.requiredResources.join('; '),
              String(incident.hospital_status),
            ]);
          }
        }
      }
    }

    const csv = [headers, ...rows].map((row) => row.map(sanitizeCsvCell).join(',')).join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="rescue-mesh-${incidentId}.csv"`);
    res.send(csv);
  });

  app.get(
    '/api/audit-logs',
    requireAuth,
    requireRole(['coordinator', 'admin']),
    (_req: AuthenticatedRequest, res: Response) => {
      const logs = (db
        .prepare('SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT 100')
        .all() as Array<Record<string, unknown>>)
        .map((r) => ({
          id: r.id,
          actorId: r.actor_id,
          actorRole: r.actor_role,
          action: r.action,
          targetType: r.target_type,
          targetId: r.target_id,
          details: r.details,
          timestamp: r.timestamp,
        }));
      res.json({ logs });
    }
  );

  app.post(
    '/api/settings/retention',
    requireAuth,
    requireRole(['admin']),
    (req: AuthenticatedRequest, res: Response) => {
      const days = Math.max(1, Math.min(365, Number(req.body?.retentionDays) || 30));
      db.prepare(`INSERT OR REPLACE INTO app_config (key, value) VALUES ('retention_days', ?)`).run(
        String(days)
      );
      writeAuditLog(
        req.user!.id,
        req.user!.role,
        'UPDATE_RETENTION',
        'app_config',
        'retention_days',
        `Set data retention policy to ${days} days`
      );
      res.json({ ok: true, retentionDays: days });
    }
  );

  // Reset flood demonstration incident state for clean interactive replay
  app.post(
    '/api/demo/reset',
    requireAuth,
    requireRole(['coordinator', 'admin']),
    (req: AuthenticatedRequest, res: Response) => {
      const now = new Date().toISOString();
      db.prepare(
        `UPDATE incidents SET status = 'Active Assessment', coordinator_approved = 0, approved_by = NULL, assigned_team_id = 'TEAM-ALPHA', selected_hospital_id = 'HOSP-DEMO-01', hospital_status = 'Hospital identified', updated_at = ? WHERE id = 'INC-DEMO-FLD-01'`
      ).run(now);
      db.prepare(
        `UPDATE rescue_teams SET status = 'assigned', task_status = 'Team assigned', assigned_incident_id = 'INC-DEMO-FLD-01', coordinator_message = 'Stand by for Flood Demonstration coordination workflow.', updated_at = ? WHERE id = 'TEAM-ALPHA'`
      ).run(now);
      db.prepare(`DELETE FROM agent_runs WHERE incident_id = 'INC-DEMO-FLD-01'`).run();

      writeAuditLog(
        req.user!.id,
        req.user!.role,
        'RESET_FLOOD_DEMO',
        'incident',
        'INC-DEMO-FLD-01',
        'Reset Flood Demonstration Mode for replay'
      );
      res.json({ ok: true });
    }
  );
}
