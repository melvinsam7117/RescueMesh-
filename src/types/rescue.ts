export type DisasterType =
  | 'flood'
  | 'landslide'
  | 'earthquake'
  | 'cyclone'
  | 'wildfire'
  | 'drought';

export type UserRole = 'resident' | 'rescue_team' | 'coordinator' | 'admin';

export type PriorityLevel =
  | 'Critical'
  | 'High'
  | 'Medium'
  | 'Low'
  | 'Requires verification';

export type HospitalWorkflowStatus =
  | 'Hospital identified'
  | 'Information checked'
  | 'Hospital selected'
  | 'Shared with rescue team'
  | 'Transfer coordination started'
  | 'Transfer completed'
  | 'Status requires verification';

export type RescueWorkflowStatus =
  | 'Incident received'
  | 'Coordinator reviews'
  | 'Team assigned'
  | 'Team acknowledges'
  | 'Response started'
  | 'Status updated'
  | 'Incident resolved'
  | 'Escalated';

export type GeorefStatus = 'verified_georef' | 'approximate' | 'unreferenced';

export interface DisasterProfile {
  type: DisasterType;
  label: string;
  workflowStatus: 'operational' | 'extensible_template';
  assessmentFocus: string[];
  requiredResources: string[];
  safetyDisclaimer: string;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  teamId?: string | null;
}

export interface Incident {
  id: string;
  title: string;
  disasterType: DisasterType;
  status: string;
  priority: PriorityLevel;
  latitude: number | null;
  longitude: number | null;
  locationAccuracyM: number | null;
  locationSource: string;
  locationVerified: boolean;
  areaName: string;
  description: string;
  isDemo: boolean;
  assignedTeamId: string | null;
  selectedHospitalId: string | null;
  hospitalStatus: HospitalWorkflowStatus;
  coordinatorApproved: boolean;
  approvedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SosReport {
  id: string;
  incidentId: string | null;
  disasterType: DisasterType;
  latitude: number | null;
  longitude: number | null;
  locationAccuracyM: number | null;
  locationSource: string;
  message: string;
  imagePath: string | null;
  status: 'pending' | 'submitted' | 'verified' | 'duplicate' | 'requires_verification';
  safetyCheckin: boolean;
  language: string;
  consentGiven: boolean;
  isDemo: boolean;
  createdAt: string;
  redacted?: boolean;
}

export interface DetectedObject {
  objectClass: string;
  boundingBox: [number, number, number, number]; // [ymin, xmin, ymax, xmax] normalized 0-1000
  confidence: number;
  note: string;
}

export interface MediaAnalysis {
  id: string;
  incidentId: string;
  filename: string;
  filePath: string;
  mediaType: 'image' | 'video_frame';
  exifMetadata: Record<string, string | number | null>;
  gnssLat: number | null;
  gnssLng: number | null;
  cameraOrientation: string | null;
  georefStatus: GeorefStatus;
  detections: DetectedObject[];
  damageLevel: 'low' | 'moderate' | 'severe' | 'requires_manual_assessment';
  damageSummary: string;
  aiProvider: string;
  aiError: string | null;
  isDemo: boolean;
  createdAt: string;
}

export interface AgentExecutionResult {
  id: string;
  incidentId: string;
  agentNumber: number;
  agentName: string;
  executionStatus: 'completed' | 'failed' | 'skipped' | 'pending';
  inputSummary: string;
  output: Record<string, unknown>;
  evidence: string[];
  confidence: number | null;
  uncertaintyNote: string;
  errorMessage: string | null;
  timestamp: string;
}

export interface RescueTeam {
  id: string;
  name: string;
  callsign: string;
  specialty: string;
  status: 'available' | 'assigned' | 'en_route' | 'on_scene' | 'completed';
  latitude: number;
  longitude: number;
  equipment: string[];
  assignedIncidentId: string | null;
  taskStatus: RescueWorkflowStatus;
  coordinatorMessage: string | null;
  isDemo: boolean;
  updatedAt: string;
}

export interface Hospital {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  phone: string | null;
  emergencyDept: string | null;
  specialties: string[];
  bedAvailability: string | null;
  ambulanceAvailability: string | null;
  availabilitySource: string;
  lastUpdated: string;
  isDemo: boolean;
  distanceKm?: number;
}

export interface Shelter {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  capacityNote: string;
  status: 'open' | 'near_capacity' | 'requires_verification';
  isDemo: boolean;
}

export interface BlockedRoad {
  id: string;
  incidentId: string | null;
  name: string;
  reason: string;
  coordinates: [number, number][]; // [lat, lng]
  status: 'reported_blocked' | 'partially_obstructed' | 'requires_verification';
  isDemo: boolean;
  createdAt: string;
}

export interface ResourceItem {
  id: string;
  name: string;
  category: string;
  quantity: number;
  unit: string;
  allocated: number;
  locationName: string;
  status: 'available' | 'deployed' | 'low_stock';
  isDemo: boolean;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  timestamp: string;
}

export type NavSection =
  | 'overview'
  | 'monitoring'
  | 'map'
  | 'agents'
  | 'incidents'
  | 'reports'
  | 'teams'
  | 'hospitals'
  | 'resources'
  | 'analytics'
  | 'settings';
