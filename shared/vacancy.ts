export interface VacancyDraft {
  url: string;
  title: string;
  company: string;
  body: string;
  employment?: string;
  tag?: string;
}
export const emptyVacancy: VacancyDraft = { url: '', title: '', company: '', body: '' };
export const vacancyLimits = { url: 4096, title: 240, company: 240, body: 200000 };

export function validateVacancy(value: unknown): VacancyDraft {
  if (!value || typeof value !== 'object') throw new Error('Invalid vacancy draft');
  const out:VacancyDraft = { ...emptyVacancy };
  for (const key of Object.keys(vacancyLimits) as (keyof typeof vacancyLimits)[]) {
    const field = (value as Record<string, unknown>)[key];
    if (typeof field !== 'string' || field.length > vacancyLimits[key])
      throw new Error('Invalid vacancy field');
    out[key] = field;
  }
  for (const key of ['employment','tag'] as const) {
    const field=(value as VacancyDraft)[key];
    if(field===undefined)continue;
    if(typeof field!=='string'||field.length>120)throw Error('Invalid vacancy metadata');
    out[key]=field;
  }
  return out;
}
export function vacancyInput(draft: VacancyDraft) {
  if (!draft.body.trim()) return '';
  return [
    draft.title.trim() && '职位：' + draft.title.trim(),
    draft.company.trim() && '公司：' + draft.company.trim(),
    draft.employment?.trim() && '职位性质：'+draft.employment.trim(),
    draft.tag?.trim() && '标签：'+draft.tag.trim(),
    draft.body.trim(),
  ]
    .filter(Boolean)
    .join('\n\n');
}
export type WebCoverage = 'complete' | 'partial';
export interface VacancyReview {
  id: string;
  images: string[];
  coverage: WebCoverage;
}
export type VacancyReply = { ok: true; draft: VacancyDraft; review?: VacancyReview } | { ok: false; message: string };
export interface VacancyBridge {
  formatBody(page: import("./contracts").WorkspaceId, body: string, modelId: string, revision: string, reviewId?: string): Promise<string>;
  openSearch(query:string):Promise<void>;
  returnToPosting():Promise<{ok:boolean;message:string}>;
  read(url: string, reference?:boolean, keepReview?:string): Promise<VacancyReply>;
  browse(url: string): Promise<{ ok: boolean; message: string }>;
  capture(reference?:boolean, keepReview?:string): Promise<VacancyReply>;
  checkScreen(id:string, index:number):Promise<{text:string; uncertain:boolean}>;
  close(keepReview?:string): Promise<void>;
  screenshot(): Promise<VacancyReply>;
}
