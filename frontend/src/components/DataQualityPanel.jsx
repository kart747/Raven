import { useDataQuality } from '../lib/queries';
import { ErrorNote, Panel, PanelHeader, Skeleton } from './ui/Panel';

const when = (iso) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'never');

function MetricValue({ metric }) {
  if (metric.value === null || metric.value === undefined) return <span className="text-faint">—</span>;
  const text = typeof metric.value === 'number' ? metric.value.toLocaleString('en-IN') : metric.value;
  return <span className="num text-ink">{metric.unit === '₹ Cr' ? `₹${text} Cr` : `${text}${metric.unit || ''}`}</span>;
}

/** Live coverage and freshness for every dataset, from /api/v1/data-quality. */
export default function DataQualityPanel() {
  const { data, isLoading, isError, refetch } = useDataQuality();

  return (
    <Panel>
      <PanelHeader title="Coverage, live from the database" description="How complete each dataset is right now, and when it was last loaded." />
      {isLoading ? (
        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-28" />)}</div>
      ) : isError ? <ErrorNote onRetry={refetch}>Could not load the coverage report.</ErrorNote> : (
        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8">
          {data.map((d) => (
            <section key={d.id} className="py-4 border-t border-rule">
              <div className="flex justify-between items-baseline gap-2">
                <h3 className="text-[14px] font-semibold text-ink">{d.label}</h3>
                <span className={`num text-[13px] font-semibold ${d.rows ? 'text-ink' : 'text-warn'}`}>{d.rows ? d.rows.toLocaleString('en-IN') : 'Not loaded'}</span>
              </div>
              <div className="text-[12px] text-faint mb-2">Last loaded {when(d.last_loaded)}</div>
              <dl className="flex flex-col gap-1 text-[13px]">
                {d.metrics.map((m) => (
                  <div key={m.label} className="flex justify-between gap-3">
                    <dt className="text-muted">{m.label}</dt>
                    <dd className="text-right"><MetricValue metric={m} /></dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      )}
    </Panel>
  );
}
