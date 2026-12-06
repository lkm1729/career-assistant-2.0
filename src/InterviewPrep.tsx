import { useMemo, useState } from 'react';
import type { WorkspaceDraft } from '../shared/contracts';
import type { Material } from '../shared/materials';
import {
  preferredSkill, prepLayers, prepSources, resolveExcerpt, suggestExcerpts,
  type PrepExcerpt, type PrepLayer, type PrepQuestion,
} from '../shared/interview-prep';
import { useUi } from './ui-locale';
import './interview-prep.css';

const headings: Record<PrepLayer, string> = {
  company: '基础情报 · 他们是谁？',
  role: '职能情报 · 他们需要我做什么？',
  strategy: '文化与战略 · 我能贡献什么？',
};
const hints: Record<PrepLayer, string> = {
  company: '准备 30 秒公司介绍。核对业务、使命和近一年重大动态的日期。',
  role: '从岗位原文区分职责、必要能力和加分项，再联系自己的经历。',
  strategy: '从年报、访谈或团队介绍寻找发展方向和协作方式，想想你能贡献什么。',
};
const starters = {
  company: ['这项业务怎样影响团队目前服务客户的方式？', 'How does this part of the business shape how your team serves customers today?'],
  role: ['如果我加入团队，您希望我在头三个月取得什么具体成果？', 'If I join the team, what concrete results would you like to see in my first three months?'],
  preferred: ['新人可以通过哪些项目或指导来发展这项能力？', 'Which projects or mentoring opportunities help a new hire develop this skill?'],
  strategy: ['围绕这个方向，团队目前面对什么挑战？这个岗位可以怎样参与？', 'What challenges does the team face in this area, and how could someone in this role contribute?'],
};

function questionFor(pick: PrepExcerpt, language?: string) {
  const topic = pick.layer === 'role' && preferredSkill.test(pick.quote) ? 'preferred' : pick.layer;
  return starters[topic][language === 'en' ? 1 : 0];
}

export function InterviewPrep({draft, items, change}: {
  draft: WorkspaceDraft;
  items: Material[];
  change: (patch: Partial<WorkspaceDraft>) => void;
}) {
  const t = useUi();
  const sources = useMemo(() => prepSources(draft.prompt, items), [draft.prompt, items]);
  const suggestions = useMemo(() => suggestExcerpts(sources), [sources]);
  const saved = draft.interviewPrep ?? [];
  const [manualLayer, setManualLayer] = useState<PrepLayer>('company');
  const [manualSource, setManualSource] = useState('');
  const [manualQuote, setManualQuote] = useState('');
  const sourceKey = (s: typeof sources[number]) => s.id + '/' + s.page;
  const chosen = sources.find(s => sourceKey(s) === manualSource) ?? sources[0];
  const quote = manualQuote.trim();
  function add(pick: PrepExcerpt) {
    if (saved.length >= 4 || !resolveExcerpt(pick,sources)) return;
    change({interviewPrep: [...saved, {...pick, question: questionFor(pick, draft.outputLanguage)}]});
  }
  function citation(pick: PrepExcerpt) {
    const source = resolveExcerpt(pick,sources);
    if (!source) return <small>{t('此出处已移除、取消勾选或文字已修改，请重新核对。')}</small>;
    return <div className="prep-citation"><blockquote>{pick.quote}</blockquote>
      <small>{source.name || t('本页目标岗位详情')} · {t('页')} {source.page} {source.url && <code>{source.url}</code>}</small>
    </div>;
  }
  function alreadySaved(pick: PrepExcerpt) {
    return saved.some(s => s.id === pick.id && s.page === pick.page && s.layer === pick.layer && s.quote === pick.quote);
  }
  const manual = chosen && {id: chosen.id, page: chosen.page, layer: manualLayer, quote};
  function updateQuestion(index: number, question: string) {
    change({interviewPrep: saved.map((row, i) => i === index ? {...row, question} : row)});
  }
  return <section className="practice-questions interview-prep" aria-label={t('公司情报与面试反问')}>
    <h3>{t('公司情报与面试反问')}</h3>
    <p>{t('在本机整理目标岗位详情与本页勾选的资料。')}</p>
    {prepLayers.map(layer => {
      const candidates = suggestions.filter(s => s.layer === layer);
      return <details className="practice-method" key={layer}>
        <summary>{t(headings[layer])} · {candidates.length}</summary>
        <p>{t(hints[layer])}</p>
        {!candidates.length && <p>{t('尚无匹配摘录。可勾选资料或手动选取原文。')}</p>}
        {candidates.map(pick => <article key={JSON.stringify(pick)}>
          {layer === 'role' && <strong>{t(preferredSkill.test(pick.quote) ? '加分项线索' : '职责与要求线索')}</strong>}
          {citation(pick)}
          <button type="button" className="secondary" disabled={saved.length >= 4 || alreadySaved(pick)}
            onClick={() => add(pick)}>{t(alreadySaved(pick) ? '已加入反问清单' : '据此准备反问')}</button>
        </article>)}
      </details>;
    })}
    {chosen && <details className="practice-method">
      <summary>{t('手动选取原文')}</summary>
      <div className="practice-group">
        <label>{t('选择出处')} <select className="themed-field" value={sourceKey(chosen)}
          onChange={e => {setManualSource(e.target.value); setManualQuote('');}}>
          {sources.map(s => <option key={sourceKey(s)} value={sourceKey(s)}>{s.name || t('本页目标岗位详情')} · {t('页')} {s.page}</option>)}
        </select></label>
        <pre className="vacancy-snippet">{chosen.text}</pre>
        <label>{t('情报层次')} <select className="themed-field" value={manualLayer}
          onChange={e => setManualLayer(e.target.value as PrepLayer)}>{prepLayers.map(l => <option key={l} value={l}>{t(headings[l])}</option>)}</select></label>
        <label>{t('粘贴连续原文')} <textarea className="themed-field" maxLength={360} rows={2}
          value={manualQuote} onChange={e => setManualQuote(e.target.value)}/></label>
        {quote && !chosen.text.includes(quote) && <small>{t('这段引文与所选页不符。')}</small>}
        <button type="button" className="secondary" disabled={!quote || !chosen.text.includes(quote) || saved.length >= 4 || !!manual && alreadySaved(manual)}
          onClick={() => {if (manual) {add(manual);setManualQuote('');}}}>{t('用选段准备反问')}</button>
      </div>
    </details>}
    <h4>{t('向面试官提问')} · {saved.length}/4</h4>
    <p>{t('预备三至四条，现场选两至三条。已获解答的题目可改为追问具体例子。')}</p>
    {saved.map((pick: PrepQuestion,i) => <fieldset className="practice-group" key={i}>
      <legend>{t('反问')} {i+1}</legend>
      {citation(pick)}
      <textarea className="themed-field" rows={2} maxLength={1200} aria-label={t('反问')+' '+(i+1)}
        value={pick.question} onChange={e => updateQuestion(i,e.target.value)}/>
      <button type="button" className="text-button danger" onClick={() => change({interviewPrep:saved.filter((_, n) => n !== i)})}>{t('移除反问')}</button>
    </fieldset>)}
  </section>;
}
