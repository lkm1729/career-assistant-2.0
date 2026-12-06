import { useUi } from './ui-locale';
import { ArrowDownToLine, Sparkles, LoaderCircle } from 'lucide-react';
import type { WorkspaceId } from '../shared/contracts';
export function ResultHeader({
  title,
  status,
  pending = false,
  generating = false,
  generatedAt,
}: {
  title: string;
  status: string;
  pending?: boolean;
  generating?: boolean;
  generatedAt?: string;
}) {
  const t = useUi();
  const date = generatedAt ? new Date(generatedAt) : null;
  return (
    <div className="result-heading">
      <span className="result-mark" aria-hidden="true">
        {pending ? <LoaderCircle size={22} className="spin" /> : <Sparkles size={22} />}
      </span>
      <div className="result-heading-copy">
        <span className="result-eyebrow">{t("AI 回答区")}</span>
        <h2>{t(title)}</h2>
      </div>
      <div className="result-meta">
        <span className="result-state">
          {generating && (
            <span className="generation-label" aria-hidden="true">
              AI <i>•</i>
              <i>•</i>
              <i>•</i>{' '}
            </span>
          )}
          <span className={generating ? 'ai-thinking' : undefined} data-ink={generating ? t(status) : undefined}>{t(status)}</span>
        </span>
        {date && Number.isFinite(date.getTime()) && (
          <time dateTime={generatedAt}>
            生成时间 {date.toLocaleTimeString('en-GB')} · {date.toLocaleDateString('en-GB')}
          </time>
        )}
      </div>
    </div>
  );
}
export function ResultJump({ page }: { page: WorkspaceId }) {
  const t = useUi();
  return (
    <button
      type="button"
      className="result-jump secondary"
      onClick={() => {
        const target = document.getElementById(`ai-result-${page}`);
        if (!target) return;
        target.scrollIntoView({ block: 'start', behavior: 'instant' });
        target.focus({ preventScroll: true });
      }}
    >
      <ArrowDownToLine size={16} aria-hidden="true" />
      {t("查看 AI 结果")}
    </button>
  );
}
