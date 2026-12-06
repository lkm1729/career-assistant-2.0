import assert from 'node:assert/strict';
import { test } from 'node:test';
import { extractVacancyHtml } from '../electron/vacancy-extract';
import { readWeb } from '../electron/web-material';
import { vacancyInput, emptyVacancy } from '../shared/vacancy';
import { htmlForPrint } from '../shared/print-document';
import { WorkspaceStore } from '../electron/workspace-store';
import { initialProfile, profileExcerpt } from '../shared/candidate-profile';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseMatch } from '../shared/matching';
import { o3Legacy, o3Job, o3Resume } from './o3-fixture';
test('profile persists independently and applying one section does not copy contact info', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'career2-profile-')), 'test.db');
  let store = new WorkspaceStore(file);
  store.saveProfile({ ...initialProfile, identity: 'Contact A', experience: 'Job A' });
  store.close();
  store = new WorkspaceStore(file);
  assert.equal(profileExcerpt(store.loadProfile(), ['experience']), '工作经历\nJob A');
  assert.ok(!JSON.stringify(store.load()).includes('Contact A'));
  store.close();
});
test('category scores use validated requirement evidence and reject unknown categories', () => {
  const data = {
    ...o3Legacy,
    requirements: o3Legacy.requirements.map((r) => ({ ...r, category: 'skills' })),
  };
  assert.ok(
    parseMatch(JSON.stringify(data), o3Job, o3Resume).requirements.every(
      (r) => r.category === 'skills',
    ),
  );
  data.requirements[0].category = 'other';
  assert.throws(() => parseMatch(JSON.stringify(data), o3Job, o3Resume), /category/);
});
const url = 'https://jobs.example.com/job/193';
const body = 'Support customer training, prepare materials and coordinate programme delivery.';
const posting = {
  '@type': 'JobPosting',
  title: 'Coordinator',
  description: '<p>' + body + '</p>',
  hiringOrganization: { name: 'Studio' },
};
test('extracts one role from JSON-LD, ignoring unrelated page content', () => {
  const v = extractVacancyHtml(
    '<main>Other recommendations</main><script type="application/ld+json">' +
      JSON.stringify({ '@graph': [posting] }) +
      '</script>',
    url,
  );
  assert.deepEqual(v, { url, title: 'Coordinator', company: 'Studio', body });
});
test('rejects a login wall or a multi-role list', () => {
  assert.equal(
    extractVacancyHtml(
      '<main><h1>Sign in to view jobs</h1><form>Sign in to read new job recommendations and save searches.</form></main>',
      url,
    ),
    undefined,
  );
  assert.equal(
    extractVacancyHtml(
      '<script type="application/ld+json">' + JSON.stringify([posting, posting]) + '</script>',
      url,
    ),
    undefined,
  );
});
test('SEEK extraction keeps the ad, omits job recommendations and account details', async () => {
  const response = await readWeb(
    url,
    new AbortController().signal,
    {
      resolve: async () => ['1.1.1.1'],
      download: async () => ({
        status: 200,
        contentType: 'text/html',
        body:
          '<nav>Account</nav><h1 data-automation="job-detail-title">Coordinator</h1><a data-automation="advertiser-name">Studio</a><div data-automation="jobAdDetails">' +
          body +
          '</div><article>Other jobs</article>',
      }),
    },
    false,
    true,
  );
  assert.equal(response.text, body);
  assert.equal(response.vacancy?.company, 'Studio');
});
test('manual review supplies only selected role fields, never the raw source URL', () => {
  assert.equal(
    vacancyInput({ ...emptyVacancy, url, title: 'T', company: 'C', body }),
    '职位：T\n\n公司：C\n\n' + body,
  );
  assert.equal(vacancyInput({ ...emptyVacancy, url }), '');
});
test('printable text stays literal in the A4 document', () => {
  assert.ok(
    htmlForPrint([{ kind: 'p', text: '<note> & projects' }]).includes(
      '&lt;note&gt; &amp; projects',
    ),
  );
});
