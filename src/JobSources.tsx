import { useEffect, useRef, useState } from 'react';
import { useUi } from './ui-locale';
import { VacancyIntake } from './VacancyIntake';
import { Modal } from './Modal';
import { MaterialPreview } from './Materials';
import { vacancyInput, type VacancyDraft } from '../shared/vacancy';
import type { JobSourceInfo, Material, MaterialReply } from '../shared/materials';
import type { WorkspaceDraft, WorkspaceId } from '../shared/contracts';
import { pages } from './content';
import { FileText, Globe2, Image as ImageIcon, Paperclip } from 'lucide-react';

function SourceCardPreview({item, number}: {item: Material; number?: number}) {
  const [open, setOpen] = useState(false);
  const Icon = item.sourceUrl ? Globe2 : item.sourceKind === 'pasted' ? FileText
    : item.pages[0]?.source === 'image' ? ImageIcon : Paperclip;
  return <details onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>
      <Icon className="source-kind-icon" size={20} aria-hidden="true"/>
      <strong>{number && number + '. '}{item.sourceTitle || item.name}</strong>
      {item.jobSource?.tag && <span className="source-tag">{item.jobSource.tag}</span>}
    </summary>
    {open && <MaterialPreview item={item} expanded />}
  </details>;
}

const destinations = ['match', 'resume', 'letter', 'interview', 'thanks'] as const;
function unwrap(result: MaterialReply) {
  if (!result.ok) throw Error(result.diagnostic.message);
  return result.items;
}
export function JobSources({
  page,
  draft,
  helperId,
  change,
}: {
  page: WorkspaceId;
  draft: WorkspaceDraft;
  helperId?: string;
  change: (p: Partial<WorkspaceDraft>) => void;
}) {
  const t = useUi();
  const api = window.career!.materials;
  const [group, setGroup] = useState<JobSourceInfo['group']>('posting');
  const [items, setItems] = useState<Material[]>([]);
  const [targets, setTargets] = useState<WorkspaceId[]>([]);
  const [checked, setChecked] = useState<string[]>([]);
  const [screenItem,setScreenItem]=useState<Material | null>(null);
  const [screenNumbers,setScreenNumbers]=useState<number[]>([]);
  const [dialog, setDialog] = useState<'copy' | Material | null>(null);
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState('');
  const alive = useRef(true),
    lock = useRef(false);
  const reference = group === 'reference';
  const visible = items.filter(
    (i) => i.purpose === 'job' && (i.jobSource?.group ?? 'reference') === group,
  );
  const destinationsHere = destinations.filter((p) => p !== page);
  // A copied form is immediately editable. An existing local draft (even an
  // explicitly cleared one) takes precedence over the stored posting.
  const posting = !reference && !draft.vacancy ? visible[0] : undefined;
  const form = posting?.jobSource?.form;
  const intakeDraft = posting && form && posting.pages[0] ? {
    ...draft, vacancy:{
      url:posting.sourceUrl ?? '', title:form.title, company:form.company,
      employment:form.employment, tag:posting.jobSource?.tag,
      body:posting.pages[0].text.slice(form.bodyStart),
    },
  } : draft;
  useEffect(() => {
    alive.current = true;
    let active = true;
    const fetch = () => {
      void api
        .list(page)
        .then((i) => {
          if (active) setItems(i);
        })
        .catch(() => {
          if (active) setNotice(t('资料读取失败'));
        });
    };
    fetch();
    window.addEventListener('career-materials-changed', fetch);
    return () => {
      active = false;
      alive.current = false;
      window.removeEventListener('career-materials-changed', fetch);
    };
  }, [page, api]);
  async function act(work: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setNotice('');
    try {
      await work();
    } catch (e) {
      if (alive.current)
        setNotice(
          (e as Error).message.replace(/^Error invoking remote method '[^']+': Error: /, ''),
        );
    } finally {
      lock.current = false;
      if (alive.current) setBusy(false);
    }
  }
  function refresh() {
    if (alive.current) window.dispatchEvent(new Event('career-materials-changed'));
  }
  async function save(v: VacancyDraft, reviewId?:string) {
    const text = reference ? v.body : vacancyInput(v);
    unwrap(
      await api.importText(page, 'job', {
        title: v.title.trim() || t(reference ? '职缺参考资料' : '职缺内容'),
        text,
        sourceUrl: v.url || undefined,
        jobSource: {
          group,
          tag: v.tag ?? '',
          form: {
            title: v.title,
            company: v.company,
            employment: v.employment ?? '',
            bodyStart: reference ? 0 : text.length - v.body.trim().length,
          },
        },
      }, reviewId),
    );
    refresh();
  }
  async function files(clipboard: boolean) {
    const picked = await (clipboard ? api.pasteImage(page) : api.pickFiles(page));
    if (!picked.ok) throw Error(picked.diagnostic.message);
    if (!picked.draft) return false;
    const tag = (reference ? draft.referenceDraft : draft.vacancy)?.tag ?? '';
    const result = await api.importPickedFiles(
      page,
      picked.draft.id,
      picked.draft.files.map((f) => ({ id: f.id, purpose: 'job', jobSource: { group, tag } })),
    );
    unwrap(result);
    refresh();
    return true;
  }
  function selectItem(item: Material, selected: boolean) {
    if (lock.current) return;
    setItems((rows) => rows.map((row) => (row.id === item.id ? { ...row, selected } : row)));
    void act(async () => {
      try {
        const saved = unwrap(await api.select(page, item.id, item.revision, selected));
        if (alive.current) setItems(saved);
      } finally {
        refresh();
      }
    });
  }
  const sources = visible.filter((i) => checked.includes(i.id));
  return (
    <section className="job-sources">
      {(page==='interview' || page==='match') && draft.prompt.trim() && <details>
        <summary>{t('旧版岗位资料（随本页发送）')}</summary>
        <pre className="vacancy-snippet">{draft.prompt}</pre>
        <p>{t('可在本页腾出资料空间，重启后会将原文存入职缺资料。')}</p>
      </details>}
      <div className="segmented" role="group" aria-label={t('职缺资料类别')}>
        {(['posting', 'reference'] as const).map((g) => (
          <button
            key={g}
            aria-pressed={g === group}
            onClick={() => {
              setGroup(g);
              setChecked([]);
              setNotice('');
            }}
          >
            {t(g === 'posting' ? '职缺内容' : '职缺参考资料')} ·{' '}
            {
              items.filter((i) => i.purpose === 'job' && (i.jobSource?.group ?? 'reference') === g)
                .length
            }
          </button>
        ))}
      </div>
      <VacancyIntake
        key={group}
        page={page}
        reference={reference}
        draft={intakeDraft}
        helperId={helperId}
        onChange={change}
        onSave={save}
        onFiles={files}
        onScreenshot={reference ? async () => {
          const source = draft.referenceDraft;
          if (!source) return;
          unwrap(await api.saveReferenceScreenshot(page, source.url.trim(), source.tag ?? ''));
          refresh();
        } : undefined}
      />
      {visible.length > 0 && (
        <fieldset className="source-list" disabled={busy}>
          <legend>{t(reference ? '已存参考资料' : '已存职缺内容')}</legend>
          {visible.map((i, n) => (
            <article key={i.id} className="source-item">
              <SourceCardPreview item={i} number={reference ? n + 1 : undefined}/>
              <div className="source-actions">
                <label>
                  {t('资料标签')}{' '}
                  <input
                    key={i.jobSource?.tag ?? ''}
                    className="themed-field"
                    maxLength={120}
                    defaultValue={i.jobSource?.tag ?? ''}
                    onBlur={(e) => {
                      const tag = e.target.value.trim();
                      if (tag !== (i.jobSource?.tag ?? ''))
                        void act(async () => {
                          await api.labelSource(page, i.id, i.revision, {
                            ...i.jobSource,
                            group,
                            tag,
                          });
                          refresh();
                        });
                    }}
                  />
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={i.selected}
                    disabled={i.status === 'failed'}
                    onChange={(e) => selectItem(i, e.target.checked)}
                  />{' '}
                  {t('本次生成引用')}
                </label>
                {i.sourceKind==='web' && i.pages.some(p=>p.image) && <button className="secondary" onClick={()=>{
                  setNotice(''); setScreenNumbers([]); setScreenItem(i);
                }}>{t('管理已存截图')}</button>}
                <button className="text-button danger" onClick={() => setDialog(i)}>
                  {t(reference?'移除':'删除当前职缺')}
                </button>
              </div>
            </article>
          ))}
          <button
            className="secondary"
            onClick={() => {
              setChecked(visible.map((i) => i.id));
              setTargets([]);
              setDialog('copy');
            }}
          >
            {t('复制到其他工作台')}
          </button>
        </fieldset>
      )}
      {screenItem && <Modal title="管理已存截图" onClose={()=>{if(!busy)setScreenItem(null);}}>
        <p>{screenItem.sourceTitle || screenItem.name} · {t('勾选要删除的截图。完整正文和其他工作台副本会保留。')}</p>
        <fieldset className="saved-screen-options" disabled={busy}>
          {screenItem.pages.filter(p=>p.image).map(p=><label key={p.number}>
            <img src={p.image} alt={t('网页截图')+' '+p.number} loading="lazy"/>
            <span><input type="checkbox" checked={screenNumbers.includes(p.number)}
              onChange={e=>setScreenNumbers(e.target.checked?[...screenNumbers,p.number]:screenNumbers.filter(n=>n!==p.number))}/>
              {t('网页截图')} {p.number}</span>
          </label>)}
        </fieldset>
        {notice && <p role="alert">{notice}</p>}
        <div className="modal-footer"><button className="secondary" disabled={busy} onClick={()=>setScreenItem(null)}>{t('取消')}</button>
        <button className="danger" disabled={busy || !screenNumbers.length} onClick={()=>void act(async()=>{
          const updated=unwrap(await api.removeScreens(page,screenItem.id,screenItem.revision,screenNumbers));
          setItems(updated); setScreenItem(null); refresh();
        })}>{t('确认删除所选截图')} · {screenNumbers.length}</button></div>
      </Modal>}
      {dialog && (
        <Modal
          title={dialog === 'copy' ? '复制到其他工作台' : '移除资料'}
          onClose={() => {
            if (!busy) setDialog(null);
          }}
        >
          {dialog === 'copy' ? (
            <>
              <fieldset disabled={busy} className="source-list">
                <legend>{t('选择资料')}</legend>
                <label>
                  <input
                    type="checkbox"
                    checked={sources.length === visible.length}
                    onChange={(e) => setChecked(e.target.checked ? visible.map((i) => i.id) : [])}
                  />{' '}
                  {t('全选资料')}
                </label>
                {visible.map((i) => (
                  <label key={i.id}>
                    <input
                      type="checkbox"
                      checked={checked.includes(i.id)}
                      onChange={(e) =>
                        setChecked(
                          e.target.checked ? [...checked, i.id] : checked.filter((v) => v !== i.id),
                        )
                      }
                    />{' '}
                    {i.name}
                  </label>
                ))}
              </fieldset>
              <fieldset disabled={busy} className="source-list">
                <legend>{t('目标工作台')}</legend>
                <label>
                  <input
                    type="checkbox"
                    checked={targets.length === destinationsHere.length}
                    onChange={(e) => setTargets(e.target.checked ? destinationsHere : [])}
                  />{' '}
                  {t('全选工作台')}
                </label>
                {destinationsHere.map((p) => (
                  <label key={p}>
                    <input
                      type="checkbox"
                      checked={targets.includes(p)}
                      onChange={(e) =>
                        setTargets(
                          e.target.checked ? [...targets, p] : targets.filter((v) => v !== p),
                        )
                      }
                    />{' '}
                    {t(pages[p].name)}
                  </label>
                ))}
              </fieldset>
              <button
                className="primary"
                disabled={busy || !targets.length || !sources.length}
                onClick={() =>
                  void act(async () => {
                    await api.copySources(
                      page,
                      targets,
                      sources.map((i) => ({ id: i.id, revision: i.revision })),
                    );
                    setDialog(null);
                    setNotice(t(reference ? '参考资料已复制，请在目标页勾选引用。' : '当前职缺已复制到所选工作台。'));
                  })
                }
              >
                {t('确认复制')}
              </button>
            </>
          ) : (
            <>
              <p>{dialog.name}</p>
              {dialog.jobSource?.group==='posting' && <p>{t('删除本页已存职缺。填写中的草稿、参考资料和其他工作台副本会保留。')}</p>}
              <button
                className="danger"
                disabled={busy}
                onClick={() =>
                  void act(async () => {
                    unwrap(await api.remove(page, dialog.id, dialog.revision));
                    setDialog(null);
                    refresh();
                  })
                }
              >
                {t('确认移除')}
              </button>
            </>
          )}
          {notice && <p role="status">{notice}</p>}
        </Modal>
      )}
      {!dialog && !screenItem && notice && <p role="status">{notice}</p>}
    </section>
  );
}
