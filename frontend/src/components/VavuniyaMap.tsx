import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { APIProvider, Map as GoogleMap, Marker } from '@vis.gl/react-google-maps';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Search,
  X,
  Compass,
  Maximize2,
  Minimize2,
  ArrowRight,
  Users,
  MapPin,
  Layers
} from 'lucide-react';
import type { Team, Player, Tournament } from '../types';
import { api } from '../api/client';

interface VavuniyaMapProps {
  teams: Team[];
  players: Player[];
  tournaments: Tournament[];
  selectedPinId: string;
  onSelectPin: (teamId: string) => void;
  onOpenTeam: (teamId: string) => void;
}

const VAVUNIYA_CENTER = { lat: 8.7514, lng: 80.4971 };

export function VavuniyaMap({
  teams,
  players,
  tournaments,
  selectedPinId,
  onSelectPin,
  onOpenTeam
}: VavuniyaMapProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All Teams');
  const [expanded, setExpanded] = useState(false);
  const [mapStyle, setMapStyle] = useState<'roadmap' | 'satellite'>('roadmap');
  const [googleApiKey, setGoogleApiKey] = useState<string>(
    () => (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string) || ''
  );

  // Load saved Google Maps API key from backend settings
  useEffect(() => {
    api
      .getSettingsConfig()
      .then((res) => {
        if (res.googleMapsApiKey) {
          setGoogleApiKey(res.googleMapsApiKey);
        }
      })
      .catch(() => {});
  }, []);

  const filteredTeams = useMemo(() => {
    const q = search.trim().toLowerCase();
    return teams.filter((team) => {
      const matchesQ =
        !q ||
        team.name.toLowerCase().includes(q) ||
        team.area.toLowerCase().includes(q) ||
        team.ground.toLowerCase().includes(q);
      if (!matchesQ) return false;
      if (filter === 'Top Ranked') return team.rank <= 4;
      if (filter === 'Ongoing Tournaments') {
        return tournaments.some((t) => t.status === 'Ongoing' && t.participatingIds.includes(team.id));
      }
      return true;
    });
  }, [teams, search, filter, tournaments]);

  const selectedTeam = teams.find((t) => t.id === selectedPinId) || filteredTeams[0] || teams[0];
  const selectedSquadCount = selectedTeam ? players.filter((p) => p.teamId === selectedTeam.id).length : 0;

  // Leaflet real map instance (used when Google Maps API key is not configured yet)
  const leafletContainerRef = useRef<HTMLDivElement | null>(null);
  const leafletMapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (googleApiKey || !leafletContainerRef.current) return;

    if (!leafletMapRef.current) {
      const map = L.map(leafletContainerRef.current, {
        center: [VAVUNIYA_CENTER.lat, VAVUNIYA_CENTER.lng],
        zoom: 12,
        zoomControl: false
      });
      leafletMapRef.current = map;
      markersLayerRef.current = L.layerGroup().addTo(map);
    }

    const map = leafletMapRef.current;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }

    const tileUrl =
      mapStyle === 'satellite'
        ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
        : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

    tileLayerRef.current = L.tileLayer(tileUrl, {
      maxZoom: 19,
      attribution: mapStyle === 'satellite' ? 'Esri Satellite' : '© OpenStreetMap'
    }).addTo(map);

    return () => {};
  }, [googleApiKey, mapStyle]);

  // Sync Leaflet markers with filteredTeams & selectedPinId
  useEffect(() => {
    if (googleApiKey || !leafletMapRef.current || !markersLayerRef.current) return;
    const layer = markersLayerRef.current;
    layer.clearLayers();

    filteredTeams.forEach((team) => {
      const isSelected = team.id === selectedPinId;
      const squadCount = players.filter((p) => p.teamId === team.id).length;

      const badgeInner = team.logoUrl
        ? `<img src="${team.logoUrl.replace(/"/g, '&quot;')}" alt="" style="width:26px;height:26px;border-radius:9999px;object-fit:cover;background:#fff;" />`
        : `<div style="width:26px;height:26px;border-radius:9999px;background:${team.accent || '#0A8442'};color:#fff;font-weight:800;font-size:10px;display:flex;align-items:center;justify-content:center;">${team.shortCode}</div>`;

      const iconHtml = `
        <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);cursor:pointer;">
          <div style="background:#fff;border-radius:9999px;padding:3px;box-shadow:0 6px 18px rgba(15,23,42,0.28);border:2px solid ${
            isSelected ? '#0A8442' : '#ffffff'
          };display:flex;align-items:center;gap:5px;padding-right:8px;">
            ${badgeInner}
            <span style="font-family:Plus Jakarta Sans,sans-serif;font-size:10px;font-weight:800;color:#0f172a;white-space:nowrap;max-width:110px;overflow:hidden;text-overflow:ellipsis;">
              ${team.name}
            </span>
          </div>
          <div style="width:2px;height:8px;background:#0f172a;"></div>
        </div>
      `;

      const marker = L.marker([team.lat || VAVUNIYA_CENTER.lat, team.lng || VAVUNIYA_CENTER.lng], {
        icon: L.divIcon({
          html: iconHtml,
          className: '',
          iconSize: [0, 0]
        })
      });

      marker.on('click', () => {
        onSelectPin(team.id);
        leafletMapRef.current?.flyTo([team.lat || VAVUNIYA_CENTER.lat, team.lng || VAVUNIYA_CENTER.lng], 14, {
          duration: 0.6
        });
      });

      marker.addTo(layer);
    });
  }, [googleApiKey, filteredTeams, selectedPinId, players, onSelectPin]);

  // Resize Leaflet when expanded changes
  useEffect(() => {
    if (leafletMapRef.current) {
      setTimeout(() => leafletMapRef.current?.invalidateSize(), 320);
    }
  }, [expanded]);

  const resetDistrictView = () => {
    if (leafletMapRef.current) {
      if (filteredTeams.length > 0) {
        const bounds = L.latLngBounds(
          filteredTeams.map((t) => [t.lat || VAVUNIYA_CENTER.lat, t.lng || VAVUNIYA_CENTER.lng] as [number, number])
        );
        leafletMapRef.current.fitBounds(bounds, { padding: [50, 50], maxZoom: 13 });
      } else {
        leafletMapRef.current.flyTo([VAVUNIYA_CENTER.lat, VAVUNIYA_CENTER.lng], 12, { duration: 0.6 });
      }
    }
  };

  return (
    <motion.section
      layout
      className={`relative bg-mapDark rounded-[26px] ${
        expanded ? 'h-[540px] sm:h-[620px]' : 'h-[360px] sm:h-[420px]'
      } overflow-hidden shadow-card border border-slate-800/40 transition-all duration-300`}
    >
      {/* 1. Official Google Maps JS API when API Key is provided */}
      {googleApiKey ? (
        <div className="w-full h-full">
          <APIProvider apiKey={googleApiKey}>
            <GoogleMap
              defaultCenter={VAVUNIYA_CENTER}
              defaultZoom={12}
              mapTypeId={mapStyle === 'satellite' ? 'hybrid' : 'roadmap'}
              disableDefaultUI={false}
              className="w-full h-full"
            >
              {filteredTeams.map((team) => (
                <Marker
                  key={team.id}
                  position={{ lat: team.lat || VAVUNIYA_CENTER.lat, lng: team.lng || VAVUNIYA_CENTER.lng }}
                  title={`${team.name} — ${team.ground}`}
                  onClick={() => onSelectPin(team.id)}
                />
              ))}
            </GoogleMap>
          </APIProvider>
        </div>
      ) : (
        /* 2. Real Interactive Map of Vavuniya District (Immediate out-of-the-box) */
        <div ref={leafletContainerRef} className="w-full h-full z-10" />
      )}

      {/* Top-Left Search & Filter */}
      <div className="absolute top-3 left-3 right-14 sm:top-4 sm:left-4 sm:right-auto z-30 flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2">
        <div className="flex items-center gap-2 bg-white/95 backdrop-blur-sm rounded-full px-3.5 h-9 sm:h-10 shadow-pill border border-slate-200/80 w-full sm:w-60">
          <Search className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-400 shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search club or ground..."
            className="w-full bg-transparent text-xs font-semibold text-slate-800 placeholder-slate-400 focus:outline-none"
          />
          {search && (
            <button type="button" onClick={() => setSearch('')} className="text-slate-400 hover:text-slate-700">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="relative inline-flex items-center self-start bg-white/95 backdrop-blur-sm rounded-full px-3 h-8 sm:h-10 shadow-pill border border-slate-200/80">
          <span className="text-[11px] font-medium text-slate-400 mr-1.5">Show:</span>
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="bg-transparent text-[11px] sm:text-xs font-bold text-slate-800 focus:outline-none pr-1 cursor-pointer"
          >
            <option value="All Teams">All Teams ({teams.length})</option>
            <option value="Top Ranked">Top Ranked</option>
            <option value="Ongoing Tournaments">In Tournaments</option>
          </select>
        </div>
      </div>

      {/* Top-Right Map Layer, Fit, Expand */}
      <div className="absolute top-3 right-3 sm:top-4 sm:right-4 z-30 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setMapStyle((s) => (s === 'roadmap' ? 'satellite' : 'roadmap'))}
          title="Toggle Street / Satellite Map"
          className="hidden sm:inline-flex items-center gap-1.5 h-10 px-3.5 rounded-full bg-white/95 hover:bg-white text-slate-800 text-xs font-bold shadow-pill border border-slate-200/80"
        >
          <Layers className="w-3.5 h-3.5 text-brand-500" />
          {mapStyle === 'roadmap' ? 'Satellite' : 'Street'}
        </button>

        {!googleApiKey && (
          <button
            type="button"
            onClick={resetDistrictView}
            title="Fit Vavuniya District"
            className="hidden sm:inline-flex items-center gap-1.5 h-10 px-3.5 rounded-full bg-white/95 hover:bg-white text-slate-800 text-xs font-bold shadow-pill border border-slate-200/80"
          >
            <Compass className="w-3.5 h-3.5 text-brand-500" />
            Fit District
          </button>
        )}

        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className="w-10 h-10 rounded-full bg-white hover:bg-slate-50 text-slate-800 flex items-center justify-center shadow-pill border border-slate-200/80"
        >
          {expanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
      </div>

      {/* Bottom-Left Selected Club Quick Card */}
      <AnimatePresence mode="wait">
        {selectedTeam && (
          <motion.div
            key={selectedTeam.id}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            className="flex absolute bottom-3 left-3 right-3 sm:right-auto sm:bottom-4 sm:left-4 z-30 items-center justify-between gap-2.5 sm:gap-3 bg-slate-900/90 backdrop-blur-md text-white pl-2.5 pr-2 py-2 rounded-2xl border border-white/10 shadow-xl"
          >
            {selectedTeam.logoUrl ? (
              <img
                src={selectedTeam.logoUrl}
                alt={selectedTeam.name}
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl object-cover bg-white shrink-0"
              />
            ) : (
              <div
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center font-extrabold text-xs text-white shrink-0"
                style={{ backgroundColor: selectedTeam.accent }}
              >
                {selectedTeam.shortCode}
              </div>
            )}
            <div className="text-xs min-w-0 flex-1">
              <div className="font-extrabold flex items-center gap-1.5">
                <span className="truncate">{selectedTeam.name}</span>
                <span className="text-[10px] font-bold text-brand-400 shrink-0">#{selectedTeam.rank}</span>
              </div>
              <div className="text-[10px] sm:text-[11px] text-slate-300 flex items-center gap-1.5 truncate">
                <span className="inline-flex items-center gap-1 truncate">
                  <MapPin className="w-3 h-3 text-brand-400 shrink-0" />
                  <span className="truncate">{selectedTeam.ground}</span>
                </span>
                <span className="hidden sm:inline">•</span>
                <span className="hidden sm:inline-flex items-center gap-1 shrink-0">
                  <Users className="w-3 h-3 text-brand-400" />
                  {selectedSquadCount} players
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onOpenTeam(selectedTeam.id)}
              className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-[11px] font-bold inline-flex items-center gap-1 transition-colors shrink-0"
            >
              Inspect <ArrowRight className="w-3 h-3" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
}
