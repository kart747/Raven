import { Suspense } from 'react';
import lazyPage from '../lib/lazyPage';
import { useCandidateStateSummary, useNgoStateTotals } from '../lib/queries';
import IndiaMap from './IndiaMap';
import BondFlows from './dashboard/BondFlows';
import KeyFacts from './dashboard/KeyFacts';

const SeatMap = lazyPage(() => import('./SeatMap'));
const LivePanel = lazyPage(() => import('./live/LivePanel'));

/** One widget for an <iframe> on another site (#embed=<id>), with a credit line; links open the full site. */
export default function Embed({ id }) {
  const { data: lsSummary = {} } = useCandidateStateSummary();
  const { data: vsSummary = {} } = useCandidateStateSummary('Vidhan Sabha');
  const { data: ngoTotals = {} } = useNgoStateTotals();
  const open = (patch) => window.open(`${window.location.pathname}#${new URLSearchParams(
    Object.entries(patch).filter(([, v]) => v != null)).toString()}`, '_blank', 'noopener');
  const openEntity = ({ kind, ref }) => open(kind === 'state' ? { state: ref }
    : { [{ mp: 'mp', rs: 'rs', mla: 'cand', party: 'party', purchaser: 'donor' }[kind] || 'q']: ref });

  return (
    <div className="min-h-screen bg-page text-ink-2 p-3 flex flex-col gap-2">
      <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
        {id === 'flows' && <BondFlows onOpenDonor={(donor) => open({ donor })} onOpenParty={(party) => open({ party })} />}
        {id === 'facts' && <KeyFacts onNavigate={(link) => open(link)} />}
        {id === 'map' && <IndiaMap selectedState={null} onSelectState={(state) => open({ state })} lsSummary={lsSummary} vsSummary={vsSummary} ngoTotals={ngoTotals} />}
        {id === 'seats' && <SeatMap onOpenMp={(mp) => open({ mp })} />}
        {id === 'live' && <LivePanel compact onOpenEntity={openEntity} />}
      </Suspense>
      <a href={window.location.pathname} target="_blank" rel="noopener noreferrer" className="text-[12px] text-muted hover:text-ink">
        Source: Raven, open public-records data on Indian politics · {window.location.host}
      </a>
    </div>
  );
}
