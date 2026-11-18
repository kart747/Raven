import { ExternalLink } from 'lucide-react';
import Disclaimer, { EmailLink } from './ui/Disclaimer';
import { Panel, PanelHeader } from './ui/Panel';
import { GITHUB_CORRECTION_URL, OPERATOR, RESPONSE_DAYS } from '../lib/contact';

/** What Raven is, and how to correct it. Reached from the footer (#tab=about). */
export default function About({ onOpenSources }) {
  return (
    <div className="flex flex-col gap-8 max-w-3xl">
      <div>
        <h1 className="font-serif text-[28px] sm:text-[32px] font-semibold text-ink leading-tight">About Raven and corrections</h1>
        <p className="mt-2 text-[14px] text-muted">Run by the {OPERATOR}.</p>
      </div>

      <Panel>
        <PanelHeader title="What Raven is" />
        <div className="mt-3 flex flex-col gap-3 text-[14px] leading-relaxed text-ink-2">
          <p>
            Raven brings public records on Indian political money and public office into one searchable place: electoral bond
            disclosures, candidate affidavits, NGO foreign-contribution returns, Parliament records, and headlines from
            publishers' own public feeds. Every record links back to where it was published.
          </p>
          <p>
            Raven names real people and organisations. It joins records; it does not investigate, judge or allege. Where a
            value is missing from a source, Raven shows a gap instead of filling it in.
          </p>
          <p>
            The datasets, who published each one, what it covers and what it leaves out are listed on the{' '}
            <button onClick={onOpenSources} className="link">Sources and data quality</button> page.
          </p>
        </div>
      </Panel>

      <Panel>
        <PanelHeader title="Correct a record or ask for a right of reply" />
        <div className="mt-3 flex flex-col gap-3 text-[14px] leading-relaxed text-ink-2">
          <p>
            If a figure, name, link or description about you or your organisation is wrong, or you want to make a
            right-of-reply request, email <strong className="font-semibold text-ink"><EmailLink /></strong>. This is the private route.
          </p>
          <p>
            Please include the page or record concerned and, where you can, a link to the official source that shows the
            correct value. We aim to respond within <strong className="font-semibold text-ink">{RESPONSE_DAYS} days</strong>.
          </p>
          <p>
            You can also open an issue on GitHub. That route is <strong className="font-semibold text-ink">public</strong>, so it suits corrections you
            are happy to have discussed openly.{' '}
            <a href={GITHUB_CORRECTION_URL} target="_blank" rel="noopener noreferrer" className="link inline-flex items-center gap-1">
              Open a public correction issue <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          </p>
        </div>
      </Panel>

      <Panel>
        <PanelHeader title="How to read what you see" />
        <ul className="mt-3 flex flex-col gap-2 text-[14px] leading-relaxed text-ink-2 list-disc pl-5">
          <li>Inclusion in Raven is not an allegation of wrongdoing.</li>
          <li>Declared criminal cases are pending cases the candidate listed in their affidavit, not convictions.</li>
          <li>A headline that names a person is a publisher's headline, not a finding about them. Raven does not verify headlines.</li>
          <li>Anything Raven infers (for example NGO sectors, or merged spellings of a purchaser's name) is labelled where it appears.</li>
        </ul>
        <Disclaimer className="mt-4 border-t border-rule pt-4" />
      </Panel>
    </div>
  );
}
