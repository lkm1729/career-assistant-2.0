import { test, expect, _electron as electron } from '@playwright/test';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { captureWindow } from './capture-window';
import { DatabaseSync } from 'node:sqlite';
import { WorkspaceStore } from '../electron/workspace-store';
import { initialProfile } from '../shared/candidate-profile';
const require = createRequire(import.meta.url);
async function launch(dir: string) {
  const env = { ...process.env, CAREER_TEST_DATA: dir, CAREER_TEST_MODE: '1' };
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  delete (env as NodeJS.ProcessEnv).CAREER_DEV_URL;
  const app = await electron.launch({ executablePath: require('electron'), args: ['.'], env });
  const page = await app.firstWindow();
  await expect(page.getByLabel('职缺链接', { exact: true })).toBeVisible();
  return { app, page };
}
test('manual review survives restart, explicit transfers reach the right pages, A4 output is one page', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ca2-intake-'));
  let { app, page } = await launch(dir);
  try {
    const url = 'https://jobs.example.com/job/17';
    await page.getByLabel('职缺链接', { exact: true }).fill(url);
    await page.getByRole('button', { name: '粘贴或编辑正文' }).click();
    await page.getByLabel('职位名称', { exact: true }).fill('Analyst');
    await page.getByLabel('公司名称', { exact: true }).fill('Demo');
    await page.getByLabel('职缺原文').fill('Analyse market trends and prepare monthly reports.');
    await expect(page.locator('#user-prompt')).toHaveCount(0);
    await app.close();
    ({ app, page } = await launch(dir));
    await expect(page.getByLabel('公司名称', { exact: true })).toHaveValue('Demo');
    await page.getByRole('button', { name: '保存职缺内容' }).click();
    await page.getByRole('button', { name: '个人履历', exact: true }).click();
    const sharing = page.getByRole('checkbox', { name: '允许在求职工作台引用个人履历' });
    await expect(sharing).not.toBeChecked();
    await page.getByRole('button', { name: '添加联系方式' }).click();
    await page.getByRole('textbox', { name: '联系方式', exact: true }).fill('Private contact');
    await page.getByRole('button', { name: '教育经历', exact: true }).click();
    await page.getByRole('button', { name: '添加教育经历' }).click();
    await page.getByLabel('院校名称').fill('Demo College');
    await page.getByText('课程、课内外经历、奖项与证书', { exact: true }).click();
    await page.locator('.nested-records > summary').filter({hasText:'修读课程'}).click();
    await page.getByRole('button', { name: '添加修读课程' }).click();
    await page.getByLabel('课程名称').fill('Statistics');
    await page.getByRole('button', { name: '工作经历', exact: true }).click();
    await page.getByRole('button', { name: '添加工作经历' }).click();
    await page.getByLabel('工作内容').fill('Built a monthly dashboard in Excel.');
    await page.getByRole('button', { name: '空缺评估', exact: true }).click();
    await expect(page.getByRole('button', { name: '引用个人履历' })).toBeDisabled();
    await page.getByRole('button', { name: '个人履历', exact: true }).click();
    await sharing.check();
    await page.getByRole('button', { name: '空缺评估', exact: true }).click();
    await app.close();
    ({ app, page } = await launch(dir));
    await page.getByRole('button', { name: '引用个人履历' }).click();
    await page.getByRole('button', {name:'全选履历栏目'}).click();
    await expect(page.locator('.profile-choice input:not(:checked)')).toHaveCount(0);
    await page.getByRole('button', {name:'取消全选'}).click();
    await expect(page.locator('.profile-choice input:checked')).toHaveCount(0);
    await page.getByRole('checkbox', { name: '教育经历', exact: true }).check();
    await expect(page.locator('.vacancy-snippet')).toContainText('Statistics');
    await page.getByRole('checkbox', { name: '教育经历', exact: true }).uncheck();
    await page.getByRole('checkbox', { name: '工作经历', exact: true }).check();
    await page.getByRole('button', { name: '追加到本页' }).click();
    await expect(page.getByLabel('匹配使用的简历正文')).toHaveValue(/Built a monthly dashboard/);
    await expect(page.getByLabel('匹配使用的简历正文')).not.toHaveValue(/Private contact/);
    await page.getByRole('button', { name: '决定申请，定制 CV' }).click();
    await page.getByRole('button', { name: '确认带入', exact: true }).click();
    await expect(page.locator('#user-prompt')).toHaveValue(/Built a monthly dashboard/);
    await expect(page.locator('#user-prompt')).not.toHaveValue(/Private contact|Analyse market trends/);
    await expect(page.getByLabel('职缺原文')).toHaveValue('Analyse market trends and prepare monthly reports.');
    await page.getByRole('button', { name: 'Markdown 编辑' }).click();
    await page
      .getByLabel('正文草稿')
      .fill('# 李明 / Ming Li\n\n## Experience\n\n- Built a monthly dashboard in Excel.');
    const dest = join(dir, 'CV.pdf');
    await app.evaluate(({ dialog }, file) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
    }, dest);
    await page.getByRole('button', { name: '简历美化/导出' }).click();
    await page.getByLabel('简历排版风格').selectOption('executive');
    await expect(page.locator('.word-layout img')).toBeVisible({timeout:45000});
    await expect(page.getByLabel('简历排版风格')).toHaveValue('executive');
    await page.getByRole('button', { name: '保存 PDF' }).click();
    await expect(page.getByRole('dialog')).toContainText('已导出 A4 PDF（1 页）');
    const pdf = await PDFDocument.load(readFileSync(dest));
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getPage(0).getWidth()).toBeGreaterThan(590);
    await page.getByRole('button', { name: '关闭对话框' }).click();
    await page.getByRole('button', { name: '用这版 CV 写求职信' }).click();
    await page.getByRole('button', { name: '确认带入', exact: true }).click();
    await expect(page.getByLabel('求职信使用的简历正文')).toHaveValue(/Built a monthly dashboard/);
    await expect(page.getByLabel('求职信使用的简历正文')).not.toHaveValue(/李明|Analyse market trends/);
    await expect(page.locator('#user-prompt')).toHaveValue('');
    expect(await page.evaluate(async ()=>(await window.career!.materials.list('letter')).filter(i=>i.selected && i.purpose==='job').map(i=>i.pages[0].text))).toEqual([expect.stringContaining('Analyse market trends')]);
    expect((await page.evaluate(() => window.career!.load())).workspaces.interview.prompt).toBe('');
  } finally {
    await app.close();
  }
});
test('upgraded profile is independent, recovers a failed save, and fits both themes', async ({}, info) => {
  const dir = mkdtempSync(join(tmpdir(), 'ca2-profile-upgrade-')),
    path = join(dir, 'workspace.sqlite');
  const store = new WorkspaceStore(path);
  store.saveProfile({ ...initialProfile, skills: 'Existing skills' });
  store.close();
  const db = new DatabaseSync(path);
  db.prepare('INSERT INTO preferences(id,payload) VALUES(1,?)').run(
    JSON.stringify({ activeTab: 'score', theme: 'light' }),
  );
  const { app, page } = await launch(dir);
  try {
    await expect(page.getByRole('heading', { name: '空缺评估', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: '简历评分', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: '个人履历', exact: true }).click();
    await expect(page.getByLabel('职缺链接')).toHaveCount(0);
    await page.getByText('Beta 1 已保存的履历文字', { exact: true }).click();
    const old = page.getByRole('textbox', { name: '技能与语言', exact: true });
    await expect(old).toHaveValue('Existing skills');
    await old.fill('');
    await old.fill('Updated skills');
    await expect(page.getByText('草稿已同步到本机')).toBeVisible();
    await page.waitForTimeout(500);
    db.exec(
      "CREATE TRIGGER test_fail_profile BEFORE INSERT ON candidate_profile BEGIN SELECT RAISE(FAIL,'fixture'); END",
    );
    await page.getByLabel('中文姓名').fill('示例用户');
    await expect(page.getByRole('button', { name: '保存失败，重试保存' })).toBeVisible();
    db.exec('DROP TRIGGER test_fail_profile');
    await page.getByRole('button', { name: '保存失败，重试保存' }).click();
    await expect
      .poll(() =>
        page.evaluate(async () => (await window.career!.profile.load()).details?.basic['中文姓名']),
      )
      .toBe('示例用户');
    await page.getByRole('button', { name: '项目与其他', exact: true }).click();
    await page.getByRole('button', { name: '添加个人项目' }).click();
    await page
      .getByLabel('项目图片')
      .setInputFiles({
        name: 'oversize.jpg',
        mimeType: 'image/jpeg',
        buffer: Buffer.alloc(12 * 1024 * 1024 + 1),
      });
    await expect(page.getByRole('alert')).toContainText('12 MiB');
    await page.getByRole('button', { name: '基本资料', exact: true }).click();
    for (const [theme, name, width] of [
      ['light', '浅色', 1160],
      ['dark', '深色', 860],
    ] as const) {
      await app.evaluate(
        ({ BrowserWindow }, w) => BrowserWindow.getAllWindows()[0].setSize(w, 780),
        width,
      );
      await page.getByRole('button', { name, exact: true }).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await page.evaluate(() => {window.scrollTo(0,0);return new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));});
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      await captureWindow(app, info.outputPath('profile-' + theme + '.png'));
    }
    await page.getByRole('button', { name: '空缺评估', exact: true }).click();
    await expect(page.getByRole('heading', { name: '空缺评估', exact: true })).toBeVisible();
    await page.evaluate(() => new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    await captureWindow(app, info.outputPath('vacancy-dark.png'));
    await expect(page.getByRole('button', { name: '引用个人履历' })).toBeDisabled();
  } finally {
    db.close();
    await app.close();
  }
});
test('isolated browser captures a dynamic job after manual continuation and clipboard OCR appends without writing to the system clipboard', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ca2-reader-'));
  const { app, page } = await launch(dir);
  try {
    // Serve fixture pages inside the guest Electron session only.
    await app.evaluate(({ app: desktop }) => {
      desktop.on('session-created', (s) => {
        s.protocol.handle(
          'https',
          (req) =>
            new Response(
              req.url.endsWith('/login')
                ? '<h1>Sign in</h1>'
                : '<h1>Coordinator</h1><main><div data-automation="advertiser-name">Demo Studio</div><div data-automation="jobAdDetails"></div></main><script>document.querySelector("[data-automation=jobAdDetails]").textContent="Responsibilities include coordinating projects and reporting on delivery every week.";</script>',
              { headers: { 'content-type': 'text/html' } },
            ),
        );
      });
    });
    await page.getByLabel('职缺链接', { exact: true }).fill('https://example.com/job/193');
    await page.getByRole('button', { name: '打开内置浏览器' }).click();
    await expect.poll(() => app.windows().length).toBe(2);
    const guest = app.windows().find((w) => w !== page)!;
    await expect(guest.locator('h1')).toHaveText('Coordinator');
    expect(await guest.evaluate(() => 'career' in window)).toBe(false);
    await page.getByRole('button', { name: '继续读取', exact: true }).click();
    await expect(page.getByLabel('职缺原文')).toHaveValue(/coordinating projects/);
    const encoded = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 1000;
      c.height = 130;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.fillStyle = '#000';
      ctx.font = '46px Arial';
      ctx.fillText('Excel reporting required', 20, 85);
      return c.toDataURL('image/png').split(',')[1];
    });
    await app.evaluate(({ clipboard, ClipboardItem }, png) => {
      Object.defineProperty(clipboard, 'read', {
        value: async () => [
          new ClipboardItem({
            'image/png': new Blob([Uint8Array.from(Buffer.from(png, 'base64'))], {
              type: 'image/png',
            }),
          }),
        ],
      });
    }, encoded);
    await page.getByRole('button', { name: '粘贴截图识别' }).click();
    await expect(page.getByLabel('职缺原文')).toHaveValue(
      /coordinating projects[\s\S]*Excel reporting/i,
      { timeout: 90000 },
    );
  } finally {
    await app.close();
  }
});
test('JIJIS visible detail after login: card sections survive asynchronous rendering and exclude account/application content', async () => {
  const { app, page } = await launch(mkdtempSync(join(tmpdir(), 'ca2-jijis-')));
  try {
    await app.evaluate(({ app: desktop }) => {
      desktop.on('session-created', (s) =>
        s.protocol.handle(
          'https',
          (req) =>
            new Response(
              req.url.endsWith('/login')
                ? '<h1>Login</h1><form>Sign in</form>'
                : '<nav>My account</nav><div id="root"><div id="details"><div><h1>Research Officer</h1></div><div><h2>About Sample Institute</h2></div><div id="posting"></div><div><h2>Application Methods</h2><p>Private applicant address</p></div></div><h1>Related Job results</h1></div>',
              { headers: { 'content-type': 'text/html' } },
            ),
        ),
      );
    });
    await page
      .getByLabel('职缺链接', { exact: true })
      .fill('https://www.jijis.org.hk/job-search/view/123457');
    await page.getByRole('button', { name: '打开内置浏览器' }).click();
    await expect.poll(() => app.windows().length).toBe(2);
    const guest = app.windows().find((w) => w !== page)!;
    await expect(guest.locator('#details h1')).toHaveText('Research Officer');
    await guest.evaluate(() => {
      sessionStorage.setItem('test-login', 'active');
    });
    for (const path of ['/login', '/job-search/view/123458']) {
      await guest.goto('https://www.jijis.org.hk' + path);
      await page.getByRole('button', { name: '继续读取', exact: true }).click();
      await expect(
        page.getByRole('status').filter({ hasText: '回到原来的职缺详情' }),
      ).toBeVisible();
      await expect(page.getByLabel('职缺原文')).toHaveValue('');
    }
    await page.getByRole('button', { name: '返回原职缺' }).click();
    await expect(guest).toHaveURL(/\/123457$/);
    expect(await guest.evaluate(() => sessionStorage.getItem('test-login'))).toBe('active');
    await guest.evaluate(() => {
      setTimeout(() => {
        document.querySelector('#posting')!.innerHTML =
          '<div><h2>Job Description</h2><div>Coordinate field research, prepare reports and maintain project documentation.</div></div><div><h2>Skills &amp; Requirements</h2><div>Strong communication and research skills.</div></div>';
      }, 700);
    });
    await page.getByRole('button', { name: '继续读取', exact: true }).click();
    await expect(page.getByLabel('职缺原文')).toHaveValue(
      /Coordinate field research[\s\S]*Strong communication/,
      { timeout: 8000 },
    );
    await expect(page.getByLabel('公司名称', { exact: true })).toHaveValue('Sample Institute');
    await expect(page.getByLabel('职缺原文')).not.toHaveValue(
      /My account|Private applicant|Related Job results/,
    );
    await expect(page.locator('#user-prompt')).toHaveCount(0);
  } finally {
    await app.close();
  }
});
