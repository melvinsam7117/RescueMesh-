import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DisasterProfile, DisasterType } from '../src/types/rescue.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'rescue_mesh.db');
export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export const DISASTER_PROFILES: Record<DisasterType, DisasterProfile> = {
  flood: {
    type: 'flood',
    label: 'Floods',
    workflowStatus: 'operational',
    assessmentFocus: [
      'Waterlogged locations',
      'Inundated buildings',
      'Potentially isolated communities',
      'Blocked roads',
      'People requesting assistance',
    ],
    requiredResources: [
      'Inflatable rescue boats',
      'Life jackets and throw bags',
      'Portable dewatering pumps',
      'Clean drinking water & ORS kits',
    ],
    safetyDisclaimer:
      'Visual flood depth estimates from imagery do not certify electrical or structural safety.',
  },
  landslide: {
    type: 'landslide',
    label: 'Landslides',
    workflowStatus: 'operational',
    assessmentFocus: [
      'Potential landslide zones',
      'Damaged buildings',
      'Blocked roads',
      'Isolated settlements',
      'Areas requiring inspection',
    ],
    requiredResources: [
      'Earth-moving excavator support',
      'Acoustic search & rescue kits',
      'Rope & slope stabilization gear',
      'Portable emergency medical kits',
    ],
    safetyDisclaimer:
      'Slope stability requires qualified geotechnical engineering inspection; never mark debris zones safe without field verification.',
  },
  earthquake: {
    type: 'earthquake',
    label: 'Earthquakes',
    workflowStatus: 'extensible_template',
    assessmentFocus: [
      'Visibly damaged buildings',
      'Collapsed or obstructed roads',
      'Areas requiring structural assessment',
      'Emergency shelter locations',
    ],
    requiredResources: [
      'Urban search & rescue shoring kits',
      'Thermal imaging cameras',
      'Temporary shelter tents',
      'Trauma stabilization kits',
    ],
    safetyDisclaimer:
      'AI visual damage classifications are preliminary triage estimates, never official structural safety certifications.',
  },
  cyclone: {
    type: 'cyclone',
    label: 'Cyclones',
    workflowStatus: 'extensible_template',
    assessmentFocus: [
      'Damaged infrastructure',
      'Flood-affected locations',
      'Blocked roads',
      'Communities requiring assistance',
    ],
    requiredResources: [
      'Chainsaws & road clearance units',
      'Emergency diesel generators',
      'Tarpaulins & shelter repair kits',
      'Satellite/VHF communication relays',
    ],
    safetyDisclaimer:
      'Downed power lines and secondary storm surges require authorised utility clearance before route verification.',
  },
  wildfire: {
    type: 'wildfire',
    label: 'Wildfires',
    workflowStatus: 'extensible_template',
    assessmentFocus: [
      'Visible fire-affected areas',
      'Smoke-affected locations',
      'Damaged buildings',
      'Evacuation information from authorised sources',
    ],
    requiredResources: [
      'Respiratory PPE & oxygen support',
      'Fire-retardant perimeter tankers',
      'Evacuation transport shuttles',
      'Burn trauma medical supplies',
    ],
    safetyDisclaimer:
      'Follow official fire-service evacuation corridors only; satellite heat anomalies may lag active fire fronts.',
  },
  drought: {
    type: 'drought',
    label: 'Droughts',
    workflowStatus: 'extensible_template',
    assessmentFocus: [
      'Water-stressed areas',
      'Reported water shortages',
      'Affected settlements',
      'Available water distribution facilities',
    ],
    requiredResources: [
      'Potable water tankers',
      'Community storage bladders',
      'Water quality testing kits',
      'Electrolyte & nutrition packs',
    ],
    safetyDisclaimer:
      'Water allocation schedules must be coordinated with district public health and water supply authorities.',
  },
};

export function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const actualSalt = salt ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { hash: derived, salt: actualSalt };
}

export function verifyPassword(password: string, storedHash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(storedHash, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('resident', 'rescue_team', 'coordinator', 'admin')),
      password_hash TEXT NOT NULL,
      salt TEXT NOT NULL,
      team_id TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS incidents (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      disaster_type TEXT NOT NULL,
      status TEXT NOT NULL,
      priority TEXT NOT NULL,
      latitude REAL,
      longitude REAL,
      location_accuracy_m REAL,
      location_source TEXT NOT NULL,
      location_verified INTEGER NOT NULL DEFAULT 0,
      area_name TEXT NOT NULL,
      description TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0,
      assigned_team_id TEXT,
      selected_hospital_id TEXT,
      hospital_status TEXT NOT NULL DEFAULT 'Hospital identified',
      coordinator_approved INTEGER NOT NULL DEFAULT 0,
      approved_by TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sos_reports (
      id TEXT PRIMARY KEY,
      incident_id TEXT,
      disaster_type TEXT NOT NULL,
      latitude REAL,
      longitude REAL,
      location_accuracy_m REAL,
      location_source TEXT NOT NULL,
      message TEXT NOT NULL,
      image_path TEXT,
      status TEXT NOT NULL,
      safety_checkin INTEGER NOT NULL DEFAULT 0,
      language TEXT NOT NULL DEFAULT 'en',
      consent_given INTEGER NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS media_analyses (
      id TEXT PRIMARY KEY,
      incident_id TEXT NOT NULL,
      filename TEXT NOT NULL,
      file_path TEXT NOT NULL,
      media_type TEXT NOT NULL,
      exif_json TEXT NOT NULL,
      gnss_lat REAL,
      gnss_lng REAL,
      camera_orientation TEXT,
      georef_status TEXT NOT NULL,
      detections_json TEXT NOT NULL,
      damage_level TEXT NOT NULL,
      damage_summary TEXT NOT NULL,
      ai_provider TEXT NOT NULL,
      ai_error TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS agent_runs (
      id TEXT PRIMARY KEY,
      incident_id TEXT NOT NULL,
      agent_number INTEGER NOT NULL,
      agent_name TEXT NOT NULL,
      execution_status TEXT NOT NULL,
      input_summary TEXT NOT NULL,
      output_json TEXT NOT NULL,
      evidence_json TEXT NOT NULL,
      confidence REAL,
      uncertainty_note TEXT NOT NULL,
      error_message TEXT,
      timestamp TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rescue_teams (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      callsign TEXT NOT NULL,
      specialty TEXT NOT NULL,
      status TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      equipment_json TEXT NOT NULL,
      assigned_incident_id TEXT,
      task_status TEXT NOT NULL,
      coordinator_message TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS hospitals (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      address TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      phone TEXT,
      emergency_dept TEXT,
      specialties_json TEXT NOT NULL,
      bed_availability TEXT,
      ambulance_availability TEXT,
      availability_source TEXT NOT NULL,
      last_updated TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS shelters (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      address TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      capacity_note TEXT NOT NULL,
      status TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS blocked_roads (
      id TEXT PRIMARY KEY,
      incident_id TEXT,
      name TEXT NOT NULL,
      reason TEXT NOT NULL,
      coordinates_json TEXT NOT NULL,
      status TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS resources (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      unit TEXT NOT NULL,
      allocated INTEGER NOT NULL DEFAULT 0,
      location_name TEXT NOT NULL,
      status TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      details TEXT NOT NULL,
      timestamp TEXT NOT NULL
    );
  `);

  seedInitialData();
}

export function writeAuditLog(
  actorId: string,
  actorRole: string,
  action: string,
  targetType: string,
  targetId: string,
  details: string
): void {
  const stmt = db.prepare(`
    INSERT INTO audit_logs (id, actor_id, actor_role, action, target_type, target_id, details, timestamp)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  stmt.run(
    `AUD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    actorId,
    actorRole,
    action,
    targetType,
    targetId,
    details,
    new Date().toISOString()
  );
}

function seedInitialData(): void {
  const existingIncidents = db.prepare('SELECT COUNT(*) as count FROM incidents').get() as { count: number };
  if (existingIncidents.count > 0) return;

  const now = new Date().toISOString();
  const oneHourAgo = new Date(Date.now() - 3600 * 1000).toISOString();
  const twoHoursAgo = new Date(Date.now() - 2 * 3600 * 1000).toISOString();

  // Seed default non-admin preview accounts with scrypt hashes (clearly documented demo roles)
  const demoPassword = hashPassword('RescueMeshDemo2026!');
  const insertUser = db.prepare(`
    INSERT OR IGNORE INTO users (id, email, name, role, password_hash, salt, team_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertUser.run('USR-COORD-01', 'coordinator@rescuemesh.demo', 'Meera Nair (Demo Coordinator)', 'coordinator', demoPassword.hash, demoPassword.salt, null, now);
  insertUser.run('USR-TEAM-01', 'team.alpha@rescuemesh.demo', 'Arjun Menon (Swift Water Alpha)', 'rescue_team', demoPassword.hash, demoPassword.salt, 'TEAM-ALPHA', now);
  insertUser.run('USR-RES-01', 'resident@rescuemesh.demo', 'Kavya Pillai (Demo Resident)', 'resident', demoPassword.hash, demoPassword.salt, null, now);

  // Retention config
  db.prepare(`INSERT OR IGNORE INTO app_config (key, value) VALUES (?, ?)`).run('retention_days', '30');

  // Seed DEMO incidents (Flood & Landslide)
  const insertIncident = db.prepare(`
    INSERT INTO incidents (
      id, title, disaster_type, status, priority, latitude, longitude,
      location_accuracy_m, location_source, location_verified, area_name,
      description, is_demo, assigned_team_id, selected_hospital_id,
      hospital_status, coordinator_approved, approved_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertIncident.run(
    'INC-DEMO-FLD-01',
    'DEMO: Periyar Basin Urban Flood & Road Submergence',
    'flood',
    'Active Assessment',
    'Critical',
    10.1076,
    76.3516,
    18,
    'DEMO DATA — Simulated Drone GNSS + Community Coordinates',
    1,
    'Aluva East & Riverfront Ward (DEMO)',
    'Simulated monsoon overflow causing street inundation, ground-floor flooding in residential clusters, and blocked arterial crossings.',
    1,
    'TEAM-ALPHA',
    'HOSP-DEMO-01',
    'Hospital identified',
    0,
    null,
    oneHourAgo,
    now
  );

  insertIncident.run(
    'INC-DEMO-LND-01',
    'DEMO: Hillside Debris Slide Blocking Ghat Road',
    'landslide',
    'Pending Inspection',
    'High',
    10.0889,
    77.0595,
    42,
    'DEMO DATA — Simulated Field Report Coordinates',
    1,
    'Munnar-Adimali Highway Sector 4 (DEMO)',
    'Simulated slope failure depositing rock and mud debris across two highway lanes near hillside settlements. Geotechnical check needed.',
    1,
    'TEAM-BRAVO',
    null,
    'Status requires verification',
    0,
    null,
    twoHoursAgo,
    oneHourAgo
  );

  // Seed DEMO SOS reports
  const insertSos = db.prepare(`
    INSERT INTO sos_reports (
      id, incident_id, disaster_type, latitude, longitude, location_accuracy_m,
      location_source, message, image_path, status, safety_checkin, language,
      consent_given, is_demo, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertSos.run(
    'SOS-DEMO-101',
    'INC-DEMO-FLD-01',
    'flood',
    10.1088,
    76.3531,
    15,
    'DEMO DATA — Simulated Smartphone GNSS',
    'Water rising to first floor near Market Junction. 4 adults requesting evacuation guidance.',
    '/src/assets/images/demo_flood_street_1796101752355.jpg',
    'verified',
    0,
    'en',
    1,
    1,
    oneHourAgo
  );

  insertSos.run(
    'SOS-DEMO-102',
    'INC-DEMO-FLD-01',
    'flood',
    10.1090,
    76.3533,
    380,
    'DEMO DATA — Coarse Network Location',
    'Road underwater near Ferry Crossing; elderly resident needs medical checkup.',
    null,
    'requires_verification',
    0,
    'ml',
    1,
    1,
    now
  );

  insertSos.run(
    'SOS-DEMO-103',
    'INC-DEMO-LND-01',
    'landslide',
    10.0895,
    77.0612,
    null,
    'Manual Map Selection (Unknown Accuracy)',
    'Mudslide blocked main culvert road; two hillside houses cut off from town access.',
    '/src/assets/images/demo_landslide_road_1796101751509.jpg',
    'requires_verification',
    0,
    'en',
    1,
    1,
    twoHoursAgo
  );

  // Seed DEMO media analyses
  const insertMedia = db.prepare(`
    INSERT INTO media_analyses (
      id, incident_id, filename, file_path, media_type, exif_json, gnss_lat, gnss_lng,
      camera_orientation, georef_status, detections_json, damage_level, damage_summary,
      ai_provider, ai_error, is_demo, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertMedia.run(
    'MED-DEMO-01',
    'INC-DEMO-FLD-01',
    'demo_flood_aerial_1796101752155.jpg',
    '/src/assets/images/demo_flood_aerial_1796101752155.jpg',
    'image',
    JSON.stringify({ platform: 'Demo UAV Sensor', altitudeM: 65, capturedAt: oneHourAgo }),
    10.1076,
    76.3516,
    'Nadir -75 deg pitch, Heading 112 deg ESE',
    'approximate',
    JSON.stringify([
      { objectClass: 'vehicle', boundingBox: [678, 464, 754, 524], confidence: 0.91, note: 'Partially submerged car on flooded road' },
      { objectClass: 'vehicle', boundingBox: [686, 514, 760, 578], confidence: 0.89, note: 'Stranded dark sedan at intersection' },
      { objectClass: 'building', boundingBox: [422, 354, 624, 560], confidence: 0.94, note: 'Ground-floor inundation around masonry residences' },
      { objectClass: 'floodwater', boundingBox: [480, 0, 990, 1000], confidence: 0.97, note: 'Standing muddy floodwater across arterial streets' },
      { objectClass: 'person', boundingBox: [538, 675, 582, 718], confidence: 0.76, note: 'Individuals observed near small boat; requires human verification' },
    ]),
    'severe',
    'DEMO DATA baseline observation: Wide-area street inundation cutting off ground vehicle access; multiple ground-floor structures surrounded by floodwater. Visual AI estimate only — not a structural safety certification.',
    'DEMO DATA Baseline (Run AI Agents for Live Gemini Analysis)',
    null,
    1,
    oneHourAgo
  );

  insertMedia.run(
    'MED-DEMO-02',
    'INC-DEMO-LND-01',
    'demo_landslide_road_1796101751509.jpg',
    '/src/assets/images/demo_landslide_road_1796101751509.jpg',
    'image',
    JSON.stringify({ platform: 'Demo UAV Sensor', altitudeM: 80, capturedAt: twoHoursAgo }),
    10.0889,
    77.0595,
    'Oblique -45 deg pitch, Heading 045 deg NE',
    'approximate',
    JSON.stringify([
      { objectClass: 'debris_obstruction', boundingBox: [220, 260, 880, 740], confidence: 0.95, note: 'Earth and boulder slide across highway' },
      { objectClass: 'damaged_structure', boundingBox: [530, 265, 650, 420], confidence: 0.86, note: 'Fractured concrete retaining wall' },
      { objectClass: 'vehicle', boundingBox: [825, 815, 925, 920], confidence: 0.92, note: 'Emergency response vehicle staged outside debris zone' },
    ]),
    'severe',
    'DEMO DATA baseline observation: Full carriageway obstruction with fractured retaining wall and unstable upper slope adjacent to hillside homes. Visual AI estimate only — requires geotechnical assessment.',
    'DEMO DATA Baseline',
    null,
    1,
    twoHoursAgo
  );

  // Seed Rescue Teams (DEMO DATA)
  const insertTeam = db.prepare(`
    INSERT INTO rescue_teams (
      id, name, callsign, specialty, status, latitude, longitude,
      equipment_json, assigned_incident_id, task_status, coordinator_message, is_demo, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertTeam.run(
    'TEAM-ALPHA',
    'Swift Water Unit Alpha (DEMO)',
    'SW-ALPHA-01',
    'Floodwater Boat Evacuation & Trauma First Aid',
    'assigned',
    10.1142,
    76.3420,
    JSON.stringify(['2x Motorized Inflatable Boats', '12x Life Jackets', '1x Portable Trauma Kit', 'VHF Radio Set']),
    'INC-DEMO-FLD-01',
    'Team assigned',
    'Proceed to staging point north of Periyar Bridge. Await coordinator hospital selection before patient transport.',
    1,
    now
  );

  insertTeam.run(
    'TEAM-BRAVO',
    'Hillside Search & Clearance Unit Bravo (DEMO)',
    'HS-BRAVO-02',
    'Landslide Debris Assessment & Rope Rescue',
    'available',
    10.0792,
    77.0498,
    JSON.stringify(['Rope Rescue Rig', 'Hydraulic Cutter', 'Acoustic Listening Kit', 'Medical Stretcher']),
    'INC-DEMO-LND-01',
    'Coordinator reviews',
    'Stand by at Adimali checkpoint pending geotechnical clearance.',
    1,
    oneHourAgo
  );

  insertTeam.run(
    'TEAM-CHARLIE',
    'Medical Transport Unit Charlie (DEMO)',
    'MT-CHARLIE-03',
    'Ambulance Relay & Triage Support',
    'available',
    10.0985,
    76.3690,
    JSON.stringify(['4WD Field Ambulance', 'Oxygen Cylinders', 'AED & Splint Set']),
    null,
    'Incident received',
    null,
    1,
    now
  );

  // Seed Hospitals (DEMO DATA — strictly honoring no-invented-live-availability rule)
  const insertHospital = db.prepare(`
    INSERT INTO hospitals (
      id, name, address, latitude, longitude, phone, emergency_dept,
      specialties_json, bed_availability, ambulance_availability,
      availability_source, last_updated, is_demo
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertHospital.run(
    'HOSP-DEMO-01',
    'District General Hospital Aluva (DEMO DATA)',
    'Hospital Junction, Aluva, Ernakulam Sector (DEMO)',
    10.1041,
    76.3578,
    'DEMO-EXT-101 (Not a live emergency line)',
    '24x7 Casualty & Trauma Triage Unit (Demo record)',
    JSON.stringify(['Emergency Medicine', 'General Surgery', 'Orthopaedics', 'Waterborne Illness Care']),
    '14 emergency beds (DEMO ADAPTER — sample feed)',
    '2 BLS ambulances stationed (DEMO ADAPTER — sample feed)',
    'DEMO DATA Hospital Registry Adapter',
    now,
    1
  );

  insertHospital.run(
    'HOSP-DEMO-02',
    'Periyar Valley Medical Centre (DEMO DATA)',
    'NH-544 Bypass Road, Kalamassery Sector (DEMO)',
    10.0642,
    76.3315,
    'DEMO-EXT-204 (Not a live emergency line)',
    'Emergency & Critical Care Wing (Demo record)',
    JSON.stringify(['ICU', 'Trauma Surgery', 'Dialysis', 'Paediatric Emergency']),
    null,
    null,
    'Unconnected HMI — Live availability feed offline',
    twoHoursAgo,
    1
  );

  insertHospital.run(
    'HOSP-DEMO-03',
    'High Range Community Hospital Munnar (DEMO DATA)',
    'Tea Valley Road, Munnar Sector (DEMO)',
    10.0835,
    77.0641,
    'DEMO-EXT-309 (Not a live emergency line)',
    'Primary Trauma Stabilization Desk (Demo record)',
    JSON.stringify(['First Aid & Stabilization', 'Fracture Care', 'Ambulance Referral']),
    null,
    null,
    'Manual verification required — No live telemetry connected',
    twoHoursAgo,
    1
  );

  // Seed Shelters (DEMO DATA)
  const insertShelter = db.prepare(`
    INSERT INTO shelters (id, name, address, latitude, longitude, capacity_note, status, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertShelter.run(
    'SHL-DEMO-01',
    'Aluva Municipal Relief Camp (DEMO)',
    'Higher Secondary School Ground, High Road (DEMO)',
    10.1128,
    76.3562,
    'Estimated 180 person capacity (DEMO)',
    'open',
    1
  );
  insertShelter.run(
    'SHL-DEMO-02',
    'Munnar Town Hall Relief Shelter (DEMO)',
    'Old Bazaar Ridge, Munnar (DEMO)',
    10.0862,
    77.0615,
    'Estimated 95 person capacity (DEMO)',
    'open',
    1
  );

  // Seed Blocked Roads (DEMO DATA)
  const insertRoad = db.prepare(`
    INSERT INTO blocked_roads (id, incident_id, name, reason, coordinates_json, status, is_demo, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertRoad.run(
    'RD-DEMO-01',
    'INC-DEMO-FLD-01',
    'Bank Junction – Market Ferry Road (DEMO)',
    'Waist-deep floodwater reported across 400m stretch; impassable for wheeled ambulances.',
    JSON.stringify([
      [10.1065, 76.3502],
      [10.1082, 76.3524],
      [10.1096, 76.3545],
    ]),
    'reported_blocked',
    1,
    oneHourAgo
  );
  insertRoad.run(
    'RD-DEMO-02',
    'INC-DEMO-LND-01',
    'NH-85 Ghat Curve KM 14 (DEMO)',
    'Boulder and mud debris obstruction; single-lane emergency access blocked.',
    JSON.stringify([
      [10.0875, 77.0578],
      [10.0891, 77.0598],
      [10.0906, 77.0619],
    ]),
    'reported_blocked',
    1,
    twoHoursAgo
  );

  // Seed Resources (DEMO DATA)
  const insertRes = db.prepare(`
    INSERT INTO resources (id, name, category, quantity, unit, allocated, location_name, status, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertRes.run('RES-01', 'Motorized Inflatable Rescue Boats (DEMO)', 'Water Rescue', 8, 'units', 3, 'Aluva Staging Depot', 'deployed', 1);
  insertRes.run('RES-02', 'Portable Dewatering Pumps (DEMO)', 'Flood Mitigation', 12, 'units', 4, 'Central Logistics Hub', 'available', 1);
  insertRes.run('RES-03', 'Emergency Trauma & Triage Kits (DEMO)', 'Medical', 35, 'kits', 10, 'District Medical Store', 'available', 1);
  insertRes.run('RES-04', 'Potable Water Distribution Bladders (DEMO)', 'WASH / Relief', 6, 'tanks (2000L)', 2, 'Regional Relief Depot', 'available', 1);
  insertRes.run('RES-05', 'Satellite & VHF Field Relays (DEMO)', 'Communications', 10, 'sets', 4, 'Command Centre Reserve', 'available', 1);

  writeAuditLog('SYSTEM', 'system', 'SEED_DEMO_DATA', 'database', 'ALL', 'Initialized Rescue Mesh SQLite database with clearly labelled DEMO DATA.');
}
