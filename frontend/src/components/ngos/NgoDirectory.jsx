import { useState } from 'react';
import { Search } from 'lucide-react';
import { formatInr } from '../../lib/format';
import { useDebounced, useNgos } from '../../lib/queries';
import Pagination from '../ui/Pagination';
import SourceNote from '../ui/SourceNote';
import { ErrorNote, INPUT, Panel, PanelHeader, SkeletonRows, TABLE, TABLE_WRAP, TD, TH } from '../ui/Panel';
import { SECTOR_COLORS, STATUS_COLORS, statusLabel } from './constants';

const LIMIT = 25;

export default function NgoDirectory({ onOpenNgo }) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [sector, setSector] = useState('');
  const [offset, setOffset] = useState(0);
  const query = useDebounced(search.trim());
  const { data, isLoading, isError, isFetching, refetch } = useNgos({ search: query, status, sector, limit: LIMIT, offset });
  const rows = data?.data || [];
  const update = (setter) => (e) => { setter(e.target.value); setOffset(0); };

  return (
    <Panel className="flex flex-col gap-5">
      <PanelHeader title="NGO directory" description="Every NGO in the FCRA returns data, largest total foreign contributions first. Select one for its returns." />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-faint" aria-hidden="true" />
          <input type="search" placeholder="NGO name or FCRA number" aria-label="Search NGOs" value={search} onChange={update(setSearch)} className={`${INPUT} pl-9`} />
        </div>
        <select value={status} onChange={update(setStatus)} className={INPUT} aria-label="Registration status">
          <option value="">Any registration status</option>
          <option value="Active">Active</option>
          <option value="Suspended">Suspended</option>
          <option value="Cancelled">Cancelled</option>
          <option value="Unknown">Unverified</option>
        </select>
        <select value={sector} onChange={update(setSector)} className={INPUT} aria-label="Sector">
          <option value="">All sectors</option>
          {Object.keys(SECTOR_COLORS).map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      <div className={TABLE_WRAP}>
        <table className={TABLE}>
          <thead>
            <tr>
              <th className={TH}>NGO</th>
              <th className={TH}>State</th>
              <th className={TH} title="Inferred from the organisation's name">Sector (inferred)</th>
              <th className={TH}>Status</th>
              <th className={`${TH} text-right`}>Foreign contributions</th>
            </tr>
          </thead>
          <tbody className={isFetching && !isLoading ? 'opacity-60 transition-opacity' : ''}>
            {isLoading ? (
              <tr><td colSpan="5" className="px-3"><SkeletonRows rows={10} /></td></tr>
            ) : isError ? (
              <tr><td colSpan="5"><ErrorNote onRetry={refetch}>Could not load NGOs.</ErrorNote></td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan="5" className="py-10 text-center text-muted">No NGOs match these filters.</td></tr>
            ) : rows.map((ngo) => (
              <tr key={ngo.id} className="hover:bg-subtle/60">
                <td className={TD}>
                  <button onClick={() => onOpenNgo(ngo.id)} className="font-semibold text-ink text-left hover:underline">{ngo.name}</button>
                  <div className="text-[12px] text-faint">FCRA {ngo.fcra_registration_number}</div>
                </td>
                <td className={`${TD} text-ink-2`}>{ngo.state}</td>
                <td className={`${TD} text-ink-2`}>{ngo.sector}</td>
                <td className={TD}>
                  <span className={`inline-flex px-1.5 py-0.5 rounded border text-[11px] font-semibold ${STATUS_COLORS[ngo.registration_status]}`}>
                    {statusLabel(ngo.registration_status)}
                  </span>
                </td>
                <td className={`${TD} text-right`}>
                  <span className="num text-ink font-semibold">{formatInr(ngo.total_foreign_funding)}</span>
                  <div className="text-[12px] text-faint">{ngo.donation_count} annual returns</div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Pagination offset={offset} limit={LIMIT} total={data?.total || 0} noun="NGOs" onChange={setOffset} fetching={isFetching && !isLoading} />
      <SourceNote ids={['fcra']} />
    </Panel>
  );
}
