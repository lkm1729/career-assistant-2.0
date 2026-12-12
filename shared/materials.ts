import type { WorkspaceId } from './contracts';
import type { AiDiagnostic } from './diagnostics';
export type MaterialPage = WorkspaceId;
export type MaterialPurpose = 'resume' | 'job' | 'evidence';
export const materialLimits = {
  fileBytes: 50 * 1024 * 1024,
  storedBytes: 512 * 1024 * 1024,
  files: 32,
  pages: 64,
  text: 200000,
  imageBytes: 50 * 1024 * 1024,
  images: 32,
  vacancyScreens: 64,
  pixels: 20000000,
} as const;
/** Decoded payload size, excluding the MIME prefix and base64 padding. */
export function imageByteSize(image?: string) {
  if (!image) return 0;
  const length = image.length - image.indexOf(',') - 1;
  const padding = image.endsWith('==') ? 2 : Number(image.endsWith('='));
  return Math.max(0, Math.floor(length * 3 / 4) - padding);
}
export interface MaterialSheet {
  number: number;
  text: string;
  image?: string;
  width?: number;
  height?: number;
  source: 'text' | 'pdf' | 'image' | 'docx';
  ocr?: { confidence: number };
  warnings: string[];
}
export interface ParsedMaterial {
  pages: MaterialSheet[];
  totalPages: number;
  warnings: string[];
}
export type JobSourceInfo = {group:'posting'|'reference';tag:string;form?:{title:string;company:string;employment:string;bodyStart:number}};
export function jobSourceInfo(v:unknown):JobSourceInfo|undefined {
  if(v===undefined)return undefined;
  const info=v as JobSourceInfo;
  if(!info || !['posting','reference'].includes(info.group)||typeof info.tag!=='string'||info.tag.length>120)
    throw Error('Invalid job source label');
  const form=info.form;
  if(form && (typeof form.title!=='string'||form.title.length>240||typeof form.company!=='string'||form.company.length>240||
    typeof form.employment!=='string'||form.employment.length>120||!Number.isSafeInteger(form.bodyStart)||form.bodyStart<0||form.bodyStart>1600))
    throw Error('Invalid job form');
  return {group:info.group,tag:info.tag.trim(),...(form?{form:{title:form.title,company:form.company,employment:form.employment,bodyStart:form.bodyStart}}:{})};
}
export interface Material extends ParsedMaterial {
  resumeTag?: string;
  id: string;
  revision: string;
  workspace: MaterialPage;
  jobSource?:JobSourceInfo;
  name: string;
  sourceUrl?: string;
  retrievedUrl?: string;
  sourceTitle?: string;
  sourceKind?: 'web' | 'pasted';
  webCapture?: {coverage: 'complete' | 'partial'; sourceKey?:string};
  purpose: MaterialPurpose;
  bytes: number;
  sha256: string;
  createdAt: string;
  status: 'ready' | 'partial' | 'failed';
  error?: string;
  selected: boolean;
  modelRead?: { at: string; model: string; images?: number };
  reading?: { model: string; notes: string; images: number };
}
export interface MaterialSelection {
  id: string;
  revision: string;
}
export interface MaterialManifest {
  revision: string;
  items: Material[];
  warnings: string[];
  imageCount: number;
  textCount: number;
}
/** Reviewed single files and websites can be read in bounded requests, in original page order. */
export function readingBatches(pages: MaterialSheet[]): MaterialSheet[][] {
  const batches: MaterialSheet[][] = [];
  let batch: MaterialSheet[] = [], images=0, bytes=0, chars=0;
  for (const page of pages) {
    const size = imageByteSize(page.image);
    if (size > materialLimits.imageBytes || page.text.length > materialLimits.text)
      throw new Error('单页超过读取上限，请拆分文件。');
    if (batch.length && ((page.image && images >= 8) ||
        bytes + size > materialLimits.imageBytes || chars + page.text.length > materialLimits.text)) {
      batches.push(batch);
      batch=[]; images=0; bytes=0; chars=0;
    }
    batch.push(page);
    images += Number(!!page.image); bytes += size; chars += page.text.length;
  }
  if (batch.length) batches.push(batch);
  return batches;
}
export type MaterialReply =
  { ok: true; items: Material[] } | { ok: false; diagnostic: AiDiagnostic };
export interface PastedMaterial {
  jobSource?:JobSourceInfo;
  title: string;
  text: string;
  sourceUrl?: string;
}
export interface TransferredFile {
  name: string;
  bytes: Uint8Array;
}
export interface FileImportDraft {
  id: string;
  files: { id: string; name: string }[];
}
export interface FilePurposeAssignment {
  jobSource?:JobSourceInfo;
  id: string;
  purpose: MaterialPurpose;
}
export type FilePickReply =
  { ok: true; draft: FileImportDraft | null } | { ok: false; diagnostic: AiDiagnostic };
export interface MaterialBridge {
  saveReferenceScreenshot(page: MaterialPage, url: string, tag: string): Promise<MaterialReply>;
  inspect(page:MaterialPage, role:'main'|'helper'|'auto', modelRevision:string, manifestRevision:string, images:boolean, language:'en'|'zh', helperRevision?:string,profileUrl?:string, resumeId?:string):Promise<{text:string;models:string[]}>;
  cancelInspection():Promise<void>;
  copySources(from:MaterialPage,targets:MaterialPage[],sources:MaterialSelection[]):Promise<void>;
  handoffSources(from:'match'|'resume', sources:MaterialSelection[], forms:PastedMaterial[]):Promise<void>;
  labelSource(page:MaterialPage,id:string,revision:string,info:JobSourceInfo):Promise<Material[]>;
  labelResume(page:MaterialPage,id:string,revision:string,tag:string):Promise<MaterialReply>;
  stageFiles(page: MaterialPage, files: TransferredFile[]): Promise<FilePickReply>;
  pasteImage(page: MaterialPage): Promise<FilePickReply>;
  pickFiles(page: MaterialPage): Promise<FilePickReply>;
  importPickedFiles(
    page: MaterialPage,
    draftId: string,
    assignments: FilePurposeAssignment[],
  ): Promise<MaterialReply>;
  discardPickedFiles(page: MaterialPage, draftId: string): Promise<void>;
  setPurpose(
    page: MaterialPage,
    id: string,
    revision: string,
    purpose: MaterialPurpose,
  ): Promise<MaterialReply>;
  removeMany(page: MaterialPage, selections: MaterialSelection[]): Promise<MaterialReply>;
  importText(
    page: MaterialPage,
    purpose: MaterialPurpose,
    input: PastedMaterial,
    reviewId?: string,
  ): Promise<MaterialReply>;
  manifest(page: MaterialPage, sendImages: boolean): Promise<MaterialManifest>;
  list(page: MaterialPage): Promise<Material[]>;
  importFiles(page: MaterialPage, purpose: MaterialPurpose): Promise<MaterialReply>;
  importUrl(
    page: MaterialPage,
    purpose: MaterialPurpose,
    url: string,
    allowPublicDns?: boolean,
  ): Promise<MaterialReply>;
  cancelImport(): Promise<void>;
  select(
    page: MaterialPage,
    id: string,
    revision: string,
    selected: boolean,
  ): Promise<MaterialReply>;
  removeScreens(page: MaterialPage, id: string, revision: string, numbers: number[]): Promise<MaterialReply>;
  remove(page: MaterialPage, id: string, revision: string): Promise<MaterialReply>;
}
export function isMaterialPage(page: WorkspaceId): page is MaterialPage {
  return ['resume', 'score', 'match', 'letter', 'interview', 'thanks'].includes(page);
}
