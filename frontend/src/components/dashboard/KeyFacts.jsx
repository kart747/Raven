import { useContext } from 'react';
import { ArrowRight } from 'lucide-react';
import { useInsights } from '../../lib/queries';
import { LangContext, useT } from '../../lib/i18n';
import EmbedButton from '../ui/EmbedButton';
import { ErrorNote, Skeleton } from '../ui/Panel';
import SourceNote from '../ui/SourceNote';

/** Factual statements computed live from the data; each opens the record or view behind it. */
export default function KeyFacts({ onNavigate }) {
  const t = useT();
  const { data: facts = [], isLoading, isError, refetch } = useInsights(useContext(LangContext));

  const open = (link) => {
    if (link.url) window.open(link.url, '_blank', 'noopener');
    else onNavigate(link);
  };

  return (
    <section aria-labelledby="facts-title">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="facts-title" className="font-serif text-xl sm:text-[22px] font-semibold text-ink">{t('facts.title')}</h2>
        <span className="flex items-center gap-3 text-[12px] text-faint">{t('facts.note')} <EmbedButton id="facts" height={420} /></span>
      </div>
      {isError ? <ErrorNote onRetry={refetch} /> : (
        <ul className="mt-3 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-8 border-t border-rule">
          {isLoading
            ? [0, 1, 2, 3, 4, 5].map((i) => (
              <li key={i} className="py-4 border-b border-rule"><Skeleton className="h-3 w-20" /><Skeleton className="h-4 w-full mt-2.5" /><Skeleton className="h-4 w-2/3 mt-2" /></li>
            ))
            : facts.map((f) => (
              <li key={f.id} className="border-b border-rule">
                <button onClick={() => open(f.link)} className="group w-full text-left py-4 flex flex-col gap-1.5">
                  <span className="text-[12px] text-faint">{f.kind ? t(`kind.${f.kind}`) : ''}</span>
                  <span className="text-[15px] leading-snug text-ink">{f.text}</span>
                  <span className="inline-flex items-center gap-1 text-[12px] text-accent group-hover:underline">
                    {t('facts.view')} <ArrowRight className="w-3 h-3" aria-hidden="true" />
                  </span>
                </button>
              </li>
            ))}
        </ul>
      )}
      {!isError && <SourceNote ids={['electoral_bonds', 'candidates', 'mlas', 'asset_comparisons', 'fcra', 'questions']} className="mt-4 border-t-0 pt-0" />}
    </section>
  );
}
