import { AlertTriangle, ExternalLink } from 'lucide-react';
import { useCoverage } from '../../lib/queries';

export const shortDate = (iso) => (iso
  ? new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
  : null);

/**
 * Where the figures above come from: for each dataset, the publisher (linked), the period the data covers and when
 * Raven last loaded it. Shown under every figure, table and chart so dates and sources are never left implicit.
 */
export default function SourceNote({ ids, className = '' }) {
  const { data = [] } = useCoverage();
  const rows = ids.map((id) => data.find((d) => d.id === id)).filter(Boolean);
  if (!rows.length) return null;
  return (
    <div className={`border-t border-rule pt-3 mt-1 text-[12px] leading-relaxed text-faint flex flex-col gap-1 ${className}`}>
      {rows.map((d) => (
        <p key={d.id}>
          <span className="text-muted">Source: </span>
          <a href={d.source_url} target="_blank" rel="noopener noreferrer" className="text-muted underline decoration-rule-strong underline-offset-2 hover:text-ink">
            {d.source}<ExternalLink className="inline w-3 h-3 ml-0.5 -mt-0.5" aria-hidden="true" />
          </a>
          <span aria-hidden="true"> · </span><span className="text-ink-2">{d.covers}</span>
          {d.last_loaded && <><span aria-hidden="true"> · </span>updated in Raven {shortDate(d.last_loaded)}</>}
        </p>
      ))}
    </div>
  );
}

/** A visible warning that a dataset stops at a date, so old records aren't mistaken for current ones. */
export function DataEndsNotice({ id, title, children }) {
  const { data = [] } = useCoverage();
  const d = data.find((x) => x.id === id);
  if (!d?.covers_to) return null;
  return (
    <div role="note" className="rounded-xl border border-warn/40 bg-warn-soft px-4 py-3 flex gap-3 text-[13px] leading-relaxed">
      <AlertTriangle className="w-4 h-4 text-warn flex-shrink-0 mt-0.5" aria-hidden="true" />
      <div>
        <p className="font-semibold text-ink">{title || 'These records end on'} {shortDate(d.covers_to)}.</p>
        <p className="text-ink-2">
          {children || d.note}{' '}
          Source: <a href={d.source_url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-ink">{d.source}</a>.
        </p>
      </div>
    </div>
  );
}
