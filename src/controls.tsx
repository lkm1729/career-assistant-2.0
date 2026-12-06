import {UiLabel} from './ui-locale';
import {useUi} from './ui-locale';
import {useAi} from './useAi';
import { InterviewHistory } from './InterviewPanel';
import type { InterviewState } from './useInterview';
import { MatchHistory } from './MatchPanel';
import type { MatchState } from './useMatch';
import { appVersion } from '../shared/version';
import { ScoreHistory } from './ScorePanel';
import type { ScoreState } from './useScore';
import { VersionHistory } from './ai-controls';
import { RegistrySettings } from './RegistrySettings';
import { useState, useEffect, useRef } from 'react';
import type { PromptPreset } from '../shared/prompts';
import { Modal } from './Modal';
import { Sun, Moon, Monitor, ShieldCheck, Clock3, LockKeyhole } from 'lucide-react';
import type { Theme, WorkspaceDraft, WorkspaceId } from '../shared/contracts';
import { pages } from './content';

export function ThemePicker({
  theme,
  onChange,
}: {
  theme: Theme;
  onChange: (theme: Theme) => void;
}) {
  const t=useUi();
  return (
    <div className="theme-picker" role="group" aria-label={t("界面主题")}>
      {(
        [
          ['light', '浅色', Sun],
          ['dark', '深色', Moon],
          ['system', '跟随系统', Monitor],
        ] as const
      ).map(([value, name, Icon]) => (
        <button
          key={value}
          aria-label={t(name)}
          title={t(name)}
          aria-pressed={theme === value}
          onClick={() => onChange(value)}
        >
          <Icon size={16} />
        </button>
      ))}
    </div>
  );
}
export function Settings({
  language,changeLanguage,helperId,changeHelper,
  theme,
  onTheme,
  onClose,
}: {
  theme: Theme;
  language:'en'|'zh';changeLanguage:(v:'en'|'zh')=>void;
  helperId:string;changeHelper:(id:string)=>void;
  onTheme: (theme: Theme) => void;
  onClose: () => void;
}) {
  const t=useUi();
  const {catalog}=useAi();
  const owners = new Map(catalog?.providers.filter(p => p.protocol !== 'gemini').map(p => [p.id, p.name]));
  return (
    <Modal title="软件设置" onClose={onClose}>
      <div className="setting-row setting-control"><label htmlFor="ui-language">{t('界面语言')}</label>
        <select className="themed-field" id="ui-language" value={language} onChange={e=>changeLanguage(e.target.value as 'en'|'zh')}>
          <option value="zh">中文</option><option value="en">English</option>
        </select>
      </div>
      <div className="setting-row">
        <div>
          <h3><UiLabel>{"外观"}</UiLabel></h3>
        </div>
        <ThemePicker theme={theme} onChange={onTheme} />
      </div>
      <div className="setting-row setting-control">
        <label htmlFor="helper-model">{t('辅助任务子模型')}</label>
        <select className="themed-field" id="helper-model" value={helperId} onChange={e=>changeHelper(e.target.value)}>
          <option value="">{t('未设置')}</option>
          {catalog?.models.filter(m=>owners.has(m.providerId)).map(m=>(
            <option key={m.id} value={m.id}>{m.name} / {owners.get(m.providerId)}</option>
          ))}
        </select>
      </div>
      <RegistrySettings />
      <section className="settings-section">
        <div className="section-title">
          <ShieldCheck size={19} />
          <h3><UiLabel>{"资料与隐私"}</UiLabel></h3>
        </div>
        <p>
          <UiLabel>{"草稿、设置和历史保存在本机 SQLite，无应用自建云同步、遥测或自动上传。各标签页互相独立。正文数据库尚未加密，请勿在提示词中粘贴 API Key。"}</UiLabel>
        </p>
        <p>
          {t('使用 AI 时，对应资料会发送给所选模型供应商。已设置子模型时，读取职缺链接也会发送岗位正文用于排版。')}
        </p>
        <p>
          <UiLabel>{"英文数字内置 Google Sans（OFL）；中文优先使用本机 MiSans，未安装时使用系统后备字体。 不联网下载字体，不重新分发 MiSans 文件。第三方许可与清单位于安装目录 resources/licenses。"}</UiLabel>
        </p>
      </section>
      <div className="modal-footer">
        <span>Career Assistant · {appVersion} / {t("本地求职工作台")}</span>
        <button className="primary small" onClick={onClose}>
          {t("完成")}
        </button>
      </div>
    </Modal>
  );
}
export function History({
  match,
  interview,
  id,
  draft,
  onClose,
  onEdit,
  score,
  language = 'zh',
}: {
  match?: MatchState;
  interview?: InterviewState;
  score?: ScoreState;
  language?: 'zh' | 'en';
  id: WorkspaceId;
  draft: WorkspaceDraft;
  onClose: () => void;
  onEdit: () => void;
}) {
  const t = useUi();
  return (
    <Modal title={`${t(pages[id].name)} · ${t('本地记录')}`} onClose={onClose}>
      <div className="history-current">
        <div className="empty-icon">
          <Clock3 size={24} />
        </div>
        <div>
          <h3>{t('当前草稿')}</h3>
          <p>
            {draft.updatedAt
              ? `${t('最后保存于')} ${new Date(draft.updatedAt).toLocaleString(language === 'en' ? 'en-US' : 'zh-CN', { hour12: false })}`
              : t('还没有已保存的修改')}
          </p>
          <span className="pill">{t('仅属于此标签页')}</span>
        </div>
      </div>
      {(id === 'resume' || id === 'letter' || id === 'thanks') && <VersionHistory language={language} onEdit={onEdit} />}
      {id === 'score' && score && <ScoreHistory score={score} />}
      {id === 'match' && match && <MatchHistory match={match} />}
      {id === 'interview' && interview && <InterviewHistory interview={interview} />}
      <div className="modal-footer">
        <span>{t('其他标签页不会读取这里的资料')}</span>
        <button className="secondary" onClick={onClose}>
          {t('返回工作区')}
        </button>
      </div>
    </Modal>
  );
}
export function SystemPrompt({
  page,
  value,
  defaultValue,
  onChange,
}: {
  page: WorkspaceId;
  value: string;
  defaultValue: string;
  onChange: (value: string) => void;
}) {
  const t = useUi();
  const [confirmReset, setConfirmReset] = useState(false);
  const [presets, setPresets] = useState<PromptPreset[]>([]);
  const [name, setName] = useState('');
  const [selected, setSelected] = useState('');
  const [pending, setPending] = useState<PromptPreset | null>(null);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const savingLock = useRef(false);
  useEffect(() => {
    let active = true;
    window.career?.prompts
      .list(page)
      .then((items) => {
        if (active) setPresets(items);
      })
      .catch(() => {
        if (active) setMessage('无法读取本页提示词副本。');
      });
    return () => {
      active = false;
    };
  }, [page]);
  async function savePreset() {
    if (savingLock.current) return;
    savingLock.current = true;
    setSaving(true);
    setMessage('');
    try {
      const result = await window.career!.prompts.save(page, name, value);
      if (result.ok) {
        setPresets(result.items);
        setName('');
        setMessage('已另存本页副本；当前提示词与其他页未改变。');
      } else setMessage(result.diagnostic.message);
    } catch {
      setMessage('保存副本失败，现有提示词未改变。');
    } finally {
      savingLock.current = false;
      setSaving(false);
    }
  }
  return (
    <details className="system-prompt">
      <summary>
        <span><UiLabel>{"系统提示词"}</UiLabel></span>
        <span className="detail-caption">{t("Career Advisor · 可自定义")}</span>
      </summary>
      <label className="sr-only" htmlFor="system-prompt">
        系统提示词正文
      </label>
      <textarea
        id="system-prompt"
        value={value}
        maxLength={100000}
        onChange={(event) => onChange(event.target.value)}
        rows={7}
        spellCheck={false}
      />
      <section className="prompt-presets" aria-label="本页提示词副本">
        <p className="field-hint">
          副本仅保存在本机本页（最多20份），不自动发送。加载或恢复默认不会删除副本，也不能绕过应用输出/证据校验。
        </p>
        <label>
          提示词副本名称
          <input
            aria-label="提示词副本名称"
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <button
          className="secondary"
          disabled={saving || !name.trim() || !value.trim()}
          onClick={() => void savePreset()}
        >
          另存为本页提示词
        </button>
        <label>
          已保存提示词
          <select
            aria-label="已保存提示词"
            value={selected}
            onChange={(e) => {
              setSelected(e.target.value);
              setPending(null);
            }}
          >
            <option value="">选择本页副本</option>
            {presets.map((p) => (
              <option value={p.id} key={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <button
          className="secondary"
          disabled={!selected || saving}
          onClick={() => setPending(presets.find((p) => p.id === selected) ?? null)}
        >
          加载所选提示词
        </button>
        {pending && (
          <div role="alertdialog" aria-label="确认加载提示词">
            <p>
              用“{pending.name}
              ”替换当前提示词？若需保留当前手改内容，请先取消并另存副本。正文和历史不会改变。
            </p>
            <button
              onClick={() => {
                onChange(pending.text);
                setPending(null);
                setConfirmReset(false);
                setMessage('已加载本页副本。');
              }}
            >
              确认加载提示词
            </button>
            <button onClick={() => setPending(null)}>取消加载</button>
          </div>
        )}
        {message && <p role="status">{message}</p>}
      </section>
      {confirmReset ? (
        <div className="inline-confirm">
          <span>替换当前自定义提示词？</span>
          <button
            className="text-button"
            onClick={() => {
              onChange(defaultValue);
              setConfirmReset(false);
            }}
          >
            确认恢复默认
          </button>
          <button className="text-button" onClick={() => setConfirmReset(false)}>
            {t("取消")}
          </button>
        </div>
      ) : (
        <button
          className="text-button"
          disabled={value === defaultValue}
          onClick={() => setConfirmReset(true)}
        >
          恢复默认提示词
        </button>
      )}
    </details>
  );
}
