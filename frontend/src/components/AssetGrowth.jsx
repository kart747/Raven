import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { formatCrore } from '../lib/format';
import { useAssetGrowth, useAssetGrowthElections } from '../lib/queries';
import { ErrorNote, INPUT, Panel, PanelHeader, Segmented, SkeletonRows, TABLE, TABLE_WRAP, TD, TH } from './ui/Panel';
import SourceNote from './ui/SourceNote';

const SORTS = [
  { id: 'increase', label: 'Largest ₹ increase' },
  { id: 'pct', label: 'Largest % increase' },
  { id: 'decrease', label: 'Largest decrease' },
];
const RESULTS = [{ id: '', label: 'All' }, { id: 'won', label: 'Re-elected' }, { id: 'lost', label: 'Not re-elected' }];

/** Declared assets in two affidavits for members who stood again (Lok Sabha and assemblies). */
export default function AssetGrowth({ onOpenParty }) {
  const [sort, setSort] = useState('increase');
  const [result, setResult] = useState('');
  const [election, setElection] = useState('Lok Sabha 2024');
  const { data: elections = [] } = useAssetGrowthElections();
  const { data, isLoading, isError, refetch } = useAssetGrowth({ sort, result, election, limit: 25 });
  const before = data?.previous_election || 'before';
  const s = data?.summary;

  return (
    <Panel className="flex flex-col gap-5">
      <PanelHeader
        title={`Declared assets, ${before} to ${election}`}
        description={<>
          Members elected in {before} who stood again in {election}, compared affidavit to affidavit by MyNeta.
          {s && <strong className="font-semibold text-ink-2">{` ${s.increased} of ${s.count} declared more in ${election}; ${s.doubled_or_more} at least doubled; the median change was +${s.median_pct}%.`}</strong>}
          {' '}Figures are self-declared. Percentages from small earlier values can be very large. A change in declared
          assets is not by itself evidence of wrongdoing.
        </>} />
      <div className="flex flex-wrap items-center gap-2">
        <Segmented label="Sort" value={sort} onChange={setSort} options={SORTS.map((o) => [o.id, o.label])} />
        <Segmented label="Result" value={result} onChange={setResult} options={RESULTS.map((o) => [o.id, o.label])} />
        <select value={election} onChange={(e) => setElection(e.target.value)} className={`${INPUT} w-auto py-1.5`} aria-label="Election">
          {elections.map((e) => <option key={e.election} value={e.election}>{e.election} ({e.count})</option>)}
        </select>
      </div>
      <div className={TABLE_WRAP}>
        <table className={TABLE}>
          <thead>
            <tr>
              <th className={TH}>Member</th>
              <th className={TH}>Seat</th>
              <th className={`${TH} text-right`}>{before}</th>
              <th className={`${TH} text-right`}>{election}</th>
              <th className={`${TH} text-right`}>Change</th>
              <th className={TH}>Result</th>
              <th className={TH}><span className="sr-only">Source</span></th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? <tr><td colSpan="7" className="px-3"><SkeletonRows rows={8} /></td></tr>
              : isError ? <tr><td colSpan="7"><ErrorNote onRetry={refetch}>Could not load the comparisons.</ErrorNote></td></tr>
                : data.rows.length === 0 ? <tr><td colSpan="7" className="py-10 text-center text-muted">No comparisons for this election yet.</td></tr>
                  : data.rows.map((r) => (
                    <tr key={r.comparison_url} className="hover:bg-subtle/60">
                      <td className={TD}>
                        <div className="text-ink font-semibold">{r.name}</div>
                        {r.party_id ? (
                          <button onClick={() => onOpenParty(r.party_id)} className="text-[12px] text-muted hover:text-ink hover:underline text-left">{r.party}</button>
                        ) : <span className="text-[12px] text-muted">{r.party}</span>}
                        {r.remarks && <div className="text-[12px] text-faint">{r.remarks}</div>}
                      </td>
                      <td className={TD}><span className="text-ink-2">{r.constituency || '—'}</span><div className="text-[12px] text-faint">{r.state}</div></td>
                      <td className={`${TD} text-right num text-muted whitespace-nowrap`}>{formatCrore(r.assets_before, 1)}</td>
                      <td className={`${TD} text-right num text-ink whitespace-nowrap`}>{formatCrore(r.assets_now, 1)}</td>
                      <td className={`${TD} text-right num font-semibold whitespace-nowrap ${r.increase >= 0 ? 'text-ink' : 'text-muted'}`}>
                        {r.increase >= 0 ? '+' : '−'}{formatCrore(Math.abs(r.increase), 1)}
                        <div className="text-[12px] font-normal text-faint">{r.pct != null ? `${r.pct > 0 ? '+' : ''}${r.pct.toLocaleString('en-IN')}%` : ''}</div>
                      </td>
                      <td className={`${TD} text-[13px]`}>{r.won ? <span className="text-pos">Re-elected</span> : <span className="text-muted">Not re-elected</span>}</td>
                      <td className={`${TD} text-right`}>
                        <a href={r.comparison_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[12px] text-accent hover:underline whitespace-nowrap">
                          Compare <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      </td>
                    </tr>
                  ))}
          </tbody>
        </table>
      </div>
      <SourceNote ids={['asset_comparisons']} />
    </Panel>
  );
}
