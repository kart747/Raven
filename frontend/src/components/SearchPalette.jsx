import { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, Search, X } from 'lucide-react';
import { useDebounced, useSearch } from '../lib/queries';
import { useT } from '../lib/i18n';

const GROUPS = [
  { key: 'in_the_news', label: 'In the news' },
  { key: 'parties', label: 'Parties' },
  { key: 'purchasers', label: 'Bond purchasers' },
  { key: 'candidates', label: 'Candidates and MLAs' },
  { key: 'ngos', label: 'NGOs' },
  { key: 'mps', label: 'Lok Sabha MPs' },
  { key: 'rajya_sabha', label: 'Rajya Sabha members' },
  { key: 'questions', label: 'Lok Sabha questions' },
];

function describe(group, item) {
  switch (group) {
    case 'parties': return { title: item.name, sub: item.id };
    case 'purchasers': return { title: item.name };
    case 'candidates': return { title: item.name, sub: `${item.constituency}, ${item.state} · ${item.election || ''}${item.is_winner ? ' · won' : ''}` };
    case 'ngos': return { title: item.name, sub: `${item.state} · FCRA ${item.fcra_registration_number}` };
    case 'mps': return { title: item.name, sub: `${item.constituency}, ${item.state} · ${item.party}` };
    case 'rajya_sabha': return { title: item.name, sub: `${item.state} · ${item.party || 'No party'}${item.is_minister ? ' · Minister' : ''}` };
    case 'questions': return { title: item.title, sub: `${item.date} · ${item.representative}`, href: item.official_url };
    case 'in_the_news': return { title: item.name, sub: `Named in ${item.headlines} headlines · opens their latest news` };
    case 'news': return { title: `Search the news for “${item.name}”`, sub: 'Headlines from publishers’ feeds and GDELT, in any spelling of the name' };
    default: return { title: '' };
  }
}

/** Search across every dataset and the people in the news. Opens with the header button or the "/" key; arrow keys
 * and Enter pick a result. The last row always searches the news for what was typed. */
export default function SearchPalette({ open, onClose, onOpenDonor, onOpenNgo, onOpenParty, onOpenMp, onOpenRs, onOpenCandidate, onOpenNews }) {
  const t = useT();
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const input = useRef(null);
  const list = useRef(null);
  const debounced = useDebounced(q, 250);
  const { data, isFetching, isError } = useSearch(debounced);

  const typed = debounced.trim();
  const newsRow = typed.length >= 3 ? [{ group: 'news', item: { id: 'news', name: typed }, ...describe('news', { name: typed }) }] : [];
  const results = useMemo(() => (data && typed.length >= 2
    ? [...GROUPS.flatMap(({ key }) => (data[key]?.items || []).map((item) => ({ group: key, item, ...describe(key, item) }))), ...newsRow]
    : []), [data, typed]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setActive(0), [results]);

  useEffect(() => {
    if (!open) return undefined;
    setTimeout(() => input.current?.focus(), 0);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = overflow; };
  }, [open]);
  useEffect(() => {
    list.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  if (!open) return null;

  const choose = (r) => {
    if (r.href) { window.open(r.href, '_blank', 'noopener'); return; }
    if (r.group === 'in_the_news' || r.group === 'news') { onOpenNews(r.item.name); onClose(); return; }
    const open = { parties: onOpenParty, purchasers: onOpenDonor, ngos: onOpenNgo, mps: onOpenMp, rajya_sabha: onOpenRs, candidates: onOpenCandidate }[r.group];
    open?.(r.item.id);
    onClose();
  };
  const onKeyDown = (e) => {
    if (e.key === 'Escape') onClose();
    else if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(results.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
    else if (e.key === 'Enter' && results[active]) { e.preventDefault(); choose(results[active]); }
  };

  let index = -1;
  return (
    <div className="fixed inset-0 z-[120] flex items-start justify-center p-3 sm:p-4 pt-[8vh]" role="dialog" aria-modal="true" aria-label="Search">
      <div className="absolute inset-0 bg-ink/40" onClick={onClose} aria-hidden="true" />
      <div className="relative w-full max-w-2xl rounded-2xl bg-surface border border-rule shadow-2xl overflow-hidden">
        <div className="flex items-center gap-3 px-4 border-b border-rule">
          <Search className="w-4 h-4 text-faint flex-shrink-0" aria-hidden="true" />
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKeyDown}
            placeholder={t('search.placeholder')} aria-label="Search" role="combobox" aria-expanded={results.length > 0}
            aria-controls="search-results" aria-activedescendant={results.length ? `search-result-${active}` : undefined}
            className="flex-1 min-w-0 py-4 bg-transparent text-[15px] text-ink placeholder:text-faint focus:outline-none" />
          {isFetching && <span className="text-[12px] text-faint">Searching…</span>}
          <button onClick={onClose} aria-label="Close search" className="p-1 max-sm:p-3 max-sm:-mr-2 text-muted hover:text-ink"><X className="w-4 h-4" /></button>
        </div>
        <div ref={list} id="search-results" role="listbox" className="max-h-[62vh] overflow-y-auto py-2">
          {debounced.trim().length < 2 ? (
            <p className="px-6 py-8 text-center text-[13px] text-muted">{t('search.hint')}</p>
          ) : isError ? (
            <p className="px-6 py-8 text-center text-[13px] text-muted">Search failed. The Raven API may be offline.</p>
          ) : data && results.length === 0 ? (
            <p className="px-6 py-8 text-center text-[13px] text-muted">No matches for “{debounced}”.</p>
          ) : data && [...GROUPS, ...(newsRow.length ? [{ key: 'news', label: 'News' }] : [])].map(({ key, label }) => ((key === 'news' || data[key]?.items?.length) ? (
            <div key={key} className="mb-1" role="group" aria-label={label}>
              <div className="px-4 pt-2 pb-1 text-[12px] font-semibold text-muted flex justify-between">
                <span>{label}</span>
                {key !== 'news' && <span className="num font-normal text-faint">{data[key].total.toLocaleString('en-IN')}</span>}
              </div>
              {(key === 'news' ? [newsRow[0].item] : data[key].items).map((item) => {
                index += 1;
                const i = index;
                const r = results[i];
                return (
                  <button key={`${key}-${item.id}`} id={`search-result-${i}`} data-index={i} role="option" aria-selected={i === active}
                    onMouseMove={() => setActive(i)} onClick={() => choose(r)}
                    className={`w-full text-left px-4 py-2 flex items-center justify-between gap-3 ${i === active ? 'bg-subtle' : ''}`}>
                    <span className="min-w-0">
                      <span className="block text-[14px] text-ink truncate">{r.title}</span>
                      {r.sub && <span className="block text-[12px] text-faint truncate">{r.sub}</span>}
                    </span>
                    {r.href && <ExternalLink className="w-3.5 h-3.5 text-faint flex-shrink-0" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          ) : null))}
        </div>
        <div className="hidden sm:flex gap-4 px-4 py-2 border-t border-rule text-[12px] text-faint">
          <span><kbd className="font-sans">↑</kbd> <kbd className="font-sans">↓</kbd> to move</span>
          <span><kbd className="font-sans">Enter</kbd> to open</span>
          <span><kbd className="font-sans">Esc</kbd> to close</span>
        </div>
      </div>
    </div>
  );
}
