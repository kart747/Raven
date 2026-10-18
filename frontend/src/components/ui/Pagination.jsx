import { ChevronLeft, ChevronRight } from 'lucide-react';
import { BUTTON } from './Panel';

/** "1–25 of 20,384" with previous/next. Shows a quiet "Updating" while the next page loads. */
export default function Pagination({ offset, limit, total, noun, onChange, fetching = false }) {
  const page = Math.floor(offset / limit) + 1;
  const pages = Math.max(1, Math.ceil(total / limit));
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 text-[13px] text-muted">
      <div className="num">
        {total === 0 ? `No ${noun}` : <>
          <span className="text-ink font-semibold">{(offset + 1).toLocaleString('en-IN')}–{Math.min(total, offset + limit).toLocaleString('en-IN')}</span>
          {' '}of <span className="text-ink font-semibold">{total.toLocaleString('en-IN')}</span> {noun}
        </>}
        {fetching && <span className="ml-2 text-faint">Updating…</span>}
      </div>
      <div className="flex items-center gap-2">
        <span className="num text-faint hidden sm:inline">Page {page.toLocaleString('en-IN')} of {pages.toLocaleString('en-IN')}</span>
        <button onClick={() => onChange(Math.max(0, offset - limit))} disabled={offset === 0} className={BUTTON} aria-label="Previous page">
          <ChevronLeft className="w-4 h-4" aria-hidden="true" /> Previous
        </button>
        <button onClick={() => onChange(offset + limit)} disabled={offset + limit >= total} className={BUTTON} aria-label="Next page">
          Next <ChevronRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
