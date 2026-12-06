import { AlertCircle } from 'lucide-react';
import type { AiDiagnostic } from '../shared/diagnostics';
export function DiagnosticPanel({ diagnostic }: { diagnostic: AiDiagnostic }) {
  const marker = diagnostic.message.indexOf('结构诊断：');
  const headline = marker < 0 ? diagnostic.message : diagnostic.message.slice(0, marker).trim();
  const structure =
    marker < 0 ? null : diagnostic.message.slice(marker + '结构诊断：'.length).trim();
  return (
    <section className="ai-error" role="alert" aria-label="错误诊断">
      <h4>
        <AlertCircle size={18} />{' '}
        {diagnostic.httpStatus && (
          <strong className="http-status">HTTP {diagnostic.httpStatus}</strong>
        )}{' '}
        {headline}
      </h4>
      {(structure || diagnostic.code === 'AI_STREAM_INCOMPLETE') && (
        <div className="ai-structure-diagnostic" aria-label="结构诊断">
          <strong>结构诊断</strong>
          <p>
            <code>
              {structure ?? '未收到结构诊断信息；请反馈此提示与报错码，不要提供 Key 或正文。'}
            </code>
          </p>
          <p>结构诊断格式：Chat-2</p>
        </div>
      )}
      <details open={!diagnostic.httpStatus}>
        <summary>技术诊断详情</summary>
        <strong>
          报错码：<code>{diagnostic.code}</code>
        </strong>
      </details>
      <strong>可能原因（并非已确认）：</strong>
      <ul>
        {diagnostic.possibleCauses.map((value) => (
          <li key={value}>{value}</li>
        ))}
      </ul>
      <strong>建议解决办法：</strong>
      <ul>
        {diagnostic.solutions.map((value) => (
          <li key={value}>{value}</li>
        ))}
      </ul>
    </section>
  );
}
