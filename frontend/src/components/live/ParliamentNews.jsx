import { useState } from 'react';
import { Rss } from 'lucide-react';
import { apiUrl } from '../../api';
import { useLive, useLiveStories } from '../../lib/queries';
import { itemTime, timeAgo } from '../../lib/time';
import { BUTTON, EmptyNote, ErrorNote, Panel, PanelHeader, SkeletonRows, Subhead } from '../ui/Panel';
import GenreBadge, { headlineClass } from './Genre';
import MentionChips from './MentionChips';
import SourceNote from '../ui/SourceNote';

/** What the news says about Parliament right now: headlines from Raven's feeds that mention it, in any language. */
export default function ParliamentNews({ onOpenEntity }) {
  const [limit, setLimit] = useState(12);
  const { data, isLoading, isError, isFetching, refetch } = useLive({ topic: 'parliament', limit });
  const { data: stories } = useLiveStories({ topic: 'parliament', hours: 168, limit: 5 });
  const items = data?.data || [];
  const top = stories?.stories || [];
  // People found automatically have no profile page here
  const mentions = (m) => (m || []).filter((x) => x.kind !== 'person');

  return (
    <Panel className="flex flex-col gap-5">
      <PanelHeader title="Parliament in the news"
        description="Headlines from the public feeds Raven follows that mention Parliament, the Lok Sabha or the Rajya Sabha, in English and nine Indian languages. Matched on words in the headline, so a story can mention Parliament only in passing. Opinion is in grey."
        actions={<a href={apiUrl('/api/v1/live/rss', { topic: 'parliament' })} target="_blank" rel="noopener noreferrer"
          title="Follow Parliament news in any feed reader" className={BUTTON}>
          <Rss className="w-3.5 h-3.5" aria-hidden="true" /> RSS
        </a>} />

      {top.length > 0 && (
        <div>
          <Subhead>Most covered this week</Subhead>
          <ol className="mt-1">
            {top.map((s) => (
              <li key={s.lead.id} className="py-2.5 border-b border-rule last:border-0">
                <a href={s.lead.url} target="_blank" rel="noopener noreferrer" lang={s.lead.language}
                  className="font-serif text-[17px] font-semibold text-ink leading-snug hover:underline">{s.lead.title}</a>
                <div className="mt-0.5 text-[12px] text-faint">
                  <span className="font-semibold text-ink-2">{s.outlets} outlets</span> · {s.headlines} headlines · latest {timeAgo(s.latest)}
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}

      <div>
        <Subhead>Latest</Subhead>
        {isLoading ? <SkeletonRows rows={6} /> : isError ? <ErrorNote onRetry={refetch}>Could not load Parliament news.</ErrorNote>
          : items.length === 0 ? <EmptyNote>No recent headlines mention Parliament.</EmptyNote> : (
            <div className="mt-1 grid lg:grid-cols-2 gap-x-8">
              {items.map((i) => (
                <article key={i.id} className="py-3 border-b border-rule">
                  <a href={i.url} target="_blank" rel="noopener noreferrer" lang={i.language}
                    className={`text-[14.5px] leading-snug hover:underline ${headlineClass(i)}`}>{i.title}</a>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[12px] text-faint">
                    <span className="text-muted">{i.source}</span><span aria-hidden="true">·</span>
                    <span title={itemTime(i).title}>{itemTime(i).text}</span>
                    <GenreBadge genre={i.genre} />
                  </div>
                  <MentionChips mentions={mentions(i.mentions)} onOpen={onOpenEntity} />
                </article>
              ))}
            </div>
          )}
        {items.length >= limit && limit < 60 && (
          <button onClick={() => setLimit(60)} disabled={isFetching} className={`${BUTTON} mt-4`}>
            {isFetching ? 'Loading…' : 'Show more'}
          </button>
        )}
      </div>
      <SourceNote ids={['live']} />
    </Panel>
  );
}
