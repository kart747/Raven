import { ExternalLink } from 'lucide-react';
import { fiscalYear, formatCrore, formatInr } from '../../lib/format';
import { useNgoDetail } from '../../lib/queries';
import ProfileSheet, { SHEET_ROW, SheetFigures, SheetSection } from '../ui/ProfileSheet';
import SourceNote from '../ui/SourceNote';
import { STATUS_COLORS, UNUSUAL_NOTE, statusLabel } from './constants';

export default function NgoDetailModal({ ngoId, onClose }) {
  const { data: ngo, isLoading, isError, refetch } = useNgoDetail(ngoId);
  if (ngoId == null) return null;
  const returns = ngo ? [...ngo.donations].sort((a, b) => a.year - b.year) : [];
  const total = returns.reduce((s, d) => s + (d.amount || 0), 0);
  const max = Math.max(1, ...returns.map((d) => d.amount || 0));

  return (
    <ProfileSheet onClose={onClose} width="max-w-2xl" isLoading={isLoading} isError={isError || (!isLoading && !ngo)} onRetry={refetch}
      errorText="Could not load this NGO."
      kicker={ngo && <span className="inline-flex items-center gap-2">NGO · FCRA {ngo.fcra_registration_number}
        <span className={`px-1.5 py-0.5 rounded border text-[11px] font-semibold ${STATUS_COLORS[ngo.registration_status]}`}>{statusLabel(ngo.registration_status)}</span>
      </span>}
      title={ngo?.name}
      subtitle={ngo && <>{ngo.state} · Sector (inferred from the name): {ngo.sector}{ngo.data_as_of && ` · ${ngo.data_as_of}`}</>}>
      {ngo && <>
        <SheetFigures items={[
          { label: 'Foreign contributions declared', value: formatCrore(total) },
          { label: 'Annual returns', value: returns.length },
        ]} />
        <SheetSection title="Annual returns" note="Foreign contribution declared in each FCRA annual return.">
          {returns.map((don) => (
            <div key={don.id} className={`${SHEET_ROW} items-center`}>
              <span className="num text-ink-2 w-20 flex-shrink-0">{fiscalYear(don.year)}</span>
              <span className="flex-1 h-2 bg-subtle rounded-sm overflow-hidden">
                <span className="block h-full bg-accent rounded-sm" style={{ width: `${(100 * (don.amount || 0)) / max}%` }} />
              </span>
              <span className="num text-ink font-semibold w-28 text-right">{formatInr(don.amount)}</span>
              <a href={don.source_url} target="_blank" rel="noopener noreferrer" title={don.source_name} aria-label={`Source: ${don.source_name}`}
                className="text-accent hover:text-ink flex-shrink-0"><ExternalLink className="w-3.5 h-3.5" aria-hidden="true" /></a>
            </div>
          ))}
          {ngo.unusual_years?.length > 0 && (
            <p className="mt-3 text-[13px] text-muted">Check {ngo.unusual_years.map(fiscalYear).join(', ')}: {UNUSUAL_NOTE}</p>
          )}
        </SheetSection>
        <SourceNote ids={['fcra']} />
      </>}
    </ProfileSheet>
  );
}
