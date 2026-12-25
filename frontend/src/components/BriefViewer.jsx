import { ExternalLink } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { apiGet } from '../api';
import { MarkdownBlocks, markdownSections } from '../lib/markdown';
import { ErrorNote, Panel, PanelHeader, Skeleton } from './ui/Panel';

/** The weekly AI-written summary, shown next to the exact figures the model was given. */
export default function BriefViewer() {
  const { data: brief, isLoading, isError, refetch } = useQuery({ queryKey: ['brief'], queryFn: () => apiGet('/api/v1/brief/latest') });
  const citation = brief?.source_citation || {};
  const sections = brief?.brief_text ? markdownSections(brief.brief_text) : [];
  const generated = brief?.created_at
    ? new Date(brief.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) : null;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-serif text-[28px] sm:text-[32px] font-semibold text-ink leading-tight">Weekly AI brief</h1>
        <p className="mt-2 text-[14px] text-muted max-w-3xl">
          A short summary written by an AI model from Raven's own figures. The model is given only the numbers shown under
          “Data given to the model” and told to use nothing else, and a brief containing a number that is not in that data is
          not published. It can still put a number in the wrong place, so check any figure against
          that data or the tables on this site.{generated && <> Generated {generated}.</>}
        </p>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Skeleton className="lg:col-span-2 h-96 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      ) : isError || !brief ? (
        <Panel><ErrorNote onRetry={refetch}>Could not load the brief.</ErrorNote></Panel>
      ) : brief.brief_unavailable ? (
        <Panel>
          <PanelHeader size="md" title="No brief yet" description="A brief is written in the background once a week when the server has an AI key configured. Every other part of Raven works without it." />
        </Panel>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          <Panel as="article" className="lg:col-span-2 flex flex-col gap-7">
            {sections.map((sec, i) => (
              <section key={i} className="flex flex-col gap-2.5">
                {sec.title && <h2 className="font-serif text-[20px] font-semibold text-ink">{sec.title}</h2>}
                <div className="text-[14.5px] leading-relaxed text-ink-2 flex flex-col gap-2.5 num">
                  <MarkdownBlocks blocks={sec.blocks} />
                </div>
              </section>
            ))}
          </Panel>

          <div className="flex flex-col gap-6">
            <Panel>
              <PanelHeader size="md" title="Sources" description="Where the figures in this brief come from." />
              <ul className="mt-3">
                {citation.sources?.length ? citation.sources.map((src) => (
                  <li key={src.url} className="py-2 border-b border-rule last:border-0">
                    <a href={src.url} target="_blank" rel="noopener noreferrer" className="group flex items-start justify-between gap-3 text-[13px]">
                      <span>
                        <span className="text-ink group-hover:underline">{src.name}</span>
                        <span className="block text-[12px] text-faint truncate max-w-[16rem]">{src.url.replace(/^https?:\/\//, '')}</span>
                      </span>
                      <ExternalLink className="w-3.5 h-3.5 text-accent flex-shrink-0 mt-0.5" aria-hidden="true" />
                    </a>
                  </li>
                )) : <li className="text-[13px] text-muted">No sources recorded.</li>}
              </ul>
            </Panel>

            {citation.input_data && (
              <Panel as="details" className="group">
                <summary className="cursor-pointer font-serif text-[17px] font-semibold text-ink list-none flex items-center justify-between">
                  Data given to the model <span className="text-[13px] font-sans font-normal text-accent group-open:hidden">Show</span>
                </summary>
                <p className="mt-2 text-[12px] text-faint">The brief may only use these figures. Check any number in it against them.</p>
                <pre className="mt-3 whitespace-pre-wrap text-[12px] leading-relaxed text-ink-2 font-mono">{citation.input_data}</pre>
              </Panel>
            )}

            <p className="text-[12px] text-faint">
              Written by {citation.model || 'an AI model'} (via Groq) at temperature 0.2. Regenerated from the loaded data when it is refreshed.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
