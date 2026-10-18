import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Moon, Search, Sun, WifiOff } from 'lucide-react';
import DashboardStats from './components/DashboardStats';
import IndiaMap from './components/IndiaMap';
import useHashParams from './lib/useHashParams';
import { LANGS, LangContext, translate } from './lib/i18n';
import LiveTicker from './components/dashboard/LiveTicker';
import BondFlows from './components/dashboard/BondFlows';
import KeyFacts from './components/dashboard/KeyFacts';
import StateDossier from './components/dashboard/StateDossier';
import { useApiStatus, useCandidateStateSummary, useDashboardStats, useNgoStateTotals } from './lib/queries';
import { useTheme } from './lib/theme';
import ErrorBoundary from './components/ui/ErrorBoundary';
import { API_BASE } from './api';

// Tabs and profile windows load on demand to keep the first page light
const DonationsTable = lazy(() => import('./components/DonationsTable'));
const CandidatesTable = lazy(() => import('./components/CandidatesTable'));
const NgosTracker = lazy(() => import('./components/NgosTracker'));
const LegislativeTracker = lazy(() => import('./components/LegislativeTracker'));
const Sources = lazy(() => import('./components/Sources'));
const BriefViewer = lazy(() => import('./components/BriefViewer'));
const DonorProfile = lazy(() => import('./components/DonorProfile'));
const PartyProfile = lazy(() => import('./components/PartyProfile'));
const MpProfile = lazy(() => import('./components/MpProfile'));
const RajyaSabhaProfile = lazy(() => import('./components/RajyaSabhaProfile'));
const RajyaSabhaMembers = lazy(() => import('./components/RajyaSabhaMembers'));
const NgoDetailModal = lazy(() => import('./components/ngos/NgoDetailModal'));
const SearchPalette = lazy(() => import('./components/SearchPalette'));
const SeatMap = lazy(() => import('./components/SeatMap'));
const PartyScoreboard = lazy(() => import('./components/PartyScoreboard'));
const AssetGrowth = lazy(() => import('./components/AssetGrowth'));
const CandidateProfile = lazy(() => import('./components/CandidateProfile'));
const LivePanel = lazy(() => import('./components/live/LivePanel'));

// Widgets available at #embed=<id> for use in <iframe>s
const EMBEDS = {
  flows: (p) => <BondFlows onOpenDonor={p.onOpenDonor} onOpenParty={p.onOpenParty} />,
  facts: (p) => <KeyFacts onNavigate={p.onNavigate} />,
  map: (p) => <IndiaMap selectedState={null} onSelectState={p.onSelectState}
    lsSummary={p.lsSummary} vsSummary={p.vsSummary} ngoTotals={p.ngoTotals} />,
  seats: (p) => <Suspense fallback={null}><SeatMap onOpenMp={p.onOpenMp} /></Suspense>,
  live: (p) => <Suspense fallback={null}><LivePanel compact onOpenEntity={p.onOpenEntity} /></Suspense>,
};

const TABS = ['dashboard', 'live', 'parties', 'donations', 'candidates', 'ngos', 'legislative', 'brief', 'sources'];

/** Placeholder while a tab's code loads */
function TabFallback() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <div className="skeleton h-7 w-64 rounded" />
      <div className="skeleton h-4 w-full max-w-xl rounded" />
      <div className="skeleton h-80 w-full rounded-2xl" />
    </div>
  );
}

export default function App() {
  // View state lives in the URL hash so any view can be bookmarked or shared
  const [hash, setHash] = useHashParams();
  const lang = LANGS.some((l) => l.id === hash.lang) ? hash.lang : 'en';
  const t = (key) => translate(lang, key);
  const activeTab = TABS.includes(hash.tab) ? hash.tab : 'dashboard';
  const selectedState = hash.state || null;
  const donorId = hash.donor ? Number(hash.donor) : null;
  const ngoId = hash.ngo ? Number(hash.ngo) : null;
  const partyId = hash.party || null;
  const mpId = hash.mp ? Number(hash.mp) : null;
  const candidateId = hash.cand ? Number(hash.cand) : null;
  const rsId = hash.rs ? Number(hash.rs) : null;
  const setActiveTab = (tab) => setHash({ tab: tab === 'dashboard' ? null : tab });
  const setSelectedState = (state) => setHash({ state });
  const setDonorId = (id) => setHash({ donor: id });
  const setNgoId = (id) => setHash({ ngo: id });
  const setPartyId = (id) => setHash({ party: id });
  const setMpId = (id) => setHash({ mp: id });
  const setCandidateId = (id) => setHash({ cand: id });
  const setRsId = (id) => setHash({ rs: id });
  // Live headline tags -> the matching profile
  const openEntity = ({ kind, ref }) => {
    if (kind === 'mp') setMpId(Number(ref));
    else if (kind === 'rs') setRsId(Number(ref));
    else if (kind === 'mla') setCandidateId(Number(ref));
    else if (kind === 'party') setPartyId(ref);
    else if (kind === 'purchaser') setDonorId(Number(ref));
    else if (kind === 'state') setHash({ tab: null, state: ref });
  };

  const [searchOpen, setSearchOpen] = useState(false);
  const [theme, toggleTheme] = useTheme();
  const apiStatus = useApiStatus();
  const embed = hash.embed;
  useEffect(() => {
    const onKey = (e) => {
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
      if (e.key === '/' && !typing) { e.preventDefault(); setSearchOpen(true); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const { data: stats, isLoading: statsLoading, isError: statsError, refetch: refetchStats } = useDashboardStats();
  const { data: stateStats = {} } = useCandidateStateSummary();
  const { data: mlaStats = {} } = useCandidateStateSummary('Vidhan Sabha');
  const { data: ngoTotals = {} } = useNgoStateTotals();

  if (EMBEDS[embed]) {
    // Embed mode: one widget, a credit line, links open the full site
    const open = (patch) => window.open(`${window.location.pathname}#${new URLSearchParams(
      Object.entries(patch).filter(([, v]) => v != null)).toString()}`, '_blank', 'noopener');
    return (
      <LangContext.Provider value={lang}>
        <div className="min-h-screen bg-page text-ink-2 p-3 flex flex-col gap-2">
          {EMBEDS[embed]({
            onOpenDonor: (donor) => open({ donor }), onOpenParty: (party) => open({ party }), onOpenMp: (mp) => open({ mp }),
            onOpenEntity: ({ kind, ref }) => open(kind === 'state' ? { state: ref } : { [{ mp: 'mp', party: 'party', purchaser: 'donor' }[kind]]: ref }),
            onNavigate: (link) => open(link), onSelectState: (state) => open({ state }),
            lsSummary: stateStats, vsSummary: mlaStats, ngoTotals,
          })}
          <a href={window.location.pathname} target="_blank" rel="noopener noreferrer" className="text-[12px] text-muted hover:text-ink">
            Source: Raven, open public-records data on Indian politics · {window.location.host}
          </a>
        </div>
      </LangContext.Provider>
    );
  }

  return (
    <LangContext.Provider value={lang}>
    <div className="min-h-screen flex flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-[60] focus:bg-surface focus:px-3 focus:py-2 focus:rounded">
        Skip to content
      </a>
      <header className="bg-page">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-3 flex items-center gap-4">
          <button onClick={() => setHash({ tab: null, state: null })} className="flex items-baseline gap-3 min-w-0 text-left" aria-label="Raven, overview">
            <span className="font-serif text-[26px] leading-none font-bold text-ink tracking-tight">Raven</span>
            <span className="hidden md:block text-[13px] text-muted truncate">{t('app.tagline')}</span>
          </button>
          <div className="ml-auto flex items-center gap-2 flex-shrink-0">
            <button onClick={() => setSearchOpen(true)} title="Search everything (press /)"
              className="flex items-center gap-2 h-8 px-3 rounded-lg border border-rule bg-surface text-[13px] text-muted hover:text-ink hover:border-rule-strong sm:w-56">
              <Search className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{t('app.search')}</span>
              <kbd className="hidden sm:inline ml-auto text-[11px] text-faint border border-rule rounded px-1">/</kbd>
            </button>
            <div className="flex h-8 rounded-lg border border-rule bg-surface overflow-hidden text-[12px]" role="group" aria-label="Language">
              {LANGS.map((l) => (
                <button key={l.id} onClick={() => setHash({ lang: l.id === 'en' ? null : l.id })} aria-pressed={lang === l.id}
                  className={`px-2.5 ${lang === l.id ? 'bg-ink text-page font-semibold' : 'text-muted hover:text-ink'}`}>
                  {l.label}
                </button>
              ))}
            </div>
            <button onClick={toggleTheme} title={t('theme.toggle')} aria-label={t('theme.toggle')}
              className="h-8 w-8 flex items-center justify-center rounded-lg border border-rule bg-surface text-muted hover:text-ink">
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      <nav className="sticky top-0 z-50 bg-page/95 border-y border-rule" aria-label="Sections">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center gap-1 overflow-x-auto">
          {TABS.map((id) => (
            <button
              key={id}
              onClick={() => setHash({ tab: id === 'dashboard' ? null : id, state: id === 'dashboard' ? null : selectedState })}
              aria-current={activeTab === id ? 'page' : undefined}
              className={`relative px-2.5 py-2.5 text-[13.5px] whitespace-nowrap transition-colors ${
                activeTab === id ? 'text-ink font-semibold' : 'text-muted hover:text-ink'}`}
            >
              {t(`nav.${id}`)}
              {activeTab === id && <span className="absolute left-2.5 right-2.5 -bottom-px h-[3px] bg-ink" aria-hidden="true" />}
            </button>
          ))}
        </div>
      </nav>

      {apiStatus.isError && (
        <div role="alert" className="bg-warn-soft border-b border-warn/30 text-warn">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex items-center gap-2 text-[13px]">
            <WifiOff className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
            <span>{t('api.down')} <span className="text-faint">({API_BASE})</span></span>
          </div>
        </div>
      )}

      <main id="main" className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        <ErrorBoundary resetKey={activeTab}>
        {activeTab === 'dashboard' && (
          <div className="flex flex-col gap-8">
            <div>
              <h1 className="font-serif text-[28px] sm:text-[36px] leading-tight font-semibold text-ink max-w-4xl">
                Follow the money in Indian politics.
              </h1>
              <p className="mt-2 text-[14px] text-muted max-w-3xl">
                <strong className="font-semibold text-ink-2">{t('notice.title')}</strong> {t('notice.body')}{' '}
                <button onClick={() => setActiveTab('sources')} className="link">Sources and data quality</button>
              </p>
            </div>
            <DashboardStats stats={stats} loading={statsLoading} error={statsError} onRetry={refetchStats} onOpenDonor={setDonorId} onOpenParty={setPartyId}
              facts={<KeyFacts onNavigate={(link) => setHash(link)} />} />
            <BondFlows onOpenDonor={setDonorId} onOpenParty={setPartyId} />
            <LiveTicker onOpenLive={() => setActiveTab('live')} />
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7">
                {hash.map === 'seats' ? (
                  <Suspense fallback={<div className="panel rounded-2xl min-h-[480px]" />}>
                    <SeatMap onOpenMp={setMpId} onShowStates={() => setHash({ map: null })} />
                  </Suspense>
                ) : (
                  <IndiaMap selectedState={selectedState} onSelectState={setSelectedState}
                    lsSummary={stateStats} vsSummary={mlaStats} ngoTotals={ngoTotals} onShowSeats={() => setHash({ map: 'seats' })} />
                )}
              </div>
              <div className="lg:col-span-5">
                <StateDossier state={selectedState} candidateSummary={stateStats[selectedState]} onOpenMp={setMpId} onOpenCandidate={setCandidateId}
                  onOpenRs={setRsId} />
              </div>
            </div>
          </div>
        )}

        <Suspense fallback={<TabFallback />}>
        {activeTab === 'live' && <LivePanel onOpenEntity={openEntity} />}
        {activeTab === 'parties' && <PartyScoreboard onOpenParty={setPartyId} />}
        {activeTab === 'donations' && <DonationsTable onOpenDonor={setDonorId} />}
        {activeTab === 'candidates' && (
          <div className="flex flex-col gap-6">
            <CandidatesTable initialFilterState={selectedState} onOpenCandidate={setCandidateId} />
            <AssetGrowth onOpenParty={setPartyId} />
          </div>
        )}
        {activeTab === 'ngos' && <NgosTracker onOpenNgo={setNgoId} />}
        {activeTab === 'legislative' && (
          <div className="flex flex-col gap-6">
            <LegislativeTracker onOpenMp={setMpId} />
            <RajyaSabhaMembers onOpenMember={setRsId} onOpenParty={setPartyId} />
          </div>
        )}
        {activeTab === 'brief' && <BriefViewer />}
        {activeTab === 'sources' && <Sources />}
        </Suspense>
        </ErrorBoundary>
      </main>

      <ErrorBoundary floating resetKey={`${donorId}-${partyId}-${ngoId}-${candidateId}-${mpId}-${rsId}`}>
      <Suspense fallback={null}>
      {donorId != null && <DonorProfile donorId={donorId} onClose={() => setDonorId(null)} onOpenParty={(id) => setHash({ donor: null, party: id })} />}
      {partyId && <PartyProfile partyId={partyId} onClose={() => setPartyId(null)} onOpenDonor={(id) => setHash({ party: null, donor: id })}
        onOpenRs={(id) => setHash({ party: null, rs: id })}
        onOpenCandidate={(id) => setHash({ party: null, cand: id })} />}
      {ngoId != null && <NgoDetailModal ngoId={ngoId} onClose={() => setNgoId(null)} />}
      {candidateId != null && <CandidateProfile candidateId={candidateId} onClose={() => setCandidateId(null)}
        onOpenParty={(id) => setHash({ cand: null, party: id })} onOpenMp={(id) => setHash({ cand: null, mp: id })} onOpenCandidate={setCandidateId} />}
      {mpId != null && <MpProfile mpId={mpId} onClose={() => setMpId(null)} onOpenParty={(id) => setHash({ mp: null, party: id })} />}
      {rsId != null && <RajyaSabhaProfile memberId={rsId} onClose={() => setRsId(null)} onOpenParty={(id) => setHash({ rs: null, party: id })} />}
      {searchOpen && (
        <SearchPalette
          open={searchOpen}
          onClose={() => setSearchOpen(false)}
          onOpenDonor={setDonorId}
          onOpenNgo={setNgoId}
          onOpenState={(state) => setHash({ tab: null, state })}
          onOpenMp={setMpId}
          onOpenRs={setRsId}
          onOpenParty={setPartyId}
          onOpenCandidate={setCandidateId}
        />
      )}
      </Suspense>
      </ErrorBoundary>

      <footer className="border-t border-rule mt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 grid gap-4 md:grid-cols-[1fr_auto] text-[13px] text-muted">
          <div className="max-w-2xl">
            <p className="font-serif text-lg font-bold text-ink">Raven</p>
            <p className="mt-1">{t('footer.about')}</p>
            <p className="mt-2 text-[12px] text-faint">{t('footer.data')}</p>
          </div>
          <ul className="flex flex-wrap md:flex-col gap-x-4 gap-y-1.5 md:text-right">
            <li><a href="https://github.com/kart747/Raven/issues/new?template=data-correction.yml" target="_blank" rel="noopener noreferrer" className="text-ink font-semibold hover:underline">{t('footer.report')}</a></li>
            <li><a href="https://github.com/kart747/Raven" target="_blank" rel="noopener noreferrer" className="hover:text-ink hover:underline">{t('footer.code')}</a></li>
            <li><a href="https://github.com/kart747/Raven/releases" target="_blank" rel="noopener noreferrer" className="hover:text-ink hover:underline">{t('footer.releases')}</a></li>
            <li><a href={`${API_BASE}/docs`} target="_blank" rel="noopener noreferrer" className="hover:text-ink hover:underline">{t('footer.api')}</a></li>
          </ul>
        </div>
      </footer>
    </div>
    </LangContext.Provider>
  );
}
