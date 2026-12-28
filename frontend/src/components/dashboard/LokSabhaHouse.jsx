import { useMemo, useState } from 'react';
import { formatCrore, num, pct } from '../../lib/format';
import { useLokSabhaSeats } from '../../lib/queries';
import { OTHER_PARTY, PARTY_COLOURS, partyColour } from '../../lib/parties';
import { ErrorNote, Panel, PanelHeader, Segmented, Skeleton } from '../ui/Panel';
import SourceNote from '../ui/SourceNote';

const ROWS = 12;
const INNER = 0.36;          // inner radius as a share of the outer one
const NO_DATA = 'rgb(var(--c-subtle-2))';
const CRORE = 1e7;

/** Seat centres for a hemicycle of n seats, ordered left to right so consecutive seats sit together. */
function hemicycle(n) {
  const radii = Array.from({ length: ROWS }, (_, i) => INNER + ((1 - INNER) * i) / (ROWS - 1));
  const total = radii.reduce((s, r) => s + r, 0);
  const counts = radii.map((r) => Math.floor((n * r) / total));
  // Hand the seats lost to rounding to the outer rows
  for (let i = ROWS - 1, left = n - counts.reduce((s, c) => s + c, 0); left > 0; i = (i - 1 + ROWS) % ROWS, left -= 1) counts[i] += 1;
  const seats = [];
  radii.forEach((r, row) => {
    const k = counts[row];
    for (let j = 0; j < k; j += 1) {
      const a = Math.PI - (Math.PI * j) / (k - 1);
      seats.push({ a, r, x: r * Math.cos(a), y: r * Math.sin(a) });
    }
  });
  return seats.sort((p, q) => q.a - p.a || p.r - q.r);
}

const MODES = [['party', 'Party'], ['cases', 'Criminal cases'], ['assets', 'Assets']];

const LEGEND = {
  cases: [['rgb(var(--c-neg))', 'Declared pending criminal cases'], ['rgb(var(--c-rule-strong))', 'None declared']],
  assets: [['var(--map-3)', '₹10 crore or more'], ['var(--map-2)', '₹1 crore to ₹10 crore'], ['var(--map-1)', 'Under ₹1 crore']],
};

function fill(mode, w) {
  if (!w) return NO_DATA;
  if (mode === 'party') return partyColour(w.party_id);
  if (mode === 'cases') return w.criminal_cases > 0 ? 'rgb(var(--c-neg))' : 'rgb(var(--c-rule-strong))';
  if (w.assets == null) return NO_DATA;
  return w.assets >= 10 * CRORE ? 'var(--map-3)' : w.assets >= CRORE ? 'var(--map-2)' : 'var(--map-1)';
}

/** All 543 seats of the 18th Lok Sabha, grouped by party, coloured by what each winner declared in their affidavit. */
export default function LokSabhaHouse({ onOpenMp }) {
  const { data: seatMap, isLoading, isError, refetch } = useLokSabhaSeats();
  const [mode, setMode] = useState('party');
  const [hover, setHover] = useState(null);

  const { seats, parties, totals } = useMemo(() => {
    const list = Object.values(seatMap || {});
    const byParty = {};
    list.forEach((s) => { const id = s.winner?.party_id || '—'; (byParty[id] ||= []).push(s); });
    // Largest parties first; independents and seats without a winner on file last
    const order = Object.keys(byParty).sort((a, b) => (a === '—') - (b === '—') || (a === 'IND') - (b === 'IND') || byParty[b].length - byParty[a].length);
    const ordered = order.flatMap((id) => byParty[id].sort((a, b) => a.state.localeCompare(b.state) || a.constituency.localeCompare(b.constituency)));
    const pos = hemicycle(ordered.length);
    const withWinner = list.filter((s) => s.winner);
    const stat = (rows) => ({
      seats: rows.length,
      cases: rows.filter((s) => s.winner?.criminal_cases > 0).length,
      crore: rows.filter((s) => s.winner?.assets >= CRORE).length,
      ten: rows.filter((s) => s.winner?.assets >= 10 * CRORE).length,
    });
    return {
      seats: ordered.map((s, i) => ({ ...s, ...pos[i] })),
      parties: order.filter((id) => id !== '—').map((id) => ({ id, name: byParty[id][0].winner.party, ...stat(byParty[id]) })),
      totals: { ...stat(withWinner), all: list.length },
    };
  }, [seatMap]);

  const top = parties.slice(0, 8);
  const otherSeats = parties.slice(8).reduce((s, p) => s + p.seats, 0);
  const R = 1 / (ROWS - 1) * (1 - INNER) * 0.42;   // dot radius, a little under half the row spacing
  const h = hover?.winner;

  const headline = mode === 'party'
    ? <><span className="figure text-[34px] font-semibold">{num(totals.all)}</span><span className="block text-[13px] text-muted">seats · {parties.length} parties and independents</span></>
    : mode === 'cases'
      ? <><span className="figure text-[34px] font-semibold text-neg">{pct((100 * totals.cases) / (totals.seats || 1))}</span><span className="block text-[13px] text-muted">{num(totals.cases)} of {num(totals.seats)} MPs declared pending criminal cases</span></>
      : <><span className="figure text-[34px] font-semibold">{pct((100 * totals.crore) / (totals.seats || 1))}</span><span className="block text-[13px] text-muted">{num(totals.crore)} of {num(totals.seats)} MPs declared ₹1 crore or more</span></>;

  return (
    <Panel>
      <PanelHeader title="Who sits in the Lok Sabha"
        description="Every seat won in June 2024, grouped by party, largest first. Switch the colouring to see what the winners declared in their election affidavits. Select a seat for that MP's record."
        actions={<Segmented label="Colour seats by" value={mode} onChange={setMode} options={MODES} />} />
      {isError ? <ErrorNote onRetry={refetch}>Could not load the seats.</ErrorNote> : isLoading ? (
        <Skeleton className="mt-6 w-full aspect-[2/1] max-h-[420px]" />
      ) : (
        <div className="mt-4 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-8 relative">
            <svg viewBox={`${-1 - R} ${-1 - R} ${2 + 2 * R} ${1 + 2 * R}`} className="w-full h-auto" role="img"
              aria-label={`Lok Sabha seats coloured by ${MODES.find((m) => m[0] === mode)[1].toLowerCase()}`}
              onMouseLeave={() => setHover(null)}>
              {seats.map((s) => (
                <circle key={`${s.state}|${s.constituency}`} cx={s.x} cy={-s.y} r={R} fill={fill(mode, s.winner)}
                  stroke={hover === s ? 'rgb(var(--c-ink))' : 'none'} strokeWidth={R * 0.45}
                  className="cursor-pointer transition-[fill] duration-300"
                  onMouseEnter={() => setHover(s)}
                  onClick={() => (s.mp_id ? onOpenMp(s.mp_id) : s.winner?.source_url && window.open(s.winner.source_url, '_blank', 'noopener'))}>
                  <title>{s.winner ? `${s.winner.name}, ${s.constituency} (${s.state}) · ${s.winner.party}` : `${s.constituency}: no winner on file`}</title>
                </circle>
              ))}
            </svg>
            {/* The middle of the arc: the hovered seat, or the headline figure for this colouring */}
            <div className="absolute inset-x-0 bottom-0 flex justify-center pointer-events-none">
              <div className="w-[34%] text-center pb-1" aria-live="polite">
                {h ? (
                  <>
                    <span className="block font-serif text-[15px] sm:text-[17px] leading-tight font-semibold text-ink">{h.name}</span>
                    <span className="block text-[12px] text-muted mt-0.5">{hover.constituency}, {hover.state}</span>
                    <span className="block text-[12px] text-ink-2">{h.party_id} · {h.criminal_cases > 0 ? <span className="text-neg">{h.criminal_cases} case{h.criminal_cases === 1 ? '' : 's'}</span> : 'no cases'} · {h.assets != null ? formatCrore(h.assets, 1) : 'assets not on file'}</span>
                  </>
                ) : <span className="hidden sm:block leading-tight">{headline}</span>}
              </div>
            </div>
          </div>

          <div className="lg:col-span-4 min-w-0">
            <div className="sm:hidden mb-4">{headline}</div>
            {mode !== 'party' && (
              <ul className="flex flex-wrap gap-x-4 gap-y-1 mb-3 text-[12px] text-muted">
                {LEGEND[mode].map(([c, label]) => <li key={label} className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full" style={{ background: c }} />{label}</li>)}
              </ul>
            )}
            <table className="w-full text-[13px]">
              <thead>
                <tr className="text-left text-[12px] text-faint border-b border-rule">
                  <th className="font-normal py-1.5">Party</th>
                  <th className="font-normal py-1.5 text-right">Seats</th>
                  {mode !== 'party' && <th className="font-normal py-1.5 pl-4 text-right whitespace-nowrap">{mode === 'cases' ? 'With cases' : '₹1 Cr+'}</th>}
                </tr>
              </thead>
              <tbody>
                {top.map((p) => (
                  <tr key={p.id} className="border-b border-rule">
                    <td className="py-1.5 pr-2 max-sm:w-full max-sm:max-w-0">
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: PARTY_COLOURS[p.id] || OTHER_PARTY }} />
                        <span className="truncate text-ink" title={p.name}>{p.name}</span>
                      </span>
                    </td>
                    <td className="py-1.5 num text-right text-ink-2">{p.seats}</td>
                    {mode !== 'party' && (
                      <td className="py-1.5 pl-4 num text-right whitespace-nowrap">
                        <span className={mode === 'cases' ? 'text-neg' : 'text-ink'}>{mode === 'cases' ? p.cases : p.crore}</span>
                        <span className="text-faint inline-block w-11">{pct((100 * (mode === 'cases' ? p.cases : p.crore)) / p.seats)}</span>
                      </td>
                    )}
                  </tr>
                ))}
                {otherSeats > 0 && (
                  <tr><td className="py-1.5 text-muted">{parties.length - top.length} others</td><td className="py-1.5 num text-right text-ink-2">{otherSeats}</td>{mode !== 'party' && <td />}</tr>
                )}
              </tbody>
            </table>
            <p className="mt-3 text-[12px] text-faint">
              Criminal cases are pending cases the candidate declared, not convictions. Assets are as declared, for the
              candidate, spouse and dependants.
            </p>
          </div>
        </div>
      )}
      <SourceNote ids={['candidates']} className="mt-4" />
    </Panel>
  );
}
