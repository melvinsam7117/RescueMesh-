import L from 'leaflet';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Layers, MapPin, Search } from 'lucide-react';
import type {
  BlockedRoad,
  DisasterType,
  Hospital,
  Incident,
  MediaAnalysis,
  PriorityLevel,
  RescueTeam,
  Shelter,
  SosReport,
} from '../types/rescue.ts';

export type MapLayerKey =
  | 'incidents'
  | 'affectedAreas'
  | 'sosReports'
  | 'verificationRequired'
  | 'victimObservations'
  | 'damagedBuildings'
  | 'blockedRoads'
  | 'hospitals'
  | 'shelters'
  | 'rescueTeams'
  | 'candidateRoutes';

interface DisasterMapProps {
  incidents: Incident[];
  sosReports: SosReport[];
  mediaAnalyses: MediaAnalysis[];
  blockedRoads: BlockedRoad[];
  hospitals: Hospital[];
  shelters: Shelter[];
  rescueTeams: RescueTeam[];
  selectedIncidentId?: string | null;
  onSelectIncident?: (id: string) => void;
  pickMode?: boolean;
  pickedCoords?: { lat: number; lng: number } | null;
  onPickCoords?: (lat: number, lng: number) => void;
  compact?: boolean;
}

const LAYER_LABELS: Record<MapLayerKey, { label: string; color: string }> = {
  incidents: { label: 'Active Emergencies', color: '#DC2626' },
  affectedAreas: { label: 'Affected Areas (800m)', color: '#EA580C' },
  sosReports: { label: 'SOS Reports', color: '#D97706' },
  verificationRequired: { label: 'Needs Double-Check', color: '#CA8A04' },
  victimObservations: { label: 'Person Observations (Unconfirmed)', color: '#DB2777' },
  damagedBuildings: { label: 'Damaged Buildings', color: '#E11D48' },
  blockedRoads: { label: 'Blocked Roads', color: '#B91C1C' },
  hospitals: { label: 'Hospitals', color: '#059669' },
  shelters: { label: 'Relief Shelters', color: '#0369A1' },
  rescueTeams: { label: 'Rescue Teams', color: '#4338CA' },
  candidateRoutes: { label: 'Candidate Routes (Unverified)', color: '#52525B' },
};

function makeCircleIcon(color: string, label: string): L.DivIcon {
  return L.divIcon({
    className: 'rm-map-pin',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:9999px;background:${color};border:2px solid #ffffff;color:#fff;font-weight:600;font-size:9px;font-family:JetBrains Mono,monospace;box-shadow:0 2px 6px rgba(0,0,0,0.3);">${label}</div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  });
}

export function DisasterMap({
  incidents,
  sosReports,
  mediaAnalyses,
  blockedRoads,
  hospitals,
  shelters,
  rescueTeams,
  selectedIncidentId,
  onSelectIncident,
  pickMode = false,
  pickedCoords = null,
  onPickCoords,
  compact = false,
}: DisasterMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const pickMarkerRef = useRef<L.Marker | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [disasterFilter, setDisasterFilter] = useState<DisasterType | 'all'>('all');
  const [priorityFilter, setPriorityFilter] = useState<PriorityLevel | 'all'>('all');
  const [showLayerPanel, setShowLayerPanel] = useState(!compact);
  const [selectedDetail, setSelectedDetail] = useState<{
    category: string;
    title: string;
    subtitle: string;
    coords: string;
    accuracy: string;
    source: string;
    timestamp: string;
    isDemo: boolean;
    extra?: string;
  } | null>(null);

  const [enabledLayers, setEnabledLayers] = useState<Record<MapLayerKey, boolean>>({
    incidents: true,
    affectedAreas: true,
    sosReports: true,
    verificationRequired: true,
    victimObservations: true,
    damagedBuildings: true,
    blockedRoads: true,
    hospitals: true,
    shelters: true,
    rescueTeams: true,
    candidateRoutes: true,
  });

  const filteredIncidents = useMemo(() => {
    return incidents.filter((inc) => {
      if (disasterFilter !== 'all' && inc.disasterType !== disasterFilter) return false;
      if (priorityFilter !== 'all' && inc.priority !== priorityFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          inc.title.toLowerCase().includes(q) ||
          inc.areaName.toLowerCase().includes(q) ||
          inc.id.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [incidents, disasterFilter, priorityFilter, searchQuery]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [10.1076, 76.3516],
      zoom: compact ? 12 : 13,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, [compact]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const handleClick = (e: L.LeafletMouseEvent) => {
      if (!pickMode || !onPickCoords) return;
      onPickCoords(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
    };
    map.on('click', handleClick);
    return () => {
      map.off('click', handleClick);
    };
  }, [pickMode, onPickCoords]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (pickMarkerRef.current) {
      pickMarkerRef.current.remove();
      pickMarkerRef.current = null;
    }
    if (pickedCoords) {
      const marker = L.marker([pickedCoords.lat, pickedCoords.lng], {
        icon: makeCircleIcon('#0369A1', 'PIN'),
      }).addTo(map);
      pickMarkerRef.current = marker;
      map.panTo([pickedCoords.lat, pickedCoords.lng]);
    }
  }, [pickedCoords]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedIncidentId) return;
    const target = incidents.find((i) => i.id === selectedIncidentId);
    if (target && target.latitude !== null && target.longitude !== null) {
      map.setView([target.latitude, target.longitude], 13, { animate: true });
    }
  }, [selectedIncidentId, incidents]);

  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    for (const inc of filteredIncidents) {
      if (inc.latitude === null || inc.longitude === null) continue;
      if (enabledLayers.affectedAreas) {
        L.circle([inc.latitude, inc.longitude], {
          radius: 800,
          color: '#EA580C',
          weight: 1.5,
          dashArray: '5,5',
          fillColor: '#EA580C',
          fillOpacity: 0.12,
        }).addTo(group);
      }
      if (enabledLayers.incidents) {
        const color =
          inc.priority === 'Critical'
            ? '#DC2626'
            : inc.priority === 'High'
            ? '#EA580C'
            : '#D97706';
        const marker = L.marker([inc.latitude, inc.longitude], {
          icon: makeCircleIcon(color, inc.disasterType.slice(0, 3).toUpperCase()),
        }).addTo(group);

        marker.on('click', () => {
          onSelectIncident?.(inc.id);
          setSelectedDetail({
            category: `${inc.disasterType.charAt(0).toUpperCase() + inc.disasterType.slice(1)} Incident · ${inc.priority}`,
            title: inc.title,
            subtitle: inc.areaName,
            coords: `${inc.latitude?.toFixed(5)}, ${inc.longitude?.toFixed(5)}`,
            accuracy:
              inc.locationAccuracyM !== null ? `±${inc.locationAccuracyM}m` : 'Unknown accuracy',
            source: inc.locationSource,
            timestamp: inc.updatedAt,
            isDemo: inc.isDemo,
            extra: inc.description,
          });
        });
      }
    }

    for (const sos of sosReports) {
      if (sos.latitude === null || sos.longitude === null) continue;
      const isVerify = sos.status === 'requires_verification' || sos.status === 'duplicate';
      if (isVerify && !enabledLayers.verificationRequired) continue;
      if (!isVerify && !enabledLayers.sosReports) continue;

      const marker = L.marker([sos.latitude, sos.longitude], {
        icon: makeCircleIcon(isVerify ? '#CA8A04' : '#D97706', isVerify ? '?' : 'SOS'),
      }).addTo(group);
      marker.on('click', () => {
        setSelectedDetail({
          category: isVerify ? 'SOS — Needs Double-Check' : 'SOS Report',
          title: `${sos.id} (${sos.disasterType})`,
          subtitle: `Status: ${sos.status}`,
          coords: `${sos.latitude?.toFixed(5)}, ${sos.longitude?.toFixed(5)}`,
          accuracy:
            sos.locationAccuracyM !== null ? `±${sos.locationAccuracyM}m` : 'Unknown accuracy',
          source: sos.locationSource,
          timestamp: sos.createdAt,
          isDemo: sos.isDemo,
          extra: sos.message,
        });
      });
    }

    for (const med of mediaAnalyses) {
      if (med.gnssLat === null || med.gnssLng === null) continue;
      const hasPerson = med.detections.some((d) => d.objectClass === 'person');
      const hasDamagedBuilding = med.detections.some(
        (d) => d.objectClass === 'building' || d.objectClass === 'damaged_structure'
      );

      if (hasPerson && enabledLayers.victimObservations) {
        const m = L.marker([med.gnssLat + 0.0012, med.gnssLng - 0.0008], {
          icon: makeCircleIcon('#DB2777', 'OBS'),
        }).addTo(group);
        m.on('click', () => {
          setSelectedDetail({
            category: 'Unconfirmed Person Observation',
            title: `Visual detection in ${med.filename}`,
            subtitle: `Location status: ${med.georefStatus}`,
            coords: `${med.gnssLat?.toFixed(5)}, ${med.gnssLng?.toFixed(5)}`,
            accuracy: 'Approximate camera area (not exact person position)',
            source: med.aiProvider,
            timestamp: med.createdAt,
            isDemo: med.isDemo,
            extra: 'People spotted in photos are NOT confirmed disaster victims until checked by a human.',
          });
        });
      }

      if (hasDamagedBuilding && enabledLayers.damagedBuildings) {
        const m = L.marker([med.gnssLat - 0.001, med.gnssLng + 0.001], {
          icon: makeCircleIcon('#E11D48', 'DMG'),
        }).addTo(group);
        m.on('click', () => {
          setSelectedDetail({
            category: `Visible Building Damage (${med.damageLevel})`,
            title: `Observation from ${med.filename}`,
            subtitle: `Location status: ${med.georefStatus}`,
            coords: `${med.gnssLat?.toFixed(5)}, ${med.gnssLng?.toFixed(5)}`,
            accuracy: 'Approximate camera area',
            source: med.aiProvider,
            timestamp: med.createdAt,
            isDemo: med.isDemo,
            extra: med.damageSummary,
          });
        });
      }
    }

    if (enabledLayers.blockedRoads) {
      for (const road of blockedRoads) {
        if (road.coordinates.length < 2) continue;
        const poly = L.polyline(road.coordinates, {
          color: '#B91C1C',
          weight: 5,
          opacity: 0.9,
        }).addTo(group);
        poly.on('click', () => {
          setSelectedDetail({
            category: 'Blocked Road Segment',
            title: road.name,
            subtitle: `Status: ${road.status}`,
            coords: `${road.coordinates[0][0].toFixed(4)}, ${road.coordinates[0][1].toFixed(4)}`,
            accuracy: 'Reported road segment',
            source: road.isDemo ? 'DEMO DATA Road Report' : 'Field / Coordinator Report',
            timestamp: road.createdAt,
            isDemo: road.isDemo,
            extra: road.reason,
          });
        });
      }
    }

    if (enabledLayers.hospitals) {
      for (const hosp of hospitals) {
        if (
          searchQuery.trim() &&
          !hosp.name.toLowerCase().includes(searchQuery.toLowerCase()) &&
          !hosp.address.toLowerCase().includes(searchQuery.toLowerCase())
        ) {
          continue;
        }
        const m = L.marker([hosp.latitude, hosp.longitude], {
          icon: makeCircleIcon('#059669', 'H'),
        }).addTo(group);
        m.on('click', () => {
          setSelectedDetail({
            category: 'Hospital Facility',
            title: hosp.name,
            subtitle: hosp.address,
            coords: `${hosp.latitude.toFixed(5)}, ${hosp.longitude.toFixed(5)}`,
            accuracy: 'Verified facility pin',
            source: hosp.availabilitySource,
            timestamp: hosp.lastUpdated,
            isDemo: hosp.isDemo,
            extra: `Beds: ${hosp.bedAvailability ?? 'Availability not verified'} · Ambulances: ${
              hosp.ambulanceAvailability ?? 'Availability not verified'
            }`,
          });
        });
      }
    }

    if (enabledLayers.shelters) {
      for (const shl of shelters) {
        const m = L.marker([shl.latitude, shl.longitude], {
          icon: makeCircleIcon('#0369A1', 'SHL'),
        }).addTo(group);
        m.on('click', () => {
          setSelectedDetail({
            category: 'Relief Shelter',
            title: shl.name,
            subtitle: shl.address,
            coords: `${shl.latitude.toFixed(5)}, ${shl.longitude.toFixed(5)}`,
            accuracy: 'Facility coordinate',
            source: shl.isDemo ? 'DEMO DATA Shelter Registry' : 'District Registry',
            timestamp: new Date().toISOString(),
            isDemo: shl.isDemo,
            extra: shl.capacityNote,
          });
        });
      }
    }

    for (const team of rescueTeams) {
      if (enabledLayers.rescueTeams) {
        const m = L.marker([team.latitude, team.longitude], {
          icon: makeCircleIcon('#4338CA', 'TM'),
        }).addTo(group);
        m.on('click', () => {
          setSelectedDetail({
            category: `Rescue Team · ${team.taskStatus}`,
            title: team.name,
            subtitle: team.specialty,
            coords: `${team.latitude.toFixed(5)}, ${team.longitude.toFixed(5)}`,
            accuracy: team.isDemo ? 'DEMO staging coordinate' : 'Team check-in coordinate',
            source: team.isDemo ? 'DEMO DATA Team Dispatch' : 'Team Status Check-in',
            timestamp: team.updatedAt,
            isDemo: team.isDemo,
            extra: `Equipment: ${team.equipment.join(', ')}`,
          });
        });
      }

      if (enabledLayers.candidateRoutes && team.assignedIncidentId) {
        const inc = incidents.find((i) => i.id === team.assignedIncidentId);
        if (inc && inc.latitude !== null && inc.longitude !== null) {
          const routeLine = L.polyline(
            [
              [team.latitude, team.longitude],
              [inc.latitude, inc.longitude],
            ],
            {
              color: '#52525B',
              weight: 2.5,
              dashArray: '8, 6',
              opacity: 0.85,
            }
          ).addTo(group);
          routeLine.on('click', () => {
            setSelectedDetail({
              category: 'Candidate Response Route (Unverified)',
              title: `${team.callsign} -> ${inc.id}`,
              subtitle: 'Straight-line staging vector — NOT verified passable',
              coords: `${team.latitude.toFixed(4)}, ${team.longitude.toFixed(4)}`,
              accuracy: 'Advisory routing line only',
              source: 'Rescue Route & Team Advisor',
              timestamp: new Date().toISOString(),
              isDemo: team.isDemo,
              extra: 'Do not assume this route is safe without local road clearance.',
            });
          });
        }
      }
    }
  }, [
    filteredIncidents,
    sosReports,
    mediaAnalyses,
    blockedRoads,
    hospitals,
    shelters,
    rescueTeams,
    enabledLayers,
    incidents,
    onSelectIncident,
    searchQuery,
  ]);

  const handleSearchPan = () => {
    const map = mapRef.current;
    if (!map || !searchQuery.trim()) return;
    const q = searchQuery.toLowerCase();
    const matchIncident = incidents.find(
      (i) =>
        (i.title.toLowerCase().includes(q) || i.areaName.toLowerCase().includes(q)) &&
        i.latitude !== null &&
        i.longitude !== null
    );
    if (matchIncident && matchIncident.latitude !== null && matchIncident.longitude !== null) {
      map.setView([matchIncident.latitude, matchIncident.longitude], 14);
      return;
    }
    const matchHospital = hospitals.find((h) => h.name.toLowerCase().includes(q));
    if (matchHospital) {
      map.setView([matchHospital.latitude, matchHospital.longitude], 14);
    }
  };

  return (
    <div className="overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161A]">
      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 dark:border-zinc-800 px-4 py-3">
          <div className="flex flex-1 min-w-[220px] items-center gap-2">
            <div className="relative flex-1 max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSearchPan()}
                placeholder="Search area, case ID, or hospital..."
                className="w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0C0D10] py-1.5 pl-8 pr-3 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:border-zinc-500 dark:focus:border-zinc-400 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={handleSearchPan}
              className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
            >
              Find on Map
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by disaster type"
              value={disasterFilter}
              onChange={(e) => setDisasterFilter(e.target.value as DisasterType | 'all')}
              className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0C0D10] px-2.5 py-1.5 text-xs text-zinc-800 dark:text-zinc-200 focus:border-zinc-500 focus:outline-none"
            >
              <option value="all">All Disasters</option>
              <option value="flood">Floods</option>
              <option value="landslide">Landslides</option>
              <option value="earthquake">Earthquakes</option>
              <option value="cyclone">Cyclones</option>
              <option value="wildfire">Wildfires</option>
              <option value="drought">Droughts</option>
            </select>
            <select
              aria-label="Filter by priority"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as PriorityLevel | 'all')}
              className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0C0D10] px-2.5 py-1.5 text-xs text-zinc-800 dark:text-zinc-200 focus:border-zinc-500 focus:outline-none"
            >
              <option value="all">All Priorities</option>
              <option value="Critical">Critical</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
              <option value="Requires verification">Needs Double-Check</option>
            </select>
            <button
              type="button"
              onClick={() => setShowLayerPanel((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                showLayerPanel
                  ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                  : 'border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1F26] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              Layers
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-4">
        <div
          className={`flex flex-col bg-zinc-100 dark:bg-[#101216] ${
            showLayerPanel && !compact ? 'lg:col-span-3' : 'lg:col-span-4'
          }`}
        >
          {pickMode && (
            <div className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#181A1F] px-3.5 py-2 text-xs text-zinc-700 dark:text-zinc-300 flex items-center gap-2">
              <MapPin className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>Tap anywhere on the map to drop your location pin.</span>
            </div>
          )}
          <div
            ref={containerRef}
            className={compact ? 'h-[280px] w-full' : 'h-[490px] w-full'}
          />
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14161A] px-4 py-2 text-[11px] text-zinc-500 dark:text-zinc-400">
            <span>OpenStreetMap · Click any marker to inspect location details</span>
            <span className="font-mono text-amber-700 dark:text-amber-400">
              DEMO DATA markers labelled in details
            </span>
          </div>
        </div>

        {showLayerPanel && !compact && (
          <div className="flex flex-col border-t border-zinc-200 dark:border-zinc-800 lg:border-t-0 lg:border-l bg-white dark:bg-[#14161A]">
            <div className="p-4">
              <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 mb-2.5">
                Map Layers &amp; Legend
              </h3>
              <div className="flex flex-col gap-0.5">
                {(Object.keys(LAYER_LABELS) as MapLayerKey[]).map((key) => {
                  const cfg = LAYER_LABELS[key];
                  return (
                    <label
                      key={key}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded px-2 py-1 text-xs text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800/60 transition-colors"
                    >
                      <span className="flex items-center gap-2">
                        <span
                          className="inline-block h-2.5 w-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: cfg.color }}
                        />
                        <span>{cfg.label}</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={enabledLayers[key]}
                        onChange={(e) =>
                          setEnabledLayers((prev) => ({ ...prev, [key]: e.target.checked }))
                        }
                        className="h-3.5 w-3.5 accent-zinc-900 dark:accent-zinc-100"
                      />
                    </label>
                  );
                })}
              </div>
            </div>

            {selectedDetail && (
              <div className="border-t border-zinc-200 dark:border-zinc-800 p-4 bg-zinc-50/60 dark:bg-[#101216]">
                <div className="text-[11px] font-medium text-blue-700 dark:text-blue-400">
                  {selectedDetail.category}
                  {selectedDetail.isDemo ? ' · DEMO DATA' : ''}
                </div>
                <div className="mt-1 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {selectedDetail.title}
                </div>
                <div className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  {selectedDetail.subtitle}
                </div>
                {selectedDetail.extra && (
                  <p className="mt-2 text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                    {selectedDetail.extra}
                  </p>
                )}
                <dl className="mt-2.5 space-y-1 border-t border-zinc-200 dark:border-zinc-800 pt-2 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                  <div>Coords: {selectedDetail.coords}</div>
                  <div>Accuracy: {selectedDetail.accuracy}</div>
                  <div>Source: {selectedDetail.source}</div>
                  <div>Updated: {new Date(selectedDetail.timestamp).toLocaleString()}</div>
                </dl>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
