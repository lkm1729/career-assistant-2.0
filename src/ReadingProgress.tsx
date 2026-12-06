import { useUi } from './ui-locale';

export function ReadingProgress({ label }: { label: string }) {
  const text = useUi()(label);
  return (
    <span className="import-progress" role="status">
      <span className="ai-thinking" data-ink={text}>
        {text}
      </span>
      <span className="generation-label" aria-hidden="true">
        <i>.</i>
        <i>.</i>
        <i>.</i>
      </span>
    </span>
  );
}
