import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { formatCrore, num } from '../lib/format';
import { usePartyScoreboard } from '../lib/queries';
import { partyColour } from '../lib/parties';
import SourceNote from './ui/SourceNote';
import { ErrorNote, INPUT, Panel, PanelHeader, SkeletonRows, TABLE, TABLE_WRAP, TD, TH } from './ui/Panel';

const COLUMNS = [
  { key: 'party', label: 'Party', align: 'left' },
  { key: 'bonds_amount', label: 'Electoral bonds received', fmt: (v) => (v ? formatCrore(v, 0) : '—') },
  { key: 'mps_2024', label: 'MPs won 2024' },
  { key: 'rajya_sabha', label: 'Rajya Sabha members' },
  { key: 'ls_candidates', label: 'LS 2024 candidates' },
  { key: 'ls_candidates_with_cases_pct', label: 'Candidates declaring cases',
    fmt: (v, r) => <Share pct={v} count={r.ls_candidates_with_cases} of={r.ls_candidates} /> },
  { key: 'avg_mp_assets', label: 'Avg MP assets', fmt: (v) => (v ? formatCrore(v, 1) : '—') },
  { key: 'mlas', label: 'MLAs elected' },
  { key: 'mlas_with_cases_pct', label: 'MLAs declaring cases',
    fmt: (v, r) => <Share pct={v} count={r.mlas_with_cases} of={r.mlas} /> },
];

const SMALL_BASE = 10;   // below this many people a percentage says little, so it is greyed

/** "46.3%" with "111 of 240" under it, so a share is never read without its base. */
function Share({ pct, count, of }) {
  if (pct == null) return '—';
  return (
    <span className={of < SMALL_BASE ? 'text-faint' : undefined}>
      {pct}%<span className="block text-[12px] text-faint whitespace-nowrap">{num(count)} of {num(of)}</span>
    </span>
  );
}

/** Every party side by side across bonds, Parliament and assemblies. */
export default function PartyScoreboard({ onOpenParty }) {
  const { data = [], isLoading, isError, refetch } = usePartyScoreboard();
  const [sort, setSort] = useState({ key: 'mps_2024', desc: true });
  const [query, setQuery] = useState('');

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = data.filter((r) => !q || r.party.toLowerCase().includes(q) || r.party_id.toLowerCase().includes(q));
    return [...filtered].sort((a, b) => {
      const x = a[sort.key] ?? -1;
      const y = b[sort.key] ?? -1;
      const c = typeof x === 'string' ? x.localeCompare(y) : x - y;
      return sort.desc ? -c : c;
    });
  }, [data, sort, query]);

  return (
    <Panel className="flex flex-col gap-5">
      <PanelHeader
        title="Parties"
        description={<>
          Money in (electoral bonds encashed April 2019 – January 2024) next to representation (2024 Lok Sabha, Rajya Sabha, elected
          MLAs) and self-declared affidavits. “Declaring cases” means pending criminal cases declared, not convictions.
          Post-split factions are separate parties. Select a party for its profile.
        </>}
        actions={<div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-faint" aria-hidden="true" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter parties" aria-label="Filter parties"
            className={`${INPUT} pl-9`} />
        </div>} />

      <div className={TABLE_WRAP}>
        <table className={TABLE}>
          <thead>
            <tr>
              {COLUMNS.map((c) => {
                const active = sort.key === c.key;
                return (
                  <th key={c.key} className={`${TH} ${c.align === 'left' ? 'text-left sticky left-0 z-10' : 'text-right'} !whitespace-normal align-bottom`}
                    aria-sort={active ? (sort.desc ? 'descending' : 'ascending') : undefined}>
                    <button onClick={() => setSort((s) => ({ key: c.key, desc: s.key === c.key ? !s.desc : c.key !== 'party' }))}
                      className={`inline-flex items-end gap-1 hover:text-ink ${c.align === 'left' ? '' : 'flex-row-reverse text-right'} ${active ? 'text-ink' : ''}`}>
                      {c.label}
                      <span className={`text-[10px] ${active ? '' : 'invisible'}`} aria-hidden="true">{sort.desc ? '▼' : '▲'}</span>
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={COLUMNS.length} className="px-3"><SkeletonRows rows={12} /></td></tr>
            ) : isError ? (
              <tr><td colSpan={COLUMNS.length}><ErrorNote onRetry={refetch}>Could not load parties.</ErrorNote></td></tr>
            ) : rows.map((r) => (
              <tr key={r.party_id} onClick={() => onOpenParty(r.party_id)} className="group cursor-pointer hover:bg-subtle/60">
                {COLUMNS.map((c) => (
                  <td key={c.key} className={`${TD} ${c.align === 'left' ? 'text-left sticky left-0 bg-surface group-hover:bg-subtle' : 'text-right num text-ink-2'}`}>
                    {c.key === 'party' ? (
                      <span className="flex items-start gap-2 min-w-[12rem]">
                        <span className="w-2 h-2 mt-1.5 rounded-full flex-shrink-0" style={{ background: partyColour(r.party_id) }} aria-hidden="true" />
                        <span>
                          <span className="font-semibold text-ink group-hover:underline">{r.party}</span>
                          {r.party !== r.party_id && <span className="ml-1.5 text-[12px] text-faint">{r.party_id}</span>}
                        </span>
                      </span>
                    ) : c.fmt ? c.fmt(r[c.key], r) : (r[c.key] || 0).toLocaleString('en-IN')}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[12px] text-faint">{rows.length} parties with at least one MP or MLA, or electoral bond receipts. Percentages based on fewer than {SMALL_BASE} people are greyed.</p>
      <SourceNote ids={['electoral_bonds', 'candidates', 'mlas', 'rajya_sabha']} />
    </Panel>
  );
}
