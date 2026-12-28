import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Rss, Search } from 'lucide-react';
import { apiUrl } from '../../api';
import { useLive, useLiveSources, useLiveTrending } from '../../lib/queries';
import { itemTime, timeAgo } from '../../lib/time';
import { BUTTON, EmptyNote, ErrorNote, INPUT, Panel, PanelHeader, Segmented, SkeletonRows } from '../ui/Panel';
import EmbedButton from '../ui/EmbedButton';
import GenreBadge, { headlineClass } from './Genre';
import MentionChips from './MentionChips';
import NewsSearch from './NewsSearch';
import TopStories from './TopStories';
import SourceNote from '../ui/SourceNote';

const CATEGORIES = [
  ['', 'All'], ['government', 'Government'], ['politics', 'Politics'], ['national', 'National'], ['states', 'States'],
  ['courts', 'Courts'], ['factcheck', 'Fact-checks'], ['languages', 'Indian languages'], ['global', 'Global (GDELT)'],
  ['opinion', 'Opinion'], ['party', 'Party publications'],
];
const LANGUAGES = [
  ['', 'All'], ['hi', 'हिन्दी'], ['mr', 'मराठी'], ['gu', 'ગુજરાતી'], ['pa', 'ਪੰਜਾਬੀ'], ['bn', 'বাংলা'],
  ['ta', 'தமிழ்'], ['te', 'తెలుగు'], ['kn', 'ಕನ್ನಡ'], ['ml', 'മലയാളം'],
];
const KIND_LABEL = { party: 'Parties', purchaser: 'Bond purchasers', state: 'States' };
const PERSON_KIND = { mp: 'MP', rs: 'RS', mla: 'MLA' };

/** Headlines from public feeds as they arrive, linked to Raven's people, parties, companies and states. The "news
 * about anyone" search can be kept by the parent (in the URL) with `search` and `onSearch`. */
export default function LivePanel({ onOpenEntity: openProfile, compact = false, search: searchProp, onSearch }) {
  const [searchLocal, setSearchLocal] = useState('');      // "news about anyone"
  const search = searchProp ?? searchLocal;
  const setSearch = onSearch ?? setSearchLocal;
  const [searchInput, setSearchInput] = useState(search);
  useEffect(() => setSearchInput(search), [search]);
  const [category, setCategory] = useState('');
  const [language, setLanguage] = useState('');
  const [view, setView] = useState('stories');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [fresh, setFresh] = useState([]);       // items pushed since load
  const [connected, setConnected] = useState(false);
  const { data, isLoading, isError } = useLive({ category, language, q: query, limit: 100 });
  const { data: trending } = useLiveTrending(24);
  const { data: sources = [] } = useLiveSources();
  const client = useQueryClient();

  // People found automatically have no profile: show their news instead
  const onOpenEntity = (m) => {
    if (m.kind === 'person') setSearch(m.label); else openProfile(m);
  };
  const runSearch = (e) => { e.preventDefault(); setSearch(searchInput.trim().length >= 3 ? searchInput.trim() : ''); };

  const base = data?.data || [];
  const latestId = data?.latest_id || 0;

  // Server-sent events: headlines collected after the page loaded appear without reloading
  useEffect(() => {
    if (!latestId) return undefined;
    const es = new EventSource(apiUrl('/api/v1/live/stream', { after: latestId }));
    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);
    es.addEventListener('item', (e) => {
      const item = JSON.parse(e.data);
      setFresh((prev) => (prev.some((p) => p.id === item.id) ? prev : [item, ...prev].slice(0, 200)));
      client.invalidateQueries({ queryKey: ['live-trending'] });
    });
    return () => es.close();
  }, [latestId, client]);

  useEffect(() => setFresh([]), [category, language, query]);
  useEffect(() => { const t = setTimeout(() => setQuery(q.trim()), 400); return () => clearTimeout(t); }, [q]);

  const items = useMemo(() => {
    const keep = (i) => (!category || i.category === category) && (!language || i.language === language)
      && (!query || query.toLowerCase().split(/\s+/).every((w) => i.title.toLowerCase().includes(w)));
    const seen = new Set();
    // Same order as the API: newest publication time first (a feed can deliver an older story late)
    return [...fresh.filter(keep), ...base].filter((i) => (seen.has(i.id) ? false : seen.add(i.id)))
      .sort((a, b) => (Date.parse(b.published_at) - Date.parse(a.published_at)) || b.id - a.id);
  }, [fresh, base, category, language, query]);
  const freshIds = new Set(fresh.map((i) => i.id));
  const healthy = sources.filter((s) => s.last_status === 'ok' || s.last_status === 'not-modified').length;

  return (
    <div className={`grid grid-cols-1 ${compact ? '' : 'lg:grid-cols-3'} gap-6 items-start`}>
      <Panel className={`${compact ? '' : 'lg:col-span-2'} flex flex-col gap-4`}>
        <PanelHeader
          title={<span className="inline-flex items-center gap-2.5">
            Live news
            <span className={`w-2 h-2 rounded-full ${connected ? 'bg-pos' : 'bg-rule-strong'}`} aria-hidden="true" />
          </span>}
          description={<>
            <span className="text-ink-2">{healthy} of {sources.length} sources responding · {connected ? 'new headlines appear as they arrive' : 'refreshing every 5 minutes'}.</span>{' '}
            Headlines and links from publishers' own feeds; read the story on the publisher's site. Tags are exact name
            matches and can include different people with the same name. Opinion and party publications are in grey and
            never counted in Top stories or trending.
          </>}
          actions={<>
            <a href={apiUrl('/api/v1/live/rss', { category, language, q: query })} target="_blank" rel="noopener noreferrer"
              title="This view as an RSS feed, for any feed reader" className={BUTTON}>
              <Rss className="w-3.5 h-3.5" aria-hidden="true" /> RSS
            </a>
            <EmbedButton id="live" height={720} />
          </>} />

        <form onSubmit={runSearch} className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-faint" aria-hidden="true" />
          <input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} aria-label="Search news about anyone"
            placeholder="News about anyone: a politician, official, actor or company, then Enter"
            className={`${INPUT} pl-9 py-2.5 text-[14px]`} />
        </form>

        {search ? (
          <NewsSearch query={search} onOpenEntity={onOpenEntity} onClear={() => setSearch('')} />
        ) : (
        <>
        <Segmented className="self-start" label="View" value={view}
          onChange={(id) => { setView(id); setLanguage(''); setCategory(''); }}
          options={[['stories', 'Top stories'], ['latest', 'Latest']]} />

        {view === 'stories' ? (
          <>
            <LanguageTabs value={language} onChange={setLanguage} options={[['', 'All languages'], ['en', 'English'], ...LANGUAGES.slice(1)]} />
            <TopStories language={language} onOpenEntity={onOpenEntity} />
          </>
        ) : (
          <>
          <div className="flex flex-wrap gap-2 items-center">
            <LanguageTabs value={category} onChange={(id) => { setCategory(id); if (id !== 'languages') setLanguage(''); }} options={CATEGORIES} />
            <div className="relative ml-auto">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-faint" aria-hidden="true" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter headlines" aria-label="Filter headlines"
                className={`${INPUT} pl-8 py-1.5 w-48`} />
            </div>
          </div>

          {category === 'languages' && <LanguageTabs value={language} onChange={setLanguage} options={LANGUAGES} />}

          <div className="flex flex-col">
            {isLoading ? <SkeletonRows rows={8} />
              : isError ? <ErrorNote>Could not load the live feed.</ErrorNote>
                : items.length === 0 ? (
                  <EmptyNote>Nothing yet. Headlines arrive as sources are checked.</EmptyNote>
                ) : items.map((i) => (
                  <article key={i.id} className={`py-3 border-b border-rule last:border-0 ${freshIds.has(i.id) ? 'bg-accent-soft/60 -mx-3 px-3' : ''}`}>
                    <a href={i.url} target="_blank" rel="noopener noreferrer"
                      className={`text-[15px] leading-snug hover:underline ${headlineClass(i)}`} lang={i.language}>
                      {i.title}
                    </a>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[12px] text-faint">
                      <span className="text-muted">{i.source}</span>
                      <span aria-hidden="true">·</span>
                      <span title={itemTime(i).title}>{itemTime(i).text}</span>
                      <GenreBadge genre={i.genre} />
                      {freshIds.has(i.id) && <span className="text-accent font-semibold">New</span>}
                    </div>
                    <MentionChips mentions={i.mentions} onOpen={onOpenEntity} />
                  </article>
                ))}
          </div>
          </>
        )}
        </>
        )}
        <SourceNote ids={['live']} />
      </Panel>

      {!compact && (
        <div className="flex flex-col gap-6">
          <Panel>
            <PanelHeader size="md" title="People in the news" description={<>
              Last 24 hours{trending ? `, ${trending.headlines.toLocaleString('en-IN')} news headlines` : ''}; opinion not counted.
              Names other than MPs and MLAs are found automatically and can be wrong. Being named is not an indication of anything else.
            </>} />
            <ol className="mt-3">
              {(trending?.people || []).map((r, n) => (
                <li key={`${r.kind}-${r.ref}`}>
                  <button onClick={() => onOpenEntity({ kind: r.kind, ref: r.ref, label: r.label })}
                    title={r.kind === 'person' ? `Named by ${r.publishers} publishers; show their news` : 'Open profile'}
                    className="group w-full flex items-baseline gap-2 py-1.5 text-[13px] text-left">
                    <span className="num w-5 text-right text-[12px] text-faint">{n + 1}</span>
                    <span className="flex-1 truncate text-ink group-hover:underline">{r.label}</span>
                    {PERSON_KIND[r.kind] && <span className="text-[11px] font-semibold text-muted">{PERSON_KIND[r.kind]}</span>}
                    <span className="num w-8 text-right text-muted">{r.headlines}</span>
                  </button>
                </li>
              ))}
            </ol>
            {trending && Object.entries(trending.trending).filter(([kind]) => KIND_LABEL[kind]).map(([kind, rows]) => rows.length > 0 && (
              <div key={kind} className="mt-4 pt-3 border-t border-rule">
                <h4 className="text-[12px] font-semibold text-muted mb-1">{KIND_LABEL[kind]} named most</h4>
                {rows.map((r) => (
                  <button key={r.ref} onClick={() => onOpenEntity({ kind, ref: r.ref, label: r.label })}
                    className="group w-full flex justify-between gap-2 py-1 text-[13px] text-left">
                    <span className="truncate text-ink group-hover:underline">{r.label}</span>
                    <span className="num text-muted">{r.headlines}</span>
                  </button>
                ))}
              </div>
            ))}
          </Panel>

          <Panel>
            <PanelHeader size="md" title="Sources"
              description="Checked politely: robots.txt honoured, conditional requests, an interval per source, back-off on errors." />
            <div className="mt-3 flex flex-col text-[13px] max-h-[520px] overflow-y-auto pr-1">
              {sources.map((s, n) => {
                const ok = s.last_status === 'ok' || s.last_status === 'not-modified';
                const heading = n === 0 || sources[n - 1].category !== s.category;
                return (
                  <div key={s.key}>
                    {heading && (
                      <h4 className="text-[12px] font-semibold text-muted mt-3 mb-1">
                        {(CATEGORIES.find(([id]) => id === s.category) || [, s.category])[1]}
                      </h4>
                    )}
                    <div className="flex items-center justify-between gap-2 py-0.5" title={s.last_status || 'not checked yet'}>
                      <span className="flex items-center gap-2 min-w-0">
                        <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${ok ? 'bg-pos' : s.last_status ? 'bg-warn' : 'bg-rule-strong'}`} aria-hidden="true" />
                        <a href={s.homepage} target="_blank" rel="noopener noreferrer" className="truncate text-ink-2 hover:text-ink hover:underline">{s.name}</a>
                      </span>
                      <span className="text-[12px] text-faint flex-shrink-0">{ok ? `${s.items_24h} new · ${s.last_fetch_at ? timeAgo(s.last_fetch_at) : ''}` : (s.last_status || '—')}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
}

/** A wrapping row of small text tabs (languages, categories). */
function LanguageTabs({ value, onChange, options }) {
  return (
    <div className="flex flex-wrap gap-x-1 gap-y-1" role="group">
      {options.map(([id, label]) => (
        <button key={id || 'all'} onClick={() => onChange(id)} lang={/^[a-z]{2}$/.test(id) ? id : undefined} aria-pressed={value === id}
          className={`px-2 py-0.5 max-sm:py-2 rounded-md text-[13px] ${value === id ? 'bg-subtle-2 text-ink font-semibold' : 'text-muted hover:text-ink'}`}>
          {label}
        </button>
      ))}
    </div>
  );
}
