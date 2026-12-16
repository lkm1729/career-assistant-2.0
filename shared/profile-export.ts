import { strToU8, zipSync } from 'fflate';
import {
  profileSections,
  readProfile,
  siteImages,
  type CandidateProfile,
  type ProfileKey,
} from './candidate-profile';
import {
  basicFields,
  educationLists,
  recordLists,
  workingFields,
  type Entry,
  type Field,
} from './profile-layout';

export interface ProfileExportSheet {
  name: string;
  columns: string[];
  rows: (number | string)[][];
}

export interface ProfileExportImage {
  number: number;
  source: string;
  item: string;
  description: string;
  bytes: Uint8Array;
}

export interface ProfileExportTables {
  sheets: ProfileExportSheet[];
  images: ProfileExportImage[];
}

const csvColumns = ['资料类别', '记录序号', '所属条目', '字段', '内容'];
const csvImageNotice = '请导出 XLSX 查看内嵌图片';
const sheetTextLimit = 30_000;
const excelRowsLimit = 1_048_576;
const prefix = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const spreadsheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const documentRelationships = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packageRelationships = 'http://schemas.openxmlformats.org/package/2006/relationships';
const drawing = 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing';
const drawingMain = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const embeddedPicture = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image';

function xml(value: string) {
  return value
    .replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function columnName(index: number) {
  let result = '';
  for (let value = index + 1; value; value = Math.floor((value - 1) / 26))
    result = String.fromCharCode(65 + ((value - 1) % 26)) + result;
  return result;
}

function chunks(value: string): string[] {
  const result: string[] = [];
  let part = '';
  let length = 0;
  for (const character of value) {
    part += character;
    length += character.length;
    if (length >= sheetTextLimit) {
      result.push(part);
      part = '';
      length = 0;
    }
  }
  if (part || !result.length) result.push(part);
  return result;
}

function expandRows(rows: (number | string)[][], columnCount: number) {
  const result: string[][] = [];
  for (const row of rows) {
    const values = Array.from({ length: columnCount }, (_, index) => String(row[index] ?? ''));
    const split = values.map(chunks);
    const count = Math.max(...split.map((value) => value.length));
    for (let part = 0; part < count; part++) result.push(split.map((value) => value[part] ?? ''));
  }
  if (result.length + 1 > excelRowsLimit) throw new Error('个人履历超出 Excel 工作表行数上限。');
  return result;
}

function addSheet(
  sheets: ProfileExportSheet[],
  name: string,
  columns: string[],
  rows: (number | string)[][] = [],
) {
  sheets.push({ name, columns, rows });
}

function imageBytes(dataUrl: string) {
  return new Uint8Array(Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64'));
}

function jpegDimensions(bytes: Uint8Array) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error('个人履历图片无法读取。');
  let offset = 2;
  while (offset < bytes.length - 9) {
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];
    if (marker === 0xd9 || marker === 0xda) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    const length = (bytes[offset] << 8) | bytes[offset + 1];
    if (length < 2 || offset + length > bytes.length) break;
    if (
      [0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(
        marker,
      )
    ) {
      const height = (bytes[offset + 3] << 8) | bytes[offset + 4];
      const width = (bytes[offset + 5] << 8) | bytes[offset + 6];
      if (width > 0 && height > 0) return { width, height };
      break;
    }
    offset += length;
  }
  throw new Error('个人履历图片尺寸无法读取。');
}

function addEmbeddedImage(
  images: ProfileExportImage[],
  source: string,
  item: string,
  description: string,
  dataUrl: string,
) {
  const bytes = imageBytes(dataUrl);
  jpegDimensions(bytes);
  const number = images.length + 1;
  images.push({ number, source, item, description, bytes });
  return '图片 ' + number;
}

function fieldHeaders(fields: Field[]) {
  return fields.map((field) => field.name);
}

function entryValues(
  entry: Entry,
  fields: Field[],
  images: ProfileExportImage[],
  source: string,
  parent: string,
) {
  return fields.map((field) => {
    const value = entry.values[field.name] ?? '';
    if (field.type !== 'image' || !value) return value;
    return addEmbeddedImage(images, source, parent, field.name, value);
  });
}

function entryLabel(entry: Entry, fields: Field[], fallback: string) {
  return fields.map((field) => entry.values[field.name]?.trim()).find(Boolean) ?? fallback;
}

export function profileExportTables(input: CandidateProfile): ProfileExportTables {
  const profile = readProfile(input);
  const details = profile.details ?? { allowUse: false, basic: {}, lists: {} };
  const sheets: ProfileExportSheet[] = [];
  const images: ProfileExportImage[] = [];

  addSheet(
    sheets,
    '基本资料',
    ['资料项', '内容'],
    [
      ['允许工作台引用', details.allowUse ? '是' : '否'],
      ...basicFields.map((field) => [field.name, details.basic[field.name] ?? '']),
    ],
  );
  addSheet(
    sheets,
    '工作条件',
    ['资料项', '内容'],
    workingFields.map((field) => [field.name, details.basic[field.name] ?? '']),
  );

  for (const [name, fields] of Object.entries(recordLists)) {
    const rows = (details.lists[name] ?? []).map((entry, index) => {
      const label = entryLabel(entry, fields, name + ' ' + (index + 1));
      return [index + 1, ...entryValues(entry, fields, images, name, label)];
    });
    addSheet(sheets, name, ['序号', ...fieldHeaders(fields)], rows);
  }

  const education = details.lists['教育经历'] ?? [];
  for (const [name, fields] of Object.entries(educationLists)) {
    const rows = education.flatMap((parent, parentIndex) => {
      const institution = parent.values['院校名称'] || '教育经历 ' + (parentIndex + 1);
      return (parent.children?.[name] ?? []).map((entry, entryIndex) => [
        parentIndex + 1,
        institution,
        entryIndex + 1,
        ...entryValues(entry, fields, images, name, institution),
      ]);
    });
    addSheet(sheets, name, ['教育经历序号', '院校名称', '子项序号', ...fieldHeaders(fields)], rows);
  }

  addSheet(
    sheets,
    '旧版履历',
    ['履历栏目', '内容'],
    (Object.keys(profileSections) as ProfileKey[]).map((key) => [
      profileSections[key],
      profile[key],
    ]),
  );

  const websiteRows = (profile.websites ?? []).map((site, siteIndex) => [
    siteIndex + 1,
    site.title,
    site.url,
    site.capturedAt,
    site.coverage === 'complete' ? '完整' : site.coverage === 'partial' ? '部分' : '',
    site.text,
    site.notes ?? '',
    siteImages(site).length,
  ]);
  addSheet(
    sheets,
    '网页资料',
    ['网页序号', '标题', '网址', '保存时间', '覆盖范围', '网页正文', 'AI 解读与备注', '截图数'],
    websiteRows,
  );

  (profile.websites ?? []).forEach((site) => {
    siteImages(site).forEach((dataUrl, index) =>
      addEmbeddedImage(
        images,
        '网页资料',
        site.title + ' · ' + site.url,
        '网页截图 ' + (index + 1),
        dataUrl,
      ),
    );
  });

  const imageRows = images.map((image) => [
    image.number,
    image.source,
    image.item,
    image.description,
    image.bytes.length,
  ]);
  addSheet(
    sheets,
    '图片与网页截图',
    ['图片编号', '所属工作表', '关联条目', '图片用途', '文件大小（字节）', '缩略图'],
    imageRows,
  );
  return { sheets, images };
}

function safeCsvCell(value: string | number) {
  const text = String(value);
  const safe = /^[\s]*[=+@\-\t\r]/.test(text) ? "'" + text : text;
  return '"' + safe.replace(/"/g, '""') + '"';
}

function csvItem(sheet: ProfileExportSheet, record: (number | string)[]) {
  if (['旧版履历', '基本资料', '工作条件'].includes(sheet.name)) return String(record[0] ?? '');
  if (sheet.name === '网页资料')
    return [record[1], record[2]]
      .filter((value) => value !== undefined && String(value).trim())
      .map(String)
      .join(' · ');
  const childFields = educationLists[sheet.name];
  if (childFields) {
    const child = childFields
      .map((field, index) => String(record[index + 3] ?? '').trim())
      .find(Boolean);
    return [record[1], child].filter(Boolean).join(' · ');
  }
  return String(record[1] ?? record[0] ?? '');
}

function csvRows(profile: CandidateProfile) {
  const { sheets, images } = profileExportTables(profile);
  const rows: (string | number)[][] = [csvColumns];

  for (const sheet of sheets) {
    if (sheet.name === '图片与网页截图') {
      for (const image of images)
        rows.push(['图片资源', image.number, image.item, image.description, csvImageNotice]);
      continue;
    }
    for (const [rowIndex, record] of sheet.rows.entries()) {
      const item = csvItem(sheet, record);
      for (let column = 1; column < sheet.columns.length; column++) {
        const header = sheet.columns[column];
        let content: string | number = record[column] ?? '';
        if (header === '项目图片' && content) content = csvImageNotice;
        rows.push([sheet.name, rowIndex + 1, item, header, content]);
      }
    }
  }
  return rows;
}

export function makeProfileCsv(profile: CandidateProfile) {
  return (
    '\ufeff' +
    csvRows(profile)
      .map((row) => row.map(safeCsvCell).join(','))
      .join('\r\n') +
    '\r\n'
  );
}

function worksheetXml(sheet: ProfileExportSheet, imageSheet: boolean) {
  const headers = sheet.columns;
  const rows = expandRows(sheet.rows, headers.length);
  const lastColumn = columnName(headers.length - 1);
  const rowXml = [headers, ...rows]
    .map((row, rowIndex) => {
      const index = rowIndex + 1;
      const height = imageSheet && rowIndex > 0 ? ' ht="112" customHeight="1"' : '';
      const cells = row
        .map((value, columnIndex) => {
          const reference = columnName(columnIndex) + index;
          const style = rowIndex === 0 ? ' s="1"' : '';
          return (
            '<c r="' +
            reference +
            '" t="inlineStr"' +
            style +
            '><is><t xml:space="preserve">' +
            xml(String(value ?? '')) +
            '</t></is></c>'
          );
        })
        .join('');
      return '<row r="' + index + '"' + height + '>' + cells + '</row>';
    })
    .join('');
  const lastRow = Math.max(1, rows.length + 1);
  const widths = headers
    .map((header, index) => {
      const width =
        imageSheet && index === headers.length - 1
          ? 36
          : /正文|备注|内容/.test(header)
            ? 54
            : /链接|网址/.test(header)
              ? 38
              : 22;
      return (
        '<col min="' +
        (index + 1) +
        '" max="' +
        (index + 1) +
        '" width="' +
        width +
        '" customWidth="1"/>'
      );
    })
    .join('');
  const filter = rows.length ? '<autoFilter ref="A1:' + lastColumn + lastRow + '"/>' : '';
  return (
    prefix +
    '<worksheet xmlns="' +
    spreadsheet +
    '" xmlns:r="' +
    documentRelationships +
    '"><sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="30"/><cols>' +
    widths +
    '</cols><sheetData>' +
    rowXml +
    '</sheetData>' +
    filter +
    (imageSheet && rows.length ? '<drawing r:id="rId1"/>' : '') +
    '</worksheet>'
  );
}

function stylesXml() {
  return (
    prefix +
    '<styleSheet xmlns="' +
    spreadsheet +
    '"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF60467B"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'
  );
}

function pictureAnchor(image: ProfileExportImage, index: number) {
  const { width, height } = jpegDimensions(image.bytes);
  const scale = Math.min(2_286_000 / (width * 9525), 1_371_600 / (height * 9525));
  const cx = Math.max(1, Math.round(width * 9525 * scale));
  const cy = Math.max(1, Math.round(height * 9525 * scale));
  const row = index + 1;
  const name = 'image' + image.number + '.jpg';
  return (
    '<xdr:oneCellAnchor><xdr:from><xdr:col>5</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>' +
    row +
    '</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext cx="' +
    cx +
    '" cy="' +
    cy +
    '"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="' +
    image.number +
    '" name="' +
    name +
    '" descr="' +
    xml(image.description + ' · ' + image.item) +
    '"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId' +
    image.number +
    '"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' +
    cx +
    '" cy="' +
    cy +
    '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:ln><a:noFill/></a:ln></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>'
  );
}

export function makeProfileXlsx(profile: CandidateProfile) {
  const { sheets, images } = profileExportTables(profile);
  const worksheetList = sheets.map((sheet, index) => ({
    ...sheet,
    index: index + 1,
    name: sheet.name.replace(/[\\/*?:\[\]]/g, '_').slice(0, 31),
  }));
  const workbookSheets = worksheetList
    .map(
      ({ name, index }) =>
        '<sheet name="' + xml(name) + '" sheetId="' + index + '" r:id="rId' + index + '"/>',
    )
    .join('');
  const workbookRelationships = [
    ...worksheetList.map(
      ({ index }) =>
        '<Relationship Id="rId' +
        index +
        '" Type="' +
        documentRelationships +
        '/worksheet" Target="worksheets/sheet' +
        index +
        '.xml"/>',
    ),
    '<Relationship Id="rId' +
      (worksheetList.length + 1) +
      '" Type="' +
      documentRelationships +
      '/styles" Target="styles.xml"/>',
  ].join('');
  const entries: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(
      prefix +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        worksheetList
          .map(
            ({ index }) =>
              '<Override PartName="/xl/worksheets/sheet' +
              index +
              '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>',
          )
          .join('') +
        (images.length
          ? '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>'
          : '') +
        '</Types>',
    ),
    '_rels/.rels': strToU8(
      prefix +
        '<Relationships xmlns="' +
        packageRelationships +
        '"><Relationship Id="rId1" Type="' +
        documentRelationships +
        '/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    ),
    'xl/workbook.xml': strToU8(
      prefix +
        '<workbook xmlns="' +
        spreadsheet +
        '" xmlns:r="' +
        documentRelationships +
        '"><sheets>' +
        workbookSheets +
        '</sheets><calcPr calcId="0" fullCalcOnLoad="1"/></workbook>',
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      prefix +
        '<Relationships xmlns="' +
        packageRelationships +
        '">' +
        workbookRelationships +
        '</Relationships>',
    ),
    'xl/styles.xml': strToU8(stylesXml()),
  };

  for (const sheet of worksheetList) {
    entries['xl/worksheets/sheet' + sheet.index + '.xml'] = strToU8(
      worksheetXml(sheet, sheet.name === '图片与网页截图'),
    );
  }
  if (images.length) {
    const imageSheet = worksheetList.find((sheet) => sheet.name === '图片与网页截图')!;
    entries['xl/worksheets/_rels/sheet' + imageSheet.index + '.xml.rels'] = strToU8(
      prefix +
        '<Relationships xmlns="' +
        packageRelationships +
        '"><Relationship Id="rId1" Type="' +
        documentRelationships +
        '/drawing" Target="../drawings/drawing1.xml"/></Relationships>',
    );
    entries['xl/drawings/drawing1.xml'] = strToU8(
      prefix +
        '<xdr:wsDr xmlns:xdr="' +
        drawing +
        '" xmlns:a="' +
        drawingMain +
        '" xmlns:r="' +
        documentRelationships +
        '">' +
        images.map(pictureAnchor).join('') +
        '</xdr:wsDr>',
    );
    entries['xl/drawings/_rels/drawing1.xml.rels'] = strToU8(
      prefix +
        '<Relationships xmlns="' +
        packageRelationships +
        '">' +
        images
          .map(
            (image) =>
              '<Relationship Id="rId' +
              image.number +
              '" Type="' +
              embeddedPicture +
              '" Target="../media/image' +
              image.number +
              '.jpg"/>',
          )
          .join('') +
        '</Relationships>',
    );
    images.forEach((image) => {
      entries['xl/media/image' + image.number + '.jpg'] = image.bytes;
    });
  }

  return zipSync(entries, { level: 6 });
}

export function isProfileExportFormat(value: unknown): value is 'csv' | 'xlsx' {
  return value === 'csv' || value === 'xlsx';
}

export function profileExportFilename(format: 'csv' | 'xlsx') {
  return '个人履历.' + format;
}
