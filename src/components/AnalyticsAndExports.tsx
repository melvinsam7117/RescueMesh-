import { useState } from 'react';
import { FileJson, FileSpreadsheet, FileText } from 'lucide-react';
import type {
  AgentExecutionResult,
  DisasterProfile,
  Hospital,
  Incident,
  MediaAnalysis,
  SosReport,
} from '../types/rescue.ts';
import { downloadWithAuth, exportIncidentPdf } from '../utils/api.ts';

interface AnalyticsAndExportsProps {
  incidents: Incident[];
  sosReports: SosReport[];
  agentRuns: AgentExecutionResult[];
  mediaAnalyses: MediaAnalysis[];
  hospitals: Hospital[];
  profiles: DisasterProfile[];
  selectedIncidentId: string;
  onSelectIncident: (id: string) => void;
  token: string | null;
}

export function AnalyticsAndExports({
  incidents,
  sosReports,
  agentRuns,
  mediaAnalyses,
  hospitals,
  profiles,
  selectedIncidentId,
  onSelectIncident,
  token,
}: AnalyticsAndExportsProps) {
  const [exportError, setExportError] = useState<string | null>(null);
  const incident = incidents.find((i) => i.id === selectedIncidentId) ?? incidents[0];

  const byDisaster = profiles.map((p) => ({
    label: p.label,
    count: incidents.filter((i) => i.disasterType === p.type).length,
  }));
  const maxDisasterCount = Math.max(1, ...byDisaster.map((d) => d.count));

  const agentStats = [1, 2, 3, 4, 5, 6, 7].map((num) => {
    const runs = agentRuns.filter((r) => r.agentNumber === num);
    const completed = runs.filter((r) => r.executionStatus === 'completed').length;
    const failed = runs.filter((r) => r.executionStatus === 'failed').length;
    return { num, total: runs.length, completed, failed };
  });

  const handleDownload = async (kind: 'csv' | 'geojson') => {
    if (!incident) return;
    setExportError(null);
    try {
      await downloadWithAuth(
        `/api/export/${incident.id}/${kind}`,
        `rescue-mesh-${incident.id}.${kind}`,
        token
      );
    } catch (err) {
      setExportError(err instanceof Error ? err.message : `Could not download ${kind.toUpperCase()}.`);
    }
  };

  const handlePdf = () => {
    if (!incident) return;
    const selectedHospital = hospitals.find((h) => h.id === incident.selectedHospitalId);
    const profile = profiles.find((p) => p.type === incident.disasterType);
    exportIncidentPdf(
      incident,
      mediaAnalyses.filter((m) => m.incidentId === incident.id),
      agentRuns.filter((r) => r.incidentId === incident.id),
      selectedHospital,
      profile
    );
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 dark:border-zinc-800 pb-5">
        <div>
          <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            Download Reports &amp; Summary
          </h2>
          <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
            Every download matches the exact facts, coordinates, and verification status shown in
            the app.
          </p>
        </div>

        {incident && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Choose incident to download"
              value={incident.id}
              onChange={(e) => onSelectIncident(e.target.value)}
              className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#14161A] px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 focus:border-zinc-500 focus:outline-none"
            >
              {incidents.map((inc) => (
                <option key={inc.id} value={inc.id}>
                  {inc.title} ({inc.id})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => void handleDownload('csv')}
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
              Spreadsheet (CSV)
            </button>
            <button
              type="button"
              onClick={() => void handleDownload('geojson')}
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
            >
              <FileJson className="h-3.5 w-3.5 text-blue-700 dark:text-blue-400" />
              Map File (GeoJSON)
            </button>
            <button
              type="button"
              onClick={handlePdf}
              className="inline-flex items-center gap-1.5 rounded-md bg-zinc-900 dark:bg-zinc-100 px-3.5 py-1.5 text-xs font-medium text-white dark:text-zinc-900 hover:bg-zinc-800 dark:hover:bg-zinc-200 transition-colors"
            >
              <FileText className="h-3.5 w-3.5" />
              Printable Summary (PDF)
            </button>
          </div>
        )}
      </div>

      {exportError && (
        <div className="rounded-md border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-4 py-2 text-xs text-red-800 dark:text-red-200">
          {exportError}
        </div>
      )}

      {/* Unified Summary Panel */}
      <div className="grid grid-cols-1 divide-y lg:grid-cols-2 lg:divide-y-0 lg:divide-x divide-zinc-200 dark:divide-zinc-800 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161A]">
        <div className="p-5">
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-4">
            Emergencies by Type
          </h3>
          <div className="space-y-3">
            {byDisaster.map((item) => (
              <div key={item.label} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-zinc-700 dark:text-zinc-300">{item.label}</span>
                  <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                    {item.count}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-xs bg-zinc-100 dark:bg-zinc-800">
                  <div
                    className="h-full bg-zinc-800 dark:bg-zinc-300 transition-all duration-300"
                    style={{ width: `${(item.count / maxDisasterCount) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col">
          <div className="border-b border-zinc-200 dark:border-zinc-800 px-5 pt-5 pb-3">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Community SOS Report Summary
            </h3>
          </div>
          <div className="grid grid-cols-2 gap-px bg-zinc-200 dark:bg-zinc-800 flex-1 text-xs">
            <div className="bg-white dark:bg-[#14161A] p-5">
              <div className="text-zinc-500 dark:text-zinc-400">Total Reports</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                {sosReports.length}
              </div>
            </div>
            <div className="bg-white dark:bg-[#14161A] p-5">
              <div className="text-zinc-500 dark:text-zinc-400">Confirmed</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                {sosReports.filter((s) => s.status === 'verified').length}
              </div>
            </div>
            <div className="bg-white dark:bg-[#14161A] p-5">
              <div className="text-zinc-500 dark:text-zinc-400">Needs Double-Check</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                {sosReports.filter((s) => s.status === 'requires_verification').length}
              </div>
            </div>
            <div className="bg-white dark:bg-[#14161A] p-5">
              <div className="text-zinc-500 dark:text-zinc-400">Repeated Nearby</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-zinc-700 dark:text-zinc-300">
                {sosReports.filter((s) => s.status === 'duplicate').length}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Assessment History Table */}
      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161A] overflow-hidden">
        <div className="border-b border-zinc-200 dark:border-zinc-800 px-5 py-3.5">
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            AI Helper Check History
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#101216] text-zinc-500 dark:text-zinc-400">
                <th className="py-2.5 pl-5 pr-4 font-medium">Helper Step</th>
                <th className="py-2.5 pr-4 font-medium text-right">Times Run</th>
                <th className="py-2.5 pr-4 font-medium text-right">Succeeded</th>
                <th className="py-2.5 pr-5 font-medium text-right">Failed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70 font-mono tabular-nums">
              {agentStats.map((st) => (
                <tr
                  key={st.num}
                  className="text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50/70 dark:hover:bg-zinc-800/30 transition-colors"
                >
                  <td className="py-2.5 pl-5 pr-4">Step 0{st.num}</td>
                  <td className="py-2.5 pr-4 text-right">{st.total}</td>
                  <td className="py-2.5 pr-4 text-right text-emerald-700 dark:text-emerald-400">
                    {st.completed}
                  </td>
                  <td className="py-2.5 pr-5 text-right text-red-700 dark:text-red-400">
                    {st.failed}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
