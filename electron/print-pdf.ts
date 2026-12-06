import { BrowserWindow, dialog } from 'electron';
import { writeFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { htmlForPrint } from '../shared/print-document';
import { wordPagination } from './word-pagination';
import { makeWord } from './word-document';
import { parseMaterial } from './material-parser';
import { zipSync } from 'fflate';
import { materialLimits } from '../shared/materials';
// Page count and PDF export use the same print result for the open preview.
let recent: {html:string; result:Promise<{pdf:Buffer;pages:number}>} | undefined;
function renderA4(blocks: unknown, preset?: unknown, layout?:unknown) {
  const html = htmlForPrint(blocks,preset,layout);
  if (recent?.html === html) return recent.result;
  const entry = {html, result: printHtml(html)};
  recent = entry;
  const release = () => {if(recent === entry) recent = undefined;};
  void entry.result.then(() => setTimeout(release, 30000).unref(), release);
  return entry.result;
}
async function printHtml(html:string) {
  const win = new BrowserWindow({
    show: false,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      javascript: false,
      devTools: false,
    },
  });
  try {
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    const pdf = await win.webContents.printToPDF({
      pageSize: 'A4',
      preferCSSPageSize: true,
      printBackground: true,
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
    });
    const pages = (await PDFDocument.load(pdf)).getPageCount();
    return {pdf,pages};
  } finally {
    if (!win.isDestroyed()) win.destroy();
  }
}
// Keep PDF and PNG available on Windows machines without desktop Word.
async function wordPrint(parent:BrowserWindow, blocks:unknown, preset:unknown, layout:unknown) {
  try { return await wordPagination(blocks,preset,layout); }
  catch {
    const choice=await dialog.showMessageBox(parent,{
      type:'question', message:'本机 Word 排版未完成。是否使用兼容排版导出？',
      detail:'兼容排版使用应用内的 A4 排版，行距和分页可能与 Word 不同。',
      buttons:['使用兼容排版','取消'],defaultId:1,cancelId:1,
    });
    return choice.response===0 ? renderA4(blocks,preset,layout) : null;
  }
}
// Rasterize the actual printed pages, including the final page. The multi-page
// archive is a single exclusive write, so a name collision cannot leave a partial set.
export async function exportResumePng(parent: BrowserWindow, blocks: unknown, preset: unknown, layout: unknown) {
  const result = await wordPrint(parent,blocks,preset,layout);
  if (!result) return '已取消导出';
  const {pdf,pages} = result;
  if (pages > materialLimits.pages) return `图片导出最多支持 ${materialLimits.pages} 页，请使用 PDF 保存全文。`;
  const ext = pages === 1 ? 'png' : 'zip';
  const choice = await dialog.showSaveDialog(parent, {
    title: pages === 1 ? '保存 PNG' : '保存多页 PNG 压缩包',
    defaultPath: '定制简历.' + ext,
    filters: [{name: pages === 1 ? 'PNG' : 'ZIP（每页一张 PNG）', extensions:[ext]}],
  });
  if (choice.canceled || !choice.filePath) return '已取消导出';
  const rendered = await parseMaterial('print-png', pdf, new AbortController().signal);
  if (rendered.pages.length !== pages) throw new Error('图片页数与实际 A4 预览不一致，请重试。');
  const entries = Object.fromEntries(rendered.pages.map(({number,image}) => {
    const prefix = 'data:image/png;base64,';
    if (!image?.startsWith(prefix)) throw new Error('图片导出失败，请重试。');
    return [`page-${String(number).padStart(2, '0')}.png`, Buffer.from(image.slice(prefix.length), 'base64')];
  }));
  const data = pages === 1 ? entries['page-01.png'] : zipSync(entries, {level:0});
  try {
    await writeFile(choice.filePath, data, {flag:'wx',flush:true});
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return '该文件名已存在，请选择新文件名。';
    throw error;
  }
  return `已导出 PNG（${pages} 页）`;
}

export async function exportA4(parent: BrowserWindow, id: unknown, blocks: unknown, preset?: unknown, layout?:unknown, format:'pdf'|'docx'='pdf') {
    if (id !== 'resume' && id !== 'letter' && id !== 'thanks') throw new Error('Invalid workspace');

    const result = await dialog.showSaveDialog(parent, {
      title: format === 'docx' ? '导出 Word' : '导出 A4 PDF',
      defaultPath: (id === 'thanks' ? '感谢信' : id === 'resume' ? '定制简历' : '求职信')+'.'+format,
      filters: [{ name: format.toUpperCase(), extensions: [format] }],
    });
    if (result.canceled || !result.filePath) return '已取消导出';
    const rendered = format === 'pdf'
      ? await (id === 'thanks' ? renderA4(blocks,preset,layout) : wordPrint(parent,blocks,preset,layout))
      : undefined;
    if (rendered===null) return '已取消导出';
    // Respect an existing document even if the selected path collides.
    try {
      await writeFile(result.filePath, format==='docx'?makeWord(blocks,preset,layout):rendered!.pdf, { flag: 'wx', flush: true });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'EEXIST') return '该文件名已存在，请选择新文件名。';
      throw e;
    }
    return format==='docx' ? '已导出可编辑 Word 文档。' : '已导出 A4 PDF（' + rendered!.pages + ' 页）';
}
