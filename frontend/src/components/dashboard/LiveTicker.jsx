import { ArrowRight } from 'lucide-react';
import { useLive } from '../../lib/queries';
import { itemTime } from '../../lib/time';
import { headlineClass } from '../live/Genre';
import { EmptyNote, ErrorNote, Panel, PanelHeader, Skeleton } from '../ui/Panel';
import SourceNote from '../ui/SourceNote';

/** The latest headlines across all live sources, with a way into the Live tab. */
export default function LiveTicker({ onOpenLive }) {
  const { data, isLoading, isError, refetch } = useLive({ limit: 8 });
  const items = data?.data || [];

  return (
    <Panel>
      <PanelHeader title="Latest headlines"
        description="From the public feeds Raven follows: government, courts, national and state desks, and papers in nine Indian languages."
        actions={<button onClick={onOpenLive} className="inline-flex items-center gap-1 text-[13px] text-accent hover:underline">
          All live news <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>} />
      {isLoading ? (
        <div className="mt-4 grid md:grid-cols-2 gap-x-8">
          {[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="py-3 border-b border-rule"><Skeleton className="h-4 w-full" /><Skeleton className="h-3 w-32 mt-2" /></div>)}
        </div>
      ) : isError ? <ErrorNote onRetry={refetch} /> : items.length === 0 ? (
        <EmptyNote>No headlines collected yet.</EmptyNote>
      ) : (
        <ul className="mt-3 grid md:grid-cols-2 gap-x-8">
          {items.map((i) => (
            <li key={i.id} className="py-3 border-b border-rule">
              <a href={i.url} target="_blank" rel="noopener noreferrer"
                className={`text-[14px] leading-snug hover:underline ${headlineClass(i) || 'text-ink'}`}>{i.title}</a>
              <div className="mt-1 text-[12px] text-faint">
                {i.source} · <span title={itemTime(i).title}>{itemTime(i).text}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
      <SourceNote ids={['live']} className="mt-4" />
    </Panel>
  );
}
