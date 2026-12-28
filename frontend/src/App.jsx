import React, { Suspense, useEffect, useRef, useState } from 'react';
import { Moon, Search, Sun, WifiOff } from 'lucide-react';
import useHashParams from './lib/useHashParams';
import lazyPage from './lib/lazyPage';
import { LANGS, LangContext, translate } from './lib/i18n';
import { useApiStatus } from './lib/queries';
import { useTheme } from './lib/theme';
import ErrorBoundary from './components/ui/ErrorBoundary';
import { API_BASE } from './api';
import Disclaimer, { EmailLink } from './components/ui/Disclaimer';
import { GITHUB, GITHUB_CORRECTION_URL } from './lib/contact';

// Tabs and profile windows load on demand to keep the first page light
const Overview = lazyPage(() => import('./components/Overview'));
const Embed = lazyPage(() => import('./components/Embed'));
const ElectoralBonds = lazyPage(() => import('./components/ElectoralBonds'));
const CandidatesTable = lazyPage(() => import('./components/CandidatesTable'));
const NgosTracker = lazyPage(() => import('./components/NgosTracker'));
const LegislativeTracker = lazyPage(() => import('./components/LegislativeTracker'));
const Sources = lazyPage(() => import('./components/Sources'));
const About = lazyPage(() => import('./components/About'));
const BriefViewer = lazyPage(() => import('./components/BriefViewer'));
const DonorProfile = lazyPage(() => import('./components/DonorProfile'));
const PartyProfile = lazyPage(() => import('./components/PartyProfile'));
const MpProfile = lazyPage(() => import('./components/MpProfile'));
const RajyaSabhaProfile = lazyPage(() => import('./components/RajyaSabhaProfile'));
const RajyaSabhaMembers = lazyPage(() => import('./components/RajyaSabhaMembers'));
const NgoDetailModal = lazyPage(() => import('./components/ngos/NgoDetailModal'));
const SearchPalette = lazyPage(() => import('./components/SearchPalette'));
const PartyScoreboard = lazyPage(() => import('./components/PartyScoreboard'));
const AssetGrowth = lazyPage(() => import('./components/AssetGrowth'));
const CandidateProfile = lazyPage(() => import('./components/CandidateProfile'));
const LivePanel = lazyPage(() => import('./components/live/LivePanel'));

const EMBED_IDS = ['flows', 'facts', 'map', 'seats', 'live'];   // widgets for <iframe>s at #embed=<id>

const TABS = ['dashboard', 'live', 'parties', 'donations', 'candidates', 'ngos', 'legislative', 'brief', 'sources'];
const PAGES = [...TABS, 'about'];   // 'about' is reached from the footer, not the tab bar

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
  const activeTab = PAGES.includes(hash.tab) ? hash.tab : 'dashboard';
  const selectedState = hash.state || null;
  const donorId = hash.donor ? Number(hash.donor) : null;
  const ngoId = hash.ngo ? Number(hash.ngo) : null;
  const partyId = hash.party || null;
  const mpId = hash.mp ? Number(hash.mp) : null;
  const candidateId = hash.cand ? Number(hash.cand) : null;
  const rsId = hash.rs ? Number(hash.rs) : null;
  const setDonorId = (id) => setHash({ donor: id });
  const setNgoId = (id) => setHash({ ngo: id });
  const setPartyId = (id) => setHash({ party: id });
  const setMpId = (id) => setHash({ mp: id });
  const setCandidateId = (id) => setHash({ cand: id });
  const setRsId = (id) => setHash({ rs: id });
  // Live headline tags -> the matching profile; people with no Raven record -> their news
  const openEntity = ({ kind, ref, label }) => {
    if (kind === 'mp') setMpId(Number(ref));
    else if (kind === 'rs') setRsId(Number(ref));
    else if (kind === 'mla') setCandidateId(Number(ref));
    else if (kind === 'party') setPartyId(ref);
    else if (kind === 'purchaser') setDonorId(Number(ref));
    else if (kind === 'state') setHash({ tab: null, state: ref });
    else if (kind === 'person') setHash({ tab: 'live', news: label || ref });
  };

  const [searchOpen, setSearchOpen] = useState(false);
  const [theme, toggleTheme] = useTheme();
  const apiStatus = useApiStatus();
  // Not isError: an errored query with no data goes back to 'pending' on each retry, which would make the banner flicker
  const apiDown = apiStatus.errorUpdatedAt > apiStatus.dataUpdatedAt;
  const embed = hash.embed;
  // On phones the tab bar scrolls sideways: bring the open tab into view (without moving the page)
  const tabBar = useRef(null);
  useEffect(() => {
    const bar = tabBar.current;
    const tab = bar?.querySelector('[aria-current="page"]');
    if (tab) bar.scrollLeft = tab.offsetLeft - (bar.clientWidth - tab.offsetWidth) / 2;
  }, [activeTab, lang]);
  useEffect(() => {
    const onKey = (e) => {
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
      if (e.key === '/' && !typing) { e.preventDefault(); setSearchOpen(true); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (EMBED_IDS.includes(embed)) {
    return (
      <LangContext.Provider value={lang}>
        <Suspense fallback={null}><Embed id={embed} /></Suspense>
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
              className="flex items-center gap-2 h-8 max-sm:h-10 px-3 rounded-lg border border-rule bg-surface text-[13px] text-muted hover:text-ink hover:border-rule-strong sm:w-56">
              <Search className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{t('app.search')}</span>
              <kbd className="hidden sm:inline ml-auto text-[11px] text-faint border border-rule rounded px-1">/</kbd>
            </button>
            <div className="flex h-8 max-sm:h-10 rounded-lg border border-rule bg-surface overflow-hidden text-[12px]" role="group" aria-label="Language">
              {LANGS.map((l) => (
                <button key={l.id} onClick={() => setHash({ lang: l.id === 'en' ? null : l.id })} aria-pressed={lang === l.id}
                  className={`px-2.5 ${lang === l.id ? 'bg-ink text-page font-semibold' : 'text-muted hover:text-ink'}`}>
                  {l.label}
                </button>
              ))}
            </div>
            <button onClick={toggleTheme} title={t('theme.toggle')} aria-label={t('theme.toggle')}
              className="h-8 w-8 max-sm:h-10 max-sm:w-10 flex items-center justify-center rounded-lg border border-rule bg-surface text-muted hover:text-ink">
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      <nav className="sticky top-0 z-50 bg-page/95 border-y border-rule" aria-label="Sections">
        <div ref={tabBar} className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center gap-1 overflow-x-auto overflow-y-hidden no-scrollbar">
          {TABS.map((id) => (
            <button
              key={id}
              onClick={() => setHash({ tab: id === 'dashboard' ? null : id, state: id === 'dashboard' ? null : selectedState })}
              aria-current={activeTab === id ? 'page' : undefined}
              className={`relative px-2.5 py-2.5 max-sm:py-3 text-[13.5px] whitespace-nowrap transition-colors ${
                activeTab === id ? 'text-ink font-semibold' : 'text-muted hover:text-ink'}`}
            >
              {t(`nav.${id}`)}
              {activeTab === id && <span className="absolute left-2.5 right-2.5 -bottom-px h-[3px] bg-ink" aria-hidden="true" />}
            </button>
          ))}
        </div>
      </nav>

      {apiDown && (
        <div role="alert" className="bg-warn-soft border-b border-warn/30 text-warn">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex items-center gap-2 text-[13px]">
            <WifiOff className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
            <span>{t('api.down')} <span className="text-faint">({API_BASE})</span></span>
          </div>
        </div>
      )}

      <main id="main" className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        <ErrorBoundary resetKey={activeTab}>
        <Suspense fallback={<TabFallback />}>
        {activeTab === 'dashboard' && (
          <Overview hash={hash} setHash={setHash} selectedState={selectedState}
            open={{ donor: setDonorId, party: setPartyId, mp: setMpId, candidate: setCandidateId, rs: setRsId, entity: openEntity }} />
        )}
        {activeTab === 'live' && <LivePanel onOpenEntity={openEntity} search={hash.news || ''} onSearch={(q) => setHash({ news: q || null })} />}
        {activeTab === 'parties' && <PartyScoreboard onOpenParty={setPartyId} />}
        {activeTab === 'donations' && <ElectoralBonds onOpenDonor={setDonorId} onOpenParty={setPartyId} />}
        {activeTab === 'candidates' && (
          <div className="flex flex-col gap-6">
            <CandidatesTable initialFilterState={selectedState} onOpenCandidate={setCandidateId} />
            <AssetGrowth onOpenParty={setPartyId} />
          </div>
        )}
        {activeTab === 'ngos' && <NgosTracker onOpenNgo={setNgoId} />}
        {activeTab === 'legislative' && (
          <div className="flex flex-col gap-6">
            <LegislativeTracker onOpenMp={setMpId} onOpenEntity={openEntity} />
            <RajyaSabhaMembers onOpenMember={setRsId} onOpenParty={setPartyId} />
          </div>
        )}
        {activeTab === 'brief' && <BriefViewer />}
        {activeTab === 'sources' && <Sources />}
        {activeTab === 'about' && <About onOpenSources={() => setHash({ tab: 'sources' })} />}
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
          onOpenNews={(name) => setHash({ tab: 'live', news: name })}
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
            <Disclaimer className="mt-3" />
          </div>
          <ul className="flex flex-wrap md:flex-col gap-x-4 gap-y-1.5 md:text-right">
            <li className="text-ink font-semibold">
              {t('footer.report')}: <EmailLink className="underline underline-offset-2 hover:text-accent" />
              <span className="block md:inline font-normal text-muted"> <span aria-hidden="true" className="hidden md:inline">· </span>or{' '}
                <a href={GITHUB_CORRECTION_URL} target="_blank" rel="noopener noreferrer" className="hover:text-ink hover:underline">{t('footer.reportGithub')}</a></span>
            </li>
            <li><button onClick={() => setHash({ tab: 'about' })} className="hover:text-ink hover:underline">{t('footer.aboutPage')}</button></li>
            <li><a href={GITHUB} target="_blank" rel="noopener noreferrer" className="hover:text-ink hover:underline">{t('footer.code')}</a></li>
            <li><a href={`${API_BASE}/docs`} target="_blank" rel="noopener noreferrer" className="hover:text-ink hover:underline">{t('footer.api')}</a></li>
          </ul>
        </div>
      </footer>
    </div>
    </LangContext.Provider>
  );
}
