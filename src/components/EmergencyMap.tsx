import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import type { AccidentWithAssignment } from '../lib/api.ts';
import type { AmbulanceRecord, HospitalRecord, ZoneAnalyticsRecord } from '../shared/types.ts';

interface EmergencyMapProps {
  accidents: AccidentWithAssignment[];
  ambulances: AmbulanceRecord[];
  hospitals: HospitalRecord[];
  zones?: ZoneAnalyticsRecord[];
  selectedAccidentId?: number | null;
  onSelectAccident?: (id: number) => void;
  heightClass?: string;
  showHeatZones?: boolean;
  pickLocationMode?: boolean;
  pickedCoords?: { lat: number; lng: number } | null;
  onPickCoords?: (lat: number, lng: number) => void;
  simulatedProgress?: number; // 0 to 1 for live ambulance movement demo
  showFilters?: boolean;
}

const CHENNAI_CENTER: [number, number] = [13.0405, 80.2285];

function severityColor(sev: string): string {
  if (sev === 'critical') return '#DC2626';
  if (sev === 'high') return '#D97706';
  if (sev === 'moderate') return '#38BDF8';
  return '#14B8A6';
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createPinIcon(label: string, bg: string, border: string, shape: 'circle' | 'square' | 'diamond' = 'circle') {
  const radius = shape === 'circle' ? '9999px' : '6px';
  const rotate = shape === 'diamond' ? 'transform:rotate(45deg);' : '';
  const innerRotate = shape === 'diamond' ? 'transform:rotate(-45deg);' : '';
  return L.divIcon({
    className: '',
    html: `<div style="width:26px;height:26px;border-radius:${radius};background:${bg};border:2px solid ${border};display:flex;align-items:center;justify-content:center;box-shadow:0 4px 12px rgba(0,0,0,0.45);${rotate}">
      <span style="font-size:10px;font-weight:700;color:#fff;font-family:'IBM Plex Mono',monospace;${innerRotate}">${escapeHtml(label)}</span>
    </div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    popupAnchor: [0, -14],
  });
}

export function EmergencyMap({
  accidents,
  ambulances,
  hospitals,
  zones = [],
  selectedAccidentId,
  onSelectAccident,
  heightClass = 'h-[500px]',
  showHeatZones = false,
  pickLocationMode = false,
  pickedCoords = null,
  onPickCoords,
  simulatedProgress,
  showFilters = true,
}: EmergencyMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const baseLayerGroupRef = useRef<L.LayerGroup | null>(null);

  const [basemap, setBasemap] = useState<'street' | 'dark' | 'satellite'>('street');
  const [filterAccidents, setFilterAccidents] = useState(true);
  const [filterAmbulances, setFilterAmbulances] = useState(true);
  const [filterHospitals, setFilterHospitals] = useState(true);
  const [filterHeat, setFilterHeat] = useState(showHeatZones);
  const [filterRoutes, setFilterRoutes] = useState(true);

  useEffect(() => {
    setFilterHeat(showHeatZones);
  }, [showHeatZones]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: CHENNAI_CENTER,
      zoom: 12,
      zoomControl: true,
    });

    baseLayerGroupRef.current = L.layerGroup().addTo(map);
    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      baseLayerGroupRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const baseGroup = baseLayerGroupRef.current;
    if (!baseGroup) return;
    baseGroup.clearLayers();

    if (basemap === 'street') {
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: 'Tiles &copy; Esri &mdash; Source: Esri, OpenStreetMap contributors',
          maxZoom: 19,
        },
      ).addTo(baseGroup);
    } else if (basemap === 'satellite') {
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: 'Tiles &copy; Esri &mdash; Imagery',
          maxZoom: 19,
        },
      ).addTo(baseGroup);
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 19,
        },
      ).addTo(baseGroup);
    } else {
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: 'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, OpenStreetMap contributors',
          maxZoom: 16,
        },
      ).addTo(baseGroup);
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 16,
        },
      ).addTo(baseGroup);
    }
  }, [basemap]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !pickLocationMode || !onPickCoords) return;

    const handler = (e: L.LeafletMouseEvent) => {
      onPickCoords(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
    };
    map.on('click', handler);
    return () => {
      map.off('click', handler);
    };
  }, [pickLocationMode, onPickCoords]);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    // 1. Accident-prone heat zone circles
    if (filterHeat && zones.length > 0) {
      for (const z of zones) {
        const radius = Math.max(900, Math.min(2800, z.incidentCount * 650 + z.criticalCount * 400));
        const fillColor = z.coverageGapScore >= 65 ? '#DC2626' : z.coverageGapScore >= 40 ? '#D97706' : '#14B8A6';
        L.circle([z.centerLat, z.centerLng], {
          radius,
          color: fillColor,
          weight: 1,
          opacity: 0.45,
          fillColor,
          fillOpacity: 0.16,
        })
          .bindPopup(
            `<div style="min-width:190px;font-size:12px;">
              <div style="font-weight:600;color:#fff;margin-bottom:4px;">${escapeHtml(z.zone)}</div>
              <div style="color:#94A3B8;">Incidents: <strong style="color:#fff;">${z.incidentCount}</strong> (${z.criticalCount} critical)</div>
              <div style="color:#94A3B8;">Avg TTDC: <strong style="color:#fff;">${z.avgTtdcMin} min</strong></div>
              <div style="color:#94A3B8;">Coverage gap score: <strong style="color:${fillColor};">${z.coverageGapScore}/100</strong></div>
            </div>`,
          )
          .addTo(group);
      }
    }

    // 2. Hospitals
    if (filterHospitals) {
      for (const h of hospitals) {
        const ready = h.traumaBedsAvailable > 0 && h.traumaTeamReady && h.edCapacityPct >= 15;
        const marker = L.marker([h.latitude, h.longitude], {
          icon: createPinIcon('H', ready ? '#0F766E' : '#475569', ready ? '#14B8A6' : '#94A3B8', 'square'),
        });
        marker.bindPopup(
          `<div style="min-width:210px;font-size:12px;">
            <div style="font-weight:600;color:#fff;margin-bottom:2px;">${escapeHtml(h.name)}</div>
            <div style="color:#94A3B8;margin-bottom:6px;">${escapeHtml(h.capabilityLevel)} · ${escapeHtml(h.zone)}</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;font-family:'IBM Plex Mono',monospace;font-size:11px;">
              <span>Trauma: ${h.traumaBedsAvailable}/${h.traumaBedsTotal}</span>
              <span>ICU: ${h.icuBedsAvailable}/${h.icuBedsTotal}</span>
              <span>ED Free: ${h.edCapacityPct}%</span>
              <span>Prep: ${h.prepDelayMinutes}m</span>
            </div>
            <div style="margin-top:6px;font-size:11px;color:${h.bloodBankAvailable ? '#14B8A6' : '#F87171'};">
              Blood Bank: ${h.bloodBankAvailable ? 'Ready' : 'Unavailable'} · Imaging: ${h.imagingAvailable ? 'Ready' : 'Offline'}
            </div>
          </div>`,
        );
        marker.addTo(group);
      }
    }

    // 3. Ambulances
    if (filterAmbulances) {
      for (const a of ambulances) {
        const isAvail = a.status === 'available';
        const isMaint = a.status === 'maintenance';
        const bg = isAvail ? '#0D9488' : isMaint ? '#334155' : '#D97706';
        const border = isAvail ? '#5EEAD4' : isMaint ? '#64748B' : '#FCD34D';
        const marker = L.marker([a.latitude, a.longitude], {
          icon: createPinIcon(a.capability === 'ALS' ? 'A' : 'B', bg, border, 'circle'),
        });
        marker.bindPopup(
          `<div style="min-width:190px;font-size:12px;">
            <div style="font-weight:600;color:#fff;">${escapeHtml(a.unitCode)} · ${escapeHtml(a.callsign)}</div>
            <div style="color:#94A3B8;margin-bottom:4px;">${escapeHtml(a.capability)} · ${escapeHtml(a.status.replace(/_/g, ' '))}</div>
            <div style="font-size:11px;color:#CBD5E1;">Turnout: ${a.mobilisationMinutes} min</div>
            <div style="font-size:11px;color:#94A3B8;margin-top:4px;">Crew: ${escapeHtml(a.crewName)}</div>
          </div>`,
        );
        marker.addTo(group);
      }
    }

    // 4. Accidents
    if (filterAccidents) {
      for (const acc of accidents) {
        const isSelected = acc.id === selectedAccidentId;
        const color = severityColor(acc.severityLevel);
        const marker = L.marker([acc.latitude, acc.longitude], {
          icon: createPinIcon(
            '!',
            acc.status === 'definitive_care' ? '#334155' : color,
            isSelected ? '#FFFFFF' : color,
            'diamond',
          ),
        });
        marker.bindPopup(
          `<div style="min-width:220px;font-size:12px;">
            <div style="font-family:'IBM Plex Mono',monospace;font-size:11px;color:${color};font-weight:600;">${escapeHtml(acc.incidentCode)} · ${escapeHtml(acc.severityLevel.toUpperCase())}</div>
            <div style="font-weight:600;color:#fff;margin:2px 0;">${escapeHtml(acc.locationLabel)}</div>
            <div style="color:#94A3B8;margin-bottom:4px;">${acc.victimCount} victim(s) · ${escapeHtml(acc.status.replace(/_/g, ' '))}</div>
            <div style="font-size:11px;color:#CBD5E1;">${acc.isSimulated ? 'Simulated event' : 'Manual / GPS report'} · Score ${acc.severityScore}/100</div>
            ${acc.estimatedTtdcMin ? `<div style="font-size:11px;color:#14B8A6;margin-top:4px;">Est. TTDC: ${acc.estimatedTtdcMin} min</div>` : ''}
          </div>`,
        );
        marker.on('click', () => {
          onSelectAccident?.(acc.id);
        });
        marker.addTo(group);
      }
    }

    // 5. Selected incident route visualization (Ambulance -> Accident -> Hospital)
    if (filterRoutes && selectedAccidentId) {
      const sel = accidents.find((a) => a.id === selectedAccidentId);
      const asgn = sel?.activeAssignment;
      if (sel && asgn && asgn.ambulance && asgn.hospital) {
        const ambLatLng: [number, number] = [asgn.ambulance.latitude, asgn.ambulance.longitude];
        const accLatLng: [number, number] = [sel.latitude, sel.longitude];
        const hospLatLng: [number, number] = [asgn.hospital.latitude, asgn.hospital.longitude];

        L.polyline([ambLatLng, accLatLng], {
          color: '#D97706',
          weight: 3,
          dashArray: '7, 7',
          opacity: 0.9,
        }).addTo(group);

        L.polyline([accLatLng, hospLatLng], {
          color: '#14B8A6',
          weight: 3.5,
          opacity: 0.95,
        }).addTo(group);

        // Simulated moving ambulance beacon when progress is supplied
        if (typeof simulatedProgress === 'number') {
          const p = Math.max(0, Math.min(1, simulatedProgress));
          let lat = ambLatLng[0];
          let lng = ambLatLng[1];
          if (p <= 0.5) {
            const t = p * 2;
            lat = ambLatLng[0] + (accLatLng[0] - ambLatLng[0]) * t;
            lng = ambLatLng[1] + (accLatLng[1] - ambLatLng[1]) * t;
          } else {
            const t = (p - 0.5) * 2;
            lat = accLatLng[0] + (hospLatLng[0] - accLatLng[0]) * t;
            lng = accLatLng[1] + (hospLatLng[1] - accLatLng[1]) * t;
          }
          L.circleMarker([lat, lng], {
            radius: 9,
            color: '#FFFFFF',
            weight: 2,
            fillColor: '#DC2626',
            fillOpacity: 1,
          }).addTo(group);
        }

        const bounds = L.latLngBounds([ambLatLng, accLatLng, hospLatLng]);
        map.fitBounds(bounds, { padding: [55, 55], maxZoom: 14 });
      } else if (sel) {
        map.panTo([sel.latitude, sel.longitude], { animate: true });
      }
    }

    // 6. Manual picked pin marker
    if (pickedCoords) {
      L.marker([pickedCoords.lat, pickedCoords.lng], {
        icon: createPinIcon('P', '#DC2626', '#FFFFFF', 'circle'),
      }).addTo(group);
    }
  }, [
    accidents,
    ambulances,
    hospitals,
    zones,
    selectedAccidentId,
    filterAccidents,
    filterAmbulances,
    filterHospitals,
    filterHeat,
    filterRoutes,
    pickedCoords,
    simulatedProgress,
    onSelectAccident,
  ]);

  return (
    <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#111926]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-4 py-2.5">
        {showFilters ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { label: 'Incidents', active: filterAccidents, toggle: () => setFilterAccidents((v) => !v) },
              { label: 'Ambulances', active: filterAmbulances, toggle: () => setFilterAmbulances((v) => !v) },
              { label: 'Hospitals', active: filterHospitals, toggle: () => setFilterHospitals((v) => !v) },
              { label: 'Routes', active: filterRoutes, toggle: () => setFilterRoutes((v) => !v) },
              { label: 'Risk Zones', active: filterHeat, toggle: () => setFilterHeat((v) => !v) },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={item.toggle}
                className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  item.active
                    ? 'bg-slate-700 text-white'
                    : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        ) : (
          <div className="text-xs text-slate-400">
            Click map to place incident pin
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          {showFilters && (
            <div className="hidden items-center gap-2 text-xs text-slate-400 xl:flex">
              <span>! Accident</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#14B8A6]">A/B Ambulance</span>
              <span aria-hidden="true">·</span>
              <span className="text-teal-300">H Hospital</span>
            </div>
          )}

          <div className="flex items-center gap-1 rounded-md border border-slate-700 bg-[#0B111B] p-0.5">
            {([
              { id: 'street', label: 'Street' },
              { id: 'dark', label: 'Dark' },
              { id: 'satellite', label: 'Satellite' },
            ] as const).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setBasemap(mode.id)}
                className={`whitespace-nowrap shrink-0 rounded px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                  basemap === mode.id
                    ? 'bg-[#14B8A6] text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div ref={containerRef} className={`${heightClass} w-full ${pickLocationMode ? 'cursor-crosshair' : ''}`} />
    </div>
  );
}
