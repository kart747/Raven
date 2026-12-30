import { useContext, useEffect, useMemo, useState } from 'react';
import { GeoJSON, MapContainer, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { formatCrore, plural } from '../lib/format';
import { useLokSabhaSeats, useMapShapes } from '../lib/queries';
import { LangContext } from '../lib/i18n';
import EmbedButton from './ui/EmbedButton';
import SourceNote from './ui/SourceNote';
import { OTHER_PARTY, PARTY_COLOURS, partyColour } from '../lib/parties';
import { BUTTON, ErrorNote, Panel, PanelHeader, Segmented, Skeleton } from './ui/Panel';

const NONE = 'var(--map-0)';
const RAMP = ['var(--map-1)', 'var(--map-2)', 'var(--map-3)'];
const CASES = { none: 'var(--map-1)', some: '#e0a03a', many: '#c4382b' };

function FitToData({ data }) {
  const map = useMap();
  useEffect(() => {
    if (data) map.fitBounds(L.geoJSON(data).getBounds(), { padding: [6, 6] });
  }, [data, map]);
  return null;
}

const LAYERS = [
  { id: 'party', label: 'Winning party' },
  { id: 'cases', label: 'Winner declared cases' },
  { id: 'assets', label: 'Winner assets' },
  { id: 'field', label: 'Candidates contesting' },
];

/** Lok Sabha 2024 at constituency level. */
export default function SeatMap({ onOpenMp, onShowStates }) {
  const lang = useContext(LangContext);
  const seatShapes = useMapShapes('india-pc.geojson');
  const stateShapes = useMapShapes('india.geojson');
  const seatsGeo = seatShapes.data;
  const statesGeo = stateShapes.data;
  const retryShapes = () => [seatShapes, stateShapes].forEach((q) => { if (q.isError) q.refetch(); });
  const { data: seats = {} } = useLokSabhaSeats();
  const [layer, setLayer] = useState('party');
  const [hover, setHover] = useState(null);

  const seatOf = (f) => (f.properties.seat ? seats[`${f.properties.state}|${f.properties.seat}`] : null);

  // Tertile thresholds for numeric layers
  const bands = useMemo(() => {
    const vals = (fn) => Object.values(seats).map(fn).filter((v) => v != null).sort((a, b) => a - b);
    const cut = (v) => [v[Math.floor(v.length / 3)] || 0, v[Math.floor((2 * v.length) / 3)] || 0];
    return { assets: cut(vals((s) => s.winner?.assets)), field: cut(vals((s) => s.candidates)) };
  }, [seats]);

  const partyCounts = useMemo(() => {
    const c = {};
    Object.values(seats).forEach((s) => { if (s.winner) c[s.winner.party_id] = (c[s.winner.party_id] || 0) + 1; });
    return Object.entries(c).sort((a, b) => b[1] - a[1]);
  }, [seats]);
  const partyName = (id) => Object.values(seats).find((s) => s.winner?.party_id === id)?.winner.party || id;

  const shade = (s) => {
    if (!s?.winner) return NONE;
    const ramp = (v, [t1, t2]) => (v >= t2 ? RAMP[2] : v >= t1 ? RAMP[1] : RAMP[0]);
    if (layer === 'party') return partyColour(s.winner.party_id);
    if (layer === 'cases') return s.winner.criminal_cases >= 5 ? CASES.many : s.winner.criminal_cases > 0 ? CASES.some : CASES.none;
    if (layer === 'assets') return ramp(s.winner.assets, bands.assets);
    return ramp(s.candidates, bands.field);
  };

  const style = (f) => ({ fillColor: shade(seatOf(f)), fillOpacity: 1, color: 'var(--map-line)', weight: 0.4 });
  const onEach = (f, l) => {
    l.on({
      mouseover: (e) => { setHover(f); e.target.setStyle({ weight: 2, color: 'var(--map-hover)' }); e.target.bringToFront(); },
      mouseout: (e) => { setHover(null); e.target.setStyle(style(f)); },
      click: () => {
        const s = seatOf(f);
        if (s?.mp_id) onOpenMp(s.mp_id);
        else if (s?.winner?.source_url) window.open(s.winner.source_url, '_blank', 'noopener');
      },
    });
  };

  const h = hover ? seatOf(hover) : null;
  const legend = layer === 'party'
    ? [...partyCounts.filter(([id]) => PARTY_COLOURS[id]).slice(0, 10).map(([id, n]) => [PARTY_COLOURS[id], `${id} ${n}`]), [OTHER_PARTY, 'Others']]
    : layer === 'cases' ? [[CASES.many, '5 or more cases'], [CASES.some, '1–4 cases'], [CASES.none, 'None declared']]
      : layer === 'assets' ? [[RAMP[2], `${formatCrore(bands.assets[1], 0)} or more`], [RAMP[1], 'Middle third'], [RAMP[0], `Under ${formatCrore(bands.assets[0], 0)}`]]
        : [[RAMP[2], `${bands.field[1]} or more candidates`], [RAMP[1], 'Middle third'], [RAMP[0], `Under ${bands.field[0]} candidates`]];

  return (
    <Panel className="relative flex flex-col min-h-[480px]">
      <PanelHeader title="Lok Sabha 2024: 543 seats"
        description="Each seat's 2024 winner, from affidavits on MyNeta. Select a seat for its MP."
        actions={<>
          {onShowStates && <button onClick={onShowStates} className={BUTTON}>States map</button>}
          <EmbedButton id="seats" height={720} />
        </>} />
      <Segmented className="mt-4 self-start" label="Map layer" value={layer} onChange={setLayer} options={LAYERS.map((l) => [l.id, l.label])} />

      <div className="relative w-full h-[540px] mt-3">
        {seatsGeo && statesGeo ? (
          <MapContainer center={[22.6, 79]} zoom={4} zoomSnap={0.25} dragging={!L.Browser.mobile} scrollWheelZoom={true} attributionControl={false}
            className="w-full h-full" style={{ background: 'transparent' }}>
            <FitToData data={statesGeo} />
            <GeoJSON key={`${layer}-${Object.keys(seats).length}`} data={seatsGeo} style={style} onEachFeature={onEach} />
            {/* Official state boundaries on top, for outline only */}
            <GeoJSON data={statesGeo} interactive={false} style={{ fill: false, color: 'var(--map-hover)', weight: 0.8, opacity: 0.55 }} />
          </MapContainer>
        ) : seatShapes.isError || stateShapes.isError ? (
          <ErrorNote onRetry={retryShapes} className="absolute inset-0">Could not load the map boundaries.</ErrorNote>
        ) : (
          <Skeleton className="absolute inset-0 rounded-xl" />
        )}
        {hover && (
          <div className="absolute top-2 right-2 panel rounded-lg px-3 py-2 shadow-2xl pointer-events-none z-[1000] text-[12px] max-w-[20rem]">
            <div className="flex justify-between gap-3">
              <strong className="text-ink">
                {lang === 'hi' && hover.properties.name_hi ? hover.properties.name_hi : hover.properties.name}
                <span className="text-muted font-normal">, {hover.properties.state}</span>
              </strong>
            </div>
            {h?.winner ? (
              <div className="mt-1 text-ink-2">
                <div className="font-semibold">{h.winner.name}</div>
                <div>{h.winner.party}</div>
                <div className="num">{formatCrore(h.winner.assets, 1)} declared · <span className={h.winner.criminal_cases ? 'text-neg' : ''}>{plural(h.winner.criminal_cases, 'pending case')} declared</span></div>
                <div className="text-faint">{plural(h.candidates, 'candidate')} contested</div>
              </div>
            ) : (
              <div className="mt-1 text-muted">No match for this outline in the 2024 data{hover.properties.redrawn ? ` (seat redrawn, ${hover.properties.redrawn})` : ''}.</div>
            )}
            {hover.properties.redrawn && h?.winner && (
              <div className="mt-0.5 text-warn">Outline predates the {hover.properties.redrawn}; approximate.</div>
            )}
          </div>
        )}
      </div>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted">
        {legend.map(([c, label]) => (
          <span key={label} className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm border border-rule" style={{ background: c }} />{label}</span>
        ))}
      </div>
      <SourceNote ids={['candidates']} className="mt-3" />
      <p className="mt-2 text-[12px] text-faint">
        Seat boundaries: DataMeet (CC0), 2008 delimitation; Assam (2023) and J&amp;K (2022) seats were later redrawn.
        State outlines as per the Survey of India map.
      </p>
    </Panel>
  );
}
