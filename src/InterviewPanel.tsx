import { useUi } from './ui-locale';
import { AssessmentWaitNotice } from './AssessmentWaitNotice';
import { MaterialPreview } from './Materials';
import { ActionFeedback } from './ActionFeedback';
import { BulkHistory } from './BulkHistory';
import { HistoryLanguage, HistoryLanguageName, type LanguageFilter } from './HistoryLanguage';
import { DiagnosticPanel } from './DiagnosticPanel';
import { HistoricalRunInfo } from './RunInfo';
import { ResultHeader } from './ResultHeader';
import { useState } from 'react';
import { interviewQuestionList, interviewRecordLanguage, type InterviewRecord } from '../shared/interview';
import { PracticeBoard } from './InterviewBoard';
import type { InterviewState } from './useInterview';
import { Modal } from './Modal';
import { JobSourceReview } from './JobSourceReview';
import { jobReviewSources } from '../shared/job-review';
import { MarkedText } from './MarkedText';
export function InterviewPanel({ interview,language }: { interview: InterviewState;language?:'zh'|'en' }) {
  const t = useUi();
  const record = interview.current;
  const pending = interview.busy || interview.preparing;
  return (
    <section
      className="card evaluation-panel ai-result-panel interview-result-panel"
      aria-label="面试问答 AI 回答区"
    >
      <ResultHeader
        title="面试工作台"
        pending={pending}
        generating={interview.busy}
        generatedAt={record?.createdAt}
        status={
          interview.busy
            ? record
              ? '正在生成 · 下方保留已保存问答'
              : '正在生成 · 尚未保存'
            : interview.preparing
              ? '准备发送确认'
              : record
                ? interview.records[0]?.id === record.id
                  ? '已保存本次问答'
                  : '历史问答 · 已恢复显示'
                : '尚未生成'
        }
      />
      {interview.error && <DiagnosticPanel diagnostic={interview.error} />}
      {pending && (
        <ActionFeedback
          label="面试问答生成状态"
          pending
          announce
          message={
            interview.busy
              ? t('正在准备面试练习…')
              : '正在保存草稿并准备发送确认…'
          }
          onCancel={interview.busy ? () => void interview.cancel() : undefined}
          cancelLabel="停止本次生成"
        />
      )}
      {interview.message && !pending && (
        <p className="action-feedback-message" role="status">
          {t(interview.message)}
        </p>
      )}
      {record ? (
        <SavedInterview key={record.id} record={record} interview={interview} defaultLanguage={language ?? 'zh'}/>
      ) : (
        !pending && <p className="interview-empty">{t("填写岗位与简历，选择本页资料后生成问答。")}</p>
      )}
      <InterviewHistory interview={interview} />
    </section>
  );
}
function SavedInterview({ record, interview, defaultLanguage }: {
  record: InterviewRecord;
  interview: InterviewState;
  defaultLanguage: 'zh' | 'en';
}) {
  const t = useUi();
  const saved = interviewRecordLanguage(record);
  const [selected, setSelected] = useState(defaultLanguage);
  const language = saved === 'zh' || saved === 'en' ? saved : selected;
  return <>
    {saved === 'bilingual' && <div className="segmented interview-result-language" role="group" aria-label={t('结果显示语言')}>
      {(['zh', 'en'] as const).map(value => <button key={value} type="button" aria-pressed={value === selected}
        disabled={interview.selectionDisabled} onClick={() => setSelected(value)}>
        {value === 'zh' ? '中文' : 'English'}
      </button>)}
    </div>}
    {record.board ? <>
      <PracticeBoard key={language} board={record.board} interview={interview} language={language}/>
      <HistoricalRunInfo record={record} kind="生成"/>
    </> : <InterviewResultView record={record} language={language}/>}
  </>;
}
function InterviewResultView({ record,language }: { record: NonNullable<InterviewState['current']>;language?:'zh'|'en' }) {
  const requested = interviewQuestionList(record.input.questions ?? []);
  return (
    <div className="interview-pairs">
      <HistoricalRunInfo record={record} kind="生成" />
      {record.pairs.map((pair, index) => (
        <article key={index} className={'interview-pair' + (requested[index]?.number.includes('.') ? ' practice-answer-followup' : '')}>
          <h3 className="interview-question">
            Q{requested[index]?.number ?? index + 1}.{' '}
            <MarkedText text={language === 'en' ? pair.question : pair.questionZh || pair.question} />
          </h3>

          <p className="interview-answer">
            <strong>A{requested[index]?.number ?? index + 1}.</strong>{' '}
            <MarkedText text={language === 'en' ? pair.answer : pair.answerZh || pair.answer} />
          </p>

        </article>
      ))}
    </div>
  );
}
export function InterviewConfirmationDialog({ interview }: { interview: InterviewState }) {
  const c = interview.confirmation;
  if (!c) return null;
  return <InterviewConfirmationBody key={c.runId} interview={interview} c={c} />;
}
function InterviewConfirmationBody({
  interview,
  c,
}: {
  interview: InterviewState;
  c: NonNullable<InterviewState['confirmation']>;
}) {
  const t = useUi();
  const [sameJob, setSameJob] = useState(false);
  const jobs = jobReviewSources(c.materials, c.input.job);
  const questions = interviewQuestionList(c.input.questions ?? []);
  return (
    <Modal title="确认发送面试资料" onClose={() => interview.setConfirmation(null)}>
      <AssessmentWaitNotice protocol={c.connection.protocol} />
      <p>{c.connection.providerName} / {c.connection.modelName} · {c.language === 'en' ? 'English' : '中文'}</p>
      <p>{c.target ? t('使用本题单保存的岗位、履历和资料文字，一次补齐待回答的问题。') : t('一次生成三层公司情报、20–25 道主问题、每题 2–3 道追问和全部参考回答，以及面试反问。')}</p>
      {c.context && <details className="practice-context"><summary>{t('核对待补问题与上下文')} · {c.context.flatMap(g=>[g.main,...g.followUps]).filter(q=>q.answer===null).length}</summary>
        {c.context.map(group=><section key={group.main.id}>
          <h4>{group.main.question}</h4>{group.main.answer && <p>{group.main.answer}</p>}
          <ul>{group.followUps.map(q=><li key={q.id}>{q.question}{q.answer && <p>{q.answer}</p>}</li>)}</ul>
        </section>)}
      </details>}
      {!c.target && questions.length > 0 && <section><h3>{t('旧版自定义题单将保留在结果区')}</h3>
        {questions.map(q => <p key={q.number}>{q.number}　{q.text}</p>)}</section>}
      <p>
        岗位文字：{c.input.job.length} 字符；简历文字：{c.input.resume.length} 字符；补充文字：
        {c.input.evidence.length} 字符；提示词：{c.input.systemPrompt.length} 字符。
      </p>
      <details className="material-send-preview"><summary>{t('核对本次使用的输入文字')}</summary>
        {[c.input.job,c.input.resume,c.input.evidence,c.input.systemPrompt].filter(Boolean).map((text,index)=>
          <pre className="vacancy-snippet" key={index}>{text}</pre>)}</details>
      <p>
        已选 {c.materials.items.length} 项资料 ·{' '}
        {c.sendImages ? `含 ${c.materials.imageCount} 张图片` : '不发送图片'}。
      </p>
      <ul>
        {c.materials.items.map((item) => (
          <li key={item.id}>
            {item.name}（{item.purpose}）
          </li>
        ))}
      </ul>
      {c.materials.items.map((item) => (
        <details key={item.id} className="material-send-preview">
          <summary>核对选中资料：{item.name}</summary>
          <MaterialPreview item={item} />
        </details>
      ))}
      {c.materials.warnings.map((warning, i) => (
        <p key={i} className="material-warning">
          {warning}
        </p>
      ))}
      <JobSourceReview sources={jobs} confirmed={sameJob} onChange={setSameJob} />
      <div className="modal-footer">
        <button type="button" className="secondary" onClick={() => interview.setConfirmation(null)}>
          {t("返回修改")}
        </button>
        <button
          type="button"
          className="primary"
          disabled={jobs.length > 1 && !sameJob}
          onClick={() => {
            c.sameJobConfirmed = sameJob;
            void interview.run();
          }}
        >
          {t(c.target ? "确认发送并回答" : "确认发送并生成")}
        </button>
      </div>
    </Modal>
  );
}
export function InterviewHistory({ interview }: { interview: InterviewState }) {
  const t = useUi();
  const [language, setLanguage] = useState<LanguageFilter>('all');
  const records = language === 'all' ? interview.records : interview.records.filter(record => interviewRecordLanguage(record) === language);
  return (
    <details className="score-history interview-history">
      <summary className="assessment-history-toggle">
        <span>{t("问答生成历史 ·")} {interview.records.length} {t("条")}</span>
        <span className="history-toggle-hint">{t("展开 / 收起记录")}</span>
      </summary>
      {interview.error && <DiagnosticPanel diagnostic={interview.error} />}
      <HistoryLanguage value={language} onChange={setLanguage} disabled={interview.selectionDisabled}
        available={interview.records.map(interviewRecordLanguage)}/>
      <BulkHistory
        key={language}
        items={records}
        identity={(record) => record.id}
        label="问答历史"
        disabled={interview.selectionDisabled}
        revision={interview.revision}
        impact="仅删除本页问答历史列表记录；当前显示结果、清空撤销备份、输入资料、原始材料和其他标签页保持不变。"
        remove={(items, revision) =>
          interview.deleteMany(
            items.map((record) => record.id),
            revision,
          )
        }
        render={(record) => (
          <button
            className="secondary"
            disabled={interview.selectionDisabled}
            onClick={() => void interview.select(record)}
          >
            {new Date(record.createdAt).toLocaleString()} · <HistoryLanguageName value={interviewRecordLanguage(record)} /> ·{' '}
            {record.board ? record.board.topics.length+' '+t('道主问题') : record.pairs.length+' '+t('组面试问答')} ·
            恢复显示
          </button>
        )}
      />
    </details>
  );
}
