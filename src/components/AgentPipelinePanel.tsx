import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Play,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import type {
  AgentExecutionResult,
  Incident,
  MediaAnalysis,
} from '../types/rescue.ts';
import { apiRequest } from '../utils/api.ts';
import { AnnotatedImageViewer, MediaUploadForm } from './AnnotatedImageViewer.tsx';

const AGENT_DEFINITIONS = [
  {
    num: 1,
    friendlyName: 'Report Checker',
    officialName: 'Data Validation Agent',
    role: 'Checks if incoming reports are recent, complete, or duplicates from the same spot.',
  },
  {
    num: 2,
    friendlyName: 'Photo & Video Reader',
    officialName: 'AI Image & Video Detection Agent',
    role: 'Spots vehicles, buildings, floodwater, road blocks, and people in uploaded photos.',
  },
  {
    num: 3,
    friendlyName: 'Damage Estimator',
    officialName: 'Damage Assessment Agent',
    role: 'Estimates if visible damage looks light, moderate, or severe — and notes what is uncertain.',
  },
  {
    num: 4,
    friendlyName: 'Map & Distance Helper',
    officialName: 'Geospatial Intelligence Agent',
    role: 'Places verified pins on the map and measures distances to hospitals, shelters, and teams.',
  },
  {
    num: 5,
    friendlyName: 'Urgency Sorter',
    officialName: 'Victim Prioritisation Agent',
    role: 'Suggests which emergencies need attention first and explains why in plain words.',
  },
  {
    num: 6,
    friendlyName: 'Rescue Route & Team Advisor',
    officialName: 'Rescue Planning Agent',
    role: 'Suggests the best rescue team, equipment, and roads to avoid (waits for human approval).',
  },
  {
    num: 7,
    friendlyName: 'Hospital Finder',
    officialName: 'Emergency Hospital Intelligence Agent',
    role: 'Finds nearby hospitals and warns clearly whenever live bed counts are unverified.',
  },
];

interface AgentPipelinePanelProps {
  incidents: Incident[];
  selectedIncidentId: string;
  onSelectIncident: (id: string) => void;
  agentRuns: AgentExecutionResult[];
  mediaAnalyses: MediaAnalysis[];
  canRunAgents: boolean;
  token: string | null;
  onRefresh: () => Promise<void>;
}

export function AgentPipelinePanel({
  incidents,
  selectedIncidentId,
  onSelectIncident,
  agentRuns,
  mediaAnalyses,
  canRunAgents,
  token,
  onRefresh,
}: AgentPipelinePanelProps) {
  const [runningAll, setRunningAll] = useState(false);
  const [retryingAgent, setRetryingAgent] = useState<number | null>(null);
  const [simulateFailure, setSimulateFailure] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const incident = incidents.find((i) => i.id === selectedIncidentId) ?? incidents[0];
  const latestByAgent = useMemo(() => {
    const map = new Map<number, AgentExecutionResult>();
    if (!incident) return map;
    for (const run of agentRuns) {
      if (run.incidentId === incident.id && !map.has(run.agentNumber)) {
        map.set(run.agentNumber, run);
      }
    }
    return map;
  }, [agentRuns, incident]);

  const incidentMedia = useMemo(
    () => (incident ? mediaAnalyses.filter((m) => m.incidentId === incident.id) : []),
    [mediaAnalyses, incident]
  );

  const handleRunAll = async () => {
    if (!incident) return;
    setRunningAll(true);
    setErrorMsg(null);
    try {
      await apiRequest(
        '/api/agents/run',
        {
          method: 'POST',
          body: JSON.stringify({
            incidentId: incident.id,
            simulateAgent2Failure: simulateFailure,
          }),
        },
        token
      );
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not run AI checks.');
    } finally {
      setRunningAll(false);
    }
  };

  const handleRunSingle = async (agentNumber: number) => {
    if (!incident) return;
    setRetryingAgent(agentNumber);
    setErrorMsg(null);
    try {
      await apiRequest(
        '/api/agents/run',
        {
          method: 'POST',
          body: JSON.stringify({
            incidentId: incident.id,
            agentNumber,
            simulateAgent2Failure: agentNumber === 2 ? simulateFailure : false,
          }),
        },
        token
      );
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `Helper ${agentNumber} retry failed.`);
    } finally {
      setRetryingAgent(null);
    }
  };

  if (!incident) {
    return (
      <div className="border-t border-zinc-200 dark:border-zinc-800 py-8 text-sm text-zinc-600 dark:text-zinc-400">
        No incidents available yet. Create one in Incidents &amp; Approvals first.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Section Header Bar */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 dark:border-zinc-800 pb-5">
        <div>
          <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            AI Assessment Helpers (7-Step Check)
          </h2>
          <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400 max-w-2xl">
            Seven helpers review reports, photos, maps, and hospitals step by step. A human
            coordinator always reviews and approves the final plan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Pick an incident to check"
            value={incident.id}
            onChange={(e) => onSelectIncident(e.target.value)}
            className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#14161A] px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 max-w-xs focus:border-zinc-500 focus:outline-none"
          >
            {incidents.map((inc) => (
              <option key={inc.id} value={inc.id}>
                {inc.title} ({inc.id})
              </option>
            ))}
          </select>

          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400">
            <input
              type="checkbox"
              checked={simulateFailure}
              onChange={(e) => setSimulateFailure(e.target.checked)}
              className="h-3.5 w-3.5 accent-amber-600"
            />
            <span>Test Error &amp; Retry</span>
          </label>

          <button
            type="button"
            disabled={!canRunAgents || runningAll}
            onClick={() => void handleRunAll()}
            className="inline-flex items-center gap-2 rounded-md bg-zinc-900 dark:bg-zinc-100 px-4 py-2 text-xs font-medium text-white dark:text-zinc-900 hover:bg-zinc-800 dark:hover:bg-zinc-200 transition-colors disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Play className="h-3.5 w-3.5" />
            {runningAll ? 'Checking Everything...' : 'Run All 7 Checks'}
          </button>
        </div>
      </div>

      {!canRunAgents && (
        <div className="rounded-md border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200">
          To run AI checks, sign in as a Coordinator or Rescue Team member (or click &ldquo;Coord&rdquo;
          in the sidebar to preview).
        </div>
      )}

      {errorMsg && (
        <div className="rounded-md border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-4 py-2.5 text-xs text-red-800 dark:text-red-200">
          {errorMsg}
        </div>
      )}

      {/* Connected Horizontal Pipeline Strip */}
      <div className="overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-200 dark:bg-zinc-800">
        <div className="grid grid-cols-2 gap-px sm:grid-cols-4 lg:grid-cols-8">
          {AGENT_DEFINITIONS.map((def) => {
            const run = latestByAgent.get(def.num);
            const status = run?.executionStatus ?? 'pending';
            return (
              <div
                key={def.num}
                className="flex flex-col justify-between bg-white dark:bg-[#14161A] p-3 text-xs"
              >
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Step {def.num}
                </div>
                <div className="mt-1 font-medium text-zinc-900 dark:text-zinc-100 leading-snug">
                  {def.friendlyName}
                </div>
                <div className="mt-2.5 flex items-center gap-1.5 text-[11px]">
                  {status === 'completed' ? (
                    <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Done
                    </span>
                  ) : status === 'failed' ? (
                    <span className="inline-flex items-center gap-1 font-medium text-red-700 dark:text-red-400">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Needs Retry
                    </span>
                  ) : status === 'skipped' ? (
                    <span className="text-zinc-500 dark:text-zinc-400">No Photo Yet</span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                      <Clock className="h-3.5 w-3.5" />
                      Waiting
                    </span>
                  )}
                </div>
              </div>
            );
          })}
          <div className="flex flex-col justify-between p-3 text-xs bg-zinc-50 dark:bg-[#101216]">
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Final Step</div>
            <div className="mt-1 font-medium text-zinc-900 dark:text-zinc-100 leading-snug">
              Human Approval
            </div>
            <div className="mt-2.5 text-[11px] font-medium">
              {incident.coordinatorApproved ? (
                <span className="text-emerald-700 dark:text-emerald-400">Approved</span>
              ) : (
                <span className="text-amber-700 dark:text-amber-400">Waiting for Coordinator</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Structured 2-Column Ledger of Assessment Steps */}
      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161A] divide-y divide-zinc-200 dark:divide-zinc-800">
        {AGENT_DEFINITIONS.map((def) => {
          const run = latestByAgent.get(def.num);
          return (
            <div
              key={def.num}
              className="grid grid-cols-1 gap-4 p-5 lg:grid-cols-12"
            >
              <div className="lg:col-span-4 flex flex-col justify-between gap-3">
                <div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Step {def.num} · {def.officialName}
                    {run ? ` · ${new Date(run.timestamp).toLocaleTimeString()}` : ''}
                  </div>
                  <h3 className="mt-0.5 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    {def.friendlyName}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                    {def.role}
                  </p>
                </div>

                <div>
                  <button
                    type="button"
                    disabled={!canRunAgents || retryingAgent === def.num}
                    onClick={() => void handleRunSingle(def.num)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] px-2.5 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${retryingAgent === def.num ? 'animate-spin' : ''}`}
                    />
                    {retryingAgent === def.num ? 'Checking...' : run ? 'Run Again' : 'Run Step'}
                  </button>
                </div>
              </div>

              <div className="lg:col-span-8 lg:border-l lg:border-zinc-200 dark:lg:border-zinc-800 lg:pl-6 text-xs">
                {run ? (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span
                        className={
                          run.executionStatus === 'completed'
                            ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                            : run.executionStatus === 'failed'
                            ? 'font-semibold text-red-700 dark:text-red-400'
                            : 'font-semibold text-amber-700 dark:text-amber-400'
                        }
                      >
                        {run.executionStatus === 'completed'
                          ? 'Completed'
                          : run.executionStatus === 'failed'
                          ? 'Could not finish — tap Run Again'
                          : run.executionStatus === 'skipped'
                          ? 'Skipped (no photo attached)'
                          : 'Waiting'}
                      </span>
                      <span className="font-mono text-zinc-500 dark:text-zinc-400 tabular-nums">
                        Certainty:{' '}
                        {run.confidence !== null ? `${(run.confidence * 100).toFixed(0)}%` : 'N/A'}
                      </span>
                    </div>

                    <div className="text-zinc-700 dark:text-zinc-300">
                      <span className="font-medium text-zinc-500 dark:text-zinc-400">
                        What it checked:{' '}
                      </span>
                      {run.inputSummary}
                    </div>

                    {run.errorMessage && (
                      <div className="flex items-start gap-2 rounded-md border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-2.5 text-red-800 dark:text-red-200">
                        <ShieldAlert className="mt-0.5 h-4 w-4 text-red-600 dark:text-red-400 shrink-0" />
                        <span>{run.errorMessage}</span>
                      </div>
                    )}

                    {run.evidence.length > 0 && (
                      <div>
                        <div className="font-medium text-zinc-700 dark:text-zinc-300">
                          Key Findings:
                        </div>
                        <ul className="mt-1 list-disc pl-4 space-y-0.5 text-zinc-600 dark:text-zinc-400">
                          {run.evidence.map((ev, i) => (
                            <li key={i}>{ev}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="text-[11px] text-amber-800 dark:text-amber-300/90 pt-0.5">
                      Important Note: {run.uncertaintyNote}
                    </div>

                    {Object.keys(run.output).length > 0 && (
                      <details className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        <summary className="cursor-pointer font-medium text-blue-700 dark:text-blue-400 hover:underline">
                          View Technical Data (JSON)
                        </summary>
                        <pre className="mt-2 max-h-48 overflow-auto rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0C0D10] p-2.5 font-mono text-[11px] text-zinc-800 dark:text-zinc-300">
                          {JSON.stringify(run.output, null, 2)}
                        </pre>
                      </details>
                    )}
                  </div>
                ) : (
                  <div className="text-zinc-500 py-2">
                    Not run yet. Click &ldquo;Run All 7 Checks&rdquo; above or &ldquo;Run Step&rdquo;
                    to start.
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Photo & Video Upload + Annotated Viewer */}
      <div className="flex flex-col gap-5 pt-2">
        <MediaUploadForm
          incidentId={incident.id}
          canUpload={canRunAgents}
          onUploadComplete={onRefresh}
          token={token}
        />

        {incidentMedia.length > 0 && (
          <div className="grid grid-cols-1 gap-5">
            {incidentMedia.map((m) => (
              <AnnotatedImageViewer key={m.id} media={m} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
