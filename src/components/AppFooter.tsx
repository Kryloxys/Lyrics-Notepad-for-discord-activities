import { Coffee } from 'lucide-react';
import { LEGAL_PAGES, getTipUrl, type LegalPage } from '../legal/config';

interface AppFooterProps {
  onOpenLegal: (page: LegalPage) => void;
}

export function AppFooter({ onOpenLegal }: AppFooterProps) {
  const tipUrl = getTipUrl();
  return (
    <footer
      className="flex items-center justify-between gap-3 px-4 lg:px-6 py-1.5 bg-white dark:bg-[#0F1218] border-t border-slate-200 dark:border-[#1E2430] text-[11px] text-slate-500 dark:text-slate-400 shrink-0"
      data-testid="app-footer"
    >
      <nav aria-label="Legal" className="flex items-center gap-3.5">
        {LEGAL_PAGES.map((p) => (
          <a
            key={p.id}
            href={`#${p.id}`}
            onClick={(e) => {
              e.preventDefault();
              onOpenLegal(p.id);
            }}
            className="hover:text-slate-900 dark:hover:text-slate-200 transition-colors"
          >
            {p.label}
          </a>
        ))}
      </nav>

      {tipUrl && (
        <a
          href={tipUrl}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="tip-jar-link"
          title="Rhymer’s Notepad is free. If it helps your writing, you can leave a tip."
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium text-amber-700 dark:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/25 transition-colors"
        >
          <Coffee className="w-3 h-3" aria-hidden="true" />
          Tip jar
        </a>
      )}
    </footer>
  );
}
