import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ExternalLink } from 'lucide-react';
import { axisCrore, formatCrore } from '../lib/format';
import { partyColour } from '../lib/parties';
import { useDonorProfile } from '../lib/queries';
import InTheNews from './live/InTheNews';
import ProfileSheet, { CHART_AXIS, ChartTip, SHEET_ROW, SheetSection } from './ui/ProfileSheet';

/** Monthly encashment totals, with every event month present so reference lines have an x position. */
function monthlySeries(profile) {
  const totals = {};
  profile.monthly_encashments.forEach(({ month, amount }) => {
    totals[month] = (totals[month] || 0) + amount;
  });
  profile.events.forEach((e) => {
    const month = e.event_date.slice(0, 7);
    totals[month] = totals[month] || 0;
  });
  // Continuous month axis: months with no encashments are shown as zero, not skipped
  const months = Object.keys(totals).sort();
  if (!months.length) return [];
  const series = [];
  let [y, m] = months[0].split('-').map(Number);
  const last = months[months.length - 1];
  for (;;) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    series.push({ month: key, crore: +((totals[key] || 0) / 1e7).toFixed(2) });
    if (key >= last) break;
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return series;
}

export default function DonorProfile({ donorId, onClose, onOpenParty }) {
  const { data: p, isLoading, isError, refetch } = useDonorProfile(donorId);
  if (donorId == null) return null;
  const series = p ? monthlySeries(p) : [];

  return (
    <ProfileSheet onClose={onClose} kicker="Electoral bond purchaser" title={p?.name} isLoading={isLoading} isError={isError || (!isLoading && !p)}
      onRetry={refetch} errorText="Could not load this purchaser."
      subtitle={p && <>
        <span className="num font-semibold text-ink">{formatCrore(p.total_amount)}</span> across {p.bond_count.toLocaleString('en-IN')} encashed bonds
        {p.industry && p.industry !== 'Unknown' && ` · ${p.industry}`}
      </>}>
      {p && <>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <SheetSection title="Received by" className="lg:col-span-1">
            {p.by_party.map((row) => (
              <button key={row.party_id} onClick={() => onOpenParty?.(row.party_id)} className="group w-full text-left py-1.5">
                <span className="flex justify-between gap-3 text-[13px]">
                  <span className="text-ink group-hover:underline">{row.party_name}</span>
                  <span className="num text-ink font-semibold whitespace-nowrap">{formatCrore(row.amount)}</span>
                </span>
                <span className="block h-1.5 bg-subtle rounded-sm mt-1 overflow-hidden">
                  <span className="block h-full rounded-sm" style={{ width: `${(100 * row.amount) / p.total_amount}%`, background: partyColour(row.party_id) }} />
                </span>
              </button>
            ))}
          </SheetSection>

          <SheetSection title="Encashed by month" note={`₹ crore. ${p.note}`} className="lg:col-span-2">
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={series} margin={{ top: 16, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="rgb(var(--c-rule))" vertical={false} />
                  <XAxis dataKey="month" tick={CHART_AXIS} tickLine={false} axisLine={{ stroke: 'rgb(var(--c-rule-strong))' }} minTickGap={24} />
                  <YAxis tick={CHART_AXIS} tickLine={false} axisLine={false} width={44} tickFormatter={axisCrore} />
                  <Tooltip cursor={{ fill: 'rgb(var(--c-subtle))' }} content={(t) => <ChartTip {...t} render={(d) => (
                    <><div className="font-semibold text-ink">{d.month}</div><div className="num">₹{d.crore.toLocaleString('en-IN')} Cr encashed</div></>
                  )} />} />
                  <Bar dataKey="crore" fill="rgb(var(--c-accent))" radius={[2, 2, 0, 0]} isAnimationActive={false} />
                  {p.events.map((e) => (
                    <ReferenceLine key={e.id} x={e.event_date.slice(0, 7)} stroke="rgb(var(--c-warn))" strokeDasharray="4 3"
                      label={{ value: e.event_type, position: 'top', fill: 'rgb(var(--c-warn))', fontSize: 11 }} />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </SheetSection>
        </div>

        {p.events.length > 0 && (
          <SheetSection title="Sourced events" note="Court orders, searches, contract awards and similar events from cited sources, on the same timeline as the encashments.">
            {p.events.map((e) => (
              <a key={e.id} href={e.source_url} target="_blank" rel="noopener noreferrer" className={`${SHEET_ROW} group items-start`}>
                <span>
                  <span className="text-[12px] font-semibold text-warn">{e.event_type}</span>
                  <span className="text-[12px] text-faint ml-2">{e.event_date}</span>
                  <span className="block text-ink group-hover:underline">{e.description}</span>
                </span>
                <span className="text-[12px] text-accent flex items-center gap-1 flex-shrink-0">{e.source_name || 'Source'} <ExternalLink className="w-3 h-3" aria-hidden="true" /></span>
              </a>
            ))}
          </SheetSection>
        )}

        <SheetSection title={`Lok Sabha questions naming this company (${p.questions_naming?.length || 0})`}
          note="Exact name matches in question titles only. Asking about a company says nothing about the member's relationship with it.">
          {p.questions_naming?.length ? (
            <div className="max-h-72 overflow-y-auto pr-1">
              {p.questions_naming.map((q) => (
                <a key={q.id} href={q.official_url} target="_blank" rel="noopener noreferrer" className={`${SHEET_ROW} group flex-col !items-start gap-0.5`}>
                  <span className="text-ink group-hover:underline">{q.title}</span>
                  <span className="text-[12px] text-faint">{q.date} · {q.ministry} · {q.representative}</span>
                </a>
              ))}
            </div>
          ) : <p className="text-[13px] text-muted">No question titles name this company.</p>}
        </SheetSection>

        <InTheNews kind="purchaser" refId={p.id} />

        <SheetSection title="Spellings in the SBI data"
          note={'Spellings are merged when they differ only in spacing, punctuation, "&/AND" or the legal suffix, or when the source cut a long name short.'}>
          <ul>
            {p.spellings_in_source.map((s) => (
              <li key={s.raw_name} className={SHEET_ROW}>
                <span className="font-mono text-[12px] text-ink-2 break-all">{s.raw_name}</span>
                <span className="num text-[12px] text-faint flex-shrink-0">{s.bond_count.toLocaleString('en-IN')} bonds bought</span>
              </li>
            ))}
          </ul>
        </SheetSection>
      </>}
    </ProfileSheet>
  );
}
