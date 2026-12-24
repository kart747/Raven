import { fiscalYear, formatInr } from '../../lib/format';
import { useNgos } from '../../lib/queries';
import { Panel, PanelHeader } from '../ui/Panel';
import { STATUS_COLORS, UNUSUAL_NOTE } from './constants';

/** Year-over-year jumps and, once loaded from official MHA lists, suspensions and cancellations. */
export default function NgoAlerts({ stats, onOpenNgo }) {
  const verified = stats.suspended_ngos_count + stats.cancelled_ngos_count > 0;
  const suspended = useNgos({ status: 'Suspended', limit: 50 }, { enabled: verified });
  const cancelled = useNgos({ status: 'Cancelled', limit: 50 }, { enabled: verified });
  const flagged = verified ? [...(suspended.data?.data || []), ...(cancelled.data?.data || [])] : [];

  return (
    <div className={`grid grid-cols-1 ${flagged.length ? 'lg:grid-cols-2' : ''} gap-6`}>
      <Panel>
        <PanelHeader size="md" title="Largest year-on-year increases"
          description="Where an NGO's declared foreign contributions at least doubled from one year to the next (from at least ₹1 lakh, by at least ₹25 lakh). An increase is not by itself a sign of wrongdoing." />
        {stats.flagged_spikes.length === 0 ? (
          <p className="py-8 text-center text-[13px] text-muted">No increases meet the threshold.</p>
        ) : (
          <ol className={`mt-3 max-h-[420px] overflow-y-auto pr-1 ${flagged.length ? '' : 'lg:columns-2 lg:gap-10'}`}>
            {stats.flagged_spikes.map((s) => (
              <li key={`${s.ngo_id}-${s.year}`} className="break-inside-avoid py-2.5 border-b border-rule flex items-start justify-between gap-3 text-[13px]">
                <div className="min-w-0">
                  <button onClick={() => onOpenNgo(s.ngo_id)} className="text-left font-semibold text-ink hover:underline">{s.ngo_name}</button>
                  <div className="text-[12px] text-faint">{s.state} · {fiscalYear(s.year - 1)} to {fiscalYear(s.year)}{s.unusual && <span className="text-muted" title={UNUSUAL_NOTE}> · check: may be a typing error</span>}</div>
                </div>
                <div className="text-right flex-shrink-0">
                  <div className="num text-ink-2 whitespace-nowrap">{formatInr(s.previous_amount)} → <span className="text-ink font-semibold">{formatInr(s.current_amount)}</span></div>
                  <div className="num text-[12px] text-muted">+{Math.round(s.percentage_increase).toLocaleString('en-IN')}%</div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </Panel>

      {flagged.length > 0 && (
        <Panel>
          <PanelHeader size="md" title="Suspended or cancelled" description="From official MHA lists loaded into Raven." />
          <ul className="mt-3 max-h-[420px] overflow-y-auto pr-1">
            {flagged.map((ngo) => (
              <li key={ngo.id} className="py-2.5 border-b border-rule flex items-center justify-between gap-3 text-[13px]">
                <div className="min-w-0">
                  <button onClick={() => onOpenNgo(ngo.id)} className="text-left font-semibold text-ink hover:underline">{ngo.name}</button>
                  <div className="text-[12px] text-faint">FCRA {ngo.fcra_registration_number} · {ngo.state}</div>
                </div>
                <span className={`px-2 py-0.5 rounded border text-[12px] font-semibold ${STATUS_COLORS[ngo.registration_status]}`}>{ngo.registration_status}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}
