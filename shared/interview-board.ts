import { AiError } from './ai';
import type { InterviewQuestionGroup } from './interview';
import type { PrepQuestion } from './interview-prep';
import type { MaterialManifest } from './materials';

export type Bilingual = { en: string; zh: string };
export type PracticeKind = 'STAR' | '3F' | 'open' | 'pressure';
export type PracticeQuestion = { id: string; text: Bilingual; answer?: Bilingual };
export type PracticeTopic = PracticeQuestion & {
  kind: PracticeKind;
  followUps: PracticeQuestion[];
};
export const layerKeys = ['company', 'role', 'strategy'] as const;
type Brief = Bilingual & { citation?: { label: string; quote: string } };
export type InterviewBoard = {
  intel: Record<(typeof layerKeys)[number], Brief[]>;
  topics: PracticeTopic[];
  closing: PracticeQuestion[];
};
export type BoardEdit =
  | { type: 'insert'; list: string; before?: string; text: Bilingual }
  | { type: 'move'; list: string; id: string; before?: string }
  | { type: 'remove'; list: string; id: string }
  | { type: 'question' | 'answer'; list: string; id: string; text: Bilingual };
export type AnswerTarget = { recordId: string };
export const displayText = (v: Bilingual, lang: 'en' | 'zh') =>
  v[lang] || v[lang === 'en' ? 'zh' : 'en'];

export function boardSources(job: string, resume: string, materials: MaterialManifest) {
  return new Map([
    ['job', { label: '岗位文字', text: job }],
    ['resume', { label: '履历正文', text: resume }],
    ...materials.items.flatMap((i) =>
      i.pages.map(
        (p) =>
          [
            i.id + ':p' + p.number,
            { label: (i.sourceTitle || i.name) + ' · p.' + p.number, text: p.text },
          ] as const,
      ),
    ),
  ]);
}

function invalid(): never {
  throw new AiError(
    '面试工作台响应不完整。请核对模型的输出长度或调整系统提示后手动重新生成。原有练习已保留。',
  );
}
function obj(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  return value as Record<string, unknown>;
}
function array(value: unknown, min: number, max: number): unknown[] {
  if (!Array.isArray(value) || value.length < min || value.length > max) invalid();
  return value;
}
function json(text: string) {
  try {
    return JSON.parse(
      text.trim().replace(/^\x60\x60\x60(?:json)?\s*([\s\S]*?)\s*\x60\x60\x60$/i, '$1'),
    );
  } catch {
    invalid();
  }
}
function bilingual(value: unknown, max = 1600, manual = false): Bilingual {
  const { en, zh } = obj(value);
  if (
    typeof en !== 'string' ||
    typeof zh !== 'string' ||
    en.length > max ||
    zh.length > max ||
    (manual ? !en.trim() && !zh.trim() : !en.trim() || !/\p{Script=Han}/u.test(zh))
  )
    invalid();
  return { en: en.trim(), zh: zh.trim() };
}
export function parsePracticeAnswer(text: string) {
  return bilingual(json(text), 10000);
}
export function parseBoard(
  text: string,
  sources: ReturnType<typeof boardSources>,
  newId: () => string,
  language?: Language,
): InterviewBoard {
  const field = (item: unknown) => language ? localText(obj(item).text, language, 2000) : bilingual(item, 2000);
  const data = obj(json(text));
  const intel = {} as InterviewBoard['intel'];
  const layers = obj(data.intel);
  for (const key of layerKeys) {
    intel[key] = array(layers[key], 1, 5).map((item) => {
      const { sourceId, quote } = obj(item);
      const source = typeof sourceId === 'string' ? sources.get(sourceId) : null;
      const citation =
        source &&
        typeof quote === 'string' &&
        quote.trim() &&
        quote.length <= 500 &&
        source.text.includes(quote)
          ? { label: source.label, quote }
          : undefined;
      return { ...field(item), ...(citation ? { citation } : {}) };
    });
  }
  const question = (value: unknown): PracticeQuestion => ({ id: newId(), text: field(value) });
  const turn = (item: unknown) => ({ ...question(item), ...(language ? { answer: localText(obj(item).answer, language, 10000) } : {}) });
  const topics: PracticeTopic[] = array(data.topics, 20, 25).map((item) => {
    const { kind, followUps } = obj(item);
    if (kind !== 'STAR' && kind !== '3F' && kind !== 'pressure' && kind !== 'open') invalid();
    return { ...turn(item), kind, followUps: array(followUps, 2, 3).map(turn) };
  });
  if (topics.filter((t) => t.kind === 'pressure').length < 2) invalid();
  return { intel, topics, closing: array(data.closing, 3, 4).map(question) };
}

/** Keep personal practice drafts from older installations alongside the AI-generated plan. */
export function appendLegacyPractice(
  board: InterviewBoard,
  groups: InterviewQuestionGroup[],
  closing: PrepQuestion[],
  newId: () => string,
) {
  const question = (s: string) => ({
    id: newId(),
    text: /\p{Script=Han}/u.test(s) ? { en: '', zh: s } : { en: s, zh: '' },
  });
  for (const g of groups)
    if (g.question.trim())
      board.topics.push({
        ...question(g.question),
        kind: 'open',
        followUps: g.followUps.filter((s) => s.trim()).map(question),
      });
  for (const c of closing) if (c.question.trim()) board.closing.push(question(c.question));
  return board;
}

export function applyBoardEdit(
  original: InterviewBoard,
  change: BoardEdit,
  newId: () => string,
): InterviewBoard {
  const board = structuredClone(original);
  const group = board.topics.find((t) => t.id === change?.list);
  const list: PracticeQuestion[] | undefined =
    change?.list === 'topics'
      ? board.topics
      : change?.list === 'closing'
        ? board.closing
        : group?.followUps;
  if (!list) throw new AiError('找不到这组面试问题。');
  if (change.type === 'insert' || change.type === 'move') {
    let item: PracticeQuestion;
    if (change.type === 'insert') {
      if (list.length >= (change.list === 'topics' ? 60 : 12))
        throw new AiError('此题单已达上限。');
      const base = { id: newId(), text: bilingual(change.text, 1600, true) };
      item =
        change.list === 'topics'
          ? ({ ...base, kind: 'open', followUps: [] } as PracticeTopic)
          : base;
    } else {
      const index = list.findIndex((q) => q.id === change.id);
      if (index < 0) throw new AiError('找不到要移动的问题。');
      if (change.id === change.before) return board;
      item = list.splice(index, 1)[0];
    }
    const index =
      change.before === undefined ? list.length : list.findIndex((q) => q.id === change.before);
    if (index < 0) throw new AiError('问题顺序已变化，请重新选择位置。');
    list.splice(index, 0, item);
  } else {
    const index = list.findIndex((q) => q.id === change.id);
    if (index < 0) throw new AiError('这道面试问题已移除。');
    if (change.type === 'remove') list.splice(index, 1);
    else if (change.type === 'question') {
      const text = bilingual(change.text, 1600, true);
      if (JSON.stringify(text) !== JSON.stringify(list[index].text)) delete list[index].answer;
      list[index].text = text;
    }
    else if (change.type === 'answer' && change.list !== 'closing')
      list[index].answer = bilingual(change.text, 10000, true);
    else throw new AiError('无效的练习操作。');
  }
  return board;
}

export type Language = 'en' | 'zh';

function localText(value: unknown, lang: Language, limit: number): Bilingual {
  if (typeof value !== 'string' || !value.trim() || value.length > limit) invalid();
  return { en: '', zh: '', [lang]: value.trim() };
}

export function pendingPractice(board: InterviewBoard, lang: Language) {
  return board.topics.filter(topic => !topic.answer || topic.followUps.some(q=>!q.answer)).map(topic => ({
    main: { id:topic.id, question:displayText(topic.text, lang), answer:topic.answer ? displayText(topic.answer, lang) : null },
    followUps: topic.followUps.map(q => ({ id:q.id, question:displayText(q.text, lang), answer:q.answer ? displayText(q.answer, lang) : null })),
  }));
}

export function applyBatchAnswers(board: InterviewBoard, raw: string, lang: Language) {
  const result = structuredClone(board);
  const pending = new Map(result.topics.flatMap(t=>[t,...t.followUps]).filter(q=>!q.answer).map(q=>[q.id,q]));
  const { answers } = obj(json(raw));
  if (!pending.size || !Array.isArray(answers) || answers.length !== pending.size) invalid();
  for (const item of answers) {
    const {id,answer} = obj(item);
    const q = typeof id === 'string' ? pending.get(id) : undefined;
    if (!q) invalid();
    q.answer = localText(answer, lang, 10000);
    pending.delete(q.id);
  }
  return result;
}
