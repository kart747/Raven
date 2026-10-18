import { useState } from 'react';
import { useLiveStories } from '../../lib/queries';
import { itemTime, timeAgo } from '../../lib/time';
import { EmptyNote, ErrorNote, Segmented, SkeletonRows } from '../ui/Panel';
import MentionChips from './MentionChips';

const WINDOWS = [[6, '6 h'], [12, '12 h'], [24, '24 h']];

/** Headlines grouped into stories, ranked by how many different publishers carry each one. */
export default function TopStories({ language, onOpenEntity }) {
  const [hours, setHours] = useState(12);
  const [open, setOpen] = useState({});
  const { data, isLoading, isError, refetch } = useLiveStories({ hours, language, limit: 30 });
  const stories = data?.stories || [];

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="text-[12px] text-faint max-w-xl">Stories carried by two or more publishers. {data?.note}</p>
        <Segmented label="Time window" value={hours} onChange={setHours} options={WINDOWS} />
      </div>

      <div className="flex flex-col">
        {isLoading ? <SkeletonRows rows={8} />
          : isError ? <ErrorNote onRetry={refetch}>Could not load stories.</ErrorNote>
            : stories.length === 0 ? (
              <EmptyNote>No story is carried by two or more publishers in this window yet.</EmptyNote>
            ) : stories.map((s, n) => {
              const others = s.items.filter((i) => i.id !== s.lead.id);
              const expanded = open[s.lead.id];
              return (
                <article key={s.lead.id} className="py-4 border-b border-rule last:border-0 grid grid-cols-[2rem_1fr] gap-x-2">
                  <span className="figure text-[20px] leading-6 text-faint">{n + 1}</span>
                  <div className="min-w-0">
                    <a href={s.lead.url} target="_blank" rel="noopener noreferrer" lang={s.lead.language}
                      className="font-serif text-[18px] font-semibold text-ink leading-snug hover:underline">
                      {s.lead.title}
                    </a>
                    <div className="mt-1 text-[12px] text-faint">
                      <span className="font-semibold text-ink-2">{s.outlets} outlets</span> · {s.headlines} headlines · {s.lead.source} ·
                      latest {timeAgo(s.latest)} · first {timeAgo(s.first_seen)}
                    </div>
                    <MentionChips mentions={s.mentions} onOpen={onOpenEntity} />
                    {others.length > 0 && (
                      <ul className="mt-2 pl-3 border-l-2 border-rule flex flex-col gap-1">
                        {(expanded ? others : others.slice(0, 3)).map((i) => (
                          <li key={i.id} className="text-[13px] leading-snug">
                            <a href={i.url} target="_blank" rel="noopener noreferrer" lang={i.language} className="text-ink-2 hover:underline">
                              <span className="text-muted">{i.source}:</span> {i.title}
                            </a>
                            <span className="text-faint" title={itemTime(i).title}> · {itemTime(i).text}</span>
                          </li>
                        ))}
                        {others.length > 3 && (
                          <li>
                            <button onClick={() => setOpen({ ...open, [s.lead.id]: !expanded })} className="text-[12px] text-accent hover:underline">
                              {expanded ? 'Show fewer' : `${others.length - 3} more headlines`}
                            </button>
                          </li>
                        )}
                      </ul>
                    )}
                  </div>
                </article>
              );
            })}
      </div>
    </div>
  );
}
