import { interviewQuestionLimit, interviewQuestionList, type InterviewQuestionGroup } from '../shared/interview';
import { useUi } from './ui-locale';

export function InterviewQuestions({groups, change}: {
  groups: InterviewQuestionGroup[];
  change: (next: InterviewQuestionGroup[]) => void;
}) {
  const t = useUi();
  const full = interviewQuestionList(groups).length >= interviewQuestionLimit;
  function update(index: number, patch: Partial<InterviewQuestionGroup>) {
    change(groups.map((group, i) => i === index ? {...group, ...patch} : group));
  }
  return <section className="practice-questions" aria-label={t('自定义面试问题')}>
    <h3>{t('自定义面试问题')}</h3>
    <details className="practice-method"><summary>{t('如何组织面试回答')}</summary>
      <p><strong>STAR</strong>　{t('回答行为题时，交代情境与任务，重点讲自己采取的行动，最后给出有依据的结果。')}</p>
      <p><strong>3F</strong>　{t('回答动机题时，从一件事实谈起，说明当时的感受，再联系未来希望承担的工作。')}</p>
    </details>
    {!groups.length && <p>{t('留空可生成 20 道模拟题。添加问题后，将逐题生成回答。')}</p>}
    {groups.map((group, i) => <fieldset className="practice-group" key={i}>
      <legend>{t('主问题')} {i + 1}</legend>
      <textarea className="themed-field" aria-label={t('主问题')+' '+(i+1)} rows={2} maxLength={1600}
        value={group.question} onChange={e => update(i, {question:e.target.value})}/>
      {group.followUps.map((text, j) => <div className="practice-followup" key={j}>
        <label>{t('追问')} {i + 1}.{j + 1}
          <textarea className="themed-field" aria-label={t('追问')+' '+(i+1)+'.'+(j+1)} rows={2} maxLength={1600} value={text}
            onChange={e => update(i, {followUps:group.followUps.map((v,k) => k === j ? e.target.value : v)})}/>
        </label>
        <button type="button" className="text-button danger" aria-label={t('移除追问')+' '+(i+1)+'.'+(j+1)}
          onClick={() => update(i, {followUps:group.followUps.filter((_,k) => k !== j)})}>{t('移除追问')}</button>
      </div>)}
      <div className="design-actions">
        <button type="button" className="secondary" disabled={full || group.followUps.length >= 3}
          onClick={() => update(i, {followUps:[...group.followUps,'']})}>{t('添加追问')}</button>
        <button type="button" className="text-button danger" aria-label={t('移除主问题')+' '+(i+1)}
          onClick={() => change(groups.filter((_, k) => k !== i))}>{t('移除主问题')}</button>
      </div>
    </fieldset>)}
    <button type="button" className="secondary" disabled={full}
      onClick={() => change([...groups, {question:'',followUps:[]}])}>{t('添加主问题')}</button>
  </section>;
}
