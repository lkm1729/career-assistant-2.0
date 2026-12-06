import { parse, parseFragment, type DefaultTreeAdapterMap } from 'parse5';
import { emptyVacancy, vacancyLimits, type VacancyDraft } from '../shared/vacancy';

type Node = DefaultTreeAdapterMap['node'];
const excluded = new Set([
  'script',
  'style',
  'template',
  'noscript',
  'form',
  'input',
  'textarea',
  'select',
  'button',
  'nav',
  'header',
  'footer',
  'aside',
  'svg',
  'iframe',
]);
function children(node: Node): Node[] {
  return 'childNodes' in node ? node.childNodes : [];
}
function attr(node: Node, key: string) {
  return 'attrs' in node ? (node.attrs.find((a) => a.name === key)?.value ?? '') : '';
}
function cleanText(node: Node): string {
  const parts: string[] = [];
  const stack: Array<Node | string> = [node];
  while (stack.length) {
    const next = stack.pop()!;
    if (typeof next === 'string') {
      parts.push(next);
      continue;
    }
    if (next.nodeName === '#text' && 'value' in next) {
      parts.push(next.value.replace(/\s+/g, ' '));
      continue;
    }
    if (excluded.has(next.nodeName) || attr(next, 'aria-hidden') === 'true') continue;
    if (['br', 'p', 'li', 'div', 'section', 'h2', 'h3', 'h4'].includes(next.nodeName)) {
      parts.push('\n');
      stack.push('\n');
    }
    for (let i = children(next).length - 1; i >= 0; i--) stack.push(children(next)[i]);
  }
  return parts
    .join('')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n\s*/g, '\n')
    .trim();
}
const plain = (value: unknown) =>
  typeof value === 'string' ? cleanText(parseFragment(value)) : '';
const jobSignals =
  /responsibilit|qualification|requirements?|duties|what you.ll|what you will|about the role|job description|職責|职责|要求|任職|工作內容/i;
export interface PageFields {
  title: string;
  company: string;
  body: string;
  scripts: string[];
  ambiguous?: boolean;
  pendingSections?: boolean;
}
export function fromFields(fields: PageFields, url: string): VacancyDraft | undefined {
  const postings: Record<string, unknown>[] = [];
  for (const script of fields.scripts) {
    if (script.length > 500000) continue;
    let root: unknown;
    try {
      root = JSON.parse(script);
    } catch {
      continue;
    }
    const queue = [root];
    for (let i = 0; i < queue.length && i < 500; i++) {
      const item = queue[i];
      if (Array.isArray(item)) {
        queue.push(...item.slice(0, 500));
        continue;
      }
      if (!item || typeof item !== 'object') continue;
      const v = item as Record<string, unknown>;
      if ([v['@type']].flat().some((t) => typeof t === 'string' && /(?:^|\/)JobPosting$/.test(t)))
        postings.push(v);
      else if (Array.isArray(v['@graph'])) queue.push(...v['@graph'].slice(0, 500));
    }
  }
  if (postings.length > 1 || fields.ambiguous) return;
  const job = postings[0];
  const org = job?.hiringOrganization;
  const description = [
    plain(job?.description),
    plain(job?.responsibilities),
    plain(job?.qualifications),
  ]
    .filter(Boolean)
    .join('\n\n');
  const body = description || fields.body.trim();
  if (body.length < 40 || body.length > vacancyLimits.body) return;
  return {
    ...emptyVacancy,
    url,
    body,
    title: (plain(job?.title) || fields.title).trim().slice(0, 240),
    company: (
      plain(org && typeof org === 'object' && 'name' in org ? org.name : org) || fields.company
    )
      .trim()
      .slice(0, 240),
  };
}
export function extractVacancyHtml(html: string, url: string) {
  const fields: PageFields = { title: '', company: '', body: '', scripts: [] };
  const stack: Node[] = [parse(html)];
  let heading = '',
    title = '',
    article: Node | undefined,
    main: Node | undefined,
    bodyCount = 0,
    h1Count = 0;
  while (stack.length) {
    const node = stack.pop()!;
    const tag = node.nodeName;
    const data = attr(node, 'data-automation');
    const classes = attr(node, 'class').split(/\s+/);
    if (tag === 'script' && /ld\+json/i.test(attr(node, 'type')) && fields.scripts.length < 20) {
      fields.scripts.push(
        children(node)
          .map((n) => ('value' in n ? n.value : ''))
          .join(''),
      );
    }
    if (excluded.has(tag) || attr(node, 'aria-hidden') === 'true') continue;
    if (tag === 'title') title = cleanText(node);
    if (tag === 'h1') {
      h1Count++;
      heading ||= cleanText(node);
    }
    if (data === 'job-detail-title') fields.title = cleanText(node);
    if (data === 'advertiser-name' || classes.includes('topcard__org-name-link'))
      fields.company ||= cleanText(node);
    if (
      data === 'jobAdDetails' ||
      attr(node, 'id') === 'job-description' ||
      classes.includes('show-more-less-html__markup') ||
      attr(node, 'itemprop') === 'description'
    ) {
      const body = cleanText(node);
      if (body.length >= 40) {
        bodyCount++;
        fields.body ||= body;
      }
    }
    if (tag === 'article') article ||= node;
    if (tag === 'main') main ||= node;
    const nodes = children(node);
    for (let i = nodes.length - 1; i >= 0; i--) stack.push(nodes[i]);
  }
  fields.ambiguous = bodyCount > 1;
  fields.title ||= heading || title;
  if (!fields.body && h1Count === 1 && (article || main)) {
    const content = cleanText((article ?? main)!);
    if (jobSignals.test(content)) fields.body = content;
  }
  return fromFields(fields, url);
}
