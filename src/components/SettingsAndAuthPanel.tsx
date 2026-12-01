import { useEffect, useState } from 'react';
import { Lock, LogOut, UserCheck } from 'lucide-react';
import type { AuditLog, AuthUser, UserRole } from '../types/rescue.ts';
import { apiRequest } from '../utils/api.ts';

interface SettingsAndAuthPanelProps {
  user: AuthUser | null;
  token: string | null;
  adminClaimed: boolean;
  envPasscodeActive: boolean;
  retentionDays: number;
  onAuthSuccess: (user: AuthUser, token: string) => void;
  onLogout: () => void;
  onRefresh: () => Promise<void>;
}

const PERMISSION_MATRIX: Array<{ capability: string; roles: Record<UserRole, string> }> = [
  {
    capability: 'Submit SOS & Safety Check-In',
    roles: { resident: 'Allowed', rescue_team: 'Allowed', coordinator: 'Allowed', admin: 'Allowed' },
  },
  {
    capability: 'View Unredacted Resident SOS PII',
    roles: { resident: 'Denied', rescue_team: 'Assigned only', coordinator: 'Allowed', admin: 'Allowed' },
  },
  {
    capability: 'Upload Drone/Field Imagery & Run AI Agents',
    roles: { resident: 'Denied', rescue_team: 'Allowed', coordinator: 'Allowed', admin: 'Allowed' },
  },
  {
    capability: 'Approve Rescue Plans & Assign Teams',
    roles: { resident: 'Denied', rescue_team: 'Denied', coordinator: 'Allowed', admin: 'Allowed' },
  },
  {
    capability: 'Select Hospital & Share with Rescue Team',
    roles: { resident: 'Denied', rescue_team: 'Status update', coordinator: 'Allowed', admin: 'Allowed' },
  },
  {
    capability: 'Update Rescue Operational Task Status',
    roles: { resident: 'Denied', rescue_team: 'Allowed', coordinator: 'Allowed', admin: 'Allowed' },
  },
  {
    capability: 'Configure Data Retention & Audit Governance',
    roles: { resident: 'Denied', rescue_team: 'Denied', coordinator: 'View logs', admin: 'Allowed' },
  },
];

export function SettingsAndAuthPanel({
  user,
  token,
  adminClaimed,
  envPasscodeActive,
  retentionDays,
  onAuthSuccess,
  onLogout,
  onRefresh,
}: SettingsAndAuthPanelProps) {
  const [authTab, setAuthTab] = useState<'login' | 'register' | 'admin'>('login');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [adminPasscode, setAdminPasscode] = useState('');
  const [retentionInput, setRetentionInput] = useState(String(retentionDays));
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!token || (user?.role !== 'coordinator' && user?.role !== 'admin')) {
      setAuditLogs([]);
      return;
    }
    apiRequest<{ logs: AuditLog[] }>('/api/audit-logs', {}, token)
      .then((res) => setAuditLogs(res.logs))
      .catch(() => setAuditLogs([]));
  }, [token, user]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      onAuthSuccess(res.user, res.token);
      setSuccessMsg(`Signed in as ${res.user.name} (${res.user.role}).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Sign-in failed.');
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ email, name, password }),
      });
      onAuthSuccess(res.user, res.token);
      setSuccessMsg(`Registered Resident account for ${res.user.email}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Registration failed.');
    }
  };

  const handleAdminAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/admin-access', {
        method: 'POST',
        body: JSON.stringify({
          passcode: adminPasscode,
          email: email || 'admin@rescuemesh.local',
          name: name || 'System Administrator',
        }),
      });
      onAuthSuccess(res.user, res.token);
      setAdminPasscode('');
      setSuccessMsg('Administrator session verified.');
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Administrator verification failed.');
    }
  };

  const handleDemoRole = async (role: 'resident' | 'rescue_team' | 'coordinator') => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/demo-session', {
        method: 'POST',
        body: JSON.stringify({ role }),
      });
      onAuthSuccess(res.user, res.token);
      setSuccessMsg(`Activated preview session: ${res.user.name} (${res.user.role}).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Demo session failed.');
    }
  };

  const handleSaveRetention = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await apiRequest(
        '/api/settings/retention',
        {
          method: 'POST',
          body: JSON.stringify({ retentionDays: Number(retentionInput) }),
        },
        token
      );
      setSuccessMsg(`Data retention policy updated to ${retentionInput} days.`);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update retention policy.');
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 items-start">
        {/* Session & Auth Column */}
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161A] divide-y divide-zinc-200 dark:divide-zinc-800">
          <div className="flex items-center justify-between gap-2 p-5">
            <h2 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Authentication &amp; Role-Based Access
            </h2>
            {user && (
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            )}
          </div>

          <div className="px-5 py-3.5 text-xs bg-zinc-50/70 dark:bg-[#101216]">
            {user ? (
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-zinc-900 dark:text-zinc-100">{user.name}</div>
                  <div className="text-zinc-500 dark:text-zinc-400">{user.email}</div>
                </div>
                <span className="font-medium text-emerald-700 dark:text-emerald-400 capitalize">
                  {user.role.replace('_', ' ')}
                </span>
              </div>
            ) : (
              <div className="text-zinc-600 dark:text-zinc-400">
                Currently viewing in{' '}
                <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-200">
                  Public
                </span>{' '}
                mode (Resident SOS intake open; sensitive PII and command actions restricted).
              </div>
            )}
          </div>

          <div className="p-5">
            <div className="text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-2">
              Preview Demo Role Sessions (Non-Admin Testing)
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleDemoRole('coordinator')}
                className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] px-3 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
              >
                Demo Coordinator
              </button>
              <button
                type="button"
                onClick={() => void handleDemoRole('rescue_team')}
                className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] px-3 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
              >
                Demo Rescue Team
              </button>
              <button
                type="button"
                onClick={() => void handleDemoRole('resident')}
                className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] px-3 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
              >
                Demo Resident
              </button>
            </div>
          </div>

          <div className="p-5 space-y-4">
            {/* Clean Underline Auth Tabs */}
            <div className="flex gap-5 border-b border-zinc-200 dark:border-zinc-800 text-xs">
              <button
                type="button"
                onClick={() => setAuthTab('login')}
                className={`border-b-2 pb-2 font-medium transition-colors ${
                  authTab === 'login'
                    ? 'border-zinc-900 dark:border-zinc-100 text-zinc-900 dark:text-zinc-100'
                    : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => setAuthTab('register')}
                className={`border-b-2 pb-2 font-medium transition-colors ${
                  authTab === 'register'
                    ? 'border-zinc-900 dark:border-zinc-100 text-zinc-900 dark:text-zinc-100'
                    : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                }`}
              >
                Register Resident
              </button>
              <button
                type="button"
                onClick={() => setAuthTab('admin')}
                className={`border-b-2 pb-2 font-medium transition-colors ${
                  authTab === 'admin'
                    ? 'border-zinc-900 dark:border-zinc-100 text-zinc-900 dark:text-zinc-100'
                    : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                }`}
              >
                {adminClaimed || envPasscodeActive ? 'Admin Sign In' : 'Claim Admin Setup'}
              </button>
            </div>

            {errorMsg && (
              <div className="rounded-md border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-xs text-red-800 dark:text-red-200">
                {errorMsg}
              </div>
            )}
            {successMsg && (
              <div className="rounded-md border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200">
                {successMsg}
              </div>
            )}

            {authTab === 'login' && (
              <form onSubmit={handleLogin} className="flex flex-col gap-3 text-xs">
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email address"
                  className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0C0D10] px-3 py-2 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:border-zinc-500 focus:outline-none"
                />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0C0D10] px-3 py-2 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:border-zinc-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-2 rounded-md bg-zinc-900 dark:bg-zinc-100 px-4 py-2 font-medium text-white dark:text-zinc-900 hover:bg-zinc-800 dark:hover:bg-zinc-200 transition-colors"
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  Sign In
                </button>
              </form>
            )}

            {authTab === 'register' && (
              <form onSubmit={handleRegister} className="flex flex-col gap-3 text-xs">
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Full name"
                  className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0C0D10] px-3 py-2 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:border-zinc-500 focus:outline-none"
                />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email address"
                  className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0C0D10] px-3 py-2 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:border-zinc-500 focus:outline-none"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password (min 8 characters)"
                  className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0C0D10] px-3 py-2 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:border-zinc-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-2 rounded-md bg-zinc-900 dark:bg-zinc-100 px-4 py-2 font-medium text-white dark:text-zinc-900 hover:bg-zinc-800 dark:hover:bg-zinc-200 transition-colors"
                >
                  Create Resident Account
                </button>
              </form>
            )}

            {authTab === 'admin' && (
              <form onSubmit={handleAdminAccess} className="flex flex-col gap-3 text-xs">
                <div className="text-zinc-600 dark:text-zinc-400">
                  {envPasscodeActive
                    ? 'Server ADMIN_PASSCODE secret is active. Enter passcode to authenticate.'
                    : adminClaimed
                    ? 'Administrator credential has been claimed. Enter admin password to sign in.'
                    : 'First-run Administrator Setup: choose a password (min 8 characters) to claim the Administrator account.'}
                </div>
                <input
                  type="password"
                  required
                  minLength={envPasscodeActive ? 1 : 8}
                  value={adminPasscode}
                  onChange={(e) => setAdminPasscode(e.target.value)}
                  placeholder={
                    envPasscodeActive
                      ? 'Server ADMIN_PASSCODE'
                      : adminClaimed
                      ? 'Administrator password'
                      : 'Create Administrator password (min 8 chars)'
                  }
                  className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0C0D10] px-3 py-2 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:border-zinc-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-2 rounded-md bg-emerald-700 hover:bg-emerald-800 px-4 py-2 font-medium text-white transition-colors"
                >
                  <Lock className="h-3.5 w-3.5" />
                  {envPasscodeActive || adminClaimed
                    ? 'Verify Administrator'
                    : 'Claim First-Run Administrator'}
                </button>
              </form>
            )}
          </div>
        </div>

        {/* Role Permissions & Retention Column */}
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161A] divide-y divide-zinc-200 dark:divide-zinc-800">
          <div className="p-5">
            <h2 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100 mb-3">
              Role Permissions &amp; Data Retention
            </h2>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400">
                    <th className="py-2 pr-2 font-medium">Capability</th>
                    <th className="py-2 px-2 font-medium">Resident</th>
                    <th className="py-2 px-2 font-medium">Team</th>
                    <th className="py-2 px-2 font-medium">Coord</th>
                    <th className="py-2 pl-2 font-medium">Admin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
                  {PERMISSION_MATRIX.map((row) => (
                    <tr key={row.capability} className="text-zinc-700 dark:text-zinc-300">
                      <td className="py-2 pr-2">{row.capability}</td>
                      <td className="py-2 px-2 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                        {row.roles.resident}
                      </td>
                      <td className="py-2 px-2 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                        {row.roles.rescue_team}
                      </td>
                      <td className="py-2 px-2 font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                        {row.roles.coordinator}
                      </td>
                      <td className="py-2 pl-2 font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                        {row.roles.admin}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="p-5 flex flex-wrap items-end justify-between gap-3">
            <label className="flex flex-col gap-1 text-xs text-zinc-700 dark:text-zinc-300">
              <span>SOS &amp; Media Retention Window (Days)</span>
              <input
                type="number"
                min={1}
                max={365}
                value={retentionInput}
                onChange={(e) => setRetentionInput(e.target.value)}
                disabled={user?.role !== 'admin'}
                className="w-32 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0C0D10] px-3 py-1.5 font-mono text-xs text-zinc-900 dark:text-zinc-100 disabled:opacity-50 focus:border-zinc-500 focus:outline-none"
              />
            </label>
            <button
              type="button"
              disabled={user?.role !== 'admin'}
              onClick={() => void handleSaveRetention()}
              className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] px-3.5 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors disabled:opacity-50"
            >
              Update Retention Policy (Admin Only)
            </button>
          </div>
        </div>
      </div>

      {/* Audit Logs */}
      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161A] overflow-hidden">
        <div className="border-b border-zinc-200 dark:border-zinc-800 px-5 py-3.5">
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Security &amp; Operational Audit Trail
          </h3>
        </div>
        {auditLogs.length === 0 ? (
          <p className="px-5 py-4 text-xs text-zinc-500 dark:text-zinc-400">
            Sign in as Coordinator or Administrator to inspect server-side audit logs.
          </p>
        ) : (
          <div className="max-h-64 overflow-y-auto overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#101216] text-zinc-500 dark:text-zinc-400">
                  <th className="py-2.5 pl-5 pr-3 font-medium">Timestamp</th>
                  <th className="py-2.5 pr-3 font-medium">Actor / Role</th>
                  <th className="py-2.5 pr-3 font-medium">Action</th>
                  <th className="py-2.5 pr-3 font-medium">Target</th>
                  <th className="py-2.5 pr-5 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70 font-mono text-[11px]">
                {auditLogs.map((log) => (
                  <tr
                    key={log.id}
                    className="text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50/70 dark:hover:bg-zinc-800/30 transition-colors"
                  >
                    <td className="py-2 pl-5 pr-3 tabular-nums text-zinc-500 dark:text-zinc-400">
                      {new Date(log.timestamp).toLocaleString()}
                    </td>
                    <td className="py-2 pr-3">
                      {log.actorId} ({log.actorRole})
                    </td>
                    <td className="py-2 pr-3 font-medium text-blue-700 dark:text-blue-400">
                      {log.action}
                    </td>
                    <td className="py-2 pr-3">{log.targetId}</td>
                    <td className="py-2 pr-5 font-sans text-zinc-700 dark:text-zinc-300">
                      {log.details}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Integration Architecture Notes */}
      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161A]">
        <div className="border-b border-zinc-200 dark:border-zinc-800 px-5 py-3.5">
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Adapter &amp; Real-World Service Integration Guide
          </h3>
        </div>
        <div className="grid grid-cols-1 divide-y md:grid-cols-2 md:divide-y-0 md:divide-x divide-zinc-200 dark:divide-zinc-800 text-xs text-zinc-700 dark:text-zinc-300">
          <div className="p-5">
            <div className="font-semibold text-zinc-900 dark:text-zinc-100">
              1. Satellite &amp; Drone Ingestion Adapter
            </div>
            <p className="mt-1.5 text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Current prototype ingests uploaded JPG/PNG imagery and MP4 video frames via{' '}
              <span className="font-mono text-zinc-900 dark:text-zinc-200">
                POST /api/media/upload
              </span>
              . To connect live UAV streams or Copernicus/ISRO satellite feeds, implement an ingest
              webhook that validates signed payloads and attaches calibrated GeoTIFF/EXIF GNSS
              metadata.
            </p>
          </div>
          <div className="p-5">
            <div className="font-semibold text-zinc-900 dark:text-zinc-100">
              2. Hospital HMI &amp; 112 CAD Dispatch Adapters
            </div>
            <p className="mt-1.5 text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Hospital beds and ambulances default to{' '}
              <span className="font-mono text-amber-700 dark:text-amber-400">
                &ldquo;Availability not verified&rdquo;
              </span>{' '}
              unless connected to a verified live hospital FHIR/HMI feed. Replace the DEMO DATA
              registry rows in{' '}
              <span className="font-mono text-zinc-900 dark:text-zinc-200">server/db.ts</span>{' '}
              with scheduled authenticated polling recording source and update timestamps.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
