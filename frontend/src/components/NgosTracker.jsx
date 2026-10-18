import { useNgoStats } from '../lib/queries';
import NgoSummaryCards from './ngos/NgoSummaryCards';
import NgoCharts from './ngos/NgoCharts';
import NgoAlerts from './ngos/NgoAlerts';
import NgoDirectory from './ngos/NgoDirectory';
import NgoLedger from './ngos/NgoLedger';
import { ErrorNote } from './ui/Panel';
import SourceNote from './ui/SourceNote';

export default function NgosTracker({ onOpenNgo }) {
  const { data: stats, isError, refetch } = useNgoStats();

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="font-serif text-[28px] sm:text-[32px] font-semibold text-ink leading-tight">NGO foreign funding</h1>
        <p className="mt-2 text-[14px] text-muted max-w-3xl">
          Foreign contributions NGOs declared in their FCRA annual returns to the Ministry of Home Affairs, FY2016-17 to
          FY2020-21. Sectors are inferred from each NGO's name and can be wrong.
        </p>
      </div>

      {isError && <ErrorNote onRetry={refetch}>Could not load the NGO figures.</ErrorNote>}
      <NgoSummaryCards stats={stats} />
      <SourceNote ids={['fcra']} className="-mt-5 border-t-0 pt-0" />
      {stats && <NgoCharts stats={stats} onOpenNgo={onOpenNgo} />}
      {stats && <NgoAlerts stats={stats} onOpenNgo={onOpenNgo} />}
      <NgoDirectory onOpenNgo={onOpenNgo} />
      <NgoLedger onOpenNgo={onOpenNgo} />
    </div>
  );
}
