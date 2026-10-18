import { X } from 'lucide-react';
import { useLive, useNewsSearch, useSearch } from '../../lib/queries';
import { itemTime, timeAgo } from '../../lib/time';
import { BUTTON, EmptyNote, SkeletonRows } from '../ui/Panel';
import GenreBadge, { headlineClass } from './Genre';
import MentionChips from './MentionChips';

/** Latest news about anyone: matching MPs and MLAs (open their profile), then headlines containing the name, from
 * Raven's feeds plus a GDELT search run on the spot. */
export default function NewsSearch({ query, onOpenEntity, onClear }) {
  const { data: found } = useSearch(query);
  const gdelt = useNewsSearch(query);
  const { data, isLoading } = useLive({ q: query, limit: 60 });
  const items = data?.data || [];
  const lower = query.trim().toLowerCase();
  const alsoNamed = (data?.matched || []).filter((m) => m.label.toLowerCase() !== lower).slice(0, 3);
  const members = [
    ...(found?.mps?.items || []).map((m) => ({ kind: 'mp', ref: m.id, label: m.name, what: `MP · ${m.constituency}` })),
    ...(found?.rajya_sabha?.items || []).map((m) => ({ kind: 'rs', ref: m.id, label: m.name, what: `Rajya Sabha · ${m.state}` })),
    ...(found?.candidates?.items || []).filter((c) => c.is_winner && !c.election.startsWith('Lok Sabha'))
      .map((c) => ({ kind: 'mla', ref: c.id, label: c.name, what: `MLA · ${c.constituency}, ${c.state}` })),
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-serif text-lg font-semibold text-ink">News about “{query}”</h3>
        <button onClick={onClear} className={BUTTON}><X className="w-3.5 h-3.5" aria-hidden="true" /> Clear</button>
      </div>

      {members.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {members.map((m) => (
            <button key={`${m.kind}-${m.ref}`} onClick={() => onOpenEntity(m)}
              className="px-2.5 py-1.5 rounded-lg border border-rule bg-subtle text-[13px] text-ink hover:border-rule-strong text-left">
              <span className="font-semibold">{m.label}</span> <span className="text-muted">· {m.what}</span> <span className="text-accent">Profile →</span>
            </button>
          ))}
        </div>
      )}

      <p className="text-[12px] text-faint">
        {gdelt.isFetching ? 'Searching GDELT for more news… '
          : gdelt.data?.status === 'ok' || gdelt.data?.status === 'fresh'
            ? `Searched GDELT ${timeAgo(gdelt.data.searched_at)}${gdelt.data.new_items ? `, ${gdelt.data.new_items} new` : ''}. `
            : gdelt.data ? `GDELT search unavailable right now (${gdelt.data.status}); showing Raven's feeds. ` : ''}
        Headlines containing every word you typed{alsoNamed.length ? <>, or naming someone whose name matches in any spelling (<span className="text-ink-2">{alsoNamed.map((m) => m.label).join(', ')}</span>)</> : ''};
        read the story on the publisher's site.
      </p>

      <div className="flex flex-col">
        {isLoading ? <SkeletonRows rows={6} />
          : items.length === 0 ? (
            <EmptyNote>{gdelt.isFetching ? 'Searching…' : 'No headlines in the last 60 days contain this.'}</EmptyNote>
          ) : items.map((i) => (
            <article key={i.id} className="py-3 border-b border-rule last:border-0">
              <a href={i.url} target="_blank" rel="noopener noreferrer"
                className={`text-[15px] leading-snug hover:underline ${headlineClass(i)}`} lang={i.language}>
                {i.title}
              </a>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[12px] text-faint">
                <span className="text-muted">{i.source}</span>
                <span aria-hidden="true">·</span>
                <span title={itemTime(i).title}>{itemTime(i).text}</span>
                <GenreBadge genre={i.genre} />
              </div>
              <MentionChips mentions={i.mentions} onOpen={onOpenEntity} />
            </article>
          ))}
      </div>
    </div>
  );
}
