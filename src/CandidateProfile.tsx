import { SourceDrawer } from './SourceDrawer';
import {UiLabel} from './ui-locale';
import {useUi} from './ui-locale';
import { useEffect, useRef, useState } from 'react';
import {
  Plus,
  Trash2,
  Check,
  UserRound,
  GraduationCap,
  BriefcaseBusiness,
  FolderOpen,
  ChevronRight,
  SlidersHorizontal,
} from 'lucide-react';
import { Modal } from './Modal';
import { ProfileAutofill } from './ProfileAutofill';
import {
  profileChoices,
  initialProfile,
  profileSections,
  type CandidateProfile,
  type ProfileKey,
} from '../shared/candidate-profile';
import {
  basicFields,
  workingFields,weekdays,
  blankDetails,
  recordLists,
  educationLists,
  type Entry,
  type Field,
} from '../shared/profile-layout';

const groups = [
  { name: '基本资料', icon: UserRound, lists: ['联系方式', '个人网站'] },
  { name: '教育经历', icon: GraduationCap, lists: ['教育经历'] },
  { name: '工作经历', icon: BriefcaseBusiness, lists: ['工作经历'] },
  { name: '技能与语言', icon: SlidersHorizontal, lists: ['个人能力', '语言能力'] },
  { name: '项目与其他', icon: FolderOpen, lists: ['个人项目', '个人爱好','个人期望薪资', '求职方向', '其他内容'] },
];
async function thumbnail(file: File) {
  if (
    !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
    file.size > 12 * 1024 * 1024
  )
    throw new Error('请选择 12 MiB 以内的 PNG、JPEG 或 WebP 图片。');
  const image = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 640 / Math.max(image.width, image.height)),
      canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL('image/jpeg', 0.68);
    if (url.length > 380000) throw new Error('图片过大，请选择较小的图片。');
    return url;
  } finally {
    image.close();
  }
}
function ProfileField({
  field,
  value,
  change,
}: {
  field: Field;
  value: string;
  change: (value: string) => void;
}) {
  const t=useUi();
  const [error, setError] = useState(''),
    callback = useRef(change);
  callback.current = change;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  if(field.type==='days') return <fieldset className="profile-field wide"><legend>{t(field.name)}</legend><div className="choice-row">{weekdays.map(d=><label key={d}><input type="checkbox" checked={value.split('、').includes(d)} onChange={e=>change(weekdays.filter(day=>day===d?e.target.checked:value.split('、').includes(day)).join('、'))}/>{t(d)}</label>)}</div></fieldset>;
  if (field.type === 'image')
    return (
      <div className="profile-field wide">
        <label>
          {t(field.name)}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              try {
                const url = await thumbnail(file);
                if (mounted.current) {
                  callback.current(url);
                  setError('');
                }
              } catch (err) {
                if (mounted.current) setError(err instanceof Error ? err.message : '无法读取图片');
              }
            }}
          />
        </label>
        {value && (
          <div>
            <img className="profile-thumbnail" src={value} alt={t("项目图片预览")} />
            <button onClick={() => change('')}>{t("移除图片")}</button>
          </div>
        )}
        {error && <span role="alert">{error}</span>}
      </div>
    );
  return (
    <label className={'profile-field ' + (field.type === 'long' ? 'wide' : '')}>
      {t(field.name)}
      {field.type === 'long' ? (
        <textarea
          rows={3}
          value={value}
          maxLength={18000}
          onChange={(e) => change(e.target.value)}
        />
      ) : field.options ? (
        <select value={value} onChange={(e) => change(e.target.value)}>
          <option value=""><UiLabel>{"请选择"}</UiLabel></option>
          {field.options.map((o) => (
            <option value={o} key={o}>{t(o)}</option>
          ))}
        </select>
      ) : (
        <input
          type={field.type === 'hours' ? 'number' : 'text'} min={field.type==='hours'?0:undefined} step={field.type==='hours'?'any':undefined}
          value={value}
          maxLength={18000}
          onChange={(e) => change(e.target.value)}
          placeholder={field.type==='date'?'YYYY / YYYY-MM / YYYY-MM-DD':field.name==='接受工作时间'?'09:00 - 18:00（可至 24:00）':field.type === 'path' ? '保存本机路径' : undefined}
        />
      )}
    </label>
  );
}
function EntryList({
  name,
  fields,
  entries,
  update,
}: {
  name: string;
  fields: Field[];
  entries: Entry[];
  update: (items: Entry[]) => void;
}) {
  const t=useUi();
  const [remove, setRemove] = useState<string | null>(null);
  function patch(id: string, data: Partial<Entry>) {
    update(entries.map((row) => (row.id === id ? { ...row, ...data } : row)));
  }
  function move(i:number, by:number){const rows=[...entries];[rows[i],rows[i+by]]=[rows[i+by],rows[i]];update(rows);}
  return (
    <section className="profile-list">
      <header>
        <h3>{t(name)}</h3>
        <button
          className="secondary"
          disabled={entries.length >= 150}
          onClick={() => update([...entries, { id: crypto.randomUUID(), values: {} }])}
        >
          <Plus size={15} />
          {t('添加')}{t('添加')==='Add'?' ':''}{t(name)}
        </button>
      </header>
      {entries.map((row, i) => (
        <div className="profile-record" key={row.id}>
          <header>
            <strong>{i+1}. {name==='修读课程'?([row.values['课程编号'],row.values['课程名称']].filter(Boolean).join('：')||t(name))+(row.values['学期']?'（'+row.values['学期']+'）':''):row.values[fields[0].name] || t(name)}</strong>
            <div className="record-actions"><button disabled={!i} aria-label={'上移'+name+' '+(i+1)} onClick={()=>move(i,-1)}>↑</button><button disabled={i===entries.length-1} aria-label={'下移'+name+' '+(i+1)} onClick={()=>move(i,1)}>↓</button>
            <button
              className="icon-button"
              aria-label={'移除' + name + ' ' + (i + 1)}
              onClick={() => setRemove(row.id)}
            >
              <Trash2 size={15} />
            </button></div>
          </header>
          <div className="profile-grid">
            {fields.map((f) => (
              <ProfileField
                key={f.name}
                field={f}
                value={row.values[f.name] ?? ''}
                change={(v) => patch(row.id, { values: { ...row.values, [f.name]: v } })}
              />
            ))}
          </div>
          {name === '教育经历' && (
            <details className="school-details">
              <summary>{t("课程、课内外经历、奖项与证书")}</summary>
              {Object.entries(educationLists).map(([section, schema]) => (
                <details className="nested-records" key={section}><summary>{t(section)}（{row.children?.[section]?.length??0}）</summary><EntryList
                  name={section}
                  fields={schema}
                  entries={row.children?.[section] ?? []}
                  update={(items) =>
                    patch(row.id, { children: { ...row.children, [section]: items } })
                  }
                /></details>
              ))}
            </details>
          )}
        </div>
      ))}
      {remove && (
        <Modal title={'移除这条' + name + '？'} onClose={() => setRemove(null)}>
          <p>
            {entries.find((e) => e.id === remove)?.values[fields[0].name] || name}
            {name === '教育经历'
              ? t("及其关联的课程、奖项和证书将一起移除。")
              : t("将从个人履历中移除。")}
          </p>
          <button onClick={() => setRemove(null)}>{t("保留")}</button>{' '}
          <button
            className="primary"
            onClick={() => {
              update(entries.filter((e) => e.id !== remove));
              setRemove(null);
            }}
          >
            {t("确认移除")}
          </button>
        </Modal>
      )}
    </section>
  );
}
export function ProfilePage({
  profile,
  update,
  failed,
  retry,
  flush,
  helperModelId,onSettings,
}: {
  profile: CandidateProfile | null;
  update: (p: CandidateProfile) => void;
  failed: boolean;
  retry: () => void;
  flush: () => Promise<boolean>;
  helperModelId?:string; onSettings:()=>void;
}) {
  const t=useUi();
  const [tab, setTab] = useState(0);
  const [confirm,setConfirm]=useState(false),[notice,setNotice]=useState('');
  const [exporting,setExporting]=useState(false);
  const legacyKeys = useRef<ProfileKey[]>([]);
  if (!profile)
    return (
      <section className="card">
        <h1><UiLabel>{"个人履历"}</UiLabel></h1>
        {failed ? <button onClick={retry}>{t("重新读取本机履历")}</button> : <p><UiLabel>{"正在读取…"}</UiLabel></p>}
      </section>
    );
  const details = profile.details ?? blankDetails();
  async function exportProfile(format: 'csv' | 'xlsx') {
    if (exporting) return;
    setExporting(true);
    try {
      if (!(await flush())) {
        setNotice(t('保存失败，请重试'));
        return;
      }
      const result = await window.career!.profile.export(format);
      setNotice(
        result.saved
          ? t(format === 'csv' ? '已导出个人履历 CSV。' : '已导出个人履历 XLSX。')
          : t('已取消导出'),
      );
    } catch {
      setNotice(t('个人履历导出失败，请检查目标位置后重试。'));
    } finally {
      setExporting(false);
    }
  }
  // Keep old text fields mounted while the user clears or replaces their contents.
  const legacy = (Object.keys(profileSections) as ProfileKey[]).filter(
    (k) => profile[k] || legacyKeys.current.includes(k),
  );
  legacyKeys.current = legacy;
  return (
    <section className="profile-page">
      <header className="profile-hero">
        <div>
          <h1>{t("个人履历")}</h1>
          <p><UiLabel>{"履历保存在本机。记录真实经历，申请时再挑选相关内容。"}</UiLabel></p>
        </div>
        <UserRound size={42} />
      </header>
      <ProfileAutofill profile={profile} helperId={helperModelId} onSettings={onSettings} update={update} flush={flush}/>
      <label className="profile-permission">
        <input
          type="checkbox"
          checked={details.allowUse}
          onChange={(e) =>
            update({ ...profile, details: { ...details, allowUse: e.target.checked } })
          }
        />
        <span>
          <strong>{t("允许在求职工作台引用个人履历")}</strong>
          <small><UiLabel>{"启用后可按栏目选择资料。远程 AI 会收到你在发送预览中确认的文字。"}</UiLabel></small>
        </span>
      </label>
      <SourceDrawer profile={profile} helperId={helperModelId} flush={flush} update={update}/>
      <div className="profile-tabs" role="group" aria-label={t("履历分类")}>
        {groups.map(({ name, icon: Icon }, i) => (
          <button key={name} aria-pressed={i === tab} onClick={() => setTab(i)}>
            <Icon size={16} />
            {t(name)}
          </button>
        ))}
      </div>
      <div className="card profile-content">
        <h2>{t(groups[tab].name)}</h2>
        {(tab === 0 || tab===4) && (
          <div className="profile-grid">
            {(tab===0?basicFields:workingFields).map((f) => (
              <ProfileField
                key={f.name}
                field={f}
                value={details.basic[f.name] ?? ''}
                change={(v) =>
                  update({
                    ...profile,
                    details: { ...details, basic: { ...details.basic, [f.name]: v } },
                  })
                }
              />
            ))}
          </div>
        )}
        {groups[tab].lists.map((name) => (
          <EntryList
            key={name}
            name={name}
            fields={recordLists[name]}
            entries={details.lists[name] ?? []}
            update={(rows) =>
              update({
                ...profile,
                details: { ...details, lists: { ...details.lists, [name]: rows } },
              })
            }
          />
        ))}
      </div>
      {legacy.length > 0 && (
        <details className="card profile-content">
          <summary>{t("旧版已保存的履历文字")}</summary>
          {legacy.map((k) => (
            <ProfileField
              key={k}
              field={{ name: profileSections[k], type: 'long' }}
              value={profile[k]}
              change={(v) => update({ ...profile, [k]: v })}
            />
          ))}
        </details>
      )}
      <div className="profile-export-actions">
        <button className="secondary" disabled={exporting} onClick={() => void exportProfile('csv')}>
          {t('导出完整履历 CSV')}
        </button>
        <button className="secondary" disabled={exporting} onClick={() => void exportProfile('xlsx')}>
          {t('导出完整履历 Excel')}
        </button>
      </div>
      <small className="profile-export-note">{t('CSV 不支持嵌入项目图片和网页截图，请导出 XLSX 保留图片。')}</small>
      <div className="record-actions"><button className="primary" onClick={async()=>{update(profile);setNotice(await flush()?'个人履历已保存':'保存失败，请重试');}}>{t("保存个人履历")}</button><button className="danger" onClick={()=>setConfirm(true)}>{t("清空个人履历")}</button><span role="status">{t(notice)}</span></div>
      {confirm&&<Modal title="清空个人履历？" onClose={()=>setConfirm(false)}><p><UiLabel>{"将清空所有履历栏目、旧版文字和项目图片。已经引用到其他页的副本会保留。"}</UiLabel></p><button onClick={()=>setConfirm(false)}>{t("取消")}</button><button className="danger" onClick={async()=>{legacyKeys.current=[];update({...initialProfile});setConfirm(false);setNotice(await flush()?'个人履历已清空':'保存失败，请重试');}}>{t("确认清空个人履历")}</button></Modal>}
    </section>
  );
}
export function ProfileImport({
  profile,
  onUse,
  limit,
}: {
  profile: CandidateProfile | null;
  onUse: (text: string) => void;
  limit: number;
}) {
  const t=useUi();
  const [open, setOpen] = useState(false),
    [selected, setSelected] = useState<string[]>([]);
  const choices = profile ? profileChoices(profile) : [];
  const text = choices
    .filter((x) => selected.includes(x.name))
    .map((x) => x.name + '\n' + x.text)
    .join('\n\n');
  return (
    <div className="profile-reference">
      <button
        className="beauty-button decisive profile-import-button"
        disabled={!profile?.details?.allowUse || !choices.length}
        onClick={() => {
          setSelected([]);
          setOpen(true);
        }}
      >
        <UserRound size={15} />
        {t("引用个人履历")}
        <ChevronRight size={14} />
      </button>
      {!profile?.details?.allowUse && <small>{t("可在「个人履历」中开启引用。")}</small>}
      {open && (
        <Modal title="选择本次引用的履历栏目" onClose={() => setOpen(false)}>
          <div className="profile-select-all">
            <button type="button" className="secondary" onClick={() =>
              setSelected(selected.length === choices.length ? [] : choices.map(x => x.name))
            }>{t(selected.length === choices.length ? '取消全选' : '全选履历栏目')}</button>
            <small>{selected.length} / {choices.length}</small>
          </div>
          {choices.map((x) => (
            <label className="profile-choice" key={x.name}>
              <input
                type="checkbox"
                checked={selected.includes(x.name)}
                onChange={(e) =>
                  setSelected(
                    e.target.checked ? [...selected, x.name] : selected.filter((k) => k !== x.name),
                  )
                }
              />
              {x.name}
            </label>
          ))}
          <pre className="vacancy-snippet">{text}</pre>
          {text.length > limit && <p role="alert">{t("超出当前输入余量，请减少栏目或精简文字。")}</p>}
          <button
            className="primary"
            disabled={!text || text.length > limit}
            onClick={() => {
              onUse(text);
              setOpen(false);
            }}
          >
            <Check size={15} />
            {t("追加到本页")}
          </button>
        </Modal>
      )}
    </div>
  );
}
