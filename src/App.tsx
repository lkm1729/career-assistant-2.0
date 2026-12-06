import {UiLabel} from './ui-locale';
import {UiLocale, translator} from './ui-locale';
import {Modal} from './Modal';
import { useInterview } from './useInterview';
import { JobSources } from './JobSources';
import { ApplicationHandoff } from './ApplicationHandoff';
import { InterviewPanel, InterviewConfirmationDialog, InterviewHistory } from './InterviewPanel';
import { ClearResultControl } from './ClearResultControl';
import { appVersion } from '../shared/version';
import { ProfilePage } from './CandidateProfile';

import { useMatch } from './useMatch';
import { MatchPanel, MatchConfirmation } from './MatchPanel';
import { AiContext, useAiState } from './useAi';
import { GenerationConfirmation, GenerationStatus } from './ai-controls';
import { useEffect, useState } from 'react';
import {
  BriefcaseBusiness,
  ArrowUpRight,
  Settings2,
  History as HistoryIcon,
  ShieldCheck,
  CircleCheck,
  LoaderCircle,
  AlertCircle,
  ChevronRight,
  UserRound,
  PanelLeft,
} from 'lucide-react';
import { type WorkspaceId } from '../shared/contracts';
import { pages } from './content';
import { useWorkspace } from './useWorkspace';
import { ThemePicker, Settings, History } from './controls';
import { HeroArt, InputPanel, WritingPanel, EvaluationPanel } from './panels';

export function App() {
  const {
    snapshot,
    loadError,
    saving,
    saveError,
    load,
    updateDraft,
    updatePreferences,
    retrySave,
    flush,
    refreshResume,
    profile,
    updateProfile,
    loadProfile,
    profileError,
  } = useWorkspace();
  const ai = useAiState(snapshot, flush, refreshResume);

  const match = useMatch(
    flush,
    ai,
    snapshot?.preferences.activeTab === 'match' && !snapshot.preferences.profileOpen,
  );
  const interview = useInterview(flush, ai);
  const [resultChanging, setResultChanging] = useState(false);
  const [dialog, setDialog] = useState<'settings' | 'history' | null>(null);
  const [resetBox,setResetBox]=useState<{page:WorkspaceId;draft:import('../shared/contracts').WorkspaceDraft;revision:string}|null>(null),[resetError,setResetError]=useState(''),[resetKey,setResetKey]=useState(0);
  const [collapsed, setCollapsed] = useState(false);
  const [editRequests, setEditRequests] = useState({ resume: 0, letter: 0, thanks:0 });
  const theme = snapshot?.preferences.theme ?? 'system';
  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      document.documentElement.dataset.theme =
        theme === 'system' ? (query.matches ? 'dark' : 'light') : theme;
    };
    apply();
    query.addEventListener('change', apply);
    return () => query.removeEventListener('change', apply);
  }, [theme]);
  const language = snapshot?.preferences.interfaceLanguage ?? 'zh';
  const t = translator(language);
  useEffect(()=>{document.documentElement.lang=language==='en'?'en':'zh-CN';},[language]);
  if (!snapshot)
    return (
      <main className="startup">
        <div className="brand-mark">
          <BriefcaseBusiness size={28} />
        </div>
        <h1>Career Assistant</h1>
        {loadError ? (
          <>
            <p role="alert">无法读取本地草稿。为保护已有资料，应用不会自动重置数据库。</p>
            <p>
              {window.career
                ? '请检查本地目录权限，或保留数据后重试。'
                : '请通过 npm run dev 启动 Electron 桌面版；浏览器预览不提供本地存储服务。'}
            </p>
            <button className="primary" onClick={() => void load()}>
              重试读取
            </button>
          </>
        ) : (
          <p>
            <LoaderCircle className="spin" size={16} /> 正在打开你的本地工作区…
          </p>
        )}
      </main>
    );
  const id = snapshot.preferences.activeTab === 'score' ? 'match' : snapshot.preferences.activeTab;
  const profileOpen = snapshot.preferences.profileOpen === true;
  const page = pages[id];
  const draft = snapshot.workspaces[id];
  function navigate(next: WorkspaceId | 'profile') {
    if (resultChanging) return;
    updatePreferences(
      next === 'profile' ? { profileOpen: true } : { activeTab: next, profileOpen: undefined },
    );
  }
  return (
    <UiLocale.Provider value={language}><AiContext.Provider value={ai}>
      <div className={`app-shell ${collapsed ? 'sidebar-collapsed' : ''}`}>
        {ai.generationToast && (
          <div key={ai.generationToast.id} className="generation-toast" role="status">
            <CircleCheck size={19} />
            {ai.generationToast.label}已生成
          </div>
        )}
        <a href="#main-content" className="skip-link">
          <UiLabel>{"跳转到工作区"}</UiLabel>
        </a>
        <aside className="sidebar">
          <div className="brand">
            <div className="brand-mark">
              <BriefcaseBusiness size={23} strokeWidth={1.8} />
            </div>
            <div className="brand-text">
              <strong>
                Career<span>Assistant 2.0</span>
              </strong>
              <span><UiLabel>{"求职工作台"}</UiLabel></span>
            </div>
          </div>

          <nav aria-label={t("求职工具")}>
            <button
              className={'nav-item ' + (profileOpen ? 'active' : '')}
              aria-current={profileOpen ? 'page' : undefined}
              aria-label={t("个人履历")}
              title={t("个人履历")}
              onClick={() => navigate('profile')}
            >
              <UserRound size={20} />
              <span>
                <strong>{t("个人履历")}</strong>
                {language === 'zh' && <small>Personal profile</small>}
              </span>
            </button>
            {(['match', 'resume', 'letter', 'interview', 'thanks'] as const).map((tab) => {
              const item = pages[tab];
              const Icon = item.icon;
              return (
                <button
                  key={tab}
                  className={`nav-item ${!profileOpen && id === tab ? 'active' : ''}`}
                  aria-current={!profileOpen && id === tab ? 'page' : undefined}
                  aria-label={t(item.name)}
                  title={t(item.name)}
                  onClick={() => navigate(tab)}
                >
                  <Icon size={20} strokeWidth={1.7} />
                  <span>
                    <strong>{t(item.name)}</strong>
                    {language === 'zh' && <small>{item.english}</small>}
                  </span>
                  {!profileOpen && id === tab && <span className="active-dot" />}
                </button>
              );
            })}
          </nav>
          <div className="sidebar-bottom">
            <button className="settings-link" onClick={() => setDialog('settings')}>
              <Settings2 size={19} />
              <span><UiLabel>{"软件设置"}</UiLabel></span>
              <ChevronRight size={15} />
            </button>
            <div className="sidebar-meta">
              <span>DESKTOP / {appVersion}</span>
              <span className="version-dot" />
            </div>
          </div>
        </aside>
        <div className="workspace-shell">
          <header className="topbar">
            <div className="breadcrumbs">
              <button
                className="icon-button sidebar-toggle"
                onClick={() => setCollapsed(!collapsed)}
                aria-label={t(collapsed ? '展开侧边栏' : '收起侧边栏')}
              >
                <PanelLeft size={18} />
              </button>
              <span><UiLabel>{"工作空间"}</UiLabel></span>
              <ChevronRight size={14} />
              <strong>{t(profileOpen ? '个人履历' : page.name)}</strong>
            </div>
            <div className="topbar-actions">
              <div
                className={`save-state ${saveError ? 'error' : ''}`}
                role="status"
                aria-live="polite"
              >
                {saveError ? (
                  <AlertCircle size={14} />
                ) : saving ? (
                  <LoaderCircle size={14} className="spin" />
                ) : (
                  <CircleCheck size={14} />
                )}
                <span>{t(saveError ? '保存失败' : saving ? '正在保存' : '草稿已同步到本机')}</span>
              </div>
              <button className="text-button" aria-label="中文 / English" onClick={()=>updatePreferences({interfaceLanguage:language==='en'?'zh':'en'})}>{language==='en'?'中文':'EN'}</button>
        <ThemePicker theme={theme} onChange={(next) => updatePreferences({ theme: next })} />
              <div className="avatar" aria-label={t("本地工作区")}>
                <UiLabel>{"我"}</UiLabel>
              </div>
            </div>
          </header>
          <main id="main-content" className="main-content">
            {profileOpen ? (
              <>
                <ProfilePage
                  profile={profile}
                    update={updateProfile}
                    flush={flush}
                  helperModelId={snapshot.preferences.helperModelId} onSettings={()=>setDialog('settings')}
                    failed={profileError}
                  retry={loadProfile}
                />
                {saveError && <button onClick={retrySave}>{t("保存失败，重试保存")}</button>}
              </>
            ) : (
              <>
                <div className="page-heading">
                  <div className="page-eyebrow">
                    <span className="eyebrow-dot" />
                    {language==="en"?page.english:t(page.name)}
                  </div>
                  <button className="history-button" onClick={() => setDialog('history')}>
                    <HistoryIcon size={16} />
                    {t("本页记录")}
                    <ArrowUpRight size={14} />
                  </button>
                </div>
                <div className="output-language"><label>{t('生成内容语言')} <select className="themed-field" aria-label={t("生成内容语言")} value={draft.outputLanguage??'zh'} disabled={ai.busy} onChange={e=>updateDraft(id,{outputLanguage:e.target.value as 'zh'|'en'})}><option value="zh">中文</option><option value="en">English</option></select></label></div><section className="hero">
                  <div>
                    <h1>{t(page.name)}</h1>
                    <p>{t(page.subtitle)}</p>
                  </div>
                  <HeroArt />
                </section>
                {saveError && (
                  <div className="error-banner" role="alert">
                    <AlertCircle size={18} />
                    <span>{t("修改仍在窗口中，但尚未保存到磁盘。请先重试，不要直接退出。")}</span>
                    <button className="secondary" onClick={retrySave}>
                      {t("重试保存")}
                    </button>
                  </div>
                )}
                <fieldset key={resetKey} className="workspace-fields" disabled={resultChanging}>
                  {(
                    <fieldset
                      className="workspace-fields"
                      disabled={ai.busy || !!ai.testing || match.preparing}
                    >
                      <JobSources key={id} page={id} helperId={snapshot.preferences.helperModelId}
                        draft={draft}
                        change={(patch) => updateDraft(id, patch)}
                      />
                    </fieldset>
                  )}
                  <InputPanel
                    helperId={snapshot.preferences.helperModelId}
                    resumeDocument={id === 'letter' ? snapshot.workspaces.resume.document : undefined}
                    key={`input-${id}`}
                    id={id}
                    profile={profile}
                    match={match}
                    interview={interview}
                    draft={draft}
                    onChange={(patch) => updateDraft(id, patch)}
                    onSettings={() => setDialog('settings')}
                  />
                  <div
                    id={`ai-result-${id}`}
                    className="ai-result-anchor"
                    tabIndex={-1}
                    aria-label="AI 结果定位"
                  >
                    <ClearResultControl
                      key={`clear-${id}`}
                      page={id}
                      resultKey={
                        id === 'interview'
                          ? `${interview.current?.id ?? ''}:${interview.revision}`
                          : id === 'match'
                            ? `${match.current?.id ?? ''}:${match.historyRevision}`
                            : `${!!draft.document}:${draft.currentVersionNumber}`
                      }
                      hasResult={
                        id === 'interview'
                          ? !!interview.current
                          : id === 'match'
                            ? !!match.current
                            : !!draft.document || draft.currentVersionNumber !== null
                      }
                      disabled={ai.busy || !!ai.testing}
                      flush={flush}
                      onBusy={(busy) => {
                        setResultChanging(busy);
                        ai.setExtraBusy(busy);
                      }}
                      onHistory={() => setDialog('history')}
                      onChanged={async () => {
                        if (id === 'interview') interview.resetResultFeedback();
                        else if (id === 'match') match.resetResultFeedback();
                        else ai.resetResultFeedback();
                        await refreshResume(id);
                        if (id === 'interview') await interview.refresh();
                        else if (id === 'match') await match.refresh();
                        else await ai.refresh();
                      }}
                    />
                    {id === 'resume' || id === 'letter' || id === 'thanks' ? (
                      <><GenerationStatus /><WritingPanel
                        key={`writing-${id}`}
                        editRequest={editRequests[id]}
                        id={id}
                        draft={draft}
                        onChange={(patch) => updateDraft(id, patch)}
                        onHistory={() => setDialog('history')}
                      /></>
                    ) : null}

                    {id === 'match' && <MatchPanel match={match} />}
                    {(id === 'match' || id === 'resume') && (
                      <fieldset className="workspace-fields" disabled={ai.busy || !!ai.testing}>
                        <ApplicationHandoff
                          key={id}
                          stage={id}
                          source={draft}
                          target={snapshot.workspaces[id === 'match' ? 'resume' : 'letter']}
                          transfer={(patch) => {
                            const next = id === 'match' ? 'resume' : 'letter';
                            updateDraft(next, patch);
                            navigate(next);
                          }}
                        />
                      </fieldset>
                    )}
                    {id === 'interview' && <InterviewPanel interview={interview} language={draft.outputLanguage} />}
                  </div>
                </fieldset>
                <button className="danger reset-workspace" disabled={ai.busy||!!ai.testing||resultChanging} onClick={async()=>{try{setResetError('');if(!await flush())throw Error('请先保存草稿');const saved=await window.career!.load();const state=await window.career!.workbench.inspect(id);setResetBox({page:id,draft:saved.workspaces[id],revision:state.revision});}catch{setResetError('读取失败，请先保存并重试。');}}}>{t('清空')} {t(page.name)}</button>
                {resetError&&<p role="alert">{t(resetError)}</p>}
                {resetBox&&<Modal title={t('清空')+' '+t(page.name)+'?'} onClose={()=>setResetBox(null)}><p><UiLabel>{"这会移除本页草稿、附件和当前结果。历史记录、模型设置和个人履历会保留。"}</UiLabel></p><button onClick={()=>setResetBox(null)}>{t("取消")}</button><button className="danger" onClick={async()=>{const box=resetBox;setResetBox(null);setResultChanging(true);try{await window.career!.resetWorkspace(box.page,box.draft,box.revision);await refreshResume(box.page);await Promise.all([match.refresh(),interview.refresh(),ai.refresh()]);setResetKey(x=>x+1);}catch{setResetError('未能完成清空，请刷新后检查。');}finally{setResultChanging(false);}}}>{t("确认清空本页")}</button></Modal>}
                {match.busy && id !== 'match' && (
                  <button onClick={() => void match.cancel()}>{t("取消空缺评估")}</button>
                )}
              </>
            )}
            <footer className="page-footer">
              <span>
                Career Assistant <span className="footer-separator">/</span> {t("求职工具版")} {appVersion}
              </span>
            </footer>
          </main>
        </div>
        {dialog === 'settings' && (
          <Settings
            language={language} changeLanguage={interfaceLanguage=>updatePreferences({interfaceLanguage})}
            helperId={snapshot.preferences.helperModelId??''} changeHelper={helperModelId=>updatePreferences({helperModelId})}
            theme={theme}
            onTheme={(next) => updatePreferences({ theme: next })}
            onClose={() => setDialog(null)}
          />
        )}
        {dialog === 'history' && (
          <History
            key={id}
            language={language}
            id={id}
            draft={draft}

            match={match}
            interview={interview}
            onClose={() => setDialog(null)}
            onEdit={() => {
              if (id === 'resume' || id === 'letter' || id === 'thanks')
                setEditRequests((value) => ({ ...value, [id]: value[id] + 1 }));
              setDialog(null);
            }}
          />
        )}
        <GenerationConfirmation />

        <MatchConfirmation match={match} />
        <InterviewConfirmationDialog interview={interview} />
      </div>
    </AiContext.Provider></UiLocale.Provider>
  );
}
