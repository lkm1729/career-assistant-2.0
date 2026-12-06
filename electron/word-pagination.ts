import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { externalLink } from '../shared/letter-print';
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFString,
} from 'pdf-lib';
import type { WordLayoutPage } from '../shared/contracts';
import { isPrintPreset, readPrintBlocks } from '../shared/print-document';
import { readLayout } from '../shared/resume-layout';
import { renderPdfPage } from './material-parser';
import { makeWord } from './word-document';

// Only documents built by makeWord enter Word automation. Uploaded files use the sandboxed parser.
const automate = String.raw`
$ErrorActionPreference = 'Stop'
$word = $null
$doc = $null
try {
  $word = New-Object -ComObject Word.Application
  $word.Visible = $false
  $word.DisplayAlerts = 0
  $word.AutomationSecurity = 3
  $dir = $env:CAREER_LAYOUT_DIR
  $doc = $word.Documents.Open([IO.Path]::Combine($dir, 'layout.docx'), $false, $true, $false)
  $doc.ExportAsFixedFormat([IO.Path]::Combine($dir, 'layout.pdf'), 17)
} finally {
  $discard = 0
  try { if ($doc) {$doc.Close([ref]$discard)} } finally { if ($word) {$word.Quit([ref]$discard)} }
}`;
const command = Buffer.from(automate, 'utf16le').toString('base64');
const shell = join(
  process.env.SystemRoot || 'C:\\Windows',
  'System32',
  'WindowsPowerShell',
  'v1.0',
  'powershell.exe',
);

interface WordPdf {
  pdf: Buffer;
  pages: number;
  document: PDFDocument;
  previews: Map<number, Promise<WordLayoutPage>>;
}

async function convertToPdf(docx: Buffer): Promise<WordPdf> {
  const dir = await mkdtemp(join(tmpdir(), 'career-layout-'));
  try {
    await writeFile(join(dir, 'layout.docx'), docx, { flag: 'wx' });
    await promisify(execFile)(
      shell,
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', command],
      {
        windowsHide: true,
        timeout: 60000,
        env: { ...process.env, CAREER_LAYOUT_DIR: dir },
      },
    );
    const pdf = await readFile(join(dir, 'layout.pdf'));
    const document = await PDFDocument.load(pdf);
    const pages = document.getPageCount();
    if (!pages) throw Error('Word PDF has no pages');
    return { pdf, pages, document, previews: new Map() };
  } catch {
    throw Error('Word 排版未完成。请确认本机 Microsoft Word 可正常打开，或先保存 Word 文档。');
  } finally {
    await Promise.all(
      ['layout.docx', 'layout.pdf', '~$yout.docx'].map((file) =>
        unlink(join(dir, file)).catch(() => {}),
      ),
    );
    await rmdir(dir).catch(() => {});
  }
}

let queue = Promise.resolve();
type Conversion = {
  result: Promise<WordPdf>;
  queued: boolean;
  required: boolean;
  previews: Set<AbortSignal>;
};
const pending = new Map<string, Conversion>();
const recent = new Map<string, WordPdf>();

function remember(key: string, value: WordPdf) {
  recent.delete(key);
  recent.set(key, value);
  if (recent.size > 4) recent.delete(recent.keys().next().value!);
}

export async function wordPagination(
  input: unknown,
  preset: unknown = 'traditional',
  format: unknown = {},
  signal?: AbortSignal,
): Promise<WordPdf> {
  signal?.throwIfAborted();
  if (!isPrintPreset(preset)) throw Error('Invalid preset');
  const blocks = readPrintBlocks(input);
  const layout = readLayout(format);
  const key = createHash('sha256')
    .update(JSON.stringify([blocks, preset, layout]))
    .digest('hex');
  const cached = recent.get(key);
  if (cached) {
    remember(key, cached);
    return cached;
  }
  let conversion = pending.get(key);
  if (!conversion) {
    const next: Conversion = {
      queued: true,
      required: false,
      previews: new Set(),
      result: queue
        .then(async () => {
          next.queued = false;
          const wanted = next.required || [...next.previews].some((current) => !current.aborted);
          next.previews.clear();
          if (!wanted) throw new DOMException('Preview superseded', 'AbortError');
          const pdf = await convertToPdf(makeWord(blocks, preset, layout));
          remember(key, pdf);
          return pdf;
        })
        .finally(() => pending.delete(key)),
    };
    conversion = next;
    pending.set(key, next);
    // Active Word jobs finish and close their document. Superseded previews can skip a queued job.
    queue = next.result.then(
      () => {},
      () => {},
    );
  }
  if (conversion.queued) {
    if (signal) conversion.previews.add(signal);
    else conversion.required = true;
  }
  return conversion.result;
}

function linksOnPage(document: PDFDocument, page: number): WordLayoutPage['links'] {
  const sheet = document.getPage(page - 1);
  const { x, y, width, height } = sheet.getCropBox();
  const links: WordLayoutPage['links'] = [];
  for (const ref of sheet.node.Annots()?.asArray() ?? []) {
    const annotation = document.context.lookupMaybe(ref, PDFDict);
    const action = annotation?.lookupMaybe(PDFName.of('A'), PDFDict);
    const uri = action?.lookupMaybe(PDFName.of('URI'), PDFString, PDFHexString);
    const href = uri && externalLink(uri.decodeText());
    const rect = annotation?.lookupMaybe(PDFName.of('Rect'), PDFArray);
    if (!href || rect?.size() !== 4) continue;
    const [x1, y1, x2, y2] = rect
      .asArray()
      .map((n) => (n instanceof PDFNumber ? n.asNumber() : NaN));
    if (![x1, y1, x2, y2].every(Number.isFinite) || x2 <= x1 || y2 <= y1) continue;
    links.push({
      href,
      left: (100 * (x1 - x)) / width,
      top: (100 * (height - y2 + y)) / height,
      width: (100 * (x2 - x1)) / width,
      height: (100 * (y2 - y1)) / height,
    });
  }
  return links;
}

export async function wordLayoutPage(
  blocks: unknown,
  preset: unknown,
  layout: unknown,
  page: number,
  signal: AbortSignal,
): Promise<WordLayoutPage> {
  if (!Number.isSafeInteger(page) || page < 1) throw Error('无效页码');
  const result = await wordPagination(blocks, preset, layout, signal);
  signal.throwIfAborted();
  if (page > result.pages) throw Error('无效页码');
  const previews = result.previews;
  const preview =
    previews.get(page) ??
    renderPdfPage(result.pdf, page).then((image) => ({
      ...image,
      pages: result.pages,
      links: linksOnPage(result.document, page),
    }));
  previews.delete(page);
  previews.set(page, preview);
  if (previews.size > 3) previews.delete(previews.keys().next().value!);
  try {
    return await preview;
  } catch (error) {
    if (previews.get(page) === preview) previews.delete(page);
    throw error;
  }
}
