import { useState } from 'react';
import { Download, ExternalLink, Search } from 'lucide-react';
import { apiUrl } from '../api';
import { fiscalYear, formatInr } from '../lib/format';
import { partyColour } from '../lib/parties';
import { useDashboardStats, useDebounced, useDonations } from '../lib/queries';
import Pagination from './ui/Pagination';
import SourceNote from './ui/SourceNote';
import { BUTTON, ErrorNote, INPUT, Panel, PanelHeader, Segmented, SkeletonRows, TABLE, TABLE_WRAP, TD, TH } from './ui/Panel';

const LIMIT = 25;
const YEARS = [2019, 2020, 2021, 2022, 2023];
const SORTS = [['amount', 'Largest'], ['newest', 'Newest'], ['oldest', 'Oldest']];
const UNDISCLOSED = 'Bought before 12 Apr 2019; the disclosure does not name the purchaser';

/** Every encashed electoral bond, joined to its purchaser on the bond number. */
export default function DonationsTable({ onOpenDonor }) {
  const [search, setSearch] = useState('');
  const [party, setParty] = useState('');
  const [year, setYear] = useState('');
  const [sort, setSort] = useState('amount');
  const [offset, setOffset] = useState(0);
  const query = useDebounced(search.trim());
  const filters = { search: query, party_id: party, year, sort };
  const { data, isLoading, isError, isFetching, refetch } = useDonations({ ...filters, limit: LIMIT, offset });
  // Parties that encashed bonds (from the overview figures, already cached)
  const { data: stats } = useDashboardStats();
  const parties = stats?.party_shares || [];
  const rows = data?.data || [];
  const set = (setter) => (v) => { setter(v); setOffset(0); };

  return (
    <Panel className="flex flex-col gap-5">
      <PanelHeader
        title="Electoral bonds"
        description="Every bond a party encashed from 12 April 2019 to 24 January 2024 (the last encashment in SBI's disclosure to the Election Commission), joined to its purchaser on the bond number. Select a purchaser for their profile."
        actions={<button onClick={() => window.open(apiUrl('/api/v1/donations', { ...filters, export_csv: true }))} className={BUTTON}>
          <Download className="w-3.5 h-3.5" aria-hidden="true" /> Download CSV
        </button>} />

      <div className="flex flex-col lg:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-faint" aria-hidden="true" />
          <input type="search" placeholder="Search purchaser or party" aria-label="Search purchaser or party" value={search}
            onChange={(e) => { setSearch(e.target.value); setOffset(0); }} className={`${INPUT} pl-9`} />
        </div>
        <select value={party} onChange={(e) => set(setParty)(e.target.value)} className={`${INPUT} lg:w-64`} aria-label="Party">
          <option value="">All parties</option>
          {parties.map((p) => <option key={p.party_id} value={p.party_id}>{p.party_name}</option>)}
        </select>
        <select value={year} onChange={(e) => set(setYear)(e.target.value)} className={`${INPUT} lg:w-44`} aria-label="Fiscal year">
          <option value="">All years</option>
          {YEARS.map((y) => <option key={y} value={y}>{fiscalYear(y)}</option>)}
        </select>
        <Segmented label="Sort" value={sort} onChange={set(setSort)} options={SORTS} className="self-start lg:self-center" />
      </div>

      <div className={TABLE_WRAP}>
        <table className={TABLE}>
          <thead>
            <tr>
              <th className={TH}>Purchaser</th>
              <th className={TH}>Encashed by</th>
              <th className={TH}>Date</th>
              <th className={`${TH} text-right`}>Amount</th>
              <th className={`${TH} text-right`}><span className="sr-only">Source</span></th>
            </tr>
          </thead>
          <tbody className={isFetching && !isLoading ? 'opacity-60 transition-opacity' : ''}>
            {isLoading ? (
              <tr><td colSpan="5" className="px-3"><SkeletonRows rows={10} /></td></tr>
            ) : isError ? (
              <tr><td colSpan="5"><ErrorNote onRetry={refetch}>Could not load the bonds.</ErrorNote></td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan="5" className="py-10 text-center text-muted">No bonds match these filters.</td></tr>
            ) : rows.map((item) => (
              <tr key={item.id} className="hover:bg-subtle/60">
                <td className={TD}>
                  {item.donor_name === 'UNKNOWN DONOR' ? (
                    <span className="text-muted italic" title={UNDISCLOSED}>Purchaser not disclosed</span>
                  ) : (
                    <button onClick={() => onOpenDonor?.(item.donor_id)} className="text-ink font-semibold text-left hover:underline">
                      {item.donor_name}
                    </button>
                  )}
                </td>
                <td className={TD}>
                  <span className="inline-flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: partyColour(item.party_id) }} aria-hidden="true" />
                    <span className="text-ink-2">{item.party_name}</span>
                  </span>
                </td>
                <td className={`${TD} num text-muted whitespace-nowrap`}>{item.date || fiscalYear(item.year)}</td>
                <td className={`${TD} num text-right text-ink font-semibold whitespace-nowrap`}>{formatInr(item.amount)}</td>
                <td className={`${TD} text-right`}>
                  <a href={item.source_url} target="_blank" rel="noopener noreferrer" title={item.source_name}
                    className="inline-flex items-center gap-1 text-[12px] text-accent hover:underline whitespace-nowrap">
                    Source <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Pagination offset={offset} limit={LIMIT} total={data?.total || 0} noun="bonds" onChange={setOffset} fetching={isFetching && !isLoading} />
      <SourceNote ids={['electoral_bonds']} />
    </Panel>
  );
}
