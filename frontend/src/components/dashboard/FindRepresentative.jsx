import { useState } from 'react';
import { Search } from 'lucide-react';
import { useDebounced, useSearch } from '../../lib/queries';
import { INPUT } from '../ui/Panel';

const EXAMPLES = ['Varanasi', 'Thiruvananthapuram', 'Mahua Moitra', 'Guntur'];

/** Type a constituency or a name and go straight to that representative's record. */
export default function FindRepresentative({ onOpenMp, onOpenCandidate, onOpenRs }) {
  const [q, setQ] = useState('');
  const query = useDebounced(q.trim(), 250);
  const { data, isFetching } = useSearch(query);
  const ready = query.length >= 2 && data;

  const results = ready ? [
    ...(data.mps?.items || []).map((m) => ({ key: `mp-${m.id}`, role: 'Lok Sabha MP', name: m.name, place: `${m.constituency}, ${m.state}`, party: m.party, open: () => onOpenMp(m.id) })),
    ...(data.candidates?.items || []).filter((c) => c.is_winner && !c.election?.startsWith('Lok Sabha'))
      .map((c) => ({ key: `mla-${c.id}`, role: 'MLA', name: c.name, place: `${c.constituency}, ${c.state}`, party: c.election, open: () => onOpenCandidate(c.id) })),
    ...(data.rajya_sabha?.items || []).map((r) => ({ key: `rs-${r.id}`, role: 'Rajya Sabha', name: r.name, place: r.state, party: r.party, open: () => onOpenRs(r.id) })),
  ].slice(0, 8) : [];

  return (
    <section aria-labelledby="find-title" className="bg-subtle -mx-4 sm:mx-0 px-4 sm:px-8 py-7 sm:rounded-2xl">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5">
          <h2 id="find-title" className="font-serif text-[24px] font-semibold text-ink leading-tight">Who represents you?</h2>
          <p className="mt-2 text-[14px] text-ink-2">
            Type your constituency or a representative's name to see what they declared when they stood for election,
            their record in Parliament, and what the news says about them.
          </p>
        </div>
        <div className="lg:col-span-7">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-5 h-5 text-faint" aria-hidden="true" />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Constituency or representative"
              placeholder="Constituency, MP or MLA" className={`${INPUT} h-12 pl-11 text-[16px] bg-surface`} />
          </div>
          {!ready ? (
            <p className="mt-3 text-[13px] text-muted">
              Try{' '}
              {EXAMPLES.map((e, i) => (
                <span key={e}>
                  <button onClick={() => setQ(e)} className="link">{e}</button>{i < EXAMPLES.length - 1 ? ', ' : ''}
                </span>
              ))}
            </p>
          ) : results.length === 0 ? (
            <p className="mt-3 text-[13px] text-muted">{isFetching ? 'Searching…' : `No MP, MLA or Rajya Sabha member matches “${query}”.`}</p>
          ) : (
            <ul className={`mt-2 bg-surface border border-rule rounded-xl overflow-hidden ${isFetching ? 'opacity-70' : ''}`}>
              {results.map((r) => (
                <li key={r.key} className="border-b border-rule last:border-0">
                  <button onClick={r.open} className="group w-full text-left px-4 py-2.5 flex items-baseline gap-3">
                    <span className="flex-1 min-w-0">
                      <span className="block truncate text-[14px] font-semibold text-ink group-hover:underline">{r.name}</span>
                      <span className="block truncate text-[12px] text-muted">{r.place}{r.party ? ` · ${r.party}` : ''}</span>
                    </span>
                    <span className="text-[12px] text-faint whitespace-nowrap">{r.role}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
