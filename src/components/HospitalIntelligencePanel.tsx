import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  MapPin,
  Phone,
  Send,
} from 'lucide-react';
import type {
  Hospital,
  HospitalWorkflowStatus,
  Incident,
} from '../types/rescue.ts';
import { apiRequest } from '../utils/api.ts';

const HOSPITAL_WORKFLOW_STEPS: HospitalWorkflowStatus[] = [
  'Hospital identified',
  'Information checked',
  'Hospital selected',
  'Shared with rescue team',
  'Transfer coordination started',
  'Transfer completed',
];

interface HospitalIntelligencePanelProps {
  incidents: Incident[];
  selectedIncidentId: string;
  onSelectIncident: (id: string) => void;
  hospitals: Hospital[];
  canCoordinate: boolean;
  canUpdateTransfer: boolean;
  token: string | null;
  onRefresh: () => Promise<void>;
}

export function HospitalIntelligencePanel({
  incidents,
  selectedIncidentId,
  onSelectIncident,
  hospitals,
  canCoordinate,
  canUpdateTransfer,
  token,
  onRefresh,
}: HospitalIntelligencePanelProps) {
  const incident = incidents.find((i) => i.id === selectedIncidentId) ?? incidents[0];
  const [rankedHospitals, setRankedHospitals] = useState<Hospital[]>(hospitals);
  const [searchTerm, setSearchTerm] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!incident || incident.latitude === null || incident.longitude === null) {
      setRankedHospitals(hospitals);
      return;
    }
    let active = true;
    fetch(`/api/hospitals/near?lat=${incident.latitude}&lng=${incident.longitude}`)
      .then((r) => r.json())
      .then((data: { hospitals?: Hospital[] }) => {
        if (active && data.hospitals) {
          setRankedHospitals(data.hospitals);
        }
      })
      .catch(() => {
        if (active) setRankedHospitals(hospitals);
      });
    return () => {
      active = false;
    };
  }, [incident, hospitals]);

  const filtered = rankedHospitals.filter((h) => {
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase();
    return (
      h.name.toLowerCase().includes(q) ||
      h.address.toLowerCase().includes(q) ||
      h.specialties.some((s) => s.toLowerCase().includes(q))
    );
  });

  const handleSelectAndShare = async (hospitalId: string, shareWithTeam: boolean) => {
    if (!incident) return;
    setBusyId(hospitalId);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await apiRequest(
        `/api/incidents/${incident.id}/select-hospital`,
        {
          method: 'POST',
          body: JSON.stringify({ hospitalId, shareWithTeam }),
        },
        token
      );
      setFeedback(
        shareWithTeam
          ? 'Hospital chosen and sent to the assigned rescue team.'
          : 'Hospital selected for this emergency.'
      );
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not select hospital.');
    } finally {
      setBusyId(null);
    }
  };

  const handleStatusUpdate = async (hospitalStatus: HospitalWorkflowStatus) => {
    if (!incident) return;
    setErrorMsg(null);
    setFeedback(null);
    try {
      await apiRequest(
        `/api/incidents/${incident.id}/hospital-status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ hospitalStatus }),
        },
        token
      );
      setFeedback(`Hospital transfer step updated to '${hospitalStatus}'.`);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  if (!incident) {
    return (
      <div className="border-t border-zinc-200 dark:border-zinc-800 py-8 text-sm text-zinc-600 dark:text-zinc-400">
        No incident selected.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 dark:border-zinc-800 pb-5">
        <div>
          <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            Nearby Hospitals &amp; Patient Transfer
          </h2>
          <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400 max-w-2xl">
            We never guess bed or ambulance counts. If a hospital isn&apos;t sharing live updates,
            it clearly says &ldquo;Availability not verified&rdquo; so you know to call ahead.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Pick emergency to match hospitals"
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

          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search hospital or specialty..."
            className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#14161A] px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:border-zinc-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Handoff Stepper */}
      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161A] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 dark:border-zinc-800 px-5 py-3">
          <div className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
            Hospital Handoff Progress · Current:{' '}
            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
              {incident.hospitalStatus}
            </span>
          </div>
          {canUpdateTransfer && (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => void handleStatusUpdate('Information checked')}
                className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] px-2.5 py-1 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
              >
                Info Checked
              </button>
              <button
                type="button"
                onClick={() => void handleStatusUpdate('Transfer coordination started')}
                className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] px-2.5 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
              >
                Patient On The Way
              </button>
              <button
                type="button"
                onClick={() => void handleStatusUpdate('Transfer completed')}
                className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
              >
                Patient Arrived
              </button>
              <button
                type="button"
                onClick={() => void handleStatusUpdate('Status requires verification')}
                className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] px-2.5 py-1 text-[11px] font-medium text-amber-700 dark:text-amber-400 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
              >
                Needs Phone Check
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-px sm:grid-cols-3 lg:grid-cols-6 bg-zinc-200 dark:bg-zinc-800">
          {HOSPITAL_WORKFLOW_STEPS.map((step) => {
            const active = incident.hospitalStatus === step;
            return (
              <div
                key={step}
                className={`px-3.5 py-2.5 text-xs ${
                  active
                    ? 'bg-emerald-50 dark:bg-emerald-950/35 text-emerald-800 dark:text-emerald-300 font-semibold'
                    : 'bg-white dark:bg-[#14161A] text-zinc-500 dark:text-zinc-400'
                }`}
              >
                {step}
              </div>
            );
          })}
        </div>
      </div>

      {feedback && (
        <div className="rounded-md border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-md border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-4 py-2.5 text-xs text-red-800 dark:text-red-200">
          {errorMsg}
        </div>
      )}

      {/* Hospital Directory Rows */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {filtered.map((hosp) => {
          const isSelected = incident.selectedHospitalId === hosp.id;
          const bedUnverified = !hosp.bedAvailability;
          const ambUnverified = !hosp.ambulanceAvailability;

          return (
            <div
              key={hosp.id}
              className={`flex flex-col justify-between rounded-lg border bg-white dark:bg-[#14161A] ${
                isSelected
                  ? 'border-emerald-500 dark:border-emerald-600'
                  : 'border-zinc-200 dark:border-zinc-800'
              }`}
            >
              <div className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">
                      {hosp.distanceKm !== undefined ? `About ${hosp.distanceKm} km away` : 'Nearby'}
                      {hosp.isDemo ? ' · Sample Demo Record' : ''}
                    </div>
                    <h3 className="mt-0.5 text-base font-semibold text-zinc-900 dark:text-zinc-100">
                      {hosp.name}
                    </h3>
                  </div>

                  {isSelected && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="h-4 w-4" />
                      Chosen Hospital
                    </span>
                  )}
                </div>

                <div className="mt-2.5 space-y-1 text-xs text-zinc-600 dark:text-zinc-300">
                  <div className="flex items-start gap-1.5">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 text-zinc-400 shrink-0" />
                    <span>{hosp.address}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                    <span>{hosp.phone ?? 'Phone number not verified yet'}</span>
                  </div>
                </div>

                <dl className="mt-4 divide-y divide-zinc-200/80 dark:divide-zinc-800/80 border-t border-zinc-200 dark:border-zinc-800 text-xs">
                  <div className="flex justify-between gap-4 py-2">
                    <dt className="text-zinc-500 dark:text-zinc-400 shrink-0">Emergency Desk</dt>
                    <dd className="text-right text-zinc-900 dark:text-zinc-200 font-medium">
                      {hosp.emergencyDept ?? 'Not verified'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4 py-2">
                    <dt className="text-zinc-500 dark:text-zinc-400 shrink-0">Services</dt>
                    <dd className="text-right text-zinc-800 dark:text-zinc-200">
                      {hosp.specialties.join(' · ')}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4 py-2">
                    <dt className="text-zinc-500 dark:text-zinc-400 shrink-0">Open Beds</dt>
                    <dd
                      className={`text-right flex items-center gap-1 ${
                        bedUnverified
                          ? 'font-medium text-amber-700 dark:text-amber-400'
                          : 'font-medium text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {bedUnverified && <AlertCircle className="h-3.5 w-3.5 shrink-0" />}
                      <span>
                        {hosp.bedAvailability ??
                          'Availability not verified (call hospital to confirm)'}
                      </span>
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4 py-2">
                    <dt className="text-zinc-500 dark:text-zinc-400 shrink-0">Ambulances</dt>
                    <dd
                      className={`text-right flex items-center gap-1 ${
                        ambUnverified
                          ? 'font-medium text-amber-700 dark:text-amber-400'
                          : 'font-medium text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {ambUnverified && <AlertCircle className="h-3.5 w-3.5 shrink-0" />}
                      <span>{hosp.ambulanceAvailability ?? 'Availability not verified'}</span>
                    </dd>
                  </div>
                </dl>

                <div className="mt-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                  Source: {hosp.availabilitySource} · Updated{' '}
                  {new Date(hosp.lastUpdated).toLocaleString()}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#101216] px-5 py-3">
                <button
                  type="button"
                  disabled={!canCoordinate || busyId === hosp.id}
                  onClick={() => void handleSelectAndShare(hosp.id, false)}
                  className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors disabled:opacity-50"
                >
                  Choose Hospital
                </button>
                <button
                  type="button"
                  disabled={!canCoordinate || busyId === hosp.id}
                  onClick={() => void handleSelectAndShare(hosp.id, true)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 hover:bg-emerald-800 px-3.5 py-1.5 text-xs font-medium text-white transition-colors disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  Choose &amp; Notify Rescue Team
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
