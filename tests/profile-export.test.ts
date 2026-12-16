import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { makeProfileCsv, makeProfileXlsx, profileExportTables } from '../shared/profile-export';
import { initialProfile, type CandidateProfile } from '../shared/candidate-profile';

const image =
  'data:image/jpeg;base64,' +
  readFileSync(new URL('./fixtures/profile-export.jpg', import.meta.url)).toString('base64');

function fixture(): CandidateProfile {
  return {
    ...initialProfile,
    experience: 'Legacy employment\nSecond line',
    details: {
      allowUse: true,
      basic: { 中文姓名: '示例候选人', 出生日期: '2000-01', 接受工作日子: '周一、周三' },
      lists: {
        联系方式: [{ id: 'contact', values: { 类型: '电邮', 联系方式: 'candidate@example.test' } }],
        教育经历: [
          {
            id: 'education',
            values: { 院校名称: '示例大学', 学位: '理学士', 开始日期: '2020', 结束日期: '2024' },
            children: {
              课内外经历: [
                {
                  id: 'activity',
                  values: { 项目名称: '材料研究', 内容: '真实项目说明。'.repeat(2) },
                },
              ],
              奖项: [{ id: 'award', values: { 奖项名称: '优秀报告' } }],
            },
          },
        ],
        个人项目: [
          {
            id: 'project',
            values: { 项目名称: '测试项目', 项目内容: '可复核的成果', 项目图片: image },
          },
        ],
      },
    },
    websites: [
      {
        url: 'https://example.test/profile',
        title: '公开作品集',
        text: 'Project records and project context.',
        notes: 'Review notes.',
        coverage: 'complete',
        image,
        extraImages: [image],
        capturedAt: '2026-12-16T00:00:00.000Z',
      },
    ],
  };
}

test('CSV exports every profile section, repeated record, nested education item and website snapshot', () => {
  const csv = makeProfileCsv(fixture());

  assert.ok(csv.startsWith('\ufeff"资料类别","记录序号","所属条目","字段","内容"\r\n'));
  assert.ok(csv.includes('"基本资料","1","允许工作台引用","内容","是"'));
  assert.ok(csv.includes('"旧版履历","3","工作经历","内容","Legacy employment\nSecond line"'));
  assert.ok(csv.includes('"教育经历","1","示例大学","院校名称","示例大学"'));
  assert.ok(
    csv.includes('"课内外经历","1","示例大学 · 材料研究","内容","真实项目说明。真实项目说明。"'),
  );
  assert.ok(csv.includes('"个人项目","1","测试项目","项目图片","请导出 XLSX 查看内嵌图片"'));
  assert.ok(
    csv.includes(
      '"网页资料","1","公开作品集 · https://example.test/profile","网页正文","Project records and project context."',
    ),
  );
  assert.ok(
    csv.includes(
      '"图片资源","3","公开作品集 · https://example.test/profile","网页截图 2","请导出 XLSX 查看内嵌图片"',
    ),
  );
  const formula = makeProfileCsv({
    ...fixture(),
    identity: '=HYPERLINK("https://example.test","click")',
  });
  assert.ok(formula.includes("'=HYPERLINK("));
});

test('XLSX contains readable text tables, prevents formula execution, preserves images, and opens as a valid workbook', async () => {
  const packageBytes = makeProfileXlsx(fixture());
  const entries = unzipSync(packageBytes);
  const workbook = strFromU8(entries['xl/workbook.xml']);
  const relationships = strFromU8(entries['xl/_rels/workbook.xml.rels']);
  const sheets = Object.values(entries).filter((entry, index) =>
    Object.keys(entries)[index].startsWith('xl/worksheets/sheet'),
  );

  assert.match(workbook, /workbook/);
  assert.match(workbook, /旧版履历/);
  assert.match(strFromU8(entries['xl/worksheets/sheet1.xml']), /允许工作台引用/);
  assert.match(workbook, /课内外经历/);
  assert.match(workbook, /网页资料/);
  assert.match(workbook, /图片与网页截图/);
  assert.ok(
    sheets.every((sheet) => /<sheetView\b[^>]*workbookViewId="0"/.test(strFromU8(sheet))),
    'Each worksheet view must link to workbook view 0 so Excel can open the exported file.',
  );
  assert.match(relationships, /styles\.xml/);
  assert.equal(Object.keys(entries).filter((path) => path.startsWith('xl/media/')).length, 3);
  assert.ok(entries['xl/drawings/drawing1.xml']);
  assert.equal(
    (strFromU8(entries['xl/drawings/drawing1.xml']).match(/<xdr:pic>/g) ?? []).length,
    3,
  );
  assert.ok(strFromU8(sheets[0]).includes('t="inlineStr"'));
  assert.ok(!sheets.some((sheet) => /<f(?:\s|>)/.test(strFromU8(sheet))));
  const websiteSheet = Object.entries(entries).find(
    ([path, bytes]) =>
      path.startsWith('xl/worksheets/sheet') && strFromU8(bytes).includes('公开作品集'),
  )?.[1];
  assert.ok(websiteSheet);
  assert.ok(strFromU8(websiteSheet).includes('Project records and project context.'));
  const pictureSheet = strFromU8(
    Object.entries(entries).find(
      ([path, bytes]) =>
        path.startsWith('xl/worksheets/sheet') && strFromU8(bytes).includes('图片编号'),
    )![1],
  );
  for (const row of pictureSheet.matchAll(/<row\b[^>]*>(.*?)<\/row>/g)) {
    const references = [...row[1].matchAll(/<c r="([A-Z]+\d+)"/g)].map((match) => match[1]);
    assert.equal(new Set(references).size, references.length);
  }

  const clean = profileExportTables({
    ...fixture(),
    identity: '=HYPERLINK("https://example.test","click")',
  });
  assert.equal(clean.images.length, 3);
  assert.ok(
    clean.sheets.some((sheet) =>
      sheet.rows.flat().includes('=HYPERLINK("https://example.test","click")'),
    ),
  );

  assert.ok(packageBytes[0] === 0x50 && packageBytes[1] === 0x4b);
  assert.ok(unzipSync(packageBytes)['[Content_Types].xml']);
});

test('XLSX writes all user content as inline text and keeps long source text within cell limits', () => {
  const profile = fixture();
  const longText = 'Project context. '.repeat(2300);
  profile.websites![0].text = longText;

  const workbook = unzipSync(makeProfileXlsx(profile));
  const worksheetPath = Object.keys(workbook).find(
    (path) =>
      path.startsWith('xl/worksheets/sheet') && strFromU8(workbook[path]).includes('公开作品集'),
  );
  assert.ok(worksheetPath);
  const worksheet = strFromU8(workbook[worksheetPath]);

  assert.ok(worksheet.includes('Project context.'));
  assert.ok(worksheet.includes(longText.slice(0, 30000)));
  assert.ok(worksheet.includes(longText.slice(30000)));
  assert.ok(!worksheet.includes('<f>'));
});
