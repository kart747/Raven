import { ExternalLink } from 'lucide-react';
import { formatCrore, plural } from '../lib/format';
import { useCandidateProfile } from '../lib/queries';
import InTheNews from './live/InTheNews';
import ProfileSheet, { SHEET_ROW, SheetFigures, SheetSection } from './ui/ProfileSheet';
import SourceNote from './ui/SourceNote';

const pctChange = (a, b) => (b ? `${a >= b ? '+' : ''}${Math.round((100 * (a - b)) / b).toLocaleString('en-IN')}%` : 'n/a');

/** One candidate or MLA: affidavit, change since the previous affidavit, and the rest of the seat. */
export default function CandidateProfile({ candidateId, onClose, onOpenParty, onOpenMp, onOpenCandidate }) {
  const { data: c, isLoading, isError, refetch } = useCandidateProfile(candidateId);

  return (
    <ProfileSheet onClose={onClose} width="max-w-3xl" isLoading={isLoading} isError={isError || (!isLoading && !c)} onRetry={refetch}
      errorText="Could not load this candidate."
      kicker={c && `${c.house === 'Vidhan Sabha' ? 'MLA' : c.is_winner ? 'Elected' : 'Candidate'} · ${c.election}`}
      title={c?.name}
      subtitle={c && <>
        {c.constituency}, {c.state} · <button onClick={() => onOpenParty(c.party_id)} className="link">{c.party}</button>
        {c.is_winner && <span className="ml-2 text-[12px] font-semibold text-pos">Won</span>}
      </>}>
      {c && <>
        <SheetFigures items={[
          { label: 'Declared assets', value: formatCrore(c.assets) },
          { label: 'Declared liabilities', value: formatCrore(c.liabilities) },
          { label: 'Pending criminal cases declared', value: c.criminal_cases, tone: c.criminal_cases ? 'text-neg' : 'text-ink' },
          { label: 'Education', value: <span className="text-[17px]">{c.education}</span> },
        ]} />
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-[13px] -mt-4">
          <a href={c.source_url} target="_blank" rel="noopener noreferrer" className="link inline-flex items-center gap-1">
            Full affidavit on MyNeta <ExternalLink className="w-3 h-3" aria-hidden="true" />
          </a>
          {c.mp_id && <button onClick={() => onOpenMp(c.mp_id)} className="link">Parliament record</button>}
        </div>

        <SheetSection title="Change since the previous affidavit"
          note={c.asset_change ? 'Self-declared figures. A change in declared assets is not by itself evidence of wrongdoing.' : undefined}>
          {c.asset_change ? (
            <dl>
              <div className={SHEET_ROW}><dt className="text-muted">{c.asset_change.previous_election}</dt><dd className="num text-ink-2">{formatCrore(c.asset_change.previous_assets)}</dd></div>
              <div className={SHEET_ROW}><dt className="text-muted">{c.election}</dt><dd className="num text-ink-2">{formatCrore(c.asset_change.assets)}</dd></div>
              <div className={SHEET_ROW}><dt className="text-muted">Change</dt>
                <dd className="num font-semibold text-ink">{pctChange(c.asset_change.assets, c.asset_change.previous_assets)}</dd></div>
              {c.asset_change.remarks && <p className="text-[12px] text-faint mt-1">{c.asset_change.remarks}</p>}
              <a href={c.asset_change.comparison_url} target="_blank" rel="noopener noreferrer" className="link inline-flex items-center gap-1 mt-2 text-[13px]">
                Side by side on MyNeta <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            </dl>
          ) : <p className="text-[13px] text-muted">MyNeta publishes this only for members who stood again after winning the previous election.</p>}
        </SheetSection>

        {c.house === 'Vidhan Sabha' && c.is_winner && <InTheNews kind="mla" refId={c.id} />}

        {c.seat_field.length > 1 && (
          <SheetSection title={`Everyone who stood in ${c.constituency} (${c.seat_field.length})`}>
            <div className="max-h-80 overflow-y-auto pr-1">
              {c.seat_field.map((o) => (
                <button key={o.id} onClick={() => onOpenCandidate(o.id)} aria-current={o.id === c.id ? 'true' : undefined}
                  className={`${SHEET_ROW} group ${o.id === c.id ? 'bg-subtle -mx-2 px-2' : ''}`}>
                  <span className="min-w-0 truncate">
                    <span className="text-ink group-hover:underline">{o.name}</span> <span className="text-faint">· {o.party_id}</span>
                    {o.is_winner && <span className="ml-1.5 text-[12px] font-semibold text-pos">Won</span>}
                  </span>
                  <span className="num text-[12px] text-muted flex-shrink-0 whitespace-nowrap">
                    {formatCrore(o.assets, 1)}{o.criminal_cases > 0 && <span className="text-neg"> · {plural(o.criminal_cases, 'case')}</span>}
                  </span>
                </button>
              ))}
            </div>
          </SheetSection>
        )}

        <ul className="text-[12px] text-faint list-disc pl-4 space-y-0.5">{c.notes.map((n) => <li key={n}>{n}</li>)}</ul>
        <SourceNote ids={[c.house === 'Vidhan Sabha' ? 'mlas' : 'candidates', ...(c.asset_change ? ['asset_comparisons'] : [])]} />
      </>}
    </ProfileSheet>
  );
}
