import { useDashboardStats } from '../lib/queries';
import DashboardStats from './DashboardStats';
import DonationsTable from './DonationsTable';
import BondFlows from './dashboard/BondFlows';

/** The electoral bonds tab: totals, who received the money, the largest purchasers, the flows and every bond. */
export default function ElectoralBonds({ onOpenDonor, onOpenParty }) {
  const { data: stats, isLoading, isError, refetch } = useDashboardStats();
  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="font-serif text-[28px] sm:text-[32px] font-semibold text-ink leading-tight">Electoral bonds</h1>
        <p className="mt-2 text-[14px] text-muted max-w-3xl">
          Every bond encashed between 12 April 2019 and 24 January 2024, matched to the party that encashed it by the
          number printed on the bond. The State Bank of India disclosed the data to the Election Commission on the
          Supreme Court's order; the scheme was struck down on 15 February 2024.
        </p>
      </div>
      <DashboardStats stats={stats} loading={isLoading} error={isError} onRetry={refetch} onOpenDonor={onOpenDonor} onOpenParty={onOpenParty} />
      <BondFlows onOpenDonor={onOpenDonor} onOpenParty={onOpenParty} />
      <DonationsTable onOpenDonor={onOpenDonor} />
    </div>
  );
}
