import { ExternalLink } from 'lucide-react';
import { formatCrore } from '../lib/format';
import { partyColour } from '../lib/parties';
import { useDonorProfile } from '../lib/queries';
import InTheNews from './live/InTheNews';
import ColumnChart from './ui/ColumnChart';
import SourceNote from './ui/SourceNote';
import ProfileSheet, { SHEET_ROW, SheetSection } from './ui/ProfileSheet';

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
            <ColumnChart data={series.map((m) => ({ label: m.month, value: m.crore, tip: `${m.month}: ₹${m.crore.toLocaleString('en-IN')} Cr encashed` }))}
              showValues={false} height={200} format={(v) => `₹${Math.round(v).toLocaleString('en-IN')} Cr`} tickEvery={Math.max(1, Math.ceil(series.length / 7))}
              tickFormat={(m) => new Date(`${m}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' })}
              markers={p.events.map((e) => ({ label: e.event_date.slice(0, 7), text: e.event_type }))}
              ariaLabel="Bonds encashed each month, ₹ crore" />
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
                <a key={q.id} href={q.official_url || undefined} target="_blank" rel="noopener noreferrer" className={`${SHEET_ROW} group flex-col !items-start gap-0.5`}>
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
        <SourceNote ids={['electoral_bonds', 'questions']} />
      </>}
    </ProfileSheet>
  );
}
