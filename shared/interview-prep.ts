import type { Material } from './materials';

export const prepLayers = ['company', 'role', 'strategy'] as const;
export type PrepLayer = typeof prepLayers[number];
export interface PrepExcerpt {
  id: string;
  page: number;
  layer: PrepLayer;
  quote: string;
}
export interface PrepQuestion extends PrepExcerpt { question: string }
type Source = { id: string; page: number; name: string; url?: string; posting: boolean; text: string };

export function prepSources(job: string, items: Material[]): Source[] {
  const sources: Source[] = job.trim()
    ? [{ id: 'draft:interview', page: 1, name: '', posting: true, text: job }]
    : [];
  for (const item of items) {
    if (item.workspace !== 'interview' || item.purpose !== 'job' || !item.selected || item.status === 'failed') continue;
    for (const page of item.pages) {
      if (page.text.trim()) sources.push({
        id: item.id, page: page.number, name: item.sourceTitle || item.name,
        url: item.retrievedUrl || item.sourceUrl, posting: item.jobSource?.group === 'posting', text: page.text,
      });
    }
  }
  return sources;
}

const company = /关于我们|關於我們|成立|成[为為]|创立|創立|业务|業務|使命|总部|總部|推出|发布|發佈|融资|融資|任命|founded|established|headquarter|mission|our business|our customers|launched|announced|funding/i;
const strategy = /文化|战略|戰略|协作|協作|发展重心|發展重心|竞争|競爭|未来|未來|优先|優先|擴展|扩展|culture|strategy|strategic|collaborat|competitive|expansion|prioriti[sz]|mentorship|roadmap/i;
const role = /负责|負責|职责|職責|要求|必须|必須|熟悉|优先|優先|加分|能力|岗位|職位|responsib|require|must|prefer|experience|skill|proficien|your role|you will|desirabl/i;
export const preferredSkill = /加分|优先考虑|優先考慮|更佳|优先录用|優先錄用|优先资格|優先資格|preferred|nice.to.have|a plus|desirabl|advantageous/i;
export function suggestExcerpts(sources: Source[]): PrepExcerpt[] {
  const picks: PrepExcerpt[] = [];
  const counts = {company: 0, role: 0, strategy: 0};
  for (const source of sources) {
    // Keep literal substrings. Delimiters, accents and internal whitespace belong to the citation.
    for (const match of source.text.matchAll(/[^\n。！？!?]+?(?:[。！？!?]|\.(?=\s|$)|(?=\n|$))/gu)) {
      const quote = match[0].trim().slice(0, 360);
      if (quote.length < 6) continue;
      const layer = source.posting && role.test(quote) ? 'role'
        : strategy.test(quote) ? 'strategy' : company.test(quote) ? 'company' : undefined;
      if (!layer || counts[layer] >= 5 || picks.some(p => p.quote === quote && p.layer === layer)) continue;
      picks.push({id: source.id, page: source.page, layer, quote});
      counts[layer]++;
    }
  }
  return picks;
}

export function resolveExcerpt(pick: PrepExcerpt, sources: Source[]) {
  return sources.find(s => s.id === pick.id && s.page === pick.page && s.text.includes(pick.quote));
}

export function readPrepQuestions(value: unknown): PrepQuestion[] {
  if (!Array.isArray(value) || value.length > 4) throw Error('最多可保存四条面试反问。');
  return value.map(entry => {
    if (!entry || !prepLayers.includes(entry.layer) || typeof entry.id !== 'string' || !entry.id || entry.id.length > 128 ||
        !Number.isSafeInteger(entry.page) || entry.page < 1 || typeof entry.quote !== 'string' ||
        !entry.quote.trim() || entry.quote.length > 360 || typeof entry.question !== 'string' || entry.question.length > 1200)
      throw Error('面试反问草稿无效。');
    const {id, page, layer, quote, question} = entry;
    return {id, page, layer, quote, question};
  });
}
