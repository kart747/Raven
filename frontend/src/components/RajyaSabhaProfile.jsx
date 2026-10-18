import { ExternalLink } from 'lucide-react';
import { useRajyaSabhaMember } from '../lib/queries';
import InTheNews from './live/InTheNews';
import ProfileSheet, { SheetFigures } from './ui/ProfileSheet';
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
        ]} />
        <InTheNews kind="rs" refId={m.id} />
        <p className="text-[12px] text-faint">
          Source: <a href={m.source_url} target="_blank" rel="noopener noreferrer" className="link inline-flex items-center gap-0.5">
            sansad.in Rajya Sabha members <ExternalLink className="w-3 h-3" aria-hidden="true" /></a>. Assets and declared cases are not
          shown: Raven's affidavit data covers Lok Sabha and assembly candidates, not Rajya Sabha members.
        </p>
        <SourceNote ids={['rajya_sabha']} />
      </>}
    </ProfileSheet>
  );
}
