import { ExternalLink } from 'lucide-react';
import DataQualityPanel from './DataQualityPanel';
import { Panel, PanelHeader } from './ui/Panel';
import { EmailLink } from './ui/Disclaimer';
import { GITHUB, GITHUB_CORRECTION_URL, RESPONSE_DAYS } from '../lib/contact';

// Mirrors the "Data sources" table in the README
const SOURCES = [
  {
    name: 'Electoral bonds',
    source: ['SBI disclosure to the Election Commission, 21 March 2024', 'https://www.eci.gov.in/disclosure-of-electoral-bonds'],
    via: ['cvrajeesh/electoral-bond-data', 'https://github.com/cvrajeesh/electoral-bond-data'],
    covers: 'Every bond encashed by a party, 12 April 2019 to 24 January 2024 (the last encashment in the disclosure), joined to its purchase on the unique bond number.',
    loaded: 'Once, from a local copy of the dataset. The Supreme Court struck the scheme down on 15 February 2024, so no newer data exists.',
    licence: 'Public disclosure ordered by the Supreme Court',
    gaps: 'Bonds bought before 12 April 2019 (about ₹870 crore) have no purchase record, so the purchaser is shown as “not disclosed”. Purchaser names are as SBI printed them; spellings of the same company are merged and every raw spelling is kept on its profile.',
  },
  {
    name: 'NGO foreign contributions (FCRA)',
    source: ['FCRA annual returns, Ministry of Home Affairs', 'https://fcraonline.nic.in'],
    via: ['mkonchady/fcra (MIT)', 'https://github.com/mkonchady/fcra'],
    covers: 'Foreign contributions declared by about 25,000 NGOs in 87,000 annual returns, FY2016-17 to FY2020-21.',
    loaded: 'Once, from a local copy of the dataset.',
    licence: 'MIT (dataset)',
    gaps: 'Registration status (active, suspended, cancelled) is not part of the returns, so NGOs show as “Unverified” unless an official MHA list is loaded. Sectors are inferred from NGO names and can be wrong.',
  },
  {
    name: 'Candidate affidavits',
    source: ['MyNeta, Association for Democratic Reforms', 'https://myneta.info/'],
    covers: 'Every Lok Sabha 2024 candidate and every sitting MLA from each state’s latest assembly election: declared assets, liabilities, pending criminal cases and education.',
    loaded: 'Read from MyNeta’s pages with rate-limited requests that honour robots.txt; pages are cached locally.',
    licence: 'Attribution to MyNeta / ADR',
    gaps: 'Figures are self-declared in nomination papers. “Cases” are pending cases the candidate declared, not convictions. Lok Sabha results are read per constituency and assembly totals are checked against MyNeta’s own counts, because its paginated lists drop rows.',
  },
  {
    name: 'Declared-asset change',
    source: ['MyNeta comparisons of re-contesting members', 'https://myneta.info/'],
    covers: '289 MPs who stood again (2019 to 2024) and more than 2,300 MLAs across 25 assemblies, affidavit against affidavit.',
    loaded: 'With the affidavits.',
    licence: 'Attribution to MyNeta / ADR',
    gaps: 'Only published for members who stood again after winning the previous election. A change in declared assets is not by itself evidence of wrongdoing.',
  },
  {
    name: 'Lok Sabha activity, bills and questions',
    source: ['sansad.in', 'https://sansad.in/'],
    via: ['Vonter/india-representatives-activity (ODbL-1.0)', 'https://github.com/Vonter/india-representatives-activity'],
    covers: 'Attendance, debates and private member bills for the 15th to 18th Lok Sabha, and questions asked in the 15th to 17th Lok Sabha (July 2009 to February 2024) with a link to the official answer. The dataset\'s latest update ends on 20 December 2024, so later attendance and debates are not counted yet.',
    loaded: 'Downloaded on import.',
    licence: 'ODbL-1.0',
    gaps: 'Some MPs have no attendance figure (ministers and the Speaker, for example, don’t sign the register). Terms are linked to 2024 MPs only when seat, state and name all match. Questions are linked to companies only by exact names in their titles.',
  },
  {
    name: 'Parliament now: questions, bills and sessions',
    source: ['sansad.in questions, legislation and session calendars', 'https://sansad.in/'],
    via: ['Rajya Sabha questions from rsdoc.nic.in, the server sansad.in/rs reads', 'https://sansad.in/rs/questions/questions-and-answers'],
    covers: 'Every question of the current (18th) Lok Sabha and every Rajya Sabha question since 2009, each linked to its answer; every bill introduced in either house since June 2024 with its progress and text; the sitting dates of each session.',
    loaded: 'Read directly from sansad.in on import (python -m app.cli ingest-parliament), and daily when scheduled imports are on. Sessions that ended over a month ago are cached.',
    licence: 'Public record',
    gaps: 'A question or bill is linked to an MP’s profile through sansad.in’s member number and seat, and only when the names also agree; the rest keep the name as printed. Rajya Sabha questions link to profiles of sitting members only. Bills introduced before June 2024 are not included. The member list sansad.in publishes also has addresses, phone numbers and family details; none of it is stored.',
  },
  {
    name: 'Rajya Sabha members',
    source: ['sansad.in Rajya Sabha member list', 'https://sansad.in/rs/members'],
    covers: 'All sitting members: party, state, term and whether they are a minister.',
    loaded: 'Fetched on import.',
    licence: 'Public record',
    gaps: 'Addresses and phone numbers in the source are deliberately not stored. Raven has no affidavit data for Rajya Sabha members.',
  },
  {
    name: 'Live headlines',
    source: ['68 publishers’ own RSS feeds and the GDELT DOC 2.0 API', 'https://blog.gdeltproject.org/gdelt-doc-2-0-api-debuts/'],
    via: ['Full list in backend/app/live/sources.py', `${GITHUB}/blob/main/backend/app/live/sources.py`],
    covers: 'Government (PIB, RBI, SEBI), national, state, court and fact-check desks, opinion sections and papers in nine Indian languages, tagged with the MPs, MLAs, parties, purchasers and states they name.',
    loaded: 'Each source on its own interval; robots.txt honoured, conditional requests, one request at a time per publisher, back-off on errors.',
    licence: 'Headline, link and time only; stories stay on the publisher’s site. Kept 60 days.',
    gaps: 'Tags are exact name matches and can include different people who share a name. Names of other people are found automatically in English headlines and can be wrong. Some feeds give a date but no time.',
  },
  {
    name: 'Lok Sabha seat boundaries',
    source: ['DataMeet india_pc_2019_simplified (CC0)', 'https://github.com/datameet/maps/tree/master/parliamentary-constituencies'],
    covers: 'Outlines of the 543 seats, 2008 delimitation.',
    loaded: 'Bundled with the site.',
    licence: 'CC0',
    gaps: 'Assam (2023) and Jammu and Kashmir (2022) seats were redrawn after these outlines; those are flagged on the map.',
  },
  {
    name: 'State boundaries',
    source: ['DataMeet States/Admin2 (MIT)', 'https://github.com/datameet/maps/tree/master/States'],
    covers: 'State and union territory outlines, updated to the Survey of India map including Ladakh and Jammu and Kashmir.',
    loaded: 'Bundled with the site.',
    licence: 'MIT',
  },
  {
    name: 'AI brief',
    source: ['Groq API', 'https://groq.com'],
    covers: 'A weekly summary written by an AI model.',
    loaded: 'Regenerated weekly when the server has an API key.',
    licence: 'Groq terms and the model’s licence',
    gaps: 'The model is given only Raven’s own figures, shown next to the brief, and told to use nothing else. It can still make mistakes.',
  },
];

function SourceLink({ link }) {
  if (!link) return null;
  const [text, url] = link;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-start gap-1 text-accent hover:underline">
      {text} <ExternalLink className="w-3 h-3 mt-1 flex-shrink-0" aria-hidden="true" />
    </a>
  );
}

export default function Sources() {
  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="font-serif text-[28px] sm:text-[32px] font-semibold text-ink leading-tight">Sources and data quality</h1>
        <p className="mt-2 text-[14px] text-muted max-w-3xl">
          Where every dataset comes from, its licence, how it is loaded, and what it leaves out.
        </p>
      </div>

      <Panel>
        <PanelHeader title="How Raven handles data" />
        <ul className="mt-4 grid gap-x-10 gap-y-3 md:grid-cols-2 text-[14px] leading-relaxed text-ink-2">
          <li><strong className="font-semibold text-ink">Amounts are kept exactly as disclosed.</strong> No figure is generated, estimated or guessed.</li>
          <li><strong className="font-semibold text-ink">Every record links to its source,</strong> so any number can be checked where it was published.</li>
          <li><strong className="font-semibold text-ink">Gaps are shown, never filled:</strong> a missing value reads “not disclosed”, “not recorded” or “unverified”.</li>
          <li><strong className="font-semibold text-ink">What Raven derives is labelled where it appears:</strong> merged purchaser spellings (raw spellings kept), NGO sectors inferred from names, and exact-name links between questions and companies.</li>
        </ul>
      </Panel>

      <DataQualityPanel />

      <Panel>
        <PanelHeader title="Datasets" description="The same list as the README; each source keeps its own licence. Raven stores derived records, not copies of the source repositories." />
        <div className="mt-4">
          {SOURCES.map((s) => (
            <article key={s.name} className="py-5 border-t border-rule first:border-0 grid gap-x-10 gap-y-3 lg:grid-cols-[16rem_1fr]">
              <div>
                <h3 className="font-serif text-[18px] font-semibold text-ink">{s.name}</h3>
                <div className="mt-1 flex flex-col gap-1 text-[13px]">
                  <SourceLink link={s.source} />
                  {s.via && <span className="text-faint">via <SourceLink link={s.via} /></span>}
                </div>
              </div>
              <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[7rem_1fr] text-[13px] leading-relaxed">
                <dt className="text-muted">Covers</dt><dd className="text-ink-2">{s.covers}</dd>
                <dt className="text-muted">Loaded</dt><dd className="text-ink-2">{s.loaded}</dd>
                <dt className="text-muted">Licence</dt><dd className="text-ink-2">{s.licence}</dd>
                {s.gaps && <><dt className="text-muted">Known gaps</dt><dd className="text-ink-2">{s.gaps}</dd></>}
              </dl>
            </article>
          ))}
        </div>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel>
          <PanelHeader size="md" title="Found an error?"
            description="Raven names real people and organisations, so corrections come first. Name the record and link the official source that shows the correct value." />
          <p className="mt-4 text-[14px] text-ink-2">
            Email <strong className="font-semibold text-ink"><EmailLink /></strong> for a private correction or a right-of-reply request.
            We aim to respond within {RESPONSE_DAYS} days.
          </p>
          <p className="mt-2 text-[13px] text-muted">
            Prefer to discuss it openly?{' '}
            <a href={GITHUB_CORRECTION_URL} target="_blank" rel="noopener noreferrer" className="link inline-flex items-center gap-1">
              Open a public GitHub issue <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          </p>
        </Panel>
        <Panel>
          <PanelHeader size="md" title="Crawling and storage"
            description="Bulk datasets are stored locally so public portals aren't hit repeatedly. Raven honours robots.txt and deliberate blocks: it does not crawl sites that disallow it or work around access restrictions. Every month the database is rebuilt from source and published as open CSV files." />
          <a href={`${GITHUB}/releases`} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex items-center gap-1 text-[13px] link">
            Download the data <ExternalLink className="w-3 h-3" aria-hidden="true" />
          </a>
        </Panel>
      </div>
    </div>
  );
}
