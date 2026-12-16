import { Presentation } from 'lucide-react';
import { useState } from 'react';
import {
  displayText,
  layerKeys,
  type BoardEdit,
  type InterviewBoard,
  type PracticeQuestion,
} from '../shared/interview-board';
import { Modal } from './Modal';
import { useUi } from './ui-locale';
import type { InterviewState } from './useInterview';
import './interview-board.css';
import { MarkedText } from './MarkedText';

type Editor = { list: string; title: string; text: string };
const titles = {
  company: '基础情报 · 公司概况与业务',
  role: '职能情报 · 岗位职责与任职要求',
  strategy: '文化与战略 · 团队方向与个人贡献',
};

function TitleTrail() {
  return <svg className="title-trail" aria-hidden="true">
    {['trail-base','trail-tail','trail-tip'].map(c=><rect key={c} className={c} x="0" y="0" width="100%" height="100%" rx="5" pathLength="100"/>)}
  </svg>;
}

export function PracticeBoard({
  board,
  interview,
  language,
}: {
  board: InterviewBoard;
  interview: InterviewState;
  language: 'zh' | 'en';
}) {
  const t = useUi();
  const [editor, setEditor] = useState<Editor | null>(null);
  const [editing, setEditing] = useState(false);
  const pendingCount = board.topics.flatMap(topic => [topic, ...topic.followUps]).filter(q => !q.answer).length;
  const disabled = interview.selectionDisabled || editing;

  async function save(change: BoardEdit) {
    setEditing(true);
    try {
      if (await interview.edit(change)) setEditor(null);
    } finally {
      setEditing(false);
    }
  }
  function answer(q: PracticeQuestion) {
    return q.answer && <p className="interview-answer"><MarkedText text={displayText(q.answer, language)} /></p>;
  }
  const addButton = (list: string, label: string) => (
    <div>
      <button
        type="button"
        className={'practice-add' + (list === 'topics' ? ' practice-add-main' : '')}
        disabled={disabled}
        onClick={() => setEditor({list,title:t(label),text:''})}
      >
        {t(label)}
      </button>
    </div>
  );

  return (
    <div className="practice-board">
      <section className="board-intel" aria-label={t('三层公司情报网')}>
        <h3 className="board-title"><TitleTrail/><Presentation aria-hidden="true"/>{t('三层公司情报网')}</h3>
        {layerKeys.map((key) => (
          <section key={key} className="board-intel-layer">
            <h4><span className="board-ink">{t(titles[key])}</span></h4>
            <ul>
              {board.intel[key].map((item, i) => (
                <li key={i}>
                  <p><MarkedText text={displayText(item, language)} /></p>
                  {item.citation ? (
                    <details>
                      <summary>
                        {t('核对原文')} · {item.citation.label}
                      </summary>
                      <blockquote>{item.citation.quote}</blockquote>
                    </details>
                  ) : (
                    <small>{t('待核实 · 当前材料缺少可定位引文')}</small>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </section>
      <section className="board-practice" aria-label={t('模拟面试题单')}>
        <h3 className="board-title"><TitleTrail/>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="12" cy="8" r="3.6"/><path d="M5.5 9a6.5 6.5 0 0 1 13 0v3h-3m-10-4h2v4h-2zM3 22v-2a7 7 0 0 1 5-6l4 5 4-5a7 7 0 0 1 5 6v2M11 16h2l-1 3 1 3h-2l1-3"/></svg>
          {t('模拟面试题单')} <small>{board.topics.length}</small>
        </h3>
        <details className="practice-method">
          <summary>{t('如何组织面试回答')}</summary>
          <p>
            <b>STAR</b>　
            {t('回答行为题时，交代情境与任务，重点讲自己采取的行动，最后给出有依据的结果。')}
          </p>
          <p>
            <b>3F</b>　
            {t('回答动机题时，从一件事实谈起，说明当时的感受，再联系未来希望承担的工作。')}
          </p>
        </details>
        {board.topics.map((q, i) => (
          <details key={q.id} className="board-topic">
            <summary>
              <strong className="interview-question board-ink board-ink-blue">
                Q{i + 1}. <MarkedText text={displayText(q.text, language)} />
              </strong>
              <span className="board-method">
                {q.kind === 'pressure' ? t('质疑施压') : q.kind === 'open' ? '' : q.kind}
              </span>
            </summary>
            <div className="board-topic-content">
              {answer(q)}
              {q.followUps.map((follow, j) => (
                <article className="board-followup" key={follow.id}>
                  <h4 className="interview-question board-ink board-ink-blue">
                    Q{i + 1}.{j + 1}. <MarkedText text={displayText(follow.text, language)} />
                  </h4>
                  {answer(follow)}
                </article>
              ))}
              {addButton(q.id, '添加追问')}
            </div>
          </details>
        ))}
        <div className="practice-footer">
          {addButton('topics', '添加主问题')}
          <button className="primary" disabled={disabled || !pendingCount} onClick={() => void interview.prepare(true)}>
            {t('问答更新')} · {pendingCount}
          </button>
        </div>
      </section>
      <section className="board-closing" aria-label={t('向面试官提问')}>
        <h3 className="board-title"><TitleTrail/><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><circle cx="10" cy="9" r="3"/><path d="M3 22v-3a6 6 0 0 1 6-6h2c4 0 6-5 7-10q.5-2 2-1c1 6-1 12-5 15v5"/></svg>{t('向面试官提问')}</h3>
        <p>{t('预备三至四条，现场选两至三条。已获解答的题目可改为追问具体例子。')}</p>
        {board.closing.map((q, i) => (
          <article key={q.id}>
            <h4><span className="board-ink">{i + 1}. <MarkedText text={displayText(q.text, language)} /></span></h4>
          </article>
        ))}
      </section>
      {editor && (
        <Modal
          title={editor.title}
          onClose={() => {
            if (!editing) setEditor(null);
          }}
        >
          <label className="board-edit-label">
            {language === 'zh' ? '中文' : 'English'}
            <textarea aria-label={language === 'zh' ? '中文' : 'English'}
              className="themed-field" rows={2} maxLength={1600} value={editor.text}
              onChange={event=>setEditor({...editor,text:event.target.value})}/>
          </label>
          {interview.error && <p role="alert">{t(interview.error.message)}</p>}
          <div className="modal-footer">
            <button className="secondary" disabled={editing} onClick={() => setEditor(null)}>
              {t('取消')}
            </button>
            <button
              className="primary"
              disabled={editing || !editor.text.trim()}
              onClick={()=>void save({type:'insert',list:editor.list,text:{zh:'',en:'',[language]:editor.text}})}
            >
              {t('保存')}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
