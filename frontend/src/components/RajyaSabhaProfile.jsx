import { ExternalLink } from 'lucide-react';
import { useRajyaSabhaMember } from '../lib/queries';
import InTheNews from './live/InTheNews';
import { day, num } from '../lib/format';
import ProfileSheet, { SHEET_ROW, SheetFigures, SheetSection } from './ui/ProfileSheet';
import SourceNote from './ui/SourceNote';

const year = (iso) => (iso ? iso.slice(0, 4) : '?');

/** One sitting Rajya Sabha member (sansad.in): party, state, term, and recent headlines. */
export default function RajyaSabhaProfile({ memberId, onClose, onOpenParty }) {
  const { data: m, isLoading, isError, refetch } = useRajyaSabhaMember(memberId);
  if (memberId == null) return null;
  return (
    <ProfileSheet onClose={onClose} width="max-w-3xl" isLoading={isLoading} isError={isError || (!isLoading && !m)} onRetry={refetch}
      errorText="Could not load this member."
      kicker={`Member of Parliament · Rajya Sabha${m?.is_minister ? ' · Minister' : ''}`}
      title={m?.name}
      subtitle={m && <>
        {m.name_hi && <span className="block text-[15px] text-ink-2" lang="hi">{m.name_hi}</span>}
        {m.state === 'Nominated' ? 'Nominated member' : m.state} ·{' '}
        {m.party_id ? <button onClick={() => onOpenParty(m.party_id)} className="link">{m.party}</button> : (m.party || 'No party')}
      </>}>
      {m && <>
        <SheetFigures items={[
          { label: 'Current term', value: `${year(m.term_start)}–${year(m.term_end)}` },
          { label: 'Terms in the Rajya Sabha', value: m.terms_served ?? '—' },
          { label: 'Term ends', value: m.term_end || '—' },
          { label: m.questions_since ? `Questions asked since ${m.questions_since.slice(0, 4)}` : 'Questions asked', value: num(m.questions_total) },
        ]} />
        <InTheNews kind="rs" refId={m.id} />
        {m.questions_total > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <SheetSection title="Questions by ministry" note="Rajya Sabha questions this member asked, from sansad.in.">
              <ul>
                {m.questions_by_ministry.map((x) => (
                  <li key={x.ministry || '—'} className={SHEET_ROW}>
                    <span className="text-ink-2 truncate">{x.ministry || 'Ministry not given'}</span>
                    <span className="num text-muted">{num(x.count)}</span>
                  </li>
                ))}
              </ul>
            </SheetSection>
            <SheetSection title="Recent questions">
              <div className="max-h-72 overflow-y-auto pr-1">
                {m.recent_questions.map((q) => (
                  <a key={q.id} href={q.official_url || undefined} target="_blank" rel="noopener noreferrer" className={`${SHEET_ROW} group`}>
                    <span><span className="text-ink group-hover:underline">{q.title}</span> <span className="text-faint">· {q.ministry}</span></span>
                    <span className="num text-[12px] text-faint flex-shrink-0">{day(q.date)}</span>
                  </a>
                ))}
              </div>
            </SheetSection>
          </div>
        )}
        {m.bills?.length > 0 && (
          <SheetSection title="Private member's bills" note="Introduced in the Rajya Sabha since June 2024.">
            {m.bills.map((b) => (
              <a key={b.id} href={b.passed_url || b.text_url || b.source_url} target="_blank" rel="noopener noreferrer" className={`${SHEET_ROW} group`}>
                <span className="text-ink group-hover:underline">{b.title}</span>
                <span className="text-[12px] text-faint flex-shrink-0">{b.assented_on ? 'Law' : b.status} · {day(b.introduced_on)}</span>
              </a>
            ))}
          </SheetSection>
        )}
        <p className="text-[12px] text-faint">
          Source: <a href={m.source_url} target="_blank" rel="noopener noreferrer" className="link inline-flex items-center gap-0.5">
            sansad.in Rajya Sabha members <ExternalLink className="w-3 h-3" aria-hidden="true" /></a>. Assets and declared cases are not
          shown: Raven's affidavit data covers Lok Sabha and assembly candidates, not Rajya Sabha members.
        </p>
        <SourceNote ids={['rajya_sabha', 'rajya_sabha_questions']} />
      </>}
    </ProfileSheet>
  );
}
