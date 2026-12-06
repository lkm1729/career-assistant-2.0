import type { ConnectionInfo } from './ai';
import type { MaterialManifest } from './materials';
import type { AiDiagnostic } from './diagnostics';
import type { AnswerTarget, BoardEdit, InterviewBoard, pendingPractice } from './interview-board';

export interface InterviewQuestionGroup {
  question: string;
  followUps: string[];
}
export const interviewQuestionLimit = 20;

/** Drafts may contain empty inputs while the user is typing. */
export function readInterviewQuestions(value: unknown): InterviewQuestionGroup[] {
  const validText = (text: unknown): text is string => typeof text === 'string' && text.length <= 1600;
  if (!Array.isArray(value) || value.length > interviewQuestionLimit)
    throw new Error('每次最多可准备 20 道自定义问题（含追问）。');
  const groups = value.map(group => {
    if (!group || !validText(group.question) || !Array.isArray(group.followUps) ||
        group.followUps.length > 3 || !group.followUps.every(validText))
      throw new Error('每道主问题最多 3 项追问，每项最多 1,600 字符。');
    return {question: group.question as string, followUps: [...group.followUps] as string[]};
  });
  if (interviewQuestionList(groups).length > interviewQuestionLimit)
    throw new Error('每次最多可准备 20 道自定义问题（含追问）。');
  return groups;
}
export function interviewQuestionList(groups: InterviewQuestionGroup[]) {
  return groups.flatMap((group, i) => [
    {number: String(i + 1), text: group.question.trim()},
    ...group.followUps.map((text, j) => ({number: (i + 1) + '.' + (j + 1), text: text.trim()})),
  ]);
}

export interface InterviewPair {
  question: string;
  answer: string;
  /** 0.14.0 records have only English text. Never invent a translation on display. */
  questionZh?: string;
  answerZh?: string;
}
export interface InterviewConfirmation {
  target?: AnswerTarget;
  context?: ReturnType<typeof pendingPractice>;
  language: 'en' | 'zh';
  runId: string;
  revision: string;
  workbenchRevision: string;
  connection: ConnectionInfo;
  input: { job: string; resume: string; evidence: string; systemPrompt: string; questions?: InterviewQuestionGroup[]; legacyClosing?: import('./interview-prep').PrepQuestion[] };
  materials: MaterialManifest;
  sendImages: boolean;
  sameJobConfirmed?: boolean;
}
export interface InterviewRecord {
  board?: InterviewBoard;
  outputLanguage?: 'zh' | 'en';
  id: string;
  createdAt: string;
  connection: ConnectionInfo;
  input: InterviewConfirmation['input'];
  materials: unknown;
  pairs: InterviewPair[];
}

/** Older boards store language in the generated intelligence, while old pairs have explicit translations. */
export function interviewRecordLanguage(record: InterviewRecord): 'en' | 'zh' | 'bilingual' | 'unknown' {
  if (record.outputLanguage === 'en' || record.outputLanguage === 'zh') return record.outputLanguage;
  const entries = record.board
    ? Object.values(record.board.intel).flat()
    : record.pairs.map(pair => ({ en: pair.question, zh: pair.questionZh }));
  const english = entries.some(entry => entry.en?.trim());
  const chinese = entries.some(entry => entry.zh?.trim());
  return english && chinese ? 'bilingual' : english ? 'en' : chinese ? 'zh' : 'unknown';
}
export type InterviewReply<T> = { ok: true; value: T } | { ok: false; diagnostic: AiDiagnostic };
export interface InterviewBridge {
  prepare(sendImages: boolean, target?: AnswerTarget): Promise<InterviewReply<InterviewConfirmation>>;
  edit(recordId: string, revision: string, change: BoardEdit): Promise<InterviewReply<InterviewRecord>>;
  run(confirmation: InterviewConfirmation): Promise<InterviewReply<InterviewRecord>>;
  cancel(runId: string): Promise<void>;
  history(): Promise<InterviewRecord[]>;
  deleteMany(ids: string[], revision: string): Promise<import('./ai').HistoryBulkDeleteReply>;
}
/** Fail closed on incomplete/misnumbered translations. Legacy saved pairs remain readable. */
export function parseInterview(text: string, count = interviewQuestionLimit): InterviewPair[] {
  const cleaned = text
    .trim()
    .replace(/^```(?:text|markdown)?\s*|\s*```$/g, '')
    .trim();
  const marks = [...cleaned.matchAll(/(?:^|\n)[ \t]*(Q|A)(\d{1,2})(-ZH)?\.[ \t]+/g)];
  if (!Number.isInteger(count) || count < 1 || count > interviewQuestionLimit || marks.length !== count * 4)
    throw new Error(`面试问答响应需包含完整的${count}组中英双语 Q/A；未保存结果。`);
  const pairs: InterviewPair[] = [];
  for (let i = 0; i < marks.length; i += 4) {
    const expected = [
      ['Q', undefined],
      ['Q', '-ZH'],
      ['A', undefined],
      ['A', '-ZH'],
    ] as const;
    const fields = expected.map(([kind, language], offset) => {
      const mark = marks[i + offset];
      if (mark[1] !== kind || mark[3] !== language || Number(mark[2]) !== i / 4 + 1)
        throw new Error('面试问答语言标签、编号或顺序错误；未保存结果。');
      const value = cleaned
        .slice(mark.index! + mark[0].length, marks[i + offset + 1]?.index ?? cleaned.length)
        .trim();
      if (!value || value.length > (kind === 'Q' ? 2000 : 10000))
        throw new Error('面试问答内容不完整；未保存结果。');
      if (language && !/\p{Script=Han}/u.test(value))
        throw new Error('面试问答中文翻译缺失；未保存结果。');
      return value;
    });
    pairs.push({
      question: fields[0],
      questionZh: fields[1],
      answer: fields[2],
      answerZh: fields[3],
    });
  }
  return pairs;
}
