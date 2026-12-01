import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertOctagon,
  ArrowRight,
  BarChart3,
  Bot,
  Building2,
  CheckCircle2,
  Flame,
  LayoutDashboard,
  Map as MapIcon,
  Menu,
  Moon,
  Package,
  PhoneCall,
  Radio,
  Settings,
  ShieldAlert,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { AgentPipelinePanel } from './components/AgentPipelinePanel.tsx';
import { AnalyticsAndExports } from './components/AnalyticsAndExports.tsx';
import { DisasterMap } from './components/DisasterMap.tsx';
import { FloodDemoRunner } from './components/FloodDemoRunner.tsx';
import { HospitalIntelligencePanel } from './components/HospitalIntelligencePanel.tsx';
import { RescueTeamPanel } from './components/RescueTeamPanel.tsx';
import { ResidentPortal } from './components/ResidentPortal.tsx';
import { SettingsAndAuthPanel } from './components/SettingsAndAuthPanel.tsx';
import type {
  AuthUser,
  DisasterType,
  NavSection,
  PriorityLevel,
} from './types/rescue.ts';
import { apiRequest, type BootstrapPayload } from './utils/api.ts';

const THEME_STORAGE_KEY = 'rescue_mesh_theme';

const NAV_GROUPS: Array<{
  group: string;
  items: Array<{
    id: NavSection;
    label: string;
    icon: typeof LayoutDashboard;
  }>;
}> = [
  {
    group: 'Situation & Intake',
    items: [
      { id: 'overview', label: 'Home & Overview', icon: LayoutDashboard },
      { id: 'reports', label: 'Emergency SOS & Check-In', icon: PhoneCall },
      { id: 'map', label: 'Live Disaster Map', icon: MapIcon },
    ],
  },
  {
    group: 'Response Coordination',
    items: [
      { id: 'incidents', label: 'Incidents & Approvals', icon: AlertOctagon },
      { id: 'agents', label: 'AI Assessment Helpers', icon: Bot },
      { id: 'teams', label: 'Rescue Teams', icon: Users },
      { id: 'hospitals', label: 'Nearby Hospitals', icon: Building2 },
    ],
  },
  {
    group: 'Preparedness & Records',
    items: [
      { id: 'monitoring', label: 'Disaster Checklists', icon: Radio },
      { id: 'resources', label: 'Supplies & Shelters', icon: Package },
      { id: 'analytics', label: 'Reports & Downloads', icon: BarChart3 },
      { id: 'settings', label: 'Account & Access', icon: Settings },
    ],
  },
];

const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

function priorityTextClass(p: PriorityLevel): string {
  switch (p) {
    case 'Critical':
      return 'text-red-700 dark:text-red-400';
    case 'High':
      return 'text-orange-700 dark:text-orange-400';
    case 'Medium':
      return 'text-amber-700 dark:text-amber-400';
    case 'Low':
      return 'text-emerald-700 dark:text-emerald-400';
    default:
      return 'text-amber-700 dark:text-amber-300';
  }
}

export default function App() {
  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    if (typeof document === 'undefined') return 'dark';
    return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
  });

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      if (next === 'dark') {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  // Auth held strictly in React state (no localStorage token storage)
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [adminClaimed, setAdminClaimed] = useState(false);
  const [envPasscodeActive, setEnvPasscodeActive] = useState(false);

  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedIncidentId, setSelectedIncidentId] = useState<string>('INC-DEMO-FLD-01');
  const [activeDisasterTab, setActiveDisasterTab] = useState<DisasterType>('flood');

  // Incident creation form state
  const [newTitle, setNewTitle] = useState('');
  const [newArea, setNewArea] = useState('');
  const [newDisaster, setNewDisaster] = useState<DisasterType>('flood');
  const [newPriority, setNewPriority] = useState<PriorityLevel>('High');
  const [newLat, setNewLat] = useState('10.1076');
  const [newLng, setNewLng] = useState('76.3516');
  const [newDesc, setNewDesc] = useState('');
  const [incActionMsg, setIncActionMsg] = useState<string | null>(null);
  const [incActionErr, setIncActionErr] = useState<string | null>(null);
  const [assignTeamId, setAssignTeamId] = useState<string>('TEAM-ALPHA');

  const fetchBootstrap = useCallback(
    async (overrideToken?: string | null) => {
      try {
        const activeToken = overrideToken !== undefined ? overrideToken : token;
        const [boot, authInfo] = await Promise.all([
          apiRequest<BootstrapPayload>('/api/bootstrap', {}, activeToken),
          apiRequest<{
            user: AuthUser | null;
            adminClaimed: boolean;
            envPasscodeActive: boolean;
          }>('/api/auth/me', {}, activeToken),
        ]);
        setData(boot);
        setAdminClaimed(authInfo.adminClaimed);
        setEnvPasscodeActive(authInfo.envPasscodeActive);
        if (!selectedIncidentId && boot.incidents.length > 0) {
          setSelectedIncidentId(boot.incidents[0].id);
        }
        setLoadError(null);
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : 'Could not load Rescue Mesh data.');
      } finally {
        setLoading(false);
      }
    },
    [token, selectedIncidentId]
  );

  useEffect(() => {
    void fetchBootstrap();
  }, [fetchBootstrap]);

  const handleDemoRoleSwitch = async (demoRole: 'resident' | 'rescue_team' | 'coordinator') => {
    const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/demo-session', {
      method: 'POST',
      body: JSON.stringify({ role: demoRole }),
    });
    setUser(res.user);
    setToken(res.token);
    await fetchBootstrap(res.token);
  };

  const handleQuickDemoCoordinator = () => handleDemoRoleSwitch('coordinator');

  const handleAuthSuccess = (nextUser: AuthUser, nextToken: string) => {
    setUser(nextUser);
    setToken(nextToken);
    void fetchBootstrap(nextToken);
  };

  const handleLogout = () => {
    setUser(null);
    setToken(null);
    void fetchBootstrap(null);
  };

  const role = user?.role ?? 'public';
  const canCoordinate = role === 'coordinator' || role === 'admin';
  const canOperateTeam = role === 'rescue_team' || role === 'coordinator' || role === 'admin';

  const handleCreateIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    setIncActionErr(null);
    setIncActionMsg(null);
    try {
      const res = await apiRequest<{ id: string }>(
        '/api/incidents',
        {
          method: 'POST',
          body: JSON.stringify({
            title: newTitle,
            disasterType: newDisaster,
            areaName: newArea,
            priority: newPriority,
            latitude: Number(newLat),
            longitude: Number(newLng),
            locationAccuracyM: 35,
            locationSource: 'Coordinator Manual Entry',
            description: newDesc,
          }),
        },
        token
      );
      setIncActionMsg(`Created emergency case ${res.id}.`);
      setSelectedIncidentId(res.id);
      setNewTitle('');
      setNewArea('');
      setNewDesc('');
      await fetchBootstrap();
    } catch (err) {
      setIncActionErr(err instanceof Error ? err.message : 'Could not create emergency case.');
    }
  };

  const handleApproveIncident = async (id: string) => {
    setIncActionErr(null);
    setIncActionMsg(null);
    try {
      await apiRequest(`/api/incidents/${id}/approve`, { method: 'POST' }, token);
      setIncActionMsg(`Plan approved for ${id}. You can now assign a rescue team.`);
      await fetchBootstrap();
    } catch (err) {
      setIncActionErr(err instanceof Error ? err.message : 'Approval failed.');
    }
  };

  const handleAssignTeam = async (incidentId: string) => {
    setIncActionErr(null);
    setIncActionMsg(null);
    try {
      await apiRequest(
        `/api/incidents/${incidentId}/assign-team`,
        {
          method: 'POST',
          body: JSON.stringify({ teamId: assignTeamId }),
        },
        token
      );
      setIncActionMsg(`Assigned ${assignTeamId} to ${incidentId}.`);
      await fetchBootstrap();
    } catch (err) {
      setIncActionErr(err instanceof Error ? err.message : 'Team assignment failed.');
    }
  };

  const incidents = data?.incidents ?? [];
  const sosReports = data?.sosReports ?? [];
  const rescueTeams = data?.rescueTeams ?? [];
  const hospitals = data?.hospitals ?? [];
  const shelters = data?.shelters ?? [];
  const blockedRoads = data?.blockedRoads ?? [];
  const mediaAnalyses = data?.mediaAnalyses ?? [];
  const agentRuns = data?.agentRuns ?? [];
  const resources = data?.resources ?? [];
  const profiles = data?.disasterProfiles ?? [];

  const criticalCount = incidents.filter((i) => i.priority === 'Critical').length;
  const verifySosCount = sosReports.filter((s) => s.status === 'requires_verification').length;
  const availableTeamsCount = rescueTeams.filter((t) => t.status === 'available').length;
  const assignedTeamsCount = rescueTeams.filter((t) => t.assignedIncidentId !== null).length;

  const activeNavItem = ALL_NAV_ITEMS.find((n) => n.id === activeNav);
  const demoFloodIncident = incidents.find((i) => i.id === 'INC-DEMO-FLD-01') ?? incidents[0];

  const friendlyRoleLabel =
    role === 'coordinator'
      ? 'Coordinator'
      : role === 'rescue_team'
      ? 'Rescue Team'
      : role === 'admin'
      ? 'Administrator'
      : role === 'resident'
      ? 'Resident'
      : 'Visitor (Public)';

  return (
    <div className="flex min-h-screen bg-[#F8F9FA] text-zinc-900 dark:bg-[#0C0D10] dark:text-zinc-100">
      {/* Desktop Sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111317] lg:flex">
        <div className="flex h-14 items-center gap-2.5 border-b border-zinc-200 dark:border-zinc-800 px-5">
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            className="h-4 w-4 text-red-700 dark:text-red-500 shrink-0"
            fill="currentColor"
          >
            <path d="M8 2h4v6h6v4h-6v6H8v-6H2V8h6V2z" />
          </svg>
          <span className="font-display text-sm font-bold tracking-tight text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
            Rescue Mesh
          </span>
        </div>

        <nav className="flex-1 space-y-5 p-3 overflow-y-auto">
          {NAV_GROUPS.map((group) => (
            <div key={group.group}>
              <div className="px-2.5 pb-1.5 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                {group.group}
              </div>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeNav === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveNav(item.id)}
                      className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-zinc-100 dark:bg-zinc-800/80 text-zinc-900 dark:text-zinc-100 font-semibold'
                          : 'text-zinc-600 dark:text-zinc-400 font-medium hover:bg-zinc-100/60 dark:hover:bg-zinc-800/40 hover:text-zinc-900 dark:hover:text-zinc-200'
                      }`}
                    >
                      <Icon
                        className={`h-3.5 w-3.5 shrink-0 ${
                          active
                            ? 'text-zinc-900 dark:text-zinc-100'
                            : 'text-zinc-400 dark:text-zinc-500'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-zinc-200 dark:border-zinc-800 p-4 text-xs text-zinc-500 dark:text-zinc-400 space-y-2.5">
          <div>
            <div className="font-medium text-zinc-900 dark:text-zinc-200 truncate">
              {user ? user.name : 'Browsing as Visitor'}
            </div>
            <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
              Role: <span className="text-zinc-800 dark:text-zinc-200 font-medium">{friendlyRoleLabel}</span>
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Preview a role:
            </div>
            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={() => void handleDemoRoleSwitch('resident')}
                className="rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] py-1 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
              >
                Resident
              </button>
              <button
                type="button"
                onClick={() => void handleDemoRoleSwitch('rescue_team')}
                className="rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] py-1 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
              >
                Team
              </button>
              <button
                type="button"
                onClick={() => void handleDemoRoleSwitch('coordinator')}
                className="rounded border border-zinc-900 dark:border-zinc-200 bg-zinc-900 dark:bg-zinc-200 py-1 text-[11px] font-medium text-white dark:text-zinc-900 hover:bg-zinc-800 dark:hover:bg-white transition-colors"
              >
                Coord
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14 }}
              className="fixed inset-0 bg-zinc-950/50"
              onClick={() => setMobileMenuOpen(false)}
            />
            <motion.aside
              initial={{ x: -20, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: -20, opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="relative z-10 flex w-72 flex-col bg-white dark:bg-[#111317] border-r border-zinc-200 dark:border-zinc-800"
            >
              <div className="flex h-14 items-center justify-between border-b border-zinc-200 dark:border-zinc-800 px-5">
                <div className="flex items-center gap-2.5">
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 20 20"
                    className="h-4 w-4 text-red-700 dark:text-red-500"
                    fill="currentColor"
                  >
                    <path d="M8 2h4v6h6v4h-6v6H8v-6H2V8h6V2z" />
                  </svg>
                  <span className="font-display text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    Rescue Mesh
                  </span>
                </div>
                <button
                  type="button"
                  aria-label="Close navigation menu"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded p-1 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav className="flex-1 space-y-4 p-3 overflow-y-auto">
                {NAV_GROUPS.map((group) => (
                  <div key={group.group}>
                    <div className="px-2.5 pb-1 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                      {group.group}
                    </div>
                    <div className="space-y-0.5">
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        const active = activeNav === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setActiveNav(item.id);
                              setMobileMenuOpen(false);
                            }}
                            className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs ${
                              active
                                ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 font-semibold'
                                : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100/60 dark:hover:bg-zinc-800/40'
                            }`}
                          >
                            <Icon className="h-4 w-4 shrink-0" />
                            <span>{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </nav>
              <div className="border-t border-zinc-200 dark:border-zinc-800 p-4 text-xs text-zinc-500 dark:text-zinc-400 space-y-2">
                <div className="text-[11px]">
                  Role:{' '}
                  <span className="text-zinc-900 dark:text-zinc-200 font-medium">
                    {friendlyRoleLabel}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      void handleDemoRoleSwitch('resident');
                      setMobileMenuOpen(false);
                    }}
                    className="rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] py-1.5 text-[11px] font-medium text-zinc-700 dark:text-zinc-200"
                  >
                    Resident
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void handleDemoRoleSwitch('rescue_team');
                      setMobileMenuOpen(false);
                    }}
                    className="rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] py-1.5 text-[11px] font-medium text-zinc-700 dark:text-zinc-200"
                  >
                    Team
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void handleDemoRoleSwitch('coordinator');
                      setMobileMenuOpen(false);
                    }}
                    className="rounded border border-zinc-900 dark:border-zinc-200 bg-zinc-900 dark:bg-zinc-200 py-1.5 text-[11px] font-medium text-white dark:text-zinc-900"
                  >
                    Coord
                  </button>
                </div>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111317] px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] p-1.5 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 lg:hidden transition-colors"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                {activeNavItem?.label ?? 'Home & Overview'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] px-2.5 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-amber-400" />
                  <span className="hidden sm:inline">Light</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5 text-zinc-600" />
                  <span className="hidden sm:inline">Dark</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveNav('reports')}
              className="rounded-md bg-red-700 hover:bg-red-800 px-3.5 py-1.5 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0"
            >
              Ask for Help (SOS)
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-[1360px]">
            {loading ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-24 animate-pulse rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161A]"
                  />
                ))}
              </div>
            ) : loadError ? (
              <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-5 text-sm text-red-800 dark:text-red-200">
                {loadError}
              </div>
            ) : (
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeNav}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.11 }}
                >
                  {/* 1. HOME & OVERVIEW */}
                  {activeNav === 'overview' && (
                    <div className="flex flex-col gap-7">
                      {/* Editorial Page Intro + Unified 3-Way Action Bar */}
                      <div className="flex flex-col gap-4">
                        <div>
                          <h2 className="font-display text-xl font-semibold text-zinc-900 dark:text-zinc-100">
                            Disaster Assessment &amp; Emergency Coordination
                          </h2>
                          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                            Connect residents in affected areas, field rescue teams, and nearby
                            hospitals. Choose where you want to begin below.
                          </p>
                        </div>

                        <div className="grid grid-cols-1 divide-y md:grid-cols-3 md:divide-y-0 md:divide-x divide-zinc-200 dark:divide-zinc-800 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161A] overflow-hidden">
                          <button
                            type="button"
                            onClick={() => setActiveNav('reports')}
                            className="group flex items-center justify-between gap-3 p-4 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors"
                          >
                            <div>
                              <div className="text-sm font-semibold text-red-700 dark:text-red-400">
                                I Need Help / I Am Safe
                              </div>
                              <div className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                                Send an SOS request, pin a location, or check in (works offline).
                              </div>
                            </div>
                            <ArrowRight className="h-4 w-4 text-zinc-400 group-hover:text-zinc-700 dark:group-hover:text-zinc-200 shrink-0 transition-colors" />
                          </button>

                          <button
                            type="button"
                            onClick={async () => {
                              if (!canOperateTeam) await handleDemoRoleSwitch('rescue_team');
                              setActiveNav('teams');
                            }}
                            className="group flex items-center justify-between gap-3 p-4 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors"
                          >
                            <div>
                              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                                I Am a Rescue Responder
                              </div>
                              <div className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                                View assigned emergencies, blocked roads, gear, and hospital ready.
                              </div>
                            </div>
                            <ArrowRight className="h-4 w-4 text-zinc-400 group-hover:text-zinc-700 dark:group-hover:text-zinc-200 shrink-0 transition-colors" />
                          </button>

                          <button
                            type="button"
                            onClick={async () => {
                              if (!canCoordinate) await handleDemoRoleSwitch('coordinator');
                              setActiveNav('agents');
                            }}
                            className="group flex items-center justify-between gap-3 p-4 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors"
                          >
                            <div>
                              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                                Review Photos &amp; Coordinate
                              </div>
                              <div className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                                Run 7 assessment helpers and approve rescue &amp; hospital plans.
                              </div>
                            </div>
                            <ArrowRight className="h-4 w-4 text-zinc-400 group-hover:text-zinc-700 dark:group-hover:text-zinc-200 shrink-0 transition-colors" />
                          </button>
                        </div>
                      </div>

                      {/* Unified 4-Column Summary Strip (Single Surface, No Card Clutter) */}
                      <div className="grid grid-cols-2 gap-px lg:grid-cols-4 overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-200 dark:bg-zinc-800">
                        <div className="bg-white dark:bg-[#14161A] p-4 sm:px-5">
                          <div className="text-xs text-zinc-500 dark:text-zinc-400">
                            Active Emergencies
                          </div>
                          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                            {incidents.length}
                          </div>
                          <div className="mt-1 text-xs text-red-700 dark:text-red-400 tabular-nums">
                            {criticalCount} urgent · {verifySosCount} calls to check
                          </div>
                        </div>

                        <div className="bg-white dark:bg-[#14161A] p-4 sm:px-5">
                          <div className="text-xs text-zinc-500 dark:text-zinc-400">
                            Rescue Teams
                          </div>
                          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                            {rescueTeams.length}
                          </div>
                          <div className="mt-1 text-xs text-zinc-600 dark:text-zinc-400 tabular-nums">
                            {assignedTeamsCount} active · {availableTeamsCount} on standby
                          </div>
                        </div>

                        <div className="bg-white dark:bg-[#14161A] p-4 sm:px-5">
                          <div className="text-xs text-zinc-500 dark:text-zinc-400">
                            Nearby Hospitals
                          </div>
                          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                            {hospitals.length}
                          </div>
                          <div className="mt-1 text-xs text-emerald-700 dark:text-emerald-400 truncate">
                            {demoFloodIncident?.hospitalStatus ?? 'Ready for review'}
                          </div>
                        </div>

                        <div className="bg-white dark:bg-[#14161A] p-4 sm:px-5">
                          <div className="text-xs text-zinc-500 dark:text-zinc-400">
                            Blocked Roads &amp; Shelters
                          </div>
                          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                            {blockedRoads.length} / {shelters.length}
                          </div>
                          <div className="mt-1 text-xs text-amber-700 dark:text-amber-400">
                            {blockedRoads.length} blocked · {shelters.length} open shelters
                          </div>
                        </div>
                      </div>

                      <FloodDemoRunner
                        incident={demoFloodIncident}
                        mediaAnalyses={mediaAnalyses}
                        agentRuns={agentRuns}
                        hospitals={hospitals}
                        profiles={profiles}
                        canCoordinate={canCoordinate}
                        token={token}
                        onRefresh={() => fetchBootstrap()}
                        onNavigate={setActiveNav}
                        onQuickDemoCoordinator={handleQuickDemoCoordinator}
                      />

                      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3 items-start">
                        <div className="xl:col-span-2">
                          <DisasterMap
                            incidents={incidents}
                            sosReports={sosReports}
                            mediaAnalyses={mediaAnalyses}
                            blockedRoads={blockedRoads}
                            hospitals={hospitals}
                            shelters={shelters}
                            rescueTeams={rescueTeams}
                            selectedIncidentId={selectedIncidentId}
                            onSelectIncident={setSelectedIncidentId}
                            compact={false}
                          />
                        </div>

                        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161A]">
                          <div className="border-b border-zinc-200 dark:border-zinc-800 px-4 py-3">
                            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                              Current Emergencies
                            </h2>
                          </div>
                          <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
                            {incidents.map((inc) => (
                              <div key={inc.id} className="p-4 text-xs">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-mono text-zinc-500 dark:text-zinc-400">
                                    {inc.id}
                                  </span>
                                  <span className={`font-semibold ${priorityTextClass(inc.priority)}`}>
                                    {inc.priority} Priority
                                  </span>
                                </div>
                                <div className="mt-1 font-semibold text-zinc-900 dark:text-zinc-100">
                                  {inc.title}
                                </div>
                                <div className="mt-0.5 text-zinc-500 dark:text-zinc-400">
                                  {inc.areaName}
                                </div>
                                <div className="mt-2 flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                                  <span>{inc.hospitalStatus}</span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedIncidentId(inc.id);
                                      setActiveNav('agents');
                                    }}
                                    className="text-blue-700 dark:text-blue-400 hover:underline font-medium"
                                  >
                                    Check with AI Helpers
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 2. DISASTER CHECKLISTS */}
                  {activeNav === 'monitoring' && (
                    <div className="flex flex-col gap-6">
                      <div className="border-b border-zinc-200 dark:border-zinc-800">
                        <div className="pb-4">
                          <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                            What to Look For by Disaster Type
                          </h2>
                          <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                            Floods and Landslides have full working demo scenarios ready now. Other
                            disaster types use ready-to-use assessment checklists.
                          </p>
                        </div>

                        <div className="-mb-px flex flex-wrap gap-6">
                          {profiles.map((p) => (
                            <button
                              key={p.type}
                              type="button"
                              onClick={() => setActiveDisasterTab(p.type)}
                              className={`border-b-2 pb-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                                activeDisasterTab === p.type
                                  ? 'border-zinc-900 dark:border-zinc-100 text-zinc-900 dark:text-zinc-100'
                                  : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                              }`}
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {(() => {
                        const prof = profiles.find((p) => p.type === activeDisasterTab);
                        if (!prof) return null;
                        const matchingIncidents = incidents.filter(
                          (i) => i.disasterType === prof.type
                        );
                        return (
                          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
                            <div className="lg:col-span-6 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161A] divide-y divide-zinc-200 dark:divide-zinc-800">
                              <div className="flex items-center justify-between gap-2 p-5">
                                <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                                  {prof.label} Checklist
                                </h3>
                                <span className="text-xs font-medium text-blue-700 dark:text-blue-400">
                                  {prof.workflowStatus === 'operational'
                                    ? 'Full Demo Workflow Ready'
                                    : 'Checklist Template Ready'}
                                </span>
                              </div>

                              <div className="p-5 text-xs">
                                <div className="font-semibold text-zinc-900 dark:text-zinc-200 mb-2">
                                  Key Things to Check
                                </div>
                                <ul className="list-disc pl-4 space-y-1 text-zinc-700 dark:text-zinc-300">
                                  {prof.assessmentFocus.map((f) => (
                                    <li key={f}>{f}</li>
                                  ))}
                                </ul>
                              </div>

                              <div className="p-5 text-xs">
                                <div className="font-semibold text-zinc-900 dark:text-zinc-200 mb-2">
                                  Supplies Usually Needed
                                </div>
                                <ul className="list-disc pl-4 space-y-1 text-zinc-600 dark:text-zinc-400">
                                  {prof.requiredResources.map((r) => (
                                    <li key={r}>{r}</li>
                                  ))}
                                </ul>
                              </div>

                              <div className="flex items-start gap-2 bg-amber-50/70 dark:bg-amber-950/20 p-4 text-xs text-amber-800 dark:text-amber-200">
                                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                                <span>{prof.safetyDisclaimer}</span>
                              </div>
                            </div>

                            <div className="lg:col-span-6 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161A]">
                              <div className="flex items-center justify-between gap-2 border-b border-zinc-200 dark:border-zinc-800 p-5">
                                <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                                  Active {prof.label} Cases ({matchingIncidents.length})
                                </h3>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setNewDisaster(prof.type);
                                    setActiveNav('incidents');
                                  }}
                                  className="inline-flex items-center gap-1.5 rounded-md bg-zinc-900 dark:bg-zinc-100 px-3 py-1.5 text-xs font-medium text-white dark:text-zinc-900 hover:bg-zinc-800 dark:hover:bg-zinc-200 transition-colors"
                                >
                                  <Flame className="h-3.5 w-3.5" />
                                  Log {prof.label} Case
                                </button>
                              </div>

                              {matchingIncidents.length === 0 ? (
                                <div className="p-5 text-xs text-zinc-600 dark:text-zinc-400">
                                  No {prof.label.toLowerCase()} cases logged yet. Click &ldquo;Log{' '}
                                  {prof.label} Case&rdquo; above to add one anytime.
                                </div>
                              ) : (
                                <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
                                  {matchingIncidents.map((inc) => (
                                    <div key={inc.id} className="p-5 text-xs">
                                      <div className="flex items-center justify-between">
                                        <span className="font-mono text-zinc-500 dark:text-zinc-400">
                                          {inc.id}
                                        </span>
                                        <span
                                          className={`font-semibold ${priorityTextClass(inc.priority)}`}
                                        >
                                          {inc.priority} Priority
                                        </span>
                                      </div>
                                      <div className="mt-1 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                                        {inc.title}
                                      </div>
                                      <p className="mt-1 text-zinc-600 dark:text-zinc-400">
                                        {inc.description}
                                      </p>
                                      <div className="mt-3 flex gap-2">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setSelectedIncidentId(inc.id);
                                            setActiveNav('agents');
                                          }}
                                          className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] px-2.5 py-1 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
                                        >
                                          Open AI Helpers
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setSelectedIncidentId(inc.id);
                                            setActiveNav('map');
                                          }}
                                          className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] px-2.5 py-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
                                        >
                                          Show on Map
                                        </button>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {/* 3. LIVE DISASTER MAP */}
                  {activeNav === 'map' && (
                    <DisasterMap
                      incidents={incidents}
                      sosReports={sosReports}
                      mediaAnalyses={mediaAnalyses}
                      blockedRoads={blockedRoads}
                      hospitals={hospitals}
                      shelters={shelters}
                      rescueTeams={rescueTeams}
                      selectedIncidentId={selectedIncidentId}
                      onSelectIncident={setSelectedIncidentId}
                    />
                  )}

                  {/* 4. AI ASSESSMENT HELPERS */}
                  {activeNav === 'agents' && (
                    <AgentPipelinePanel
                      incidents={incidents}
                      selectedIncidentId={selectedIncidentId}
                      onSelectIncident={setSelectedIncidentId}
                      agentRuns={agentRuns}
                      mediaAnalyses={mediaAnalyses}
                      canRunAgents={canOperateTeam}
                      token={token}
                      onRefresh={() => fetchBootstrap()}
                    />
                  )}

                  {/* 5. INCIDENTS & APPROVALS */}
                  {activeNav === 'incidents' && (
                    <div className="flex flex-col gap-6">
                      <FloodDemoRunner
                        incident={demoFloodIncident}
                        mediaAnalyses={mediaAnalyses}
                        agentRuns={agentRuns}
                        hospitals={hospitals}
                        profiles={profiles}
                        canCoordinate={canCoordinate}
                        token={token}
                        onRefresh={() => fetchBootstrap()}
                        onNavigate={setActiveNav}
                        onQuickDemoCoordinator={handleQuickDemoCoordinator}
                      />

                      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
                        <form
                          onSubmit={handleCreateIncident}
                          className="lg:col-span-4 flex flex-col gap-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161A] p-5 text-xs"
                        >
                          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                            Report a New Emergency Case
                          </h2>
                          {!canCoordinate && (
                            <div className="rounded-md border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 px-3 py-2 text-amber-800 dark:text-amber-200">
                              Coordinator permission needed to create or approve cases. Click
                              &ldquo;Coord&rdquo; in the sidebar to preview.
                            </div>
                          )}
                          <input
                            type="text"
                            required
                            value={newTitle}
                            onChange={(e) => setNewTitle(e.target.value)}
                            placeholder="Short title (e.g. River Road Flooding)"
                            className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0C0D10] px-3 py-2 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:border-zinc-500 focus:outline-none"
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <select
                              value={newDisaster}
                              onChange={(e) => setNewDisaster(e.target.value as DisasterType)}
                              className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0C0D10] px-2.5 py-2 text-zinc-900 dark:text-zinc-100 focus:border-zinc-500 focus:outline-none"
                            >
                              <option value="flood">Floods</option>
                              <option value="landslide">Landslides</option>
                              <option value="earthquake">Earthquakes</option>
                              <option value="cyclone">Cyclones</option>
                              <option value="wildfire">Wildfires</option>
                              <option value="drought">Droughts</option>
                            </select>
                            <select
                              value={newPriority}
                              onChange={(e) => setNewPriority(e.target.value as PriorityLevel)}
                              className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0C0D10] px-2.5 py-2 text-zinc-900 dark:text-zinc-100 focus:border-zinc-500 focus:outline-none"
                            >
                              <option value="Critical">Critical</option>
                              <option value="High">High</option>
                              <option value="Medium">Medium</option>
                              <option value="Low">Low</option>
                              <option value="Requires verification">Needs Double-Check</option>
                            </select>
                          </div>
                          <input
                            type="text"
                            required
                            value={newArea}
                            onChange={(e) => setNewArea(e.target.value)}
                            placeholder="Neighborhood / Town name"
                            className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0C0D10] px-3 py-2 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:border-zinc-500 focus:outline-none"
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={newLat}
                              onChange={(e) => setNewLat(e.target.value)}
                              placeholder="Latitude"
                              className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0C0D10] px-3 py-2 font-mono text-zinc-900 dark:text-zinc-100 focus:border-zinc-500 focus:outline-none"
                            />
                            <input
                              type="text"
                              value={newLng}
                              onChange={(e) => setNewLng(e.target.value)}
                              placeholder="Longitude"
                              className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0C0D10] px-3 py-2 font-mono text-zinc-900 dark:text-zinc-100 focus:border-zinc-500 focus:outline-none"
                            />
                          </div>
                          <textarea
                            rows={3}
                            value={newDesc}
                            onChange={(e) => setNewDesc(e.target.value)}
                            placeholder="Describe what is happening..."
                            className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0C0D10] p-2.5 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:border-zinc-500 focus:outline-none"
                          />
                          <button
                            type="submit"
                            disabled={!canCoordinate}
                            className="rounded-md bg-zinc-900 dark:bg-zinc-100 px-4 py-2 font-medium text-white dark:text-zinc-900 hover:bg-zinc-800 dark:hover:bg-zinc-200 transition-colors disabled:opacity-50"
                          >
                            Save New Case
                          </button>
                        </form>

                        <div className="lg:col-span-8 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161A]">
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 dark:border-zinc-800 px-5 py-4">
                            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                              Human Approval &amp; Team Assignment
                            </h2>
                            <div className="flex items-center gap-2 text-xs">
                              <span className="text-zinc-500 dark:text-zinc-400">Pick Team:</span>
                              <select
                                aria-label="Pick rescue team to assign"
                                value={assignTeamId}
                                onChange={(e) => setAssignTeamId(e.target.value)}
                                className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0C0D10] px-2.5 py-1.5 text-zinc-900 dark:text-zinc-200 focus:border-zinc-500 focus:outline-none"
                              >
                                {rescueTeams.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.name} ({t.callsign})
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          {incActionMsg && (
                            <div className="border-b border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-5 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
                              {incActionMsg}
                            </div>
                          )}
                          {incActionErr && (
                            <div className="border-b border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-5 py-2.5 text-xs text-red-800 dark:text-red-200">
                              {incActionErr}
                            </div>
                          )}

                          <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
                            {incidents.map((inc) => (
                              <div key={inc.id} className="flex flex-col gap-2 p-5 text-xs">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-mono text-zinc-500 dark:text-zinc-400 capitalize">
                                    {inc.id} · {inc.disasterType}
                                    {inc.isDemo ? ' · Sample Data' : ''}
                                  </span>
                                  <span
                                    className={`font-semibold ${priorityTextClass(inc.priority)}`}
                                  >
                                    {inc.priority} Priority
                                  </span>
                                </div>
                                <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                                  {inc.title}
                                </div>
                                <div className="text-zinc-600 dark:text-zinc-400">
                                  {inc.description}
                                </div>
                                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                                  Area: {inc.areaName} · Hospital Step: {inc.hospitalStatus} ·
                                  Assigned Team: {inc.assignedTeamId ?? 'None yet'}
                                </div>
                                <div className="flex flex-wrap items-center gap-2 pt-1.5">
                                  {inc.coordinatorApproved ? (
                                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400 mr-1">
                                      <CheckCircle2 className="h-3.5 w-3.5" />
                                      Approved ({inc.approvedBy})
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={!canCoordinate}
                                      onClick={() => void handleApproveIncident(inc.id)}
                                      className="rounded-md bg-emerald-700 hover:bg-emerald-800 px-3 py-1.5 font-medium text-white transition-colors disabled:opacity-50"
                                    >
                                      1. Approve Plan (Human Check)
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    disabled={!canCoordinate}
                                    onClick={() => void handleAssignTeam(inc.id)}
                                    className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] px-3 py-1.5 font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors disabled:opacity-50"
                                  >
                                    2. Assign Selected Team
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedIncidentId(inc.id);
                                      setActiveNav('agents');
                                    }}
                                    className="px-2 py-1.5 font-medium text-blue-700 dark:text-blue-400 hover:underline"
                                  >
                                    Open AI Helpers
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 6. EMERGENCY SOS & CHECK-IN */}
                  {activeNav === 'reports' && (
                    <ResidentPortal
                      sosReports={sosReports}
                      canVerify={canCoordinate}
                      token={token}
                      onRefresh={() => fetchBootstrap()}
                    />
                  )}

                  {/* 7. RESCUE TEAMS */}
                  {activeNav === 'teams' && (
                    <RescueTeamPanel
                      teams={rescueTeams}
                      incidents={incidents}
                      hospitals={hospitals}
                      sosReports={sosReports}
                      blockedRoads={blockedRoads}
                      canOperateTeam={canOperateTeam}
                      userTeamId={user?.teamId}
                      token={token}
                      onRefresh={() => fetchBootstrap()}
                    />
                  )}

                  {/* 8. NEARBY HOSPITALS */}
                  {activeNav === 'hospitals' && (
                    <HospitalIntelligencePanel
                      incidents={incidents}
                      selectedIncidentId={selectedIncidentId}
                      onSelectIncident={setSelectedIncidentId}
                      hospitals={hospitals}
                      canCoordinate={canCoordinate}
                      canUpdateTransfer={canOperateTeam}
                      token={token}
                      onRefresh={() => fetchBootstrap()}
                    />
                  )}

                  {/* 9. SUPPLIES & SHELTERS */}
                  {activeNav === 'resources' && (
                    <div className="flex flex-col gap-6">
                      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161A] overflow-hidden">
                        <div className="border-b border-zinc-200 dark:border-zinc-800 px-5 py-3.5">
                          <h2 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                            Rescue Gear, Boats &amp; Relief Supplies
                          </h2>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead>
                              <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#101216] text-zinc-500 dark:text-zinc-400">
                                <th className="py-2.5 pl-5 pr-4 font-medium">Item</th>
                                <th className="py-2.5 pr-4 font-medium">Type</th>
                                <th className="py-2.5 pr-4 font-medium text-right">Ready to Use</th>
                                <th className="py-2.5 pr-4 font-medium text-right">Already Sent</th>
                                <th className="py-2.5 pr-4 font-medium">Storage Location</th>
                                <th className="py-2.5 pr-5 font-medium">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
                              {resources.map((res) => (
                                <tr
                                  key={res.id}
                                  className="text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50/70 dark:hover:bg-zinc-800/30 transition-colors"
                                >
                                  <td className="py-2.5 pl-5 pr-4 font-medium text-zinc-900 dark:text-zinc-100">
                                    {res.name}
                                  </td>
                                  <td className="py-2.5 pr-4 text-zinc-500 dark:text-zinc-400">
                                    {res.category}
                                  </td>
                                  <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                                    {res.quantity - res.allocated} {res.unit}
                                  </td>
                                  <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                                    {res.allocated}
                                  </td>
                                  <td className="py-2.5 pr-4">{res.locationName}</td>
                                  <td className="py-2.5 pr-5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                                    {res.status === 'deployed' ? 'In Use' : 'Available'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161A]">
                        <div className="border-b border-zinc-200 dark:border-zinc-800 px-5 py-3.5">
                          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                            Safe Relief Camps &amp; Shelters
                          </h3>
                        </div>
                        <div className="grid grid-cols-1 divide-y md:grid-cols-2 md:divide-y-0 md:divide-x divide-zinc-200 dark:divide-zinc-800">
                          {shelters.map((s) => (
                            <div key={s.id} className="p-5 text-xs">
                              <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                                {s.status === 'open' ? 'Open Shelter' : s.status}
                                {s.isDemo ? ' · Sample Data' : ''}
                              </div>
                              <div className="mt-1 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                                {s.name}
                              </div>
                              <div className="mt-0.5 text-zinc-500 dark:text-zinc-400">
                                {s.address}
                              </div>
                              <div className="mt-2 text-zinc-700 dark:text-zinc-300">
                                {s.capacityNote}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 10. REPORTS & DOWNLOADS */}
                  {activeNav === 'analytics' && (
                    <AnalyticsAndExports
                      incidents={incidents}
                      sosReports={sosReports}
                      agentRuns={agentRuns}
                      mediaAnalyses={mediaAnalyses}
                      hospitals={hospitals}
                      profiles={profiles}
                      selectedIncidentId={selectedIncidentId}
                      onSelectIncident={setSelectedIncidentId}
                      token={token}
                    />
                  )}

                  {/* 11. ACCOUNT & ACCESS */}
                  {activeNav === 'settings' && (
                    <SettingsAndAuthPanel
                      user={user}
                      token={token}
                      adminClaimed={adminClaimed}
                      envPasscodeActive={envPasscodeActive}
                      retentionDays={data?.retentionDays ?? 30}
                      onAuthSuccess={handleAuthSuccess}
                      onLogout={handleLogout}
                      onRefresh={() => fetchBootstrap()}
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            )}
          </div>
        </main>

        <footer className="border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111317] px-4 py-3 text-[11px] text-zinc-500 dark:text-zinc-400 sm:px-6">
          <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-2">
            <span>Rescue Mesh · Multi-Disaster Assessment &amp; Hospital Coordination</span>
            <span>
              In an immediate life-threatening emergency, call{' '}
              <strong className="font-semibold text-red-700 dark:text-red-400">112</strong>.
            </span>
          </div>
        </footer>
      </div>
    </div>
  );
}
