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
    <div className="mb-3 px-3 py-2.5 rounded-lg bg-subtle text-[12px]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="flex items-center gap-1 text-ink font-semibold">
          <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
          {t.news_24h} news headline{t.news_24h === 1 ? '' : 's'} in 24 h
        </span>
        {t.rank_24h && <span className="text-ink-2">#{t.rank_24h} among {RANK_AMONG[kind]} today</span>}
        <span className="text-muted">{t.news_7d} in 7 days</span>
        {t.opinion_7d > 0 && <span className="text-faint">+ {t.opinion_7d} opinion</span>}
      </div>
      {t.publishers_7d.length > 0 && (
        <div className="text-muted mt-1">
          Named by {t.publishers_7d.length} publisher{t.publishers_7d.length === 1 ? '' : 's'} this week:{' '}
          {t.publishers_7d.slice(0, 6).map((p) => `${p.source} (${p.headlines})`).join(', ')}
          {t.publishers_7d.length > 6 ? ', …' : ''}
        </div>
      )}
    </div>
  );
}

/** What the GDELT search for this member did, in words: so an empty list reads as "no news" only when the search
 * actually ran. */
function searchNote(search) {
  if (search.isFetching && !search.data) return 'Searching the news for headlines naming them…';
  const d = search.data;
  if (search.isError) return 'The news search could not be reached; showing headlines from publishers\' feeds.';
  if (!d) return '';
  if (d.status === 'no distinctive name') return 'Their name is too common or too short to search the news reliably; showing headlines from publishers\' feeds that name them.';
  if (d.status === 'ok' || d.status === 'fresh') return d.searched_at ? `News searched ${timeAgo(d.searched_at)}.` : '';
  const when = d.retry_in ? ` Raven will search again in about ${Math.max(1, Math.round(d.retry_in / 60))} min.` : '';
  const last = d.searched_at ? ` Last searched ${timeAgo(d.searched_at)}.` : '';
  return `The news search (GDELT) is limiting requests right now, so this shows headlines from publishers' feeds only.${last}${when}`;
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
        <h4 className="text-[13px] font-semibold text-ink">{title} <span className="font-normal text-faint">({items.length})</span></h4>
        <a href={apiUrl('/api/v1/live/rss', { kind, ref: refId })} target="_blank" rel="noopener noreferrer"
          title="Follow new headlines that name this in any feed reader"
          className="flex items-center gap-1 text-[12px] text-muted hover:text-accent">
          <Rss className="w-3 h-3" /> Follow (RSS)
        </a>
      </div>
      <Trending kind={kind} refId={refId} />
      {items.length === 0 ? (
        <p className="text-[13px] text-muted py-2">
          {member && search.isFetching ? 'Searching news for headlines naming them…'
            : member && !['ok', 'fresh'].includes(search.data?.status)
              ? 'No headlines from publishers\' feeds name them yet; the news search has not run (see below).'
              : 'No headlines in the last 14 days name them exactly.'}
        </p>
      ) : (
        <div className="flex flex-col">
          {items.map((i) => (
            <a key={i.id} href={i.url} target="_blank" rel="noopener noreferrer"
              className="group flex justify-between gap-3 text-[13px] py-2 border-b border-rule last:border-0">
              <span className={`${headlineClass(i)} group-hover:underline`} lang={i.language}>
                {i.title} <span className="text-faint">· {i.source}</span> <GenreBadge genre={i.genre} />
              </span>
              <span className="text-[12px] text-faint flex-shrink-0 flex items-center gap-1" title={itemTime(i).title}>
                {itemTime(i).text} <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </span>
            </a>
          ))}
        </div>
      )}
      <p className="text-[12px] text-faint mt-2">
        <strong className="font-semibold text-muted">Headlines that name a person are not findings about them. Raven does not verify headlines.</strong>{' '}
        Headlines from public feeds{member ? ' and GDELT' : ''} that name this exactly; may include others with the same name.
        Opinion pieces are in grey and not counted.
        {member && ` ${searchNote(search)}`}
      </p>
    </div>
  );
}
