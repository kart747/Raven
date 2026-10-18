import { useState } from 'react';
import { useCandidateStateSummary } from '../../lib/queries';
import { useT } from '../../lib/i18n';
import { CandidatesPanel, LegislativePanel, NgoPanel } from './DossierPanels';
import InTheNews from '../live/InTheNews';
import { Panel } from '../ui/Panel';

const TABS = [
  { id: 'candidates', label: 'state.tab.ls', source: 'Source: MyNeta / ADR (Lok Sabha 2024 affidavits)' },
  { id: 'mlas', label: 'state.tab.mla', source: 'Source: MyNeta / ADR (latest assembly election affidavits)' },
  { id: 'ngos', label: 'state.tab.ngo', source: 'Source: FCRA annual returns (MHA)' },
  { id: 'legislative', label: 'state.tab.parl', source: 'Source: Lok Sabha activity (Vonter dataset)' },
  { id: 'news', label: 'state.tab.news', source: 'Source: live headlines from public feeds that name the state' },
];

export default function StateDossier({ state, candidateSummary, onOpenMp, onOpenCandidate, onOpenRs }) {
  const t = useT();
  const tr = t;
  const [tab, setTab] = useState('candidates');
  const active = TABS.find((t) => t.id === tab);
  const { data: mlaSummary = {} } = useCandidateStateSummary('Vidhan Sabha');

  return (
    <Panel className="flex flex-col gap-4 min-h-[480px]">
      <div>
        <span className="text-[12px] text-faint">{t('state.profile')}</span>
        <h2 className="font-serif text-[22px] font-semibold text-ink leading-tight">{state || t('state.select')}</h2>
      </div>

      <div className="flex gap-1 border-b border-rule overflow-x-auto" role="tablist">
        {TABS.map((tb) => (
          <button key={tb.id} role="tab" aria-selected={tab === tb.id} onClick={() => setTab(tb.id)}
            className={`relative px-2 py-2 text-[13px] whitespace-nowrap ${tab === tb.id ? 'text-ink font-semibold' : 'text-muted hover:text-ink'}`}>
            {tr(tb.label)}
            {tab === tb.id && <span className="absolute left-2 right-2 -bottom-px h-[2px] bg-ink" aria-hidden="true" />}
          </button>
        ))}
      </div>

      {state ? (
        tab === 'candidates' ? <CandidatesPanel state={state} summary={candidateSummary} onOpenCandidate={onOpenCandidate} />
          : tab === 'mlas' ? <CandidatesPanel state={state} summary={mlaSummary[state]} house="Vidhan Sabha" noun="Sitting MLAs" onOpenCandidate={onOpenCandidate} />
          : tab === 'ngos' ? <NgoPanel state={state} />
            : tab === 'news' ? <InTheNews kind="state" refId={state} title="Latest headlines" />
              : <LegislativePanel state={state} onOpenMp={onOpenMp} onOpenRs={onOpenRs} />
      ) : (
        <div className="flex-1 flex flex-col justify-center gap-2 rounded-xl bg-subtle px-6 py-10">
          <h3 className="font-serif text-lg font-semibold text-ink">{t('state.empty.title')}</h3>
          <p className="text-[13px] text-muted max-w-sm leading-relaxed">{t('state.empty.body')}</p>
        </div>
      )}

      {state && <div className="text-[12px] text-faint border-t border-rule pt-2 mt-auto">{active.source}</div>}
    </Panel>
  );
}
