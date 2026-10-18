import { Suspense, lazy } from 'react';
import { useT } from '../lib/i18n';
import { useCandidateStateSummary, useDashboardStats, useNgoStateTotals } from '../lib/queries';
import DashboardStats from './DashboardStats';
import IndiaMap from './IndiaMap';
import BondFlows from './dashboard/BondFlows';
import KeyFacts from './dashboard/KeyFacts';
import LiveTicker from './dashboard/LiveTicker';
import StateDossier from './dashboard/StateDossier';

const SeatMap = lazy(() => import('./SeatMap'));

/** The front page: headline figures, key facts, where the money went, latest news and the maps. */
export default function Overview({ hash, setHash, selectedState, open }) {
  const t = useT();
  const { data: stats, isLoading, isError, refetch } = useDashboardStats();
  const { data: lsSummary = {} } = useCandidateStateSummary();
  const { data: vsSummary = {} } = useCandidateStateSummary('Vidhan Sabha');
  const { data: ngoTotals = {} } = useNgoStateTotals();

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="font-serif text-[28px] sm:text-[36px] leading-tight font-semibold text-ink max-w-4xl">
          Follow the money in Indian politics.
        </h1>
        <p className="mt-2 text-[14px] text-muted max-w-3xl">
          <strong className="font-semibold text-ink-2">{t('notice.title')}</strong> {t('notice.body')}{' '}
          <button onClick={() => setHash({ tab: 'sources' })} className="link">Sources and data quality</button>
        </p>
      </div>
      <DashboardStats stats={stats} loading={isLoading} error={isError} onRetry={refetch} onOpenDonor={open.donor} onOpenParty={open.party}
        facts={<KeyFacts onNavigate={(link) => setHash(link)} />} />
      <BondFlows onOpenDonor={open.donor} onOpenParty={open.party} />
      <LiveTicker onOpenLive={() => setHash({ tab: 'live' })} />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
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
