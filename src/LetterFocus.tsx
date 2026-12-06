import { useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import type { CandidateProfile } from '../shared/candidate-profile';
import type { MatchRecord } from '../shared/matching';
import type { WorkspaceDraft } from '../shared/contracts';
import type { ConnectionInfo } from '../shared/ai';
import { letterFocusSources, focusLimit, type FocusSource } from '../shared/letter-focus';
import type { LetterStyle } from '../shared/letter-style';
import { Modal } from './Modal';
import { ConnectionBadge, Disclosure } from './RunInfo';
import { useAi } from './useAi';
import { useUi } from './ui-locale';

type Preview = {
  sources: FocusSource[];
  connection: ConnectionInfo;
  language: 'zh' | 'en';
  style?: LetterStyle;
};

export function LetterFocus({
  draft,
  cv,
  profile,
  match,
  apply,
}: {
  draft: WorkspaceDraft;
  cv: string;
  profile: CandidateProfile | null;
  match: MatchRecord | null;
  apply: (text: string) => void;
}) {
  const ai = useAi();
  const t = useUi();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const stopped = useRef(false);
  const chosen = preview?.sources.filter((_, i) => selected.includes(i)) ?? [];
  const chars = chosen.reduce((total, s) => total + s.text.length, 0);

  async function prepare() {
    if (lock.current || ai.busy || !ai.connection) return;
    lock.current = true;
    setError('');
    try {
      const sources = letterFocusSources(
        draft,
        cv,
        profile,
        match,
        await window.career!.materials.list('letter'),
      );
      setSelected(sources.map((_, i) => i));
      setResult('');
      setPreview({ sources, connection: ai.connection, language: draft.outputLanguage ?? 'zh', style: draft.letterStyle });
    } catch {
      setError('无法读取建议资料，请重新打开。');
    } finally {
      lock.current = false;
    }
  }
  async function run() {
    if (!preview || lock.current || ai.busy || !chosen.length || chars > focusLimit) return;
    lock.current = true;
    stopped.current = false;
    ai.setExtraBusy(true);
    setBusy(true);
    setError('');
    try {
      const value = await window.career!.design.letterFocus(
        chosen,
        preview.connection.revision,
        preview.language,
        preview.style,
      );
      if (!stopped.current) setResult(value);
    } catch {
      if (!stopped.current) setError('未取得简短建议，请核对模型和所选资料后重试。');
    } finally {
      setBusy(false);
      ai.setExtraBusy(false);
      lock.current = false;
    }
  }
  return (
    <div className="letter-focus">
      <button
        className="secondary"
        disabled={ai.busy || !!ai.testing || !ai.connection}
        title={t(ai.connection ? '查看本次建议使用的资料' : '请先选择本页模型')}
        onClick={() => void prepare()}
      >
        <Sparkles size={15} aria-hidden="true" /> {t('AI 建议')}
      </button>
      {error && !preview && <span role="alert">{t(error)}</span>}
      {preview && (
        <Modal
          title="求职信撰写重点建议"
          onClose={() => {
            if (!busy) setPreview(null);
          }}
        >
          {result ? (
            <>
              <p className="vacancy-snippet">{result}</p>
              <div className="modal-footer">
                <button className="secondary" onClick={() => setPreview(null)}>
                  {t('不用此建议')}
                </button>
                <button
                  className="primary"
                  disabled={draft.prompt.length + result.length + 2 > 100000}
                  onClick={() => {
                    apply([draft.prompt.trimEnd(), result].filter(Boolean).join('\n\n'));
                    setPreview(null);
                  }}
                >
                  {t('引用到撰写重点')}
                </button>
              </div>
            </>
          ) : (
            <>
              <ConnectionBadge connection={preview.connection} label="本次使用" />
              <p>{t('核对本次发送的文字，勾选属于同一申请的资料。每次确认调用一次模型。')}</p>
              <p>{t('建议约150字，结合篇幅、语气与信件格式。')} {Object.values(preview.style ?? {}).filter(Boolean).map(t).join(' · ')}</p>
              {!preview.sources.length && <p>{t('请先添加履历、岗位资料或简历正文。')}</p>}
              {preview.sources.map((source, i) => (
                <div key={i} className="focus-source">
                  <label>
                    <input
                      type="checkbox"
                      checked={selected.includes(i)}
                      disabled={busy}
                      onChange={(e) =>
                        setSelected((v) =>
                          e.target.checked ? [...v, i] : v.filter((n) => n !== i),
                        )
                      }
                    />
                    {t(source.label)}
                  </label>
                  <Disclosure title="查看发送文字">
                    <pre className="vacancy-snippet">{source.text}</pre>
                  </Disclosure>
                </div>
              ))}
              <small>
                {chars.toLocaleString()} / {focusLimit.toLocaleString()} {t('字符')}
              </small>
              {busy && (
                <p role="status" className="ai-thinking" data-ink={t('正在分析撰写重点…')}>
                  {t('正在分析撰写重点…')}
                </p>
              )}
              {error && <p role="alert">{t(error)}</p>}
              <div className="modal-footer">
                {busy ? (
                  <button
                    className="secondary"
                    onClick={() => {
                      stopped.current = true;
                      void window.career!.design.cancel().catch(() => {});
                    }}
                  >
                    {t('停止')}
                  </button>
                ) : (
                  <>
                    <button className="secondary" onClick={() => setPreview(null)}>
                      {t('返回')}
                    </button>
                    <button
                      className="primary"
                      disabled={!chosen.length || chars > focusLimit}
                      onClick={() => void run()}
                    >
                      {t('确认发送并分析')}
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </Modal>
      )}
    </div>
  );
}
