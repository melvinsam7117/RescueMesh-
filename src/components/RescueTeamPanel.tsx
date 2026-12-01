import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  MessageSquare,
  Navigation,
  Shield,
} from 'lucide-react';
import type {
  BlockedRoad,
  Hospital,
  Incident,
  RescueTeam,
  RescueWorkflowStatus,
  SosReport,
} from '../types/rescue.ts';
import { apiRequest } from '../utils/api.ts';

const WORKFLOW_ACTIONS: Array<{ status: RescueWorkflowStatus; friendlyLabel: string }> = [
  { status: 'Team acknowledges', friendlyLabel: 'Confirm Received' },
  { status: 'Response started', friendlyLabel: 'On the Way' },
  { status: 'Status updated', friendlyLabel: 'Arrived / Update' },
  { status: 'Incident resolved', friendlyLabel: 'Completed' },
  { status: 'Escalated', friendlyLabel: 'Need Backup' },
];

interface RescueTeamPanelProps {
  teams: RescueTeam[];
  incidents: Incident[];
  hospitals: Hospital[];
  sosReports: SosReport[];
  blockedRoads: BlockedRoad[];
  canOperateTeam: boolean;
  userTeamId?: string | null;
  token: string | null;
  onRefresh: () => Promise<void>;
}

export function RescueTeamPanel({
  teams,
  incidents,
  hospitals,
  sosReports,
  blockedRoads,
  canOperateTeam,
  userTeamId,
  token,
  onRefresh,
}: RescueTeamPanelProps) {
  const [selectedTeamId, setSelectedTeamId] = useState<string>(
    userTeamId || teams[0]?.id || 'TEAM-ALPHA'
  );
  const [updating, setUpdating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const activeTeam = teams.find((t) => t.id === selectedTeamId) ?? teams[0];
  const assignedIncident = activeTeam?.assignedIncidentId
    ? incidents.find((i) => i.id === activeTeam.assignedIncidentId)
    : undefined;
  const selectedHospital = assignedIncident?.selectedHospitalId
    ? hospitals.find((h) => h.id === assignedIncident.selectedHospitalId)
    : undefined;
  const verifiedReports = assignedIncident
    ? sosReports.filter(
        (s) => s.incidentId === assignedIncident.id && s.status === 'verified'
      )
    : [];
  const incidentBlockedRoads = assignedIncident
    ? blockedRoads.filter((b) => b.incidentId === assignedIncident.id)
    : [];

  const handleTaskUpdate = async (taskStatus: RescueWorkflowStatus) => {
    if (!activeTeam) return;
    setUpdating(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await apiRequest(
        `/api/teams/${activeTeam.id}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ taskStatus }),
        },
        token
      );
      setSuccessMsg(`Team status updated to '${taskStatus}'.`);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update team status.');
    } finally {
      setUpdating(false);
    }
  };

  if (!activeTeam) {
    return (
      <div className="border-t border-zinc-200 dark:border-zinc-800 py-8 text-sm text-zinc-600 dark:text-zinc-400">
        No rescue teams available.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 dark:border-zinc-800 pb-5">
        <div>
          <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            Rescue Team Action Board
          </h2>
          <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
            See where help is needed, which roads to avoid, what gear to bring, and which hospital
            is ready.
          </p>
        </div>

        <select
          aria-label="Pick rescue team"
          value={activeTeam.id}
          onChange={(e) => setSelectedTeamId(e.target.value)}
          className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#14161A] px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 focus:border-zinc-500 focus:outline-none"
        >
          {teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name} ({t.callsign})
            </option>
          ))}
        </select>
      </div>

      {!canOperateTeam && (
        <div className="rounded-md border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200">
          Sign in as a Rescue Team member or Coordinator (in Account &amp; Access) to update team
          progress buttons.
        </div>
      )}

      {errorMsg && (
        <div className="rounded-md border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-4 py-2.5 text-xs text-red-800 dark:text-red-200">
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div className="rounded-md border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
          {successMsg}
        </div>
      )}

      {/* 3-Column Dispatch Sheet with Hairline Dividers */}
      <div className="grid grid-cols-1 divide-y lg:grid-cols-3 lg:divide-y-0 lg:divide-x divide-zinc-200 dark:divide-zinc-800 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161A]">
        {/* Column 1: Team Details & Status Controls */}
        <div className="flex flex-col gap-5 p-5">
          <div>
            <div className="text-xs font-medium text-blue-700 dark:text-blue-400">
              {activeTeam.callsign} · {activeTeam.taskStatus}
              {activeTeam.isDemo ? ' · Sample Data' : ''}
            </div>
            <h3 className="mt-1 text-base font-semibold text-zinc-900 dark:text-zinc-100">
              {activeTeam.name}
            </h3>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              {activeTeam.specialty}
            </p>
          </div>

          <div className="border-t border-zinc-200 dark:border-zinc-800 pt-4 text-xs">
            <div className="font-semibold text-zinc-800 dark:text-zinc-200">
              Gear &amp; Equipment Ready
            </div>
            <ul className="mt-2 list-disc pl-4 space-y-1 text-zinc-600 dark:text-zinc-400">
              {activeTeam.equipment.map((eq, i) => (
                <li key={i}>{eq}</li>
              ))}
            </ul>
          </div>

          <div className="border-t border-zinc-200 dark:border-zinc-800 pt-4 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-zinc-800 dark:text-zinc-200">
              <MessageSquare className="h-3.5 w-3.5 text-zinc-500" />
              Notes from Coordinator
            </div>
            <p className="mt-1.5 leading-relaxed text-zinc-600 dark:text-zinc-300">
              {activeTeam.coordinatorMessage || 'No special instructions yet.'}
            </p>
          </div>

          <div className="border-t border-zinc-200 dark:border-zinc-800 pt-4">
            <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-2.5">
              Update Your Team Progress
            </div>
            <div className="flex flex-wrap gap-1.5">
              {WORKFLOW_ACTIONS.map((action) => (
                <button
                  key={action.status}
                  type="button"
                  disabled={!canOperateTeam || updating}
                  onClick={() => void handleTaskUpdate(action.status)}
                  className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                    activeTeam.taskStatus === action.status
                      ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                      : 'border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                  }`}
                >
                  {action.friendlyLabel}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Column 2: Assigned Emergency & Road Advisories */}
        <div className="flex flex-col gap-5 p-5">
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Where You Are Needed
          </h3>
          {assignedIncident ? (
            <>
              <div className="text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-zinc-500 dark:text-zinc-400">
                    {assignedIncident.id}
                  </span>
                  <span
                    className={
                      assignedIncident.priority === 'Critical'
                        ? 'text-red-700 dark:text-red-400 font-semibold'
                        : 'text-orange-700 dark:text-orange-400 font-semibold'
                    }
                  >
                    {assignedIncident.priority} Priority
                  </span>
                </div>
                <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {assignedIncident.title}
                </div>
                <div className="text-zinc-600 dark:text-zinc-400">
                  {assignedIncident.areaName}
                </div>
                <div className="pt-1 flex items-center gap-1.5">
                  {assignedIncident.coordinatorApproved ? (
                    <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Approved by {assignedIncident.approvedBy}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                      <Shield className="h-3.5 w-3.5" />
                      Waiting for Coordinator Approval
                    </span>
                  )}
                </div>
              </div>

              <div className="border-t border-zinc-200 dark:border-zinc-800 pt-4 text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-zinc-800 dark:text-zinc-200">
                  <Navigation className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                  Roads Reported Blocked
                </div>
                {incidentBlockedRoads.length > 0 ? (
                  <ul className="mt-2 space-y-1 text-red-700 dark:text-red-300">
                    {incidentBlockedRoads.map((rd) => (
                      <li key={rd.id}>
                        Avoid {rd.name}: {rd.reason}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1.5 text-zinc-500 dark:text-zinc-400">
                    No road blocks reported here yet.
                  </p>
                )}
                <p className="mt-2 text-[11px] text-amber-800 dark:text-amber-400/90">
                  Always verify road safety in person before driving through flooded or landslide
                  areas.
                </p>
              </div>

              <div className="border-t border-zinc-200 dark:border-zinc-800 pt-4 text-xs">
                <div className="font-semibold text-zinc-800 dark:text-zinc-200">
                  Confirmed SOS Calls Nearby ({verifiedReports.length})
                </div>
                {verifiedReports.length === 0 ? (
                  <p className="mt-1.5 text-zinc-500">No confirmed calls linked yet.</p>
                ) : (
                  <ul className="mt-2 divide-y divide-zinc-200 dark:divide-zinc-800 text-zinc-700 dark:text-zinc-300">
                    {verifiedReports.map((s) => (
                      <li key={s.id} className="py-2 first:pt-0">
                        <span className="font-mono font-medium text-emerald-700 dark:text-emerald-400">
                          {s.id}
                        </span>
                        : {s.message}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          ) : (
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              This team is currently on standby and ready for assignment.
            </p>
          )}
        </div>

        {/* Column 3: Receiving Hospital */}
        <div className="flex flex-col gap-5 p-5">
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Hospital Ready for Patients
          </h3>

          {selectedHospital ? (
            <div className="text-xs space-y-2">
              <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                Status: {assignedIncident?.hospitalStatus}
              </div>
              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {selectedHospital.name}
              </div>
              <div className="text-zinc-600 dark:text-zinc-400">{selectedHospital.address}</div>
              <dl className="pt-2 divide-y divide-zinc-200 dark:divide-zinc-800 border-t border-zinc-200 dark:border-zinc-800">
                <div className="flex justify-between py-1.5">
                  <dt className="text-zinc-500">Phone</dt>
                  <dd className="text-zinc-800 dark:text-zinc-200">
                    {selectedHospital.phone ?? 'Not verified'}
                  </dd>
                </div>
                <div className="flex justify-between py-1.5">
                  <dt className="text-zinc-500">Open Beds</dt>
                  <dd className="text-zinc-800 dark:text-zinc-200">
                    {selectedHospital.bedAvailability ?? 'Availability not verified'}
                  </dd>
                </div>
                <div className="flex justify-between py-1.5">
                  <dt className="text-zinc-500">Ambulances</dt>
                  <dd className="text-zinc-800 dark:text-zinc-200">
                    {selectedHospital.ambulanceAvailability ?? 'Availability not verified'}
                  </dd>
                </div>
              </dl>
            </div>
          ) : (
            <div className="flex items-start gap-2 rounded-md border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 p-3 text-xs text-amber-800 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>Coordinator has not chosen a hospital for this emergency yet.</span>
            </div>
          )}

          <div className="border-t border-zinc-200 dark:border-zinc-800 pt-4">
            <div className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-2">
              Other Nearby Hospitals
            </div>
            <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {hospitals
                .filter((h) => h.id !== selectedHospital?.id)
                .map((h) => (
                  <div key={h.id} className="py-2 first:pt-0 text-xs">
                    <div className="font-medium text-zinc-800 dark:text-zinc-200">{h.name}</div>
                    <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                      Open Beds: {h.bedAvailability ?? 'Availability not verified'}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
