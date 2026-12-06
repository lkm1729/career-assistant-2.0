import { useRef, useState } from 'react';
import { useUi } from './ui-locale';
import { Modal } from './Modal';
import type { WorkspaceDraft } from '../shared/contracts';
import { handoffFacts, handoffJobs } from '../shared/application-handoff';

export function ApplicationHandoff({
  stage,
  source,
  target,
  transfer,
}: {
  stage: 'match' | 'resume';
  source: WorkspaceDraft;
  target: WorkspaceDraft;
  transfer: (patch: Partial<WorkspaceDraft>) => void;
}) {
  const t = useUi();
  const isLetter = stage === 'resume';
  const label = isLetter ? '用这版 CV 写求职信' : '决定申请，定制 CV';
  const [open, setOpen] = useState(false),
    [include, setInclude] = useState(true);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [plan, setPlan] = useState<ReturnType<typeof handoffJobs>>();
  const lock = useRef(false);
  const facts = handoffFacts(stage, source);
  const transfersPosting =
    plan && [...plan.selected, ...plan.forms].some((item) => item.jobSource?.group === 'posting');
  const tooLong = !isLetter && include && facts.length > 100000;
  async function prepare() {
    if (lock.current) return;
    lock.current = true;
    setOpen(true);
    setInclude(true);
    setError('');
    setBusy(true);
    setPlan(undefined);
    try {
      setPlan(handoffJobs(stage, source, await window.career!.materials.list(stage)));
    } catch {
      setError(t('资料读取失败'));
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  async function confirm() {
    if (lock.current || !plan || tooLong) return;
    setBusy(true);
    lock.current = true;
    setError('');
    try {
      if (plan.selected.length || plan.forms.length)
        await window.career!.materials.handoffSources(
          stage,
          plan.selected.map(({ id, revision }) => ({ id, revision })),
          plan.forms,
        );
      const patch: Partial<WorkspaceDraft> = {};
      if (transfersPosting) patch.vacancy = plan.targetForm;
      if (include && facts.trim()) {
        if (isLetter) patch.resumeText = facts;
        else patch.prompt = facts;
      }
      if (!isLetter) patch.applicationJob = undefined;
      setOpen(false);
      transfer(patch);
    } catch (e) {
      setError(
        (e as Error).message.replace(
          /^Error invoking remote method '[^']+': (?:AiError|Error): /,
          '',
        ),
      );
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  return (
    <div className="application-next">
      <button
        className="primary"
        disabled={busy || (isLetter && !source.document.trim())}
        onClick={() => void prepare()}
      >
        {t(label)}
      </button>
      {open && (
        <Modal
          title={label}
          onClose={() => {
            if (!lock.current) setOpen(false);
          }}
        >
          <p>{t('职缺内容和参考资料将带入目标工作台的对应栏目。')}</p>
          {plan && (
            <ul>
              {[
                ...plan.selected.map((i) => i.sourceTitle || i.name),
                ...plan.forms.map((i) => i.title),
              ].map((name, index) => (
                <li key={index}>{name}</li>
              ))}
            </ul>
          )}
          {transfersPosting &&
            target.vacancy?.body &&
            target.vacancy.body !== plan?.targetForm?.body && (
              <p>{t('确认后将更新目标页的职缺填写草稿。')}</p>
            )}
          {target.document && (
            <p>{t('目标页已有正文。请核对该稿及该页已选附件是否用于同一职缺，再生成。')}</p>
          )}
          {facts.trim() && (
            <>
              <label>
                <input
                  type="checkbox"
                  checked={include}
                  onChange={(e) => setInclude(e.target.checked)}
                />{' '}
                {t('带入个人履历到「用于撰写的简历正文」')}
              </label>
              {include && (
                <details>
                  <summary>{t('本次带入的个人经历')}</summary>
                  <pre className="vacancy-snippet">{facts}</pre>
                </details>
              )}
              {include && (isLetter ? target.resumeText : target.prompt)?.trim() && (
                <p>{t('确认后会替换目标页已填写的履历文字。')}</p>
              )}
            </>
          )}
          {isLetter && <p>{t('如需引用排版后的 CV，请将导出的 PDF 或图片添加到「参考简历」。')}</p>}
          {tooLong && <p role="alert">{t('履历超过目标输入上限，请先精简或取消勾选。')}</p>}
          {error && <p role="alert">{error}</p>}
          <button className="secondary" disabled={busy} onClick={() => setOpen(false)}>
            {t('返回')}
          </button>{' '}
          <button
            className="primary"
            disabled={
              busy || !plan || tooLong || (!isLetter && !plan.selected.length && !plan.forms.length)
            }
            onClick={() => void confirm()}
          >
            {t('确认带入')}
          </button>
        </Modal>
      )}
    </div>
  );
}
