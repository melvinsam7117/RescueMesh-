import { useState } from 'react';
import { CheckCircle2, Download, Play, RotateCcw } from 'lucide-react';
import type {
  AgentExecutionResult,
  DisasterProfile,
  Hospital,
  Incident,
  MediaAnalysis,
  NavSection,
} from '../types/rescue.ts';
import {
  apiRequest,
  downloadWithAuth,
  exportIncidentPdf,
} from '../utils/api.ts';

interface FloodDemoRunnerProps {
  incident: Incident | undefined;
  mediaAnalyses: MediaAnalysis[];
  agentRuns: AgentExecutionResult[];
  hospitals: Hospital[];
  profiles: DisasterProfile[];
  canCoordinate: boolean;
  token: string | null;
  onRefresh: () => Promise<void>;
  onNavigate: (section: NavSection) => void;
  onQuickDemoCoordinator: () => Promise<void>;
}

export function FloodDemoRunner({
  incident,
  mediaAnalyses,
  agentRuns,
  hospitals,
  profiles,
  canCoordinate,
  token,
  onRefresh,
  onNavigate,
  onQuickDemoCoordinator,
}: FloodDemoRunnerProps) {
  const [busyStep, setBusyStep] = useState<string | null>(null);
  const [statusLog, setStatusLog] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showChecklist, setShowChecklist] = useState(false);

  const demoRuns = incident
    ? agentRuns.filter((r) => r.incidentId === incident.id)
    : [];
  const hasAgent = (num: number) =>
    demoRuns.some((r) => r.agentNumber === num && r.executionStatus === 'completed');

  const log = (msg: string) =>
    setStatusLog((prev) => [`[${new Date().toLocaleTimeString()}] ${msg}`, ...prev].slice(0, 10));

  const ensureAuthAndRun = async (stepKey: string, action: () => Promise<void>) => {
    setBusyStep(stepKey);
    setErrorMsg(null);
    try {
      if (!canCoordinate) {
        await onQuickDemoCoordinator();
      }
      await action();
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Walkthrough step failed.');
    } finally {
      setBusyStep(null);
    }
  };

  const handleReplayReset = async () => {
    await ensureAuthAndRun('reset', async () => {
      await apiRequest('/api/demo/reset', { method: 'POST' }, token);
      setStatusLog([]);
      log('Walkthrough reset to the beginning so you can try every step again.');
    });
  };

  const handleRunPipeline = async () => {
    if (!incident) return;
    await ensureAuthAndRun('pipeline', async () => {
      const res = await apiRequest<{ results: AgentExecutionResult[] }>(
        '/api/agents/run',
        { method: 'POST', body: JSON.stringify({ incidentId: incident.id }) },
        token
      );
      const okCount = res.results.filter((r) => r.executionStatus === 'completed').length;
      const failCount = res.results.filter((r) => r.executionStatus === 'failed').length;
      log(
        `Checked the flood incident with all 7 AI helpers: ${okCount} finished, ${failCount} need retry.`
      );
      if (failCount > 0) {
        const firstErr = res.results.find((r) => r.executionStatus === 'failed')?.errorMessage;
        setErrorMsg(
          `Some AI checks could not finish (${firstErr ?? 'Check GEMINI_API_KEY in Secrets'}).`
        );
      }
    });
  };

  const handleApprovePlan = async () => {
    if (!incident) return;
    await ensureAuthAndRun('approve', async () => {
      await apiRequest(`/api/incidents/${incident.id}/approve`, { method: 'POST' }, token);
      log('Coordinator reviewed the findings and approved sending a rescue team.');
    });
  };

  const handleSelectAndShareHospital = async () => {
    if (!incident) return;
    await ensureAuthAndRun('hospital', async () => {
      await apiRequest(
        `/api/incidents/${incident.id}/select-hospital`,
        {
          method: 'POST',
          body: JSON.stringify({ hospitalId: 'HOSP-DEMO-01', shareWithTeam: true }),
        },
        token
      );
      log('Picked District General Hospital Aluva (Demo) and sent its details to Rescue Team Alpha.');
    });
  };

  const handleTeamUpdate = async () => {
    await ensureAuthAndRun('team', async () => {
      await apiRequest(
        '/api/teams/TEAM-ALPHA/status',
        {
          method: 'PATCH',
          body: JSON.stringify({ taskStatus: 'Response started' }),
        },
        token
      );
      if (incident) {
        await apiRequest(
          `/api/incidents/${incident.id}/hospital-status`,
          {
            method: 'PATCH',
            body: JSON.stringify({ hospitalStatus: 'Transfer coordination started' }),
          },
          token
        );
      }
      log('Rescue Team Alpha confirmed they are on the way and hospital transfer is started.');
    });
  };

  const handleExportCsv = async () => {
    if (!incident) return;
    await downloadWithAuth(
      `/api/export/${incident.id}/csv`,
      `rescue-mesh-${incident.id}.csv`,
      token
    );
    log('Downloaded summary spreadsheet (CSV).');
  };

  if (!incident) return null;

  const steps = [
    { num: 1, label: 'Sample flood emergency created', done: true },
    { num: 2, label: 'Aerial flood photo attached', done: mediaAnalyses.some((m) => m.incidentId === incident.id) },
    { num: 3, label: 'Reports checked for accuracy & duplicates', done: hasAgent(1) },
    { num: 4, label: 'Photo scanned for vehicles, water & people', done: hasAgent(2) },
    { num: 5, label: 'Damage level estimated', done: hasAgent(3) },
    { num: 6, label: 'Area & distances mapped', done: hasAgent(4) },
    { num: 7, label: 'Urgency priority explained', done: hasAgent(5) },
    { num: 8, label: 'Rescue team & route suggested', done: hasAgent(6) },
    { num: 9, label: 'Nearby hospitals found', done: hasAgent(7) },
    { num: 10, label: 'Coordinator approves plan & picks hospital', done: incident.coordinatorApproved && Boolean(incident.selectedHospitalId) },
    { num: 11, label: 'Hospital info shared with rescue team', done: incident.hospitalStatus === 'Shared with rescue team' || incident.hospitalStatus === 'Transfer coordination started' || incident.hospitalStatus === 'Transfer completed' },
    { num: 12, label: 'Rescue team updates progress', done: incident.hospitalStatus === 'Transfer coordination started' || incident.hospitalStatus === 'Transfer completed' },
    { num: 13, label: 'Summary report downloaded', done: statusLog.some((l) => l.includes('Downloaded')) },
  ];

  const completedCount = steps.filter((s) => s.done).length;
  const selectedHospital = hospitals.find((h) => h.id === incident.selectedHospitalId);
  const profile = profiles.find((p) => p.type === incident.disasterType);

  return (
    <section className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161A]">
      <div className="flex flex-wrap items-start justify-between gap-4 p-5">
        <div>
          <div className="text-xs font-medium text-amber-700 dark:text-amber-400">
            Practice Mode · Sample DEMO DATA (Not a real emergency)
          </div>
          <h3 className="mt-1 text-base font-semibold text-zinc-900 dark:text-zinc-100">
            Guided Flood Response Walkthrough
          </h3>
          <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400 max-w-2xl">
            Walk through the full rescue workflow in 5 steps — from checking a flood photo to
            coordinating a hospital and exporting the report.{' '}
            <span className="font-mono tabular-nums text-zinc-800 dark:text-zinc-200">
              {completedCount}/13 milestones
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowChecklist((v) => !v)}
            className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
          >
            {showChecklist ? 'Hide 13 Steps' : 'See All 13 Steps'}
          </button>
          <button
            type="button"
            disabled={busyStep !== null}
            onClick={() => void handleReplayReset()}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Replay
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="border-t border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-5 py-2.5 text-xs text-red-800 dark:text-red-200">
          {errorMsg}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#101216] px-5 py-3.5">
        <button
          type="button"
          disabled={busyStep !== null}
          onClick={() => void handleRunPipeline()}
          className="inline-flex items-center gap-1.5 rounded-md bg-zinc-900 dark:bg-zinc-100 px-3.5 py-1.5 text-xs font-medium text-white dark:text-zinc-900 hover:bg-zinc-800 dark:hover:bg-zinc-200 transition-colors disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5" />
          {busyStep === 'pipeline' ? 'Checking...' : '1. Run AI Checks'}
        </button>
        <button
          type="button"
          disabled={busyStep !== null}
          onClick={() => void handleApprovePlan()}
          className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] px-3 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors disabled:opacity-50"
        >
          2. Approve Plan
        </button>
        <button
          type="button"
          disabled={busyStep !== null}
          onClick={() => void handleSelectAndShareHospital()}
          className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] px-3 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors disabled:opacity-50"
        >
          3. Pick &amp; Share Hospital
        </button>
        <button
          type="button"
          disabled={busyStep !== null}
          onClick={() => void handleTeamUpdate()}
          className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] px-3 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors disabled:opacity-50"
        >
          4. Team Starts Response
        </button>
        <button
          type="button"
          onClick={() => void handleExportCsv()}
          className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] px-3 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
        >
          <Download className="h-3.5 w-3.5" />
          5. Download CSV
        </button>
        <button
          type="button"
          onClick={() =>
            exportIncidentPdf(
              incident,
              mediaAnalyses.filter((m) => m.incidentId === incident.id),
              demoRuns,
              selectedHospital,
              profile
            )
          }
          className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] px-3 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
        >
          <Download className="h-3.5 w-3.5" />
          PDF
        </button>
        <button
          type="button"
          onClick={() => onNavigate('agents')}
          className="ml-auto text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline px-2 py-1"
        >
          Inspect Photo &amp; AI Findings
        </button>
      </div>

      {showChecklist && (
        <div className="grid grid-cols-1 gap-x-6 gap-y-2 border-t border-zinc-200 dark:border-zinc-800 px-5 py-4 sm:grid-cols-2 lg:grid-cols-3">
          {steps.map((s) => (
            <div key={s.num} className="flex items-center gap-2 py-0.5 text-xs">
              <CheckCircle2
                className={`h-3.5 w-3.5 shrink-0 ${
                  s.done ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-300 dark:text-zinc-600'
                }`}
              />
              <span
                className={
                  s.done
                    ? 'text-zinc-900 dark:text-zinc-200'
                    : 'text-zinc-500 dark:text-zinc-500'
                }
              >
                {s.num}. {s.label}
              </span>
            </div>
          ))}
        </div>
      )}

      {statusLog.length > 0 && (
        <div className="border-t border-zinc-200 dark:border-zinc-800 px-5 py-3 font-mono text-[11px] text-zinc-600 dark:text-zinc-400 space-y-1">
          {statusLog.map((entry, idx) => (
            <div key={idx}>{entry}</div>
          ))}
        </div>
      )}
    </section>
  );
}
