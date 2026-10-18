import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { partyColour } from '../lib/parties';
import { useRajyaSabha } from '../lib/queries';
import SourceNote from './ui/SourceNote';
import { ErrorNote, INPUT, Panel, PanelHeader, Segmented, SkeletonRows, TABLE, TD, TH } from './ui/Panel';

/** All sitting Rajya Sabha members, filterable by name, state or party. */
export default function RajyaSabhaMembers({ onOpenMember, onOpenParty }) {
  const { data, isLoading, isError, refetch } = useRajyaSabha();
  const [q, setQ] = useState('');
  const [ministers, setMinisters] = useState(false);
  const members = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (data?.data || []).filter((m) => (!ministers || m.is_minister) && (!s
      || [m.name, m.name_hi, m.state, m.party, m.party_id].some((v) => v && v.toLowerCase().includes(s))));
  }, [data, q, ministers]);

  return (
    <Panel className="flex flex-col gap-5">
      <PanelHeader title="Rajya Sabha"
        description={<>
          {data ? `${data.total} sitting members` : 'Sitting members'}, from sansad.in.
          {data?.seats_by_party?.length > 0 && <> Largest parties: {data.seats_by_party.slice(0, 5).map((p) => `${p.party} ${p.members}`).join(' · ')}.</>}
        </>}
        actions={<>
          <Segmented label="Members" value={ministers} onChange={setMinisters} options={[[false, 'All'], [true, 'Ministers']]} />
          <div className="relative w-full sm:w-56">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-faint" aria-hidden="true" />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, state or party" aria-label="Filter members"
              className={`${INPUT} pl-9 py-1.5`} />
          </div>
        </>} />
      {isLoading ? <SkeletonRows rows={8} /> : isError ? <ErrorNote onRetry={refetch}>Could not load Rajya Sabha members.</ErrorNote> : (
        <div className="relative max-h-[520px] overflow-y-auto rounded-xl border border-rule">
          <table className={TABLE}>
            <thead className="sticky top-0 z-10">
              <tr><th className={TH}>Member</th><th className={TH}>State</th><th className={TH}>Party</th><th className={`${TH} text-right`}>Term ends</th></tr>
            </thead>
            <tbody>
              {members.length === 0 ? (
                <tr><td colSpan="4" className="py-10 text-center text-muted">No members match.</td></tr>
              ) : members.map((m) => (
                <tr key={m.id} className="hover:bg-subtle/60">
                  <td className={`${TD} !py-2`}>
                    <button onClick={() => onOpenMember(m.id)} className="text-ink font-semibold text-left hover:underline">{m.name}</button>
                    {m.is_minister && <span className="ml-2 text-[11px] font-semibold text-muted">Minister</span>}
                  </td>
                  <td className={`${TD} !py-2 text-ink-2`}>{m.state}</td>
                  <td className={`${TD} !py-2`}>
                    {m.party_id ? (
                      <button onClick={() => onOpenParty(m.party_id)} className="inline-flex items-center gap-1.5 text-ink-2 hover:text-ink hover:underline">
                        <span className="w-2 h-2 rounded-full" style={{ background: partyColour(m.party_id) }} aria-hidden="true" />{m.party_id}
                      </button>
                    ) : <span className="text-muted">{m.party || '—'}</span>}
                  </td>
                  <td className={`${TD} !py-2 text-right num text-muted`}>{m.term_end || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <SourceNote ids={['rajya_sabha']} />
    </Panel>
  );
}
