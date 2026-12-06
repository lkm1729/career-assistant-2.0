import { imageInputSupported } from '../shared/models';
import { useEffect, useRef, useState } from 'react';
import type { InterviewConfirmation, InterviewRecord } from '../shared/interview';
import type { BoardEdit } from '../shared/interview-board';
import { messageDiagnostic, type AiDiagnostic } from '../shared/diagnostics';
import type { AiState } from './useAi';
export function useInterview(flush: () => Promise<boolean>, ai: AiState) {
  const lock = useRef(false),
    running = useRef<string | null>(null);
  const sendImages = imageInputSupported(ai.catalog, 'interview');
  const [confirmation, setConfirmation] = useState<InterviewConfirmation | null>(null);
  const [records, setRecords] = useState<InterviewRecord[]>([]);
  const [current, setCurrent] = useState<InterviewRecord | null>(null);
  const [revision, setRevision] = useState('initial');
  const [busy, setBusy] = useState(false),
    [preparing, setPreparing] = useState(false);
  const [error, setError] = useState<AiDiagnostic | null>(null);
  const [message, setMessage] = useState('');
  const [runningConnection, setRunningConnection] = useState<InterviewRecord['connection'] | null>(
    null,
  );
  async function refresh() {
    const [list, state] = await Promise.all([
      window.career!.interview.history(),
      window.career!.workbench.inspect('interview'),
    ]);
    setRecords(list);
    setRevision(state.revision);
    setCurrent(
      state.assessment?.page === 'interview'
        ? state.assessment.record
        : (list.find((r) => r.id === state.currentId) ?? null),
    );
  }
  useEffect(() => {
    void refresh().catch(() => setError(messageDiagnostic('无法读取面试记录。')));
  }, []);
  async function action<T>(run: () => Promise<T>) {
    if (lock.current || ai.busy || ai.testing) return;
    lock.current = true;
    ai.setExtraBusy(true);
    try {
      return await run();
    } finally {
      lock.current = false;
      ai.setExtraBusy(false);
    }
  }
  return {
    confirmation,
    setConfirmation,
    records,
    current,
    revision,
    busy,
    preparing,
    error,
    message,
    runningConnection,
    selectionDisabled: ai.busy || !!ai.testing || busy || preparing,
    refresh,
    resetResultFeedback: () => {
      setError(null);
      setMessage('');
      setConfirmation(null);
    },
    edit: (change: BoardEdit) => action(async () => {
      if (!current) return false;
      try {
        const reply = await window.career!.interview.edit(current.id, revision, change);
        if (!reply.ok) { setError(reply.diagnostic); return false; }
        setCurrent(reply.value);
        setError(null);
        setMessage('');
        await refresh();
        return true;
      } catch {
        setError(messageDiagnostic('无法保存练习内容，请检查后重新保存。'));
        return false;
      }
    }),
    prepare: (update = false) =>
      action(async () => {
        setPreparing(true);
        setError(null);
        try {
          if (!(await flush())) throw new Error('保存失败');
          const target = update && current ? {recordId:current.id} : undefined;
          const result = await window.career!.interview.prepare(sendImages,target);
          if (result.ok) setConfirmation(result.value);
          else setError(result.diagnostic);
        } catch {
          setError(messageDiagnostic('无法准备面试问答，请检查草稿及模型配置。'));
        } finally {
          setPreparing(false);
        }
      }),
    run: () =>
      action(async () => {
        if (!confirmation) return;
        const request = confirmation;
        setConfirmation(null);
        setBusy(true);
        setError(null);
        setRunningConnection(request.connection);
        running.current = request.runId;
        try {
          const result = await window.career!.interview.run(request);
          if (result.ok) {
            setCurrent(result.value);
            window.dispatchEvent(new Event('career-materials-changed'));
            ai.setGenerationToast({ id: request.runId, label: request.target ? '问答更新' : '面试工作台' });
            setMessage(request.target ? '待补问题的回答已全部保存。' : '面试工作台已保存。请选择想练习的问题。');
            await refresh();
          } else setError(result.diagnostic);
        } catch {
          setError(messageDiagnostic('面试问答通信失败；请查看记录，避免重复付费请求。'));
        } finally {
          running.current = null;
          setRunningConnection(null);
          setBusy(false);
        }
      }),
    cancel: async () => {
      if (running.current) await window.career!.interview.cancel(running.current);
    },
    select: (record: InterviewRecord) =>
      action(async () => {
        try {
          const result = await window.career!.workbench.select('interview', record.id, revision);
          if (!result.ok) setError(result.diagnostic);
          await refresh();
        } catch {
          setError(messageDiagnostic('无法显示这条面试记录，请刷新后重试。'));
        }
      }),
    deleteMany: async (ids: string[], expectedRevision: string) => {
      const result = await action(async () => {
        try {
          const reply = await window.career!.interview.deleteMany(ids, expectedRevision);
          if (!reply.ok) setError(reply.diagnostic);
          await refresh();
          return reply.ok;
        } catch {
          setError(messageDiagnostic('删除面试记录失败；请刷新确认结果。'));
          return false;
        }
      });
      return result ?? false;
    },
  };
}
export type InterviewState = ReturnType<typeof useInterview>;
