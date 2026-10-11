import { ExternalLink, X } from 'lucide-react';
import { useLive, useNewsSearch, useSearch } from '../../lib/queries';
import { itemTime, timeAgo } from '../../lib/time';
import Spinner from '../ui/Spinner';
import GenreBadge, { headlineClass } from './Genre';
import MentionChips from './MentionChips';

/** Latest news about anyone: matching MPs and MLAs (open their profile), then headlines containing the name, from
 * Raven's feeds plus a GDELT search run on the spot. */
export default function NewsSearch({ query, onOpenEntity, onClear }) {
  const { data: found } = useSearch(query);
  const gdelt = useNewsSearch(query);
  const { data, isLoading } = useLive({ q: query, limit: 60 });
  const items = data?.data || [];
  const members = [
    ...(found?.mps?.items || []).map((m) => ({ kind: 'mp', ref: m.id, label: m.name, what: `MP · ${m.constituency}` })),
    ...(found?.rajya_sabha?.items || []).map((m) => ({ kind: 'rs', ref: m.id, label: m.name, what: `Rajya Sabha · ${m.state}` })),
    ...(found?.candidates?.items || []).filter((c) => c.is_winner && !c.election.startsWith('Lok Sabha'))
      .map((c) => ({ kind: 'mla', ref: c.id, label: c.name, what: `MLA · ${c.constituency}, ${c.state}` })),
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-white">News about “{query}”</h3>
        <button onClick={onClear} className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-white">
          <X className="w-3 h-3" /> Clear
        </button>
      </div>

      {members.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {members.map((m) => (
            <button key={`${m.kind}-${m.ref}`} onClick={() => onOpenEntity(m)}
              className="px-2 py-1 rounded-lg border border-cyan-900 bg-cyan-950/30 text-xs text-cyan-200 hover:text-white text-left">
              {m.label} <span className="text-slate-500">· {m.what} · profile →</span>
            </button>
          ))}
        </div>
      )}

      <p className="text-[10px] text-slate-500">
        {gdelt.isFetching ? 'Searching GDELT for more news…'
          : gdelt.data?.status === 'ok' || gdelt.data?.status === 'fresh'
            ? `Searched GDELT ${timeAgo(gdelt.data.searched_at)}${gdelt.data.new_items ? `, ${gdelt.data.new_items} new` : ''}. `
            : gdelt.data ? `GDELT search unavailable right now (${gdelt.data.status}); showing Raven's feeds. ` : ''}
        Headlines containing every word you typed; read the story on the publisher's site.
      </p>

      <div className="flex flex-col divide-y divide-slate-900 max-h-[70vh] overflow-y-auto pr-1">
        {isLoading ? <div className="py-10"><Spinner label="Loading headlines…" /></div>
          : items.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              {gdelt.isFetching ? 'Searching…' : 'No headlines in the last 60 days contain this.'}
            </div>
          ) : items.map((i) => (
            <div key={i.id} className="py-2.5">
              <div className="flex items-center gap-2 text-[10px] text-slate-500">
                <span className="text-slate-400 font-semibold">{i.source}</span>
                <span>·</span>
                <span title={itemTime(i).title}>{itemTime(i).text}</span>
                <GenreBadge genre={i.genre} />
              </div>
              <a href={i.url} target="_blank" rel="noopener noreferrer"
                className={`text-[13px] ${headlineClass(i)} hover:text-cyan-300 leading-snug inline-flex gap-1`} lang={i.language}>
                {i.title} <ExternalLink className="w-3 h-3 mt-1 flex-shrink-0 opacity-40" />
              </a>
              <MentionChips mentions={i.mentions} onOpen={onOpenEntity} />
            </div>
          ))}
      </div>
    </div>
  );
}
