import { Suspense } from 'react';
import { useT } from '../lib/i18n';
import lazyPage from '../lib/lazyPage';
import { useCandidateStateSummary, useNgoStateTotals } from '../lib/queries';
import IndiaMap from './IndiaMap';
import FindRepresentative from './dashboard/FindRepresentative';
import KeyFacts from './dashboard/KeyFacts';
import LokSabhaHouse from './dashboard/LokSabhaHouse';
import SectionTeasers from './dashboard/SectionTeasers';
import StateDossier from './dashboard/StateDossier';
import TodayDesk, { LiveStatus } from './dashboard/TodayDesk';
import UnrestDesk from './dashboard/UnrestDesk';

const SeatMap = lazyPage(() => import('./SeatMap'));

const today = () => new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

/** The front page: today's news and who it names, finding your representative, the Lok Sabha, the datasets, the maps. */
export default function Overview({ hash, setHash, selectedState, open }) {
  const t = useT();
  const { data: lsSummary = {} } = useCandidateStateSummary();
  const { data: vsSummary = {} } = useCandidateStateSummary('Vidhan Sabha');
  const { data: ngoTotals = {} } = useNgoStateTotals();

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b-2 border-ink pb-2 -mb-4">
        <span className="flex flex-wrap items-baseline gap-x-3">
          <span className="font-serif text-[15px] font-semibold text-ink">{today()}</span>
          <LiveStatus />
        </span>
        <span className="text-[12px] text-muted">
          {t('notice.title')}{' '}
          <button onClick={() => setHash({ tab: 'sources' })} className="link">{t('overview.sources')}</button>
        </span>
      </div>

      <UnrestDesk onOpenState={(state) => {
        setHash({ state });
        document.getElementById('state-map')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }} />
      <TodayDesk onOpenLive={() => setHash({ tab: 'live' })} onOpenEntity={open.entity} />
      <FindRepresentative onOpenMp={open.mp} onOpenCandidate={open.candidate} onOpenRs={open.rs} />
      <LokSabhaHouse onOpenMp={open.mp} />
      <SectionTeasers setHash={setHash} />
      <KeyFacts onNavigate={(link) => setHash(link)} />

      <div id="state-map" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start scroll-mt-4">
        <div className="lg:col-span-7">
          {hash.map === 'seats' ? (
            <Suspense fallback={<div className="panel rounded-2xl min-h-[480px]" />}>
              <SeatMap onOpenMp={open.mp} onShowStates={() => setHash({ map: null })} />
            </Suspense>
          ) : (
            <IndiaMap selectedState={selectedState} onSelectState={(state) => setHash({ state })}
              lsSummary={lsSummary} vsSummary={vsSummary} ngoTotals={ngoTotals} onShowSeats={() => setHash({ map: 'seats' })} />
          )}
        </div>
        <div className="lg:col-span-5">
          <StateDossier state={selectedState} candidateSummary={lsSummary[selectedState]} onOpenMp={open.mp}
            onOpenCandidate={open.candidate} onOpenRs={open.rs} />
        </div>
      </div>
    </div>
  );
}
