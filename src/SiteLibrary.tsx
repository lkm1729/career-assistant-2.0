import { useState } from 'react';
import { siteImages, type SiteSnapshot } from '../shared/candidate-profile';
import { useUi } from './ui-locale';

export function SitePreview({site,images=true}:{site:SiteSnapshot;images?:boolean}) {
  const t=useUi();
  return <>
    {site.text && <pre className="vacancy-snippet">{site.text}</pre>}
    {images && siteImages(site).map((src,i)=><figure className="site-frame" key={i}>
      <figcaption>{t('网页截图')} {i+1}</figcaption>
      <img loading="lazy" className="site-shot" src={src} alt={t('网页截图')+' '+(i+1)}/>
    </figure>)}
  </>;
}

export function SiteLibrary({sites, disabled, remove}: {
  sites: SiteSnapshot[];
  disabled: boolean;
  remove: (sites: SiteSnapshot[]) => Promise<boolean>;
}) {
  const t = useUi();
  const [selected, setSelected] = useState<string[]>([]);
  const [confirm, setConfirm] = useState(false);
  const chosen = sites.filter(s => selected.includes(s.url));
  if (!sites.length) return null;
  return <fieldset className="source-list site-library" disabled={disabled}>
    <legend>{t('已存网页')} · {sites.length}</legend>
    <div className="design-actions">
      <label><input type="checkbox" checked={chosen.length===sites.length} disabled={confirm}
        onChange={e=>setSelected(e.target.checked ? sites.map(s=>s.url) : [])}/> {t('全选')}</label>
      <button className="text-button danger" disabled={!chosen.length || confirm} onClick={()=>setConfirm(true)}>
        {t('删除所选网页')} ({chosen.length})</button>
    </div>
    {confirm && <div className="confirm-inline">
      <p>{t('将删除所选网页的正文、截图和模型解读。个人网站地址会保留。')}</p>
      <button className="secondary" onClick={()=>setConfirm(false)}>{t('取消')}</button>{' '}
      <button className="danger" onClick={async()=>{if(await remove(chosen)){setConfirm(false);setSelected([]);}}}>
        {t('确认删除')} ({chosen.length})</button>
    </div>}
    {sites.map(s=><article className="source-item" key={s.url}>
      <label><input type="checkbox" aria-label={t('选择网页')+' '+s.url} checked={selected.includes(s.url)} disabled={confirm}
        onChange={e=>setSelected(e.target.checked?[...selected,s.url]:selected.filter(u=>u!==s.url))}/>
        {' '}{t(s.notes?'模型已解读':'已保存正文')}</label>
      <details>
        <summary>{s.title || s.url}</summary>
        <small>{s.url}</small>
        <p>{t(s.coverage==='partial'?'仅覆盖部分页面':s.coverage==='complete'?'已读到当前页面底部':'旧版快照')} · {siteImages(s).length} {t('张图')}</p>
        <SitePreview site={s}/>
        {s.notes && <pre className="vacancy-snippet">{s.notes}</pre>}
      </details>
    </article>)}
  </fieldset>;
}
