import React, { useState, useEffect } from 'react';
import { MapContainer, GeoJSON, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useT } from '../lib/i18n';
import { useLiveStates } from '../lib/queries';
import EmbedButton from './ui/EmbedButton';
import SourceNote from './ui/SourceNote';
import { BUTTON, ErrorNote, Panel, PanelHeader, Segmented, Skeleton } from './ui/Panel';

// Fix Leaflet's default marker icon paths in webpack/vite environments
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.7.1/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.7.1/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.7.1/dist/images/marker-shadow.png',
});


const crore = (v) => `₹${((v || 0) / 1e7).toLocaleString('en-IN', { maximumFractionDigits: 0 })} Cr`;
const percent = (v) => `${Math.round(v)}%`;

/** Map layers. Each turns per-state data into one number, with its own formatting and hover detail. */
function buildMetrics({ lsSummary = {}, vsSummary = {}, ngoTotals = {}, news = {} }) {
  const share = (s) => (s && s.candidate_count ? (100 * s.candidates_with_cases) / s.candidate_count : null);
  return [
    {
      id: 'assets', label: 'Candidate assets', note: "Total assets declared by the state's Lok Sabha 2024 candidates",
      value: (st) => lsSummary[st]?.total_assets || null, format: crore,
      detail: (st) => `${lsSummary[st]?.candidate_count || 0} candidates`,
    },
    {
      id: 'ls_cases', label: 'Candidates with cases', note: 'Share of Lok Sabha 2024 candidates declaring pending criminal cases',
      value: (st) => share(lsSummary[st]), format: percent,
      detail: (st) => `${lsSummary[st]?.candidates_with_cases || 0} of ${lsSummary[st]?.candidate_count || 0} candidates`,
    },
    {
      id: 'mla_cases', label: 'MLAs with cases', note: 'Share of MLAs elected in the latest assembly election declaring pending criminal cases',
      value: (st) => share(vsSummary[st]), format: percent,
      detail: (st) => `${vsSummary[st]?.candidates_with_cases || 0} of ${vsSummary[st]?.candidate_count || 0} MLAs`,
    },
    {
      id: 'ngo', label: 'NGO foreign funding', note: 'Foreign contributions declared by NGOs in the state, FY2016-17 to FY2020-21',
      value: (st) => ngoTotals[st] || null, format: crore, detail: () => 'FCRA annual returns',
    },
    {
      id: 'news', label: 'In the news (24 h)',
      note: 'Headlines naming the state in the last 24 hours, from public feeds in English and Indian languages. '
        + 'Counts also reflect which publishers Raven follows',
      value: (st) => news[st] || null, format: (v) => `${v} headline${v === 1 ? '' : 's'}`,
      detail: () => 'Live feeds; exact name matches',
    },
  ];
}

/** Zoom so the whole country (including Ladakh and the islands) is visible. */
function FitToData({ data }) {
  const map = useMap();
  useEffect(() => {
    if (data) map.fitBounds(L.geoJSON(data).getBounds(), { padding: [6, 6] });
  }, [data, map]);
  return null;
}

// Theme ramps from index.css; Leaflet writes these into SVG attributes, where CSS variables work
const SHADES = { high: 'var(--map-3)', mid: 'var(--map-2)', low: 'var(--map-1)', none: 'var(--map-0)' };

export default function IndiaMap({ selectedState, onSelectState, lsSummary, vsSummary, ngoTotals, onShowSeats }) {
  const [geoJsonData, setGeoJsonData] = useState(null);
  const [hoveredState, setHoveredState] = useState(null);
  const [loading, setLoading] = useState(true);
  const [metricId, setMetricId] = useState('assets');
  const t = useT();

  // Load the bundled India GeoJSON (public/india.geojson)
  useEffect(() => {
    setLoading(true);
    fetch(`${import.meta.env.BASE_URL}india.geojson`)
      .then((res) => {
        if (!res.ok) throw new Error('Network response was not ok');
        return res.json();
      })
      .then((data) => {
        // Boundaries follow the Survey of India map; names already match app/states.py
        setGeoJsonData(data);
        setLoading(false);
      })
      .catch((err) => {
        console.error('Failed to load India GeoJSON:', err);
        setLoading(false);
      });
  }, []);

  const { data: liveStates } = useLiveStates(24);
  const metrics = buildMetrics({ lsSummary, vsSummary, ngoTotals, news: liveStates?.states });
  const metric = metrics.find((m) => m.id === metricId);
  const stateNames = geoJsonData ? geoJsonData.features.map((f) => f.properties.name) : [];

  // Colour bands are the lower / middle / upper thirds of states for the chosen layer
  const values = stateNames.map((st) => metric.value(st)).filter((v) => v != null && v > 0).sort((a, b) => a - b);
  const t1 = values[Math.floor(values.length / 3)] || 0;
  const t2 = values[Math.floor((2 * values.length) / 3)] || 0;

  const getStateColor = (stateName) => {
    const v = metric.value(stateName);
    if (v == null || v <= 0) return SHADES.none;
    if (v >= t2) return SHADES.high;
    if (v >= t1) return SHADES.mid;
    return SHADES.low;
  };

  const getStyle = (feature) => {
    const isSelected = selectedState === feature.properties.name;
    return {
      fillColor: getStateColor(feature.properties.name),
      weight: isSelected ? 2.5 : 0.8,
      opacity: 1,
      color: isSelected ? 'var(--map-hover)' : 'var(--map-line)',
      fillOpacity: 1,
    };
  };

  const onEachFeature = (feature, layer) => {
    layer.on({
      mouseover: (e) => {
        setHoveredState(feature.properties.name);
        e.target.setStyle({ weight: 2, color: 'var(--map-hover)' });
        e.target.bringToFront();
      },
      mouseout: (e) => {
        setHoveredState(null);
        e.target.setStyle(getStyle(feature));
      },
      click: () => onSelectState(feature.properties.name),
    });
  };

  const hoveredValue = hoveredState ? metric.value(hoveredState) : null;

  return (
    <Panel className="relative flex flex-col min-h-[480px]">
      <PanelHeader title={t('map.title')} description={`${metric.note}. ${t('map.click')}`}
        actions={<>
          {onShowSeats && <button onClick={onShowSeats} className={BUTTON}>Lok Sabha seats</button>}
          {selectedState && <button onClick={() => onSelectState(null)} className={BUTTON}>{t('map.allIndia')}</button>}
          <EmbedButton id="map" height={640} />
        </>} />

      <Segmented className="mt-4 self-start" label="Map layer" value={metricId} onChange={setMetricId}
        options={metrics.map((m) => [m.id, m.label])} />

      <div className="relative w-full h-[420px] mt-3">
        {loading ? (
          <Skeleton className="absolute inset-0 rounded-xl" />
        ) : geoJsonData ? (
          <MapContainer center={[22.5937, 78.9629]} zoom={4} zoomSnap={0.25} dragging={!L.Browser.mobile} scrollWheelZoom={false} zoomControl={false}
            attributionControl={false} className="w-full h-full" style={{ background: 'transparent' }}>
            <FitToData data={geoJsonData} />
            <GeoJSON
              key={`${metricId}-${selectedState || 'none'}-${values.length}`}
              data={geoJsonData}
              style={getStyle}
              onEachFeature={onEachFeature}
            />
          </MapContainer>
        ) : (
          <ErrorNote className="absolute inset-0">Could not load the map boundaries.</ErrorNote>
        )}

        {hoveredState && (
          <div className="absolute top-2 right-2 panel rounded-lg px-3 py-2 shadow-2xl pointer-events-none z-[1000] text-[12px] max-w-[16rem]">
            <div className="font-semibold text-ink">{hoveredState}</div>
            <div className="num text-ink-2">{hoveredValue != null ? metric.format(hoveredValue) : t('map.noData')}</div>
            <div className="text-faint">{metric.detail(hoveredState)}</div>
          </div>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted">
        {[['high', `${metric.format(t2)} or more`], ['mid', `${metric.format(t1)} – ${metric.format(t2)}`], ['low', `under ${metric.format(t1)}`], ['none', t('map.noData')]].map(([k, label]) => (
          <span key={k} className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm border border-rule" style={{ background: SHADES[k] }} />{label}</span>
        ))}
      </div>
      <SourceNote ids={[{ assets: 'candidates', ls_cases: 'candidates', mla_cases: 'mlas', ngo: 'fcra', news: 'live' }[metricId]]} className="mt-3" />
      <p className="mt-2 text-[12px] text-faint">
        {t('map.credit')}{' '}
        <a href="https://github.com/datameet/maps/tree/master/States" target="_blank" rel="noopener noreferrer" className="underline hover:text-ink">DataMeet</a>.
      </p>
    </Panel>
  );
}
