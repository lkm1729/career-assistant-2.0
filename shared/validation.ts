import {readBrief} from './thank-you';
import {readInterviewQuestions} from './interview';
import {readPrepQuestions} from './interview-prep';
import {readLetterStyle} from './letter-style';
import { readLayout, readDesignHistory } from './resume-layout';
import { validateVacancy } from './vacancy';
import {
  workspaceIds,
  type WorkspaceId,
  type WorkspaceDraft,
  type Preferences,
} from './contracts.js';
export function assertWorkspaceId(id: unknown): asserts id is WorkspaceId {
  if (typeof id !== 'string' || !workspaceIds.includes(id as WorkspaceId))
    throw new Error('Invalid workspace');
}
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid input');
  return value as Record<string, unknown>;
}
export function validateDraft(input: unknown): WorkspaceDraft {
  const value = record(input);
  if (
    value.applicationJob !== undefined &&
    (typeof value.applicationJob !== 'string' || value.applicationJob.length > 100000)
  )
    throw new Error('Invalid application job');
  const limits = {
    prompt: 100_000,
    systemPrompt: 100_000,
    document: 500_000,
    refinement: 50_000,
    links: 20_000,
  };
  for (const [key, limit] of Object.entries(limits)) {
    if (typeof value[key] !== 'string' || (value[key] as string).length > limit)
      throw new Error(`Invalid ${key}`);
  }
  if (
    value.resumeText !== undefined &&
    (typeof value.resumeText !== 'string' || value.resumeText.length > 500_000)
  )
    throw new Error('Invalid resumeText');
  if (
    value.evidenceText !== undefined &&
    (typeof value.evidenceText !== 'string' || value.evidenceText.length > 100_000)
  )
    throw new Error('Invalid evidenceText');
  if (
    value.updatedAt !== null &&
    (typeof value.updatedAt !== 'string' ||
      value.updatedAt.length > 40 ||
      !Number.isFinite(Date.parse(value.updatedAt)))
  )
    throw new Error('Invalid updatedAt');
  const currentVersionNumber = value.currentVersionNumber ?? null;
  if (
    currentVersionNumber !== null &&
    (typeof currentVersionNumber !== 'number' ||
      !Number.isSafeInteger(currentVersionNumber) ||
      currentVersionNumber < 1)
  )
    throw new Error('Invalid currentVersionNumber');
  return {
    ...(value.interviewQuestions === undefined ? {} : {interviewQuestions:readInterviewQuestions(value.interviewQuestions)}),
    ...(value.interviewPrep === undefined ? {} : {interviewPrep: readPrepQuestions(value.interviewPrep)}),
    ...(value.thankYou===undefined?{}:{thankYou:readBrief(value.thankYou)}),
    ...(value.letterStyle===undefined?{}:{letterStyle:readLetterStyle(value.letterStyle)}),
    ...(isPrintPreset(value.printPreset) ? {printPreset: value.printPreset} : {}),
    ...(value.resumeLayout === undefined ? {} : {resumeLayout:readLayout(value.resumeLayout)}),
    ...(value.designHistory === undefined ? {} : {designHistory:readDesignHistory(value.designHistory)}),
    ...(typeof value.designBrief === 'string' && value.designBrief.length<=32000 ? {designBrief:value.designBrief} : {}),
    prompt: value.prompt as string,
    ...(value.outputLanguage==='en'||value.outputLanguage==='zh'?{outputLanguage:value.outputLanguage}:{}),
    ...(typeof value.applicationJob === 'string' ? { applicationJob: value.applicationJob } : {}),
    ...(value.referenceDraft === undefined ? {} : {referenceDraft:validateVacancy(value.referenceDraft)}),
    ...(value.vacancy === undefined ? {} : { vacancy: validateVacancy(value.vacancy) }),
    systemPrompt: value.systemPrompt as string,
    document: value.document as string,
    refinement: value.refinement as string,
    links: value.links as string,
    resumeText: typeof value.resumeText === 'string' ? value.resumeText : '',
    evidenceText: typeof value.evidenceText === 'string' ? value.evidenceText : '',
    updatedAt: value.updatedAt as string | null,
    currentVersionNumber,
  };
}
export function validatePreferences(input: unknown): Preferences {
  const value = record(input);
  assertWorkspaceId(value.activeTab);
  if (!['light', 'dark', 'system'].includes(value.theme as string))
    throw new Error('Invalid theme');
  return {
    activeTab: value.activeTab === 'score' ? 'match' : value.activeTab,
    theme: value.theme as Preferences['theme'],
    ...(typeof value.helperModelId==='string' && value.helperModelId.length<=100 ? {helperModelId:value.helperModelId}:{}),
    ...(value.interfaceLanguage==='en'?{interfaceLanguage:'en' as const}:{}),
    ...(value.profileOpen === true ? { profileOpen: true as const } : {}),
  };
}
import { isPrintPreset } from './print-document';
