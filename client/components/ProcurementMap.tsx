import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { useLanguage } from '../contexts/LanguageContext';

export interface MapCentreItem {
  id: string;
  nameEn: string;
  nameTe: string;
  nameHi: string;
  centreType: string;
  latitude: number;
  longitude: number;
  operationalStatus: string;
  district: string;
  distanceKm?: number | null;
  availableSlotsCount?: number;
  estimatedQueueMinutes?: number;
}

interface ProcurementMapProps {
  centres: MapCentreItem[];
  selectedCentreId?: string | null;
  userLat?: number | null;
  userLng?: number | null;
  onSelectCentre?: (centreId: string) => void;
  heightClass?: string;
}

export function ProcurementMap({
  centres,
  selectedCentreId,
  userLat,
  userLng,
  onSelectCentre,
  heightClass = 'h-80',
}: ProcurementMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const { localizedName } = useLanguage();

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialCenter: [number, number] = [16.5062, 80.648];
    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom: 7,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const bounds: L.LatLngTuple[] = [];

    if (typeof userLat === 'number' && typeof userLng === 'number') {
      const userMarker = L.circleMarker([userLat, userLng], {
        radius: 9,
        color: '#1d4ed8',
        fillColor: '#3b82f6',
        fillOpacity: 0.9,
        weight: 3,
      }).bindPopup('<strong>Your Selected / GPS Location</strong>');
      userMarker.addTo(group);
      bounds.push([userLat, userLng]);
    }

    for (const c of centres) {
      const isSelected = c.id === selectedCentreId;
      const color =
        c.operationalStatus === 'OPEN'
          ? '#059669'
          : c.operationalStatus === 'CONGESTED'
            ? '#d97706'
            : '#dc2626';

      const marker = L.circleMarker([c.latitude, c.longitude], {
        radius: isSelected ? 12 : 9,
        color: isSelected ? '#022c22' : '#ffffff',
        fillColor: color,
        fillOpacity: 0.95,
        weight: isSelected ? 3 : 2,
      });

      const title = localizedName(c);
      const distText = c.distanceKm != null ? `${c.distanceKm} km` : c.district;
      marker.bindPopup(
        `<div style="min-width:170px">
          <div style="font-weight:700;color:#064e3b">${title}</div>
          <div style="font-size:12px;color:#475569">${c.centreType} • ${distText}</div>
          <div style="font-size:12px;margin-top:4px">Status: <b>${c.operationalStatus}</b></div>
          <div style="font-size:12px">Queue: ~${c.estimatedQueueMinutes ?? 15} mins • Open Slots: ${c.availableSlotsCount ?? '-'}</div>
        </div>`
      );

      marker.on('click', () => {
        if (onSelectCentre) onSelectCentre(c.id);
      });

      marker.addTo(group);
      bounds.push([c.latitude, c.longitude]);
    }

    if (bounds.length > 0) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 12 });
    }
  }, [centres, selectedCentreId, userLat, userLng, localizedName, onSelectCentre]);

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div ref={containerRef} className={`w-full ${heightClass}`} />
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-4 py-2 text-xs text-slate-600">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" /> OPEN
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-600" /> CONGESTED
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-red-600" /> MAINTENANCE / CLOSED
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-blue-500" /> Farmer Location
          </span>
        </div>
        <span>Map data &copy; OpenStreetMap contributors</span>
      </div>
    </div>
  );
}
