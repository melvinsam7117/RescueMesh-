import { jsPDF } from 'jspdf';
import type {
  AgentExecutionResult,
  AuthUser,
  BlockedRoad,
  DisasterProfile,
  Hospital,
  Incident,
  MediaAnalysis,
  RescueTeam,
  ResourceItem,
  Shelter,
  SosReport,
} from '../types/rescue.ts';

export interface BootstrapPayload {
  disasterProfiles: DisasterProfile[];
  incidents: Incident[];
  sosReports: SosReport[];
  mediaAnalyses: MediaAnalysis[];
  agentRuns: AgentExecutionResult[];
  rescueTeams: RescueTeam[];
  hospitals: Hospital[];
  shelters: Shelter[];
  blockedRoads: BlockedRoad[];
  resources: ResourceItem[];
  retentionDays: number;
}

export async function apiRequest<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers = new Headers(options.headers);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!(options.body instanceof FormData) && options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...options, headers });
  const text = await res.text();
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text || `Request failed with status ${res.status}` };
  }

  if (!res.ok) {
    const errObj = data as { error?: string };
    throw new Error(errObj.error || `HTTP ${res.status}`);
  }
  return data as T;
}

export async function downloadWithAuth(
  url: string,
  filename: string,
  token?: string | null
): Promise<void> {
  const headers = new Headers();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(url, { headers });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(errText || `Download failed (${res.status})`);
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objectUrl);
}

export function exportIncidentPdf(
  incident: Incident,
  mediaList: MediaAnalysis[],
  agentRuns: AgentExecutionResult[],
  selectedHospital: Hospital | undefined,
  profile: DisasterProfile | undefined
): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  let y = 44;
  const line = (text: string, size = 10, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    const wrapped = doc.splitTextToSize(text, 515) as string[];
    for (const part of wrapped) {
      if (y > 780) {
        doc.addPage();
        y = 44;
      }
      doc.text(part, 40, y);
      y += size + 5;
    }
  };

  line('RESCUE MESH — INCIDENT ASSESSMENT REPORT', 15, true);
  line(
    incident.isDemo
      ? 'NOTICE: THIS REPORT CONTAINS CLEARLY LABELLED DEMO DATA FOR SIMULATION PURPOSES.'
      : 'Operational Assessment Summary',
    9,
    true
  );
  y += 6;
  line(`Incident ID: ${incident.id}`, 11, true);
  line(`Title: ${incident.title}`);
  line(`Disaster Type: ${incident.disasterType.toUpperCase()} · Priority: ${incident.priority}`);
  line(`Area: ${incident.areaName}`);
  line(
    `Coordinates: ${
      incident.latitude !== null && incident.longitude !== null
        ? `${incident.latitude.toFixed(5)}, ${incident.longitude.toFixed(5)}`
        : 'Unknown'
    } (Accuracy: ${incident.locationAccuracyM !== null ? `±${incident.locationAccuracyM}m` : 'Unknown'})`
  );
  line(`Location Source: ${incident.locationSource}`);
  line(`Verification Status: ${incident.locationVerified ? 'Verified' : 'Requires verification'}`);
  line(`Coordinator Approval: ${incident.coordinatorApproved ? `Approved by ${incident.approvedBy}` : 'Pending Coordinator Review'}`);
  line(`Hospital Coordination Status: ${incident.hospitalStatus}`);
  if (selectedHospital) {
    line(
      `Selected Hospital: ${selectedHospital.name} | Beds: ${
        selectedHospital.bedAvailability ?? 'Availability not verified'
      } | Source: ${selectedHospital.availabilitySource}`
    );
  }
  if (profile) {
    line(`Recommended Resources: ${profile.requiredResources.join(', ')}`);
  }
  y += 8;
  line('Media Detections & Damage Assessment', 12, true);
  if (mediaList.length === 0) {
    line('No imagery attached to this incident.');
  } else {
    for (const m of mediaList) {
      line(
        `File: ${m.filename} | Georef: ${m.georefStatus} | Damage: ${m.damageLevel} | Provider: ${m.aiProvider}`
      );
      line(`Summary: ${m.damageSummary}`);
      for (const d of m.detections) {
        line(
          `  - Object: ${d.objectClass} | Box: [${d.boundingBox.join(', ')}] | Confidence: ${(
            d.confidence * 100
          ).toFixed(0)}% | Note: ${d.note}`,
          9
        );
      }
    }
  }

  y += 8;
  line('Latest 7-Agent Execution Log', 12, true);
  for (const run of agentRuns.slice(0, 7)) {
    line(
      `Agent ${run.agentNumber}: ${run.agentName} — ${run.executionStatus.toUpperCase()} (${run.timestamp})`,
      10,
      true
    );
    line(`Input: ${run.inputSummary}`, 9);
    if (run.uncertaintyNote) line(`Uncertainty: ${run.uncertaintyNote}`, 9);
    if (run.errorMessage) line(`Error: ${run.errorMessage}`, 9);
  }

  doc.save(`rescue-mesh-${incident.id}.pdf`);
}

export interface AuthState {
  user: AuthUser | null;
  token: string | null;
  adminClaimed: boolean;
  envPasscodeActive: boolean;
}
