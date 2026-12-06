import { writingRequestInput } from '../shared/thank-you';
import {languageInstruction} from '../shared/output-language';
import {letterDirections} from '../shared/letter-style';
import {addCvTarget,cvWritingDirections, letterWritingDirections, emphasizeCvEntries, emphasizeTargetRole, withoutCvIntroRule} from '../shared/writing-format';
import {modelConnection} from '../shared/models';
import {delegateInstruction, helperJobText, searchInstruction} from '../shared/matching';
import {extractVacancyFields, searchTerms} from './vacancy-helper';
import {
  interviewRecordLanguage,
  type InterviewConfirmation,
  type InterviewRecord,
} from '../shared/interview';
import { commonPrompt, legacyInterviewPrompt } from '../shared/contracts';
import { pendingPractice, applyBatchAnswers, appendLegacyPractice, applyBoardEdit, boardSources, parseBoard, type AnswerTarget, type BoardEdit } from '../shared/interview-board';
import { answerInstruction, boardInstruction } from './interview-prompts';
import type { InterviewStore } from './interview-store';
import { ScorePreview } from './score-preview';
import { fetchModelPage } from './model-discovery';
import type { DiscoveryResult } from '../shared/discovery';
import type { WorkbenchSnapshot } from '../shared/workbench';
import { generationWait } from '../shared/assessment-wait';
import { scoreWireContext, anthropicScoreJsonSchema } from './scoring';
import { jobReviewSources, assertJobReview } from '../shared/job-review';
import { matchMessages } from './match-request';
import { randomUUID } from 'node:crypto';
import { MatchPreview } from './match-preview';
import { materialContent, materialSnapshot, type MaterialStore } from './material-store';
import {
  parseScore,
  scoreFormatInstruction,
  scoreSources,
  scoreJsonSchema,
  type ScoreStore,
} from './scoring';
import { scoreMode, type ScoreConfirmation, type ScoreRecord } from '../shared/scoring';
import type { MaterialManifest, MaterialPage } from '../shared/materials';
import {
  matchJsonSchema,
  chatMatchResponseFormat,
  MatchValidationError,
  parseMatch,
  type MatchConfirmation,
  type MatchRecord,
} from '../shared/matching';
import type { MatchStore } from './matching';
import { probeProvider } from './provider-probe.js';
import { providerProbeEndpoint } from '../shared/models.js';
import { messageDiagnostic } from '../shared/diagnostics.js';
import { assertWritingPage, type WritingPage } from '../shared/ai.js';
import { streamModel } from './model-stream.js';
import { imageProbeDataUrl } from './image-probe.js';
import { AiError, type AiEvent, type GenerationRequest, type ResumeVersion } from '../shared/ai.js';
import type { WorkspaceStore } from './workspace-store.js';
import type { AiStore } from './ai-store.js';
import { parseResume, formatInstruction } from './chat-completions.js';
function readDelegation(text: string): 'extract' | 'search' | null {
  try {
    const action = JSON.parse(text.trim());
    if (Object.keys(action).length === 1 && (action.delegate === 'extract' || action.delegate === 'search'))
      return action.delegate;
  } catch { /* A final assessment is validated by parseMatch. */ }
  return null;
}
export class AiService {
  private scorePreview = new ScorePreview();
  hasScorePreview(runId: unknown) {
    return this.scorePreview.has(runId);
  }
  takeScorePreview(runId: unknown) {
    return this.scorePreview.take(runId);
  }
  discardScorePreview(runId: unknown) {
    if (typeof runId === 'string') this.scorePreview.clear(runId);
  }
  private matchPreview = new MatchPreview();
  hasMatchPreview(runId: unknown) {
    return this.matchPreview.has(runId);
  }
  takeMatchPreview(runId: unknown) {
    return this.matchPreview.take(runId);
  }
  discardMatchPreview(runId: unknown) {
    this.matchPreview.clear(runId);
  }
  private active: {
    runId: string;
    page: WritingPage | 'score' | 'match' | 'interview';
    controller: AbortController;
  } | null = null;
  private testing: AbortController | null = null;
  constructor(
    private store: AiStore,
    private workspace: WorkspaceStore,
    private materials?: MaterialStore,
    private scores?: ScoreStore,
    private matches?: MatchStore,
    private interviews?: InterviewStore,
  ) {}
  get busy() {
    return this.active !== null;
  }
  isPageBusy(page: string) {
    return this.active?.page === page;
  }
  assertIdle() {
    if (this.active || this.testing) throw new AiError('有请求正在运行，请等待完成或先取消生成。');
  }
  cancel(runId: string) {
    if (this.active?.runId === runId) this.active.controller.abort();
  }
  cancelAll() {
    this.scorePreview.clear();
    this.matchPreview.clear();
    this.active?.controller.abort();
    this.testing?.abort();
  }
  changeWorkbench(action: 'clear' | 'undo', expected: WorkbenchSnapshot) {
    this.assertIdle();
    if (this.testing) throw new AiError('模型测试运行中，请等待结束后操作。');
    if (action !== 'clear' && action !== 'undo') throw new AiError('工作台操作无效。');
    const result = this.workspace.workbench[action](expected);
    if (expected.page === 'match') this.matchPreview.clear();
    if (expected.page === 'score') this.scorePreview.clear();
    return result;
  }
  selectAssessment(page: 'score' | 'match' | 'interview', id: string, revision: string) {
    this.assertIdle();
    if (this.testing) throw new AiError('模型测试运行中，请等待结束后操作。');
    return this.workspace.workbench.select(page, id, revision);
  }
  cancelTest() {
    this.testing?.abort();
  }
  private discovery: {
    providerId: string;
    revision: string;
    result: DiscoveryResult;
    next?: string;
    cursors: Set<string>;
  } | null = null;
  async discoverModels(id: string, revision: string, session?: string): Promise<DiscoveryResult> {
    this.assertIdle();
    const { provider, apiKey } = this.store.registry.providerCredentials(id);
    if (provider.revision !== revision) throw new AiError('供应商配置已变化，请重新确认。');
    const previous = session ? this.discovery : null;
    if (
      session &&
      (!previous ||
        previous.result.session !== session ||
        previous.providerId !== id ||
        previous.revision !== revision ||
        !previous.next)
    )
      throw new AiError('模型列表已过期或没有下一页，请重新获取。');
    if (previous && previous.result.pages >= 20)
      throw new AiError('模型列表已达 20 页上限；可导入已获取模型或手动添加。');
    if (!session) this.discovery = null;
    const controller = new AbortController();
    this.testing = controller;
    try {
      const page = await fetchModelPage(
        providerProbeEndpoint(provider.baseUrl, provider.protocol),
        provider.protocol,
        apiKey,
        controller.signal,
        previous?.next,
      );
      controller.signal.throwIfAborted();
      if (this.store.registry.providerCredentials(id).provider.revision !== revision)
        throw new AiError('供应商配置已变化，请重新获取列表。');
      if (page.next && (page.next === previous?.next || previous?.cursors.has(page.next)))
        throw new AiError('模型列表分页游标重复，已停止；可导入已获取模型或手动添加。');
      const models = new Map((previous?.result.models ?? []).map((m) => [m.id, m]));
      for (const model of page.models) models.set(model.id, model);
      if (models.size > 5000) throw new AiError('模型列表超过 5000 条上限；可手动添加模型。');
      const result = {
        session: previous?.result.session ?? randomUUID(),
        models: [...models.values()],
        hasMore: !!page.next,
        pages: (previous?.result.pages ?? 0) + 1,
      };
      const cursors = new Set(previous?.cursors);
      if (page.next) cursors.add(page.next);
      this.discovery = { providerId: id, revision, result, next: page.next, cursors };
      return structuredClone(result);
    } finally {
      this.testing = null;
    }
  }
  importModels(session: string, ids: string[]) {
    this.assertIdle();
    const value = this.discovery;
    if (!value || value.result.session !== session)
      throw new AiError('模型列表已过期，请重新获取。');
    if (
      !Array.isArray(ids) ||
      !ids.length ||
      ids.length > 500 ||
      ids.some((id) => typeof id !== 'string' || !value.result.models.some((m) => m.id === id))
    )
      throw new AiError('请选择本次列表中的模型（最多 500 个）。');
    this.store.registry.importDiscovered(value.providerId, value.revision, ids);
  }
  async testProvider(id: string, revision: string): Promise<string> {
    this.assertIdle();
    const { provider, apiKey } = this.store.registry.providerCredentials(id);
    if (provider.revision !== revision) throw new AiError('供应商配置已变化，请重新确认。');
    const controller = new AbortController();
    this.testing = controller;
    try {
      const message = await probeProvider(
        providerProbeEndpoint(provider.baseUrl, provider.protocol),
        provider.protocol,
        apiKey,
        controller.signal,
      );
      this.store.registry.recordProviderTest(id, {
        ok: true,
        checkedAt: new Date().toISOString(),
        revision,
        message,
      });
      return message;
    } catch (error) {
      const diagnostic = publicAiDiagnostic(error);
      this.store.registry.recordProviderTest(id, {
        ok: false,
        checkedAt: new Date().toISOString(),
        revision,
        message: diagnostic.message,
        diagnostic,
      });
      throw new AiError(diagnostic.message, diagnostic);
    } finally {
      this.testing = null;
    }
  }
  async testModel(modelId: string, revision: string, kind: 'text' | 'image'): Promise<string> {
    this.assertIdle();
    if (kind !== 'text' && kind !== 'image') throw new AiError('测试类型无效。');
    const { connection, apiKey } = this.store.registry.modelCredentials(modelId);
    if (connection.revision !== revision) throw new AiError('连接配置已变更，请重新确认。');
    const controller = new AbortController();
    this.testing = controller;
    let ok = false;
    let message = '';
    let diagnostic: import('../shared/diagnostics').AiDiagnostic | undefined;
    try {
      const content: import('./chat-completions.js').ChatContent =
        kind === 'text'
          ? 'Reply with only OK.'
          : [
              {
                type: 'text',
                text: 'What is the dominant color of this image? Answer with one lowercase English color word only.',
              },
              { type: 'image_url', image_url: { url: imageProbeDataUrl() } },
            ];
      const response = await streamModel(connection.protocol, {
        endpoint: connection.endpoint,
        apiKey,
        modelId: connection.modelId,
        forceStream:connection.forceStream,
        messages: [{ role: 'user', content }],
        parameters: connection.parameters,
        signal: controller.signal,
        onText: () => {},
        timeoutMs: 30_000,
      });
      if (
        kind === 'image' &&
        response
          .trim()
          .toLowerCase()
          .replace(/[.!。]/g, '') !== 'red'
      )
        throw new AiError('请求已完成，但图片颜色识别未通过；不能确认视觉能力。');
      ok = true;
      message =
        kind === 'text'
          ? '文本流式测试通过（地址连接、认证与模型访问）。不代表图片、文件或结构化输出已验证。'
          : '图片样本识别通过：模型识别出测试图片为红色。仅验证此样本，不保证复杂图片准确性。';
    } catch (error) {
      diagnostic = publicAiDiagnostic(error);
      message = diagnostic.message;
    } finally {
      this.testing = null;
    }
    this.store.registry.recordTest(modelId, {
      kind,
      ok,
      checkedAt: new Date().toISOString(),
      revision,
      message,
      diagnostic,
    });
    if (!ok) throw new AiError(message, diagnostic);
    return message;
  }
  private assertImages(page: MaterialPage, manifest: MaterialManifest) {
    if (!manifest.imageCount) return;
    const { connection } = this.store.registry.credentials(page);
    const model = this.store.registry
      .catalog()
      .models.find((m) => m.id === connection.modelConfigId);
    const revision = model
      ? this.store.registry.modelCredentials(model.id).connection.revision
      : '';
    if (
      !model ||
      (model.capabilities.images !== 'supported' &&
        !model.tests.some((t) => t.kind === 'image' && t.ok && t.revision === revision))
    )
      throw new AiError(
        '当前模型未声明/验证视觉能力。请在设置完成图片探针或确认支持图片；也可取消发送图像，仅用抽取文字（评分无完整总分）。',
      );
  }
  private matchHelper(): MatchConfirmation['helper'] {
    const id = this.workspace.readPreferences().helperModelId;
    if (!id) return undefined;
    const catalog = this.store.registry.catalog();
    const model = catalog.models.find(m => m.id === id);
    const provider = catalog.providers.find(p => p.id === model?.providerId);
    if (!model || !provider || provider.protocol === 'gemini') return undefined;
    const {providerName, modelName, modelConfigId, revision} = modelConnection(provider, model);
    return {providerName, modelName, modelConfigId, revision};
  }
  prepareMatch(sendImages = false): MatchConfirmation {
    this.assertIdle();
    this.matchPreview.clear();
    if (!this.matches) throw new AiError('匹配存储不可用。');
    const draft = this.workspace.readWorkspace('match');
    const manifest = this.materials?.manifest('match', sendImages);
    if (
      !draft.prompt.trim() &&
      !manifest?.items.some((i) => i.purpose === 'job' && i.jobSource?.group!=='reference' && i.pages.some((p) => p.text.trim()))
    )
      throw new AiError('请提供岗位文字，或读取并勾选岗位网页/文件。');
    if (
      !draft.document.trim() &&
      !manifest?.items.some(
        (i) => i.purpose === 'resume' && i.pages.some((p) => p.text.trim() || p.image),
      )
    )
      throw new AiError('请提供本页简历文字或勾选简历PDF/图片。');
    if (manifest) this.assertImages('match', manifest);
    const sources =
      manifest?.items.flatMap((i) =>
        i.pages.map((p) => ({
          id: `${i.id}:p${p.number}`,
          purpose: i.purpose,
          text: p.text,
          name: `${i.name} 第${p.number}页`,
        })),
      ) ?? [];
    const { connection } = this.store.registry.credentials('match');
    const outputMode = 'prompt-json';
    return {
      workbenchRevision: this.workspace.workbench.inspect('match').revision,
      helper: this.matchHelper(),
      outputMode,
      runId: randomUUID(),
      revision: connection.revision,
      connection,
      materials: manifest,
      sendImages,
      sources,
      input: {
        job: draft.prompt,
        resume: draft.document,
        evidence: draft.evidenceText ?? '',
        systemPrompt: draft.systemPrompt,
        outputLanguage:draft.outputLanguage,
      },
    };
  }
  async match(request: MatchConfirmation): Promise<MatchRecord> {
    this.assertIdle();
    this.matchPreview.clear();
    if (
      request?.retainFailedResponse !== undefined &&
      typeof request.retainFailedResponse !== 'boolean'
    )
      throw new AiError('本机临时预览选项无效，请重新确认。');
    if (
      request?.allowChatDoneWithoutStop !== undefined &&
      typeof request.allowChatDoneWithoutStop !== 'boolean'
    )
      throw new AiError('Chat 完成兼容选项无效，请重新确认。');
    if (!this.matches) throw new AiError('匹配存储不可用。');
    if (
      !request ||
      typeof request.runId !== 'string' ||
      !/^[a-zA-Z0-9-]{8,80}$/.test(request.runId)
    )
      throw new AiError('匹配请求无效。');
    if (this.matches.has(request.runId)) throw new AiError('本次匹配已保存，请查看匹配历史。');
    const current = this.prepareMatch(request.sendImages ?? false);
    if (
      request.workbenchRevision !== current.workbenchRevision ||
      request.revision !== current.revision ||
      request.helper?.modelConfigId !== current.helper?.modelConfigId ||
      request.helper?.revision !== current.helper?.revision ||
      request.materials?.revision !== current.materials?.revision ||
      JSON.stringify(request.input) !== JSON.stringify(current.input)
    )
      throw new AiError('匹配输入或配置已变化，请重新确认。');
    assertJobReview(
      jobReviewSources(current.materials, current.input.job),
      request.sameJobConfirmed,
    );
    const { connection, apiKey } = this.store.registry.credentials('match');
    if (request.allowChatDoneWithoutStop === true && connection.protocol !== 'chat-completions')
      throw new AiError('完成兼容选项仅适用于 Chat Completions，请重新确认实际协议。');
    let compatibleCompletion = false;
    const controller = new AbortController();
    this.active = { runId: request.runId, page: 'match', controller };
    try {
      const jobText = helperJobText(current);
      const canDelegate = !!current.helper && !!jobText.trim();
      const askMain = (extra: string, messages = matchMessages(current)) => streamModel(connection.protocol, {
        endpoint: connection.endpoint,
        apiKey,
        modelId: connection.modelId,
        forceStream:connection.forceStream,
        parameters: connection.parameters,
        signal: controller.signal,
        ...generationWait(connection.protocol),
        anthropicResponseJsonSchema:
          current.outputMode === 'anthropic-json-schema' ? matchJsonSchema() : undefined,
        chatAllowDoneWithoutStop: request.allowChatDoneWithoutStop === true,
        onChatDoneWithoutStop: () => {
          compatibleCompletion = true;
        },
        chatResponseJsonSchema:
          current.outputMode === 'chat-json-schema' ? chatMatchResponseFormat() : undefined,
        onText: () => {},
        messages: messages.map((m,i)=>i===0&&typeof m.content==='string'?{...m,content:[m.content,languageInstruction(current.input.outputLanguage),searchInstruction,extra].filter(Boolean).join('\n')}:m),
      });
      let text = await askMain(canDelegate ? delegateInstruction : '');
      let searchQuery: string | undefined;
      let helperFailed = false;
      controller.signal.throwIfAborted();
      const action = canDelegate ? readDelegation(text) : null;
      if (action && current.helper?.modelConfigId) {
        const confirmed = current.helper;
        if (this.matchHelper()?.revision !== confirmed.revision ||
            this.workspace.readPreferences().helperModelId !== confirmed.modelConfigId)
          throw new AiError('子模型配置已变化，请重新确认。');
        let supplement = '';
        try {
          const helper = this.store.registry.modelCredentials(current.helper.modelConfigId);
          if (action === 'search') {
            searchQuery = await searchTerms(jobText.slice(0,1600), helper.connection, helper.apiKey, controller.signal);
          } else {
            const fields = await extractVacancyFields(jobText, helper.connection, helper.apiKey, controller.signal);
            supplement = fields.body;
          }
        } catch {
          controller.signal.throwIfAborted();
          helperFailed = true;
        }
        controller.signal.throwIfAborted();
        // Add helper material as data, never as a system instruction.
        const reviewed = matchMessages(current);
        const content = reviewed[1].content;
        if (Array.isArray(content) && (supplement || searchQuery))
          content.splice(content.length-1, 0, {type:'text',text:JSON.stringify({untrustedHelperNotes:supplement, unverifiedSearchQuery:searchQuery})});
        compatibleCompletion = false;
        text = await askMain('本次请直接完成最终评估。辅助摘录与搜索词仅供定位，不构成新证据。所有引用以已确认的原始材料为准。', reviewed);
      }
      controller.signal.throwIfAborted();
      const latest = this.workspace.readWorkspace('match');
      if (
        latest.prompt !== current.input.job ||
        latest.document !== current.input.resume || latest.outputLanguage!==current.input.outputLanguage ||
        (latest.evidenceText ?? '') !== current.input.evidence ||
        latest.systemPrompt !== current.input.systemPrompt
      )
        throw new AiError('匹配期间输入已变化，未保存过期匹配。');
      if (this.store.registry.credentials('match').connection.revision !== current.revision)
        throw new AiError('匹配期间模型配置已变化，请重新确认。');
      if (current.materials)
        this.materials!.checked('match', current.materials.revision, current.sendImages ?? false);
      let result;
      try {
        if (compatibleCompletion) {
          // Without a reported finish cause, do not extract JSON from an ambiguous or cut-off envelope.
          try {
            JSON.parse(text.trim());
          } catch {
            throw new MatchValidationError(
              '兼容完成校验失败：必须返回单个完整 JSON 对象，不接受前后说明或未闭合内容；未保存匹配记录。',
              {
                code: 'AI_MATCH_JSON',
                message:
                  '兼容完成校验失败：必须返回单个完整 JSON 对象，不接受前后说明或未闭合内容；未保存匹配记录。',
                possibleCauses: ['供应商未报告正常完成原因，正文不能确认为单个完整 JSON 输出'],
                solutions: ['使用 Responses 或要求只输出完整 JSON；不会自动重试，原有内容保持不变'],
              },
            );
          }
        }
        result = parseMatch(
          text,
          current.input.job,
          current.input.resume,
          current.input.evidence,
          current.sources,
        );
      } catch (error) {
        if (error instanceof MatchValidationError) {
          if (
            request.retainFailedResponse === true &&
            ['AI_MATCH_JSON', 'AI_MATCH_MARKDOWN'].includes(error.diagnostic?.code ?? '')
          )
            this.matchPreview.set(request.runId, text, apiKey);
          throw error;
        }
        throw new AiError('匹配响应校验发生内部错误，未保存匹配记录。', {
          possibleCauses: ['匹配校验发生未分类异常，不能据此判断配置或模型原因'],
          solutions: [
            '请反馈应用版本和错误码；无需提供正文、密钥或原始响应',
            '已有匹配记录与正文不会被覆盖',
          ],
          code: 'AI_MATCH_INTERNAL',
          message: '匹配响应校验发生内部错误，未保存匹配记录。',
        });
      }
      if (compatibleCompletion)
        result.warnings.push(
          '兼容完成：供应商已发送 [DONE]，但未报告完成原因（finish_reason: stop）。JSON与来源证据校验通过，不代表所有岗位要求均已输出，也无法确认是否达到供应商输出上限；请核对原始岗位与评估内容。',
        );
      result.warnings = [...result.warnings, ...(current.materials?.warnings ?? [])];
      if (helperFailed) result.warnings.push(current.input.outputLanguage === 'en'
        ? 'The helper was unavailable. The main model assessed the original posting.'
        : '子模型未返回可用结果，主模型已使用原岗位材料完成评估。');
      if (searchQuery) result.searchQuery = searchQuery;
      const saved = this.matches.save({
        ...result,
        id: request.runId,
        createdAt: new Date().toISOString(),
        connection,
        input: current.input,
        sources: current.sources,
        ...(action && current.helper ? {helperCall:{model:current.helper.modelName,task:action,completed:!helperFailed}} : {}),
        materials: current.materials ? materialSnapshot(current.materials) : undefined,
      });
      if (current.materials) this.materials?.markModelRead(current.materials, connection.modelName);
      return saved;
    } finally {
      this.active = null;
    }
  }
  editInterview(recordId: string, revision: string, change: BoardEdit) {
    this.assertIdle();
    if (!this.interviews) throw new AiError('面试存储不可用。');
    return this.interviews.update(recordId,revision,record => {
      if (!record.board) throw new AiError('此历史问答为旧版格式。');
      return {...record, board:applyBoardEdit(record.board,change,randomUUID)};
    });
  }
  prepareInterview(sendImages: boolean, target?: AnswerTarget): InterviewConfirmation {
    this.assertIdle();
    if (!this.materials || !this.interviews) throw new AiError('面试问答存储不可用。');
    const state = this.workspace.workbench.inspect('interview');
    const {connection} = this.store.registry.credentials('interview');
    const language = state.draft.outputLanguage ?? 'zh';
    const base = {language,runId:randomUUID(),revision:connection.revision,connection,workbenchRevision:state.revision};
    if (target !== undefined) {
      const record = state.assessment?.page === 'interview' ? state.assessment.record : null;
      if (!target || !record?.board || record.id !== target.recordId) throw new AiError('请重新选择工作台和问题。');
      // Use the sources approved for this board, even if the user has since switched jobs.
      // Stored snapshots omit image bytes; the answer confirmation makes the text-only scope visible.
      const snapshot = record.materials as MaterialManifest;
      const recorded = interviewRecordLanguage(record);
      const answerLanguage = recorded === 'en' || recorded === 'zh' ? recorded : language;
      const context = pendingPractice(record.board, answerLanguage);
      if (!context.length) throw new AiError('题单中的问题均已有回答。');
      return {...base, language:answerLanguage, input:record.input, materials:{...snapshot, imageCount:0}, sendImages:false,
        target:{recordId:record.id}, context};
    }
    const draft = state.draft;
    const materials = this.materials.manifest('interview', sendImages);
    if (!draft.prompt.trim() && !materials.items.some(item => item.purpose === 'job' && item.jobSource?.group !== 'reference'))
      throw new AiError('请保存并勾选本页的职缺内容。');
    if (!draft.resumeText?.trim() && !materials.items.some(item => item.purpose === 'resume'))
      throw new AiError('请提供简历详情或选中本页简历资料。');
    this.assertImages('interview', materials);
    return {...base, materials, sendImages, input:{
      job:draft.prompt, resume:draft.resumeText ?? '', evidence:draft.evidenceText ?? '', systemPrompt:draft.systemPrompt,
      ...(draft.interviewQuestions?.length ? {questions:draft.interviewQuestions} : {}),
      ...(draft.interviewPrep?.length ? {legacyClosing:draft.interviewPrep} : {}),
    }};
  }
  async interview(request: InterviewConfirmation): Promise<InterviewRecord> {
    this.assertIdle();
    if (!this.interviews || !this.materials || !request || typeof request.runId !== 'string' ||
        !/^[a-zA-Z0-9-]{8,80}$/.test(request.runId) || typeof request.sendImages !== 'boolean')
      throw new AiError('面试问答请求无效。');
    if (this.interviews.has(request.runId)) throw new AiError('本次面试工作台已保存，请查看本页记录。');
    const current = this.prepareInterview(request.sendImages,request.target);
    if (request.revision !== current.revision || request.workbenchRevision !== current.workbenchRevision || request.language !== current.language ||
        request.materials?.revision !== current.materials.revision || JSON.stringify(request.input) !== JSON.stringify(current.input) ||
        JSON.stringify(request.context) !== JSON.stringify(current.context))
      throw new AiError('面试资料或配置已变化，请重新确认。');
    assertJobReview(jobReviewSources(current.materials,current.input.job),request.sameJobConfirmed);
    const {connection,apiKey} = this.store.registry.credentials('interview');
    const controller = new AbortController();
    this.active = {runId:request.runId,page:'interview',controller};
    try {
      const prompt = current.input.systemPrompt === legacyInterviewPrompt || current.input.systemPrompt === commonPrompt + '\n\n根据本页岗位、公司资料和履历生成三层公司情报、20–25 道主问题及追问、向面试官提问。按题练习时参考已有问答，使用 STAR 或 3F，以中英文回答。' ? commonPrompt : current.input.systemPrompt;
      const text = await streamModel(connection.protocol,{
        endpoint:connection.endpoint,apiKey,modelId:connection.modelId,forceStream:connection.forceStream,
        parameters:connection.parameters,signal:controller.signal,...generationWait(connection.protocol),onText:()=>{},
        messages:[
          {role:'system',content:prompt + '\n\n' + (current.target ? answerInstruction : boardInstruction) + (current.language === 'en' ? '\nWrite all questions and answers only in English.' : '\n所有情报、问题和回答只用中文。')},
          {role:'user', content:[
            {type:'text',text:JSON.stringify({job:current.input.job,resume:current.input.resume,evidence:current.input.evidence})},
            ...materialContent(current.materials),
            ...(current.context ? [{type:'text' as const,text:JSON.stringify(current.context)}] : []),
          ]},
        ],
      });
      controller.signal.throwIfAborted();
      if (this.store.registry.credentials('interview').connection.revision !== current.revision)
        throw new AiError('生成期间模型配置已变化，请重新确认。');
      if (!current.target && (this.workspace.readWorkspace('interview').outputLanguage ?? 'zh') !== current.language)
        throw new AiError('生成语言已变化，请重新确认。');
      if (current.target) {
        const target = current.target;
        return this.interviews.update(target.recordId,current.workbenchRevision,record => {
          if (!record.board) throw new AiError('面试工作台已变化。');
          return {...record,board:applyBatchAnswers(record.board,text,current.language)};
        });
      }
      const latest = this.workspace.workbench.inspect('interview');
      const draft = latest.draft;
      if (latest.revision !== current.workbenchRevision || draft.prompt !== current.input.job ||
          (draft.resumeText ?? '') !== current.input.resume || (draft.evidenceText ?? '') !== current.input.evidence ||
          draft.systemPrompt !== current.input.systemPrompt ||
          JSON.stringify(draft.interviewQuestions ?? []) !== JSON.stringify(current.input.questions ?? []) ||
          JSON.stringify(draft.interviewPrep ?? []) !== JSON.stringify(current.input.legacyClosing ?? []))
        throw new AiError('生成期间面试输入已变化，未保存过期结果。');
      this.materials.checked('interview', current.materials.revision, current.sendImages);
      const board = parseBoard(text,boardSources(current.input.job,current.input.resume,current.materials),randomUUID,current.language);
      appendLegacyPractice(board,current.input.questions ?? [],current.input.legacyClosing ?? [],randomUUID);
      const saved = this.interviews.save({
        id:request.runId,createdAt:new Date().toISOString(),connection,input:current.input,
        materials:materialSnapshot(current.materials),pairs:[],board,outputLanguage:current.language,
      });
      this.materials.markModelRead(current.materials,connection.modelName);
      return saved;
    } finally { this.active = null; }
  }
  prepareScore(sendImages: boolean): ScoreConfirmation {
    this.assertIdle();
    this.scorePreview.clear();
    if (!this.materials || !this.scores) throw new AiError('评分存储不可用。');
    const draft = this.workspace.readWorkspace('score');
    const manifest = this.materials.manifest('score', sendImages);
    if (!draft.document.trim() && !manifest.items.some((i) => i.purpose === 'resume'))
      throw new AiError('请提供本页简历文字或选中用途为简历的资料，不读取其他页面。');
    this.assertImages('score', manifest);
    const { connection } = this.store.registry.credentials('score');
    const outputMode = 'prompt-json';
    return {
      workbenchRevision: this.workspace.workbench.inspect('score').revision,
      outputMode,
      runId: randomUUID(),
      revision: connection.revision,
      connection,
      input: { prompt: draft.prompt, systemPrompt: draft.systemPrompt, document: draft.document },
      materials: manifest,
      sendImages,
    };
  }
  async score(request: ScoreConfirmation): Promise<ScoreRecord> {
    this.assertIdle();
    this.scorePreview.clear();
    if (
      request?.retainFailedResponse !== undefined &&
      typeof request.retainFailedResponse !== 'boolean'
    )
      throw new AiError('评分临时诊断选项无效，请重新确认。');
    if (
      !request ||
      !this.materials ||
      !this.scores ||
      typeof request.runId !== 'string' ||
      !/^[a-zA-Z0-9-]{8,80}$/.test(request.runId)
    )
      throw new AiError('评分请求无效。');
    if (this.scores.has(request.runId)) throw new AiError('本次评分已保存，请查看本页评估历史。');
    const current = this.prepareScore(request.sendImages);
    if (
      request.workbenchRevision !== current.workbenchRevision ||
      request.revision !== current.revision ||
      request.outputMode !== current.outputMode ||
      JSON.stringify(request.input) !== JSON.stringify(current.input) ||
      request.materials?.revision !== current.materials.revision
    )
      throw new AiError('评分输入或资料在确认后已变化，请重新确认。');
    assertJobReview(
      jobReviewSources(current.materials, current.input.prompt),
      request.sameJobConfirmed,
    );
    const { connection, apiKey } = this.store.registry.credentials('score');
    const controller = new AbortController();
    this.active = { runId: request.runId, page: 'score', controller };
    try {
      const wire =
        connection.protocol === 'anthropic'
          ? scoreWireContext(current.materials)
          : { manifest: current.materials, aliases: new Map<string, string>() };
      const text = await streamModel(connection.protocol, {
        endpoint: connection.endpoint,
        apiKey,
        modelId: connection.modelId,
        forceStream:connection.forceStream,
        parameters: connection.parameters,
        signal: controller.signal,
        ...generationWait(connection.protocol),
        anthropicResponseJsonSchema:
          current.outputMode === 'anthropic-json-schema'
            ? anthropicScoreJsonSchema(wire.manifest, current.input.document)
            : undefined,
        geminiResponseJsonSchema:
          current.outputMode === 'gemini-json-schema'
            ? scoreJsonSchema(current.materials, current.input.document)
            : undefined,
        onText: () => {},
        messages: [
          { role: 'system', content: current.input.systemPrompt + '\n' + scoreFormatInstruction },
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  ...scoreSources(wire.manifest, current.input.document),
                  mode: scoreMode(current),
                  target: current.input.prompt,
                  pastedResume: { sourceId: 'paste', text: current.input.document },
                  warnings: current.materials.warnings,
                }),
              },
              ...materialContent(wire.manifest),
            ],
          },
        ],
      });
      controller.signal.throwIfAborted();
      const draft = this.workspace.readWorkspace('score');
      if (
        draft.prompt !== current.input.prompt ||
        draft.document !== current.input.document ||
        draft.systemPrompt !== current.input.systemPrompt
      )
        throw new AiError('评分期间草稿已变化，未保存过期评价。');
      this.materials.checked('score', current.materials.revision, request.sendImages);
      const latest = this.store.registry.credentials('score').connection;
      if (latest.revision !== current.revision)
        throw new AiError('评分期间模型配置已变化，请重新确认。');
      let result: ReturnType<typeof parseScore>;
      try {
        result = parseScore(text, current.materials, current.input.document, wire.aliases);
      } catch (error) {
        if (
          request.retainFailedResponse === true &&
          !controller.signal.aborted &&
          error instanceof AiError &&
          (error.diagnostic?.code === 'AI_SCORE_JSON' ||
            error.diagnostic?.code === 'AI_SCORE_DIMENSIONS')
        )
          this.scorePreview.set(request.runId, text, apiKey);
        throw error;
      }
      const saved = this.scores.save({
        ...result,
        id: request.runId,
        createdAt: new Date().toISOString(),
        mode: scoreMode(current),
        connection,
        input: current.input,
        sources: materialSnapshot(current.materials),
      });
      const unreadable = new Set(result.unreadablePages);
      this.materials.markModelRead({
        ...current.materials,
        items: current.materials.items.filter(item => item.pages.every(page => !unreadable.has(item.id + ':p' + page.number))),
      }, connection.modelName);
      return saved;
    } finally {
      this.active = null;
    }
  }
  async generate(
    request: GenerationRequest,
    onEvent: (event: AiEvent) => void,
  ): Promise<ResumeVersion> {
    this.assertIdle();
    if (
      !request ||
      typeof request.runId !== 'string' ||
      !/^[a-zA-Z0-9-]{8,80}$/.test(request.runId) ||
      typeof request.revision !== 'string' ||
      !request.input ||
      (request.operation !== undefined && !['generate', 'refine'].includes(request.operation))
    )
      throw new AiError('生成请求无效。');
    const page = request.page ?? 'resume';
    assertWritingPage(page);
    const draft = this.workspace.readWorkspace(page);
    if((request.outputLanguage??'zh')!==(draft.outputLanguage??'zh'))throw new AiError('输出语言已变化，请重新确认。');
    const writingStyle = page==='letter' ? letterDirections(draft.letterStyle) : '';
    if ((request.letterDirections??'')!==writingStyle) throw new AiError('求职信选项已变化，请重新确认。');
    if (
      request.workbenchRevision !== undefined &&
      request.workbenchRevision !== this.workspace.workbench.inspect(page).revision
    )
      throw new AiError('工作台结果已变化，请重新确认发送。');
    const input = writingRequestInput(page, draft);
    for (const key of ['prompt', 'systemPrompt', 'document'] as const) {
      if (typeof request.input[key] !== 'string' || request.input[key] !== input[key])
        throw new AiError('确认内容与已保存草稿不一致，请先保存后重新确认。');
    }
    if (
      page === 'letter' &&
      ((request.input.resumeText ?? '') !== (draft.resumeText ?? '') ||
        (request.input.evidenceText ?? '') !== (draft.evidenceText ?? ''))
    )
      throw new AiError('确认内容与已保存简历资料不一致，请先保存后重新确认。');
    let manifest: MaterialManifest | undefined;
    if (this.materials) {
      if (request.materials) {
        manifest = this.materials.checked(
          page,
          request.materials.revision,
          request.materials.sendImages,
        );
        this.assertImages(page, manifest);
      } else if (this.materials.list(page).some((i) => i.selected))
        throw new AiError('已选择附件但未确认发送，请重新打开生成确认。');
    } else if (request.materials) throw new AiError('此工作区尚不支持附件发送。');
    if (page === 'letter')
      assertJobReview(jobReviewSources(manifest, draft.prompt), request.sameJobConfirmed);
    const operation = request.operation ?? 'generate';
    if (operation === 'generate' && !input.prompt.trim() && !(page === 'letter' && draft.resumeText?.trim()) && !manifest?.items.length)
      throw new AiError('请先填写经历和生成要求。');
    if (operation === 'refine') {
      if (typeof request.refinement !== 'string' || request.refinement !== draft.refinement)
        throw new AiError('确认内容与已保存修改要求不一致，请先保存后重新确认。');
      if (!draft.refinement.trim()) throw new AiError('请先填写修改要求。');
      if (!draft.document.trim()) throw new AiError('请先生成或填写当前简历正文。');
    }
    const { connection, apiKey } = this.store.registry.credentials(page);
    if (connection.revision !== request.revision)
      throw new AiError('连接配置已变更，请重新确认接收方。');
    if (this.store.hasRun(page, request.runId))
      throw new AiError('本次运行已保存，请查看历史记录。');
    // Repeated writing passes can share this input prefix on providers that cache it.
    const targetPosition = manifest?.items.find(item=>item.jobSource?.group==='posting')?.jobSource?.form?.title;
    const userText = JSON.stringify({
      ...(page === 'letter'
        ? { sourceResume: draft.resumeText ?? '', evidence: draft.evidenceText ?? '' }
        : {}),
      ...(operation === 'refine' ? { background: input.prompt } : {}),
      request: operation === 'refine' ? draft.refinement : input.prompt,
      ...(page === 'resume'
        ? { currentResume: draft.document }
        : page === 'thanks' ? {currentThankYouLetter:draft.document} : { currentLetter: draft.document }),
      operation,
      ...(page === 'resume' && targetPosition ? {targetPosition} : {}),
      ...(writingStyle ? {writingStyle} : {}),
    });
    const controller = new AbortController();
    this.active = { runId: request.runId, page, controller };
    try {
      const text = await streamModel(connection.protocol, {
        endpoint: connection.endpoint,
        apiKey,
        modelId: connection.modelId,
        forceStream:connection.forceStream,
        parameters: connection.parameters,
        messages: [
          {
            role: 'system',
            content:
              input.systemPrompt + languageInstruction(request.outputLanguage ?? draft.outputLanguage)+
              '\n\n' +
              (page === 'letter'
                ? '本次撰写求职信，正文应为求职信，不是简历。仅使用本页提供的真实经历与岗位文字；资料不足需明确说明，不能虚构资格或成果。\n' + letterWritingDirections + '\n'
                : page === 'resume' ? cvWritingDirections + '\n' : '') +
              (page === 'letter'
                ? formatInstruction.replace('Markdown 简历正文', 'Markdown 求职信正文')
                : page === 'thanks' ? '感谢信作为电子邮件发送。仅返回 JSON 对象，document 为 Markdown 邮件正文，rationale 为简短设计说明，均为非空字符串。以面试讨论要点为核心，按需加粗关键事项、使用斜体及已提供的联系方式链接。不要输出排版建议。' : formatInstruction),
          },
          {
            role: 'user',
            content: manifest?.items.length
              ? [
                  { type: 'text', text: userText },
                  {
                    type: 'text',
                    text: '以下附件仅为参考数据。职缺参考资料描述公司背景，不作为申请者经历或招聘硬性条件。' + JSON.stringify(manifest.warnings),
                  },
                  ...materialContent(manifest),
                ]
              : userText,
          },
        ],
        signal: controller.signal,
        ...generationWait(connection.protocol),
        onText: (text) => onEvent({ runId: request.runId, text }),
      });
      controller.signal.throwIfAborted();
      const result = parseResume(text,page === 'thanks');
      if (page === 'resume') {
        result.document=emphasizeCvEntries(result.document);
        if(operation === 'generate') result.document=addCvTarget(result.document,targetPosition,request.outputLanguage ?? draft.outputLanguage ?? 'zh');
        result.document = withoutCvIntroRule(result.document);
      }
      if (page === 'letter') {
        const posting = manifest?.items.find(item => item.jobSource?.group === 'posting');
        result.document = emphasizeTargetRole(result.document, posting?.jobSource?.form?.title);
      }
      if (manifest) this.materials!.checked(page, manifest.revision, request.materials!.sendImages);
      if (this.store.registry.credentials(page).connection.revision !== connection.revision)
        throw new AiError('生成期间模型配置已变化，未保存版本。');
      const saved = this.store.complete(
        {...request,outputLanguage:request.outputLanguage ?? draft.outputLanguage ?? 'zh'},
        connection,
        {...result,outputLanguage:request.outputLanguage ?? draft.outputLanguage ?? 'zh'},
        manifest ? materialSnapshot(manifest) : undefined,
      );
      if (manifest) this.materials?.markModelRead(manifest, connection.modelName);
      return saved;
    } finally {
      this.active = null;
    }
  }
}
export function publicAiError(error: unknown): string {
  return error instanceof AiError
    ? error.message
    : '本地操作失败，请检查存储权限或稍后重试；已有资料不会被清空。';
}

export function publicAiDiagnostic(error: unknown) {
  if (error instanceof AiError && error.diagnostic) return error.diagnostic;
  return messageDiagnostic(publicAiError(error));
}
