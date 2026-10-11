import { ExternalLink, Rss, TrendingUp } from 'lucide-react';
import { apiUrl } from '../../api';
import { useLive, useLiveEntity, useMemberNewsSearch } from '../../lib/queries';
import { itemTime, timeAgo } from '../../lib/time';
import GenreBadge, { headlineClass } from './Genre';

const RANK_AMONG = { mp: 'Lok Sabha MPs', rs: 'Rajya Sabha members', mla: 'MLAs', party: 'parties', purchaser: 'bond purchasers', state: 'states' };

/** How much the news is naming this entity right now: counts, rank, and which publishers. */
function Trending({ kind, refId }) {
  const { data: t } = useLiveEntity(kind, String(refId));
  if (!t) return null;
  if (!t.news_7d && !t.opinion_7d) return null;
  return (
    <div className="mb-2 p-2.5 rounded-lg bg-slate-900/60 border border-slate-800 text-[11px]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="flex items-center gap-1 text-slate-300 font-semibold">
          <TrendingUp className="w-3 h-3 text-cyan-400" />
          {t.news_24h} news headline{t.news_24h === 1 ? '' : 's'} in 24 h
        </span>
        {t.rank_24h && <span className="text-cyan-300 font-bold">#{t.rank_24h} among {RANK_AMONG[kind]} today</span>}
        <span className="text-slate-400">{t.news_7d} in 7 days</span>
        {t.opinion_7d > 0 && <span className="text-slate-500">+ {t.opinion_7d} opinion</span>}
      </div>
      {t.publishers_7d.length > 0 && (
        <div className="text-slate-500 mt-1">
          Named by {t.publishers_7d.length} publisher{t.publishers_7d.length === 1 ? '' : 's'} this week:{' '}
          {t.publishers_7d.slice(0, 6).map((p) => `${p.source} (${p.headlines})`).join(', ')}
          {t.publishers_7d.length > 6 ? ', …' : ''}
        </div>
      )}
    </div>
  );
}

/** Recent headlines naming this entity (exact name match), for profile windows. For MPs, Rajya Sabha members and
 * MLAs, opening the profile also searches GDELT for new headlines naming them. */
export default function InTheNews({ kind, refId, title = 'In the news' }) {
  const { data } = useLive({ kind, ref: String(refId), limit: 10 });
  const search = useMemberNewsSearch(kind, String(refId));
  const items = data?.data || [];
  const member = kind === 'mp' || kind === 'rs' || kind === 'mla';
  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">{title} ({items.length})</h4>
        <a href={apiUrl('/api/v1/live/rss', { kind, ref: refId })} target="_blank" rel="noopener noreferrer"
          title="Follow new headlines that name this in any feed reader"
          className="flex items-center gap-1 text-[10px] text-slate-500 hover:text-cyan-300">
          <Rss className="w-3 h-3" /> Follow (RSS)
        </a>
      </div>
      <Trending kind={kind} refId={refId} />
      {items.length === 0 ? (
        <p className="text-xs text-slate-500">
          {member && search.isFetching ? 'Searching news for headlines naming them…' : 'No recent headlines name this exactly.'}
        </p>
      ) : (
        <div className="flex flex-col gap-1">
          {items.map((i) => (
            <a key={i.id} href={i.url} target="_blank" rel="noopener noreferrer"
              className="flex justify-between gap-3 text-xs p-1.5 rounded hover:bg-slate-900">
              <span className={headlineClass(i)} lang={i.language}>
                {i.title} <span className="text-slate-500">· {i.source}</span> <GenreBadge genre={i.genre} />
              </span>
              <span className="text-slate-500 flex-shrink-0 flex items-center gap-1" title={itemTime(i).title}>
                {itemTime(i).text} <ExternalLink className="w-3 h-3" />
              </span>
            </a>
          ))}
        </div>
      )}
      <p className="text-[10px] text-slate-500 mt-1">
        Headlines from public feeds{member ? ' and GDELT' : ''} that name this exactly; may include others with the same name.
        Opinion pieces are in grey and not counted.
        {member && search.data?.searched_at && search.data.status !== 'no distinctive name'
          && ` News searched ${timeAgo(search.data.searched_at)}.`}
      </p>
    </div>
  );
}
