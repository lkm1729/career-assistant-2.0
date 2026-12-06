import { test, expect } from '@playwright/test';
import { emptyCapabilities, emptyParameters } from '../shared/models';
import { responsesFixture } from './responses-fixture';
import { singleLanguageBoard, fixturePracticeAnswer } from './interview-board-fixture';
import { dataDir, launch } from './o7-web-fixture';

test('practise a complete interview board and a contextual follow-up through the desktop', async () => {
  let response = JSON.stringify(singleLanguageBoard());
  const mock = await responsesFixture(() => response);
  const { app, page } = await launch(dataDir());
  try {
    await page.evaluate(
      async ({ baseUrl, capabilities, parameterSupport }) => {
        const api = window.career!;
        const p = await api.ai.registry.saveProvider({
          name: 'Local mock',
          baseUrl,
          apiKey: 'FAKE-KEY',
          protocol: 'chat-completions',
        });
        if (!p.ok) throw Error(p.message);
        const m = await api.ai.registry.saveModel({
          providerId: p.catalog.providers.at(-1)!.id,
          name: 'Mock model',
          modelId: 'fixture',
          protocol: 'inherit',
          capabilities,
          parameterSupport,
          parameters: {},
        });
        if (!m.ok) throw Error(m.message);
        const selected = await api.ai.registry.selectModel(
          'interview',
          m.catalog.models.at(-1)!.id,
          {},
          m.catalog.pages.interview.revision,
        );
        if (!selected.ok) throw Error(selected.message);
        const job = await api.materials.importText('interview', 'job', {
          title: 'Engineer role',
          text: 'Research engineer. Collaborate with scientists.',
          jobSource: { group: 'posting', tag: 'Role' },
        });
        if (!job.ok) throw Error(job.diagnostic.message);
        const src = job.items.at(-1)!;
        if (!src.selected) await api.materials.select('interview', src.id, src.revision, true);
      },
      {
        baseUrl: mock.baseUrl,
        capabilities: emptyCapabilities(),
        parameterSupport: emptyParameters(),
      },
    );
    await page.reload();
    await page
      .getByRole('navigation')
      .getByRole('button', { name: /面试工作台/ })
      .click();
    await page.getByLabel('面试使用的简历详情').fill('I reviewed simulations with my teammate.');
    await page.getByRole('button', { name: '生成面试工作台', exact: true }).click();
    const confirm = page.getByRole('dialog', { name: '确认发送面试资料' });
    await expect(confirm).toContainText('20–25');
    await confirm.getByRole('button', { name: '确认发送并生成' }).click();
    const intel = page.getByRole('region', { name: '三层公司情报网' });
    await expect(intel.getByRole('heading', { level: 4 })).toHaveCount(3);
    await expect(intel.getByRole('heading', { name: '基础情报 · 公司概况与业务' })).toBeVisible();
    await expect(page.locator('.practice-board .title-trail')).toHaveCount(3);
    await expect(intel.locator('.board-ink').first()).toHaveCSS('animation-name','board-ink');
    await expect(intel.locator('.board-ink').first()).toHaveCSS('animation-duration','3.8s');
    await expect(page.locator('.board-topic .board-ink-blue').first()).toHaveCSS('animation-duration','3.8s');
    await expect(page.locator('.board-closing .board-ink').first()).toHaveCSS('animation-duration','3.8s');
    await expect(page.locator('.practice-board .trail-tip').first()).toHaveCSS('animation-duration','5.5s');
    await page.emulateMedia({reducedMotion:'reduce'});
    await expect(intel.locator('.board-ink').first()).toHaveCSS('animation-name','none');
    await expect(page.locator('.practice-board .trail-tip').first()).toHaveCSS('animation-name','none');
    await page.emulateMedia({reducedMotion:'no-preference'});
    await expect(page.locator('#user-prompt')).toHaveCount(0);
    const topics = page.locator('.board-topic');
    await expect(topics).toHaveCount(22);
    await expect(page.getByRole('region', { name: '向面试官提问' }).locator('article')).toHaveCount(
      3,
    );
    await topics.first().locator('summary').click();
    await expect(topics.first().getByRole('button',{name:/编辑问题|编辑回答|在此题前插入|移除|上移|下移/})).toHaveCount(0);
    const edit = page.getByRole('dialog');
    await expect(topics.first().locator('.board-followup .interview-answer').first()).toHaveText(fixturePracticeAnswer.zh);
    await expect(page.locator('.practice-board [draggable="true"]')).toHaveCount(0);
    await expect(page.locator('.board-closing button')).toHaveCount(0);
    const update=page.getByRole('button',{name:/问答更新/});
    await expect(update).toBeDisabled();
    await topics.first().getByRole('button',{name:'添加追问',exact:true}).click();
    await edit.getByLabel('中文',{exact:true}).fill('我负责的校验是什么？');
    await edit.getByRole('button',{name:'保存',exact:true}).click();
    await page.getByRole('button',{name:'添加主问题',exact:true}).click();
    await edit.getByLabel('中文',{exact:true}).fill('请说明一次团队协作。');
    await edit.getByRole('button',{name:'保存',exact:true}).click();
    await expect(update).toContainText('2');
    await update.click();
    await confirm.locator('.practice-context summary').click();
    await expect(confirm).toContainText(fixturePracticeAnswer.zh);
    await confirm.getByRole('button',{name:'返回修改'}).click();
    expect(mock.requests).toHaveLength(1);
    await update.click();
    const ids=await page.evaluate(async()=>{
      const board=(await window.career!.interview.history())[0].board!;
      return board.topics.flatMap(t=>[t,...t.followUps]).filter(q=>!q.answer).map(q=>q.id);
    });
    response=JSON.stringify({answers:ids.map(id=>({id,answer:'新题的参考回答。'}))});
    await confirm.getByRole('button',{name:'确认发送并回答'}).click();
    await expect(update).toBeDisabled();
    await page.reload();
    await expect(topics).toHaveCount(23);
    await topics.first().locator('summary').click();
    await expect(topics.first().locator('.board-followup .interview-answer').last()).toHaveText('新题的参考回答。');
    await expect(topics.first().locator('.interview-answer').first()).toHaveText(fixturePracticeAnswer.zh);
    await topics.last().locator('summary').click();
    await expect(topics.last().locator('.interview-answer')).toHaveText('新题的参考回答。');
    expect(mock.requests).toHaveLength(2);
  } finally {
    await app.close();
    await mock.close();
  }
});
