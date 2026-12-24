import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { num } from '../../lib/format';
import { useLiveStories, useLiveTrending, useLiveUpdates } from '../../lib/queries';
import { itemTime, timeAgo } from '../../lib/time';
import { EmptyNote, ErrorNote, Skeleton } from '../ui/Panel';
import SourceNote from '../ui/SourceNote';

const ROLE = { mp: 'Lok Sabha MP', rs: 'Rajya Sabha', mla: 'MLA' };

/** Whether the front page's news is live: headlines arrive as Raven collects them, and when it last refreshed. */
export function LiveStatus() {
  const { connected, updatedAt } = useLiveUpdates();
  const { dataUpdatedAt } = useLiveStories({ hours: 12, limit: 9 });
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30000); return () => clearInterval(t); }, []);
  const last = Math.max(updatedAt || 0, dataUpdatedAt || 0);
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] text-muted"
      title={connected ? 'New headlines appear as Raven collects them' : 'Reconnecting; the news also refreshes every 2 minutes'}>
      <span className={`w-2 h-2 rounded-full ${connected ? 'bg-pos' : 'bg-rule-strong'}`} aria-hidden="true" />
      {connected ? 'Live' : 'Refreshing every 2 minutes'}{last ? ` · updated ${timeAgo(new Date(last).toISOString())}` : ''}
    </span>
  );
}

function Byline({ story }) {
  const t = itemTime(story.lead);
  return (
    <div className="mt-1.5 text-[12px] text-faint">
      <span className="font-semibold text-ink-2">{story.outlets} outlets</span> · {story.lead.source} ·{' '}
      <span title={t.title}>{t.text}</span>
    </div>
  );
}

/** The stories most publishers are carrying right now, as a front page lead plus a column of the next ones. */
function Stories({ onOpenLive }) {
  const { data, isLoading, isError, refetch } = useLiveStories({ hours: 12, limit: 9 });
  const stories = data?.stories || [];
  if (isLoading) {
    return (
      <div aria-busy="true">
        <Skeleton className="h-8 w-full" /><Skeleton className="h-8 w-3/4 mt-2" /><Skeleton className="h-3 w-40 mt-3" />
        <div className="mt-6 grid sm:grid-cols-2 gap-6">{[0, 1, 2, 3].map((i) => <div key={i}><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-2/3 mt-2" /></div>)}</div>
      </div>
    );
  }
  if (isError) return <ErrorNote onRetry={refetch}>Could not load today's stories.</ErrorNote>;
  if (!stories.length) return <EmptyNote>No story has been carried by two or more publishers in the last 12 hours yet.</EmptyNote>;
  const [lead, ...rest] = stories;
  return (
    <div>
      <article>
        <a href={lead.lead.url} target="_blank" rel="noopener noreferrer" lang={lead.lead.language}
          className="font-serif text-[26px] sm:text-[32px] leading-[1.15] font-semibold text-ink hover:underline decoration-2 underline-offset-4">
          {lead.lead.title}
        </a>
        <Byline story={lead} />
        {lead.items.length > 1 && (
          <ul className="mt-3 flex flex-col gap-1 text-[13px] text-ink-2 border-l-2 border-rule pl-3">
            {lead.items.filter((i) => i.id !== lead.lead.id).slice(0, 2).map((i) => (
              <li key={i.id}>
                <a href={i.url} target="_blank" rel="noopener noreferrer" lang={i.language} className="hover:underline">{i.title}</a>
                <span className="text-faint"> · {i.source}</span>
              </li>
            ))}
          </ul>
        )}
      </article>
      <div className="mt-6 grid sm:grid-cols-2 gap-x-8 border-t border-rule">
        {rest.slice(0, 8).map((s) => (
          <article key={s.lead.id} className="py-4 border-b border-rule">
            <a href={s.lead.url} target="_blank" rel="noopener noreferrer" lang={s.lead.language}
              className="font-serif text-[17px] leading-snug font-semibold text-ink hover:underline">{s.lead.title}</a>
            <Byline story={s} />
          </article>
        ))}
      </div>
      <button onClick={onOpenLive} className="mt-4 inline-flex items-center gap-1 text-[13px] text-accent hover:underline">
        All of today's news <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

/** One ranked name: politicians open their declared records, anyone else opens their latest news. */
function NameRow({ p, n, max, onOpenEntity }) {
  const role = ROLE[p.kind];
  return (
    <li>
      <button onClick={() => onOpenEntity({ kind: p.kind, ref: p.ref, label: p.label })}
        className="group w-full text-left grid grid-cols-[1.25rem_1fr_auto] items-center gap-x-3 py-2 border-b border-rule">
        <span className="num text-[12px] text-faint text-right">{n + 1}</span>
        <span className="min-w-0">
          <span className="block truncate text-[14px] font-semibold text-ink group-hover:underline">{p.label}</span>
          <span className="relative block h-1 mt-1 bg-subtle rounded-sm overflow-hidden">
            <span className={`block h-full ${p.kind === 'person' ? 'bg-ink-2' : 'bg-accent'}`} style={{ width: `${(100 * p.headlines) / max}%` }} />
          </span>
        </span>
        <span className="text-right">
          <span className="num block text-[13px] text-ink-2">{p.headlines}</span>
          <span className="block text-[12px] leading-tight text-faint whitespace-nowrap">
            {p.kind === 'person' ? `${p.publishers} publishers` : role}
          </span>
        </span>
      </button>
    </li>
  );
}

function NameList({ rows, onOpenEntity, empty }) {
  if (!rows.length) return <EmptyNote>{empty}</EmptyNote>;
  const max = rows[0].headlines || 1;
  return <ol className="mt-2">{rows.map((p, n) => <NameRow key={`${p.kind}-${p.ref}`} p={p} n={n} max={max} onOpenEntity={onOpenEntity} />)}</ol>;
}

/** Who the news is naming most today, in two lists so neither crowds out the other: members of Parliament and
 * MLAs (open their records), and everyone else (actors, judges, officials, sportspeople; open their news). */
function Named({ onOpenEntity }) {
  const { data, isLoading, isError, refetch } = useLiveTrending(24);
  const politicians = (data?.people || []).filter((p) => p.kind !== 'person').slice(0, 6);
  const others = (data?.trending?.person || []).slice(0, 6).map((p) => ({ kind: 'person', ...p }));
  return (
    <section aria-labelledby="named-title">
      <h2 id="named-title" className="font-serif text-[20px] font-semibold text-ink">Named in the news today</h2>
      <p className="mt-1 text-[12px] text-faint">
        Named most in news headlines in the last 24 hours{data ? `, out of ${num(data.headlines)} headlines` : ''}.
      </p>
      {isLoading ? <div className="mt-3">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-9 w-full mt-2" />)}</div>
        : isError ? <ErrorNote onRetry={refetch} />
          : (
            <>
              <h3 className="mt-4 text-[14px] font-semibold text-ink-2">Politicians</h3>
              <NameList rows={politicians} onOpenEntity={onOpenEntity}
                empty="No MP or MLA is named in two or more headlines yet today." />
              <h3 className="mt-5 text-[14px] font-semibold text-ink-2">Also in the news</h3>
              <p className="text-[12px] text-faint">Anyone else two or more publishers named: opens their latest news.</p>
              <NameList rows={others} onOpenEntity={onOpenEntity}
                empty="Nobody else is named by two or more publishers yet today." />
            </>
          )}
      {data?.people_note && <p className="mt-2 text-[12px] text-faint">{data.people_note} Being named is not an indication of anything else.</p>}
    </section>
  );
}

/** The top of the front page: what is happening today, and who it is about. */
export default function TodayDesk({ onOpenLive, onOpenEntity }) {
  return (
    <section aria-label="Today" className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10">
      <div className="lg:col-span-8"><Stories onOpenLive={onOpenLive} /></div>
      <div className="lg:col-span-4 lg:border-l lg:border-rule lg:pl-10"><Named onOpenEntity={onOpenEntity} /></div>
      <SourceNote ids={['live']} className="lg:col-span-12 -mt-4" />
    </section>
  );
}
