import {UiLabel} from './ui-locale';
import {useUi} from './ui-locale';
import {groupFor, reasoningEfforts} from '../shared/models';
import { protocolLabel } from '../shared/ai';
import { messageDiagnostic, type AiDiagnostic } from '../shared/diagnostics';
import { DiagnosticPanel } from './DiagnosticPanel';
import { useRef, useState } from 'react';
import { Settings2 } from 'lucide-react';
import { useAi } from './useAi';
import type { WorkspaceId } from '../shared/contracts';
import { modelConnection, type Parameters } from '../shared/models';
export function ModelPicker({ page, onSettings }: { page: WorkspaceId; onSettings: () => void }) {
  const t=useUi();
  const ai = useAi();
  const [saving, setSaving] = useState(false);
  const [diagnostic, setDiagnostic] = useState<AiDiagnostic | null>(null);
  const catalog = ai.catalog;
  const selection = catalog?.pages[page];
  const lock = useRef(false);
  const model = catalog?.models.find(m => m.id === selection?.modelId);
  const provider = catalog?.providers.find(p => p.id === model?.providerId);
  const canReason = model?.parameterSupport.reasoningEffort && provider?.protocol !== 'gemini';
  async function select(id: string, overrides: Parameters = {}) {
    if (!window.career || !selection || lock.current) return;
    lock.current = true;
    setSaving(true);
    setDiagnostic(null);
    try {
      const result = await window.career.ai.registry.selectModel(
        page,
        id || null,
        overrides,
        selection.revision,
      );
      if (result.ok) ai.setCatalog(result.catalog);
      else {
        setDiagnostic(result.diagnostic ?? messageDiagnostic(result.message));
        await ai.refresh();
      }
    } catch {
      setDiagnostic(messageDiagnostic('模型选择保存通信失败，请重试。'));
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }
  return (
    <div className="page-model-picker">
      <label className="model-field">{t('本页模型')}
      <select
        aria-label={t("本页模型")}
        value={selection?.modelId ?? ''}
        disabled={saving || !catalog || ai.busy || !!ai.testing}
        onChange={(e) => void select(e.target.value)}
      >
        <option value=""><UiLabel>{"请选择模型"}</UiLabel></option>
        {catalog?.providers.filter(p=>p.protocol!=='gemini').flatMap(p=>{
          const models=catalog.models.filter(m=>m.providerId===p.id);
          return [...new Set(models.map(groupFor))].sort().map(group=><optgroup key={p.id+':'+group} label={p.name+' / '+group}>{models.filter(m=>groupFor(m)===group).map(m=><option key={m.id} value={m.id}>{m.name} / {p.name}</option>)}</optgroup>);
        })}
      </select></label>
      <label className="effort-field">{t('推理强度')}
        <select aria-label={t('本页推理强度')} disabled={saving || !canReason || ai.busy || !!ai.testing}
          value={selection?.overrides.reasoningEffort ?? ''} onChange={e => {
            if (!model || !selection) return;
            const next = {...selection.overrides};
            if (e.target.value) next.reasoningEffort = e.target.value as Parameters['reasoningEffort'];
            else delete next.reasoningEffort;
            void select(model.id, next);
          }}>
          <option value="">{t(model && !canReason ? '模型未启用' : '继承模型设置')}{canReason && model?.parameters.reasoningEffort ? ' · '+model.parameters.reasoningEffort : ''}</option>
          {canReason && reasoningEfforts.filter(level => provider?.protocol !== 'anthropic' || level !== 'xhigh').map(level =>
            <option key={level} value={level}>{level}</option>)}
        </select>
      </label>
      <button
        className="icon-button"
        onClick={onSettings}
        aria-label={t("管理供应商与模型")}
        title={t("管理供应商与模型")}
      >
        <Settings2 size={16} />
      </button>
      {diagnostic && <DiagnosticPanel diagnostic={diagnostic} />}
    </div>
  );
}
export function PageParameters({ page }: { page: WorkspaceId }) {
  const t=useUi();
  const ai = useAi();
  const [resetting,setResetting]=useState(false);
  const [error,setError]=useState('');
  const catalog = ai.catalog;
  const settings = catalog?.pages[page];
  const model = catalog?.models.find((m) => m.id === settings?.modelId);
  if (!model || !settings) return null;
  const provider = catalog!.providers.find((p) => p.id === model.providerId)!;
  const connection = modelConnection(provider, model, settings.overrides);
  const effective = connection.parameters ?? {};
  const labels: Record<keyof Parameters,string> = {temperature:'温度',maxCompletionTokens:'输出上限',reasoningEffort:'推理强度'};
  return (
    <div className="page-parameter-summary">
      <div>
        <span>{t("本页参数 ·")} {protocolLabel(connection.protocol)}</span>
        <code>
          {Object.keys(effective).length
            ? Object.entries(effective).map(([key, value]) => t(labels[key as keyof Parameters])+' '+value).join(' · ')
            : t("服务默认值 · 不发送可选参数")}
        </code>
        {(settings.overrides.temperature!==undefined || settings.overrides.maxCompletionTokens!==undefined) &&
          <button className="text-button" disabled={resetting || ai.busy} onClick={async()=>{
            setResetting(true);setError('');
            try{
              const next=settings.overrides.reasoningEffort ? {reasoningEffort:settings.overrides.reasoningEffort} : {};
              const saved=await window.career!.ai.registry.selectModel(page,model.id,next,settings.revision);
              if(saved.ok)ai.setCatalog(saved.catalog);else setError(saved.message);
            } catch {setError(t('模型选择保存通信失败，请重试。'));} finally{setResetting(false);}
          }}>{t('旧版温度和上限改用模型默认值')}</button>}
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
