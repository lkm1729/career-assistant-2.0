import {
  readDetails,
  type ProfileDetails,
  recordLists,
  basicFields,
  workingFields,
  fieldText,
  listText,
} from './profile-layout';
export const profileSections = {
  identity: '姓名与联系方式',
  education: '教育与资格',
  experience: '工作经历',
  projects: '项目与成果',
  skills: '技能与语言',
  preferences: '求职方向与工作条件',
} as const;
export type ProfileKey = keyof typeof profileSections;
export type CandidateProfile = Record<ProfileKey, string> & { details?: ProfileDetails; websites?: SiteSnapshot[] };
export const initialProfile: CandidateProfile = {
  identity: '',
  education: '',
  experience: '',
  projects: '',
  skills: '',
  preferences: '',
};
export function readProfile(value: unknown): CandidateProfile {
  if (!value || typeof value !== 'object') throw new Error('个人履历格式无效。');
  const profile = { ...initialProfile };
  for (const key of Object.keys(profileSections) as ProfileKey[]) {
    const text = (value as Record<string, unknown>)[key];
    if (typeof text !== 'string' || text.length > 18000)
      throw new Error('履历每栏最多 18,000 字符。');
    profile[key] = text;
  }
  if ('details' in value && value.details !== undefined)
    profile.details = readDetails(value.details);
  if ('websites' in value && value.websites !== undefined) {
    if (!Array.isArray(value.websites) || value.websites.length > 40 || JSON.stringify(value.websites).length > 16000000)
      throw Error('履历网站资料已超出容量，请先移除旧快照。');
    profile.websites = value.websites.map(readSiteSnapshot);
    if (new Set(profile.websites.map(s => s.url)).size !== profile.websites.length) throw Error('履历网站重复。');
  }
  return profile;
}
export function profileChoices(profile: CandidateProfile) {
  const result: { name: string; text: string }[] = [];
  const details = profile.details;
  if (details) {
    result.push({ name: '基本资料', text: fieldText(details.basic, basicFields) });
    result.push({ name: '工作条件', text: fieldText(details.basic, workingFields) });
    for (const [name, schema] of Object.entries(recordLists))
      result.push({ name, text: listText(details.lists[name] ?? [], schema) });
  }
  for (const key of Object.keys(profileSections) as ProfileKey[])
    if (profile[key])
      result.push({ name: '原有资料 · ' + profileSections[key], text: profile[key] });
  for (const site of profileWebsites(profile)) {
    const saved = profile.websites?.find(s => s.url === site.url);
    if (saved) result.push({name: '网站 · ' + site.name + ' · ' + site.url,
      text: [site.url, saved.coverage === 'partial' ? '网页快照仅覆盖部分页面。' : '', saved.text, saved.notes].filter(Boolean).join('\n\n')});
  }
  return result.filter((x) => x.text.trim());
}
export function profileWebsites(profile:CandidateProfile|null) {
  if (!profile?.details?.allowUse) return [];
  const lists=profile.details.lists;
  const rows=[
    ...(lists['个人网站']??[]).map(r=>({name:r.values['网站名称'],url:r.values['网址']?.trim()})),
    ...(lists['个人项目']??[]).map(r=>({name:r.values['项目名称'],url:r.values['网页链接']?.trim()})),
  ];
  const sites = new Map<string,{name:string;url:string}>();
  for (const row of rows) {
    const url = profileSiteUrl(row.url ?? '');
    if (url) sites.set(url,{name:row.name || new URL(url).hostname,url});
  }
  return [...sites.values()];
}
export function profileExcerpt(profile: CandidateProfile, selected: ProfileKey[]) {
  return (Object.keys(profileSections) as ProfileKey[])
    .filter((k) => selected.includes(k) && profile[k].trim())
    .map((k) => profileSections[k] + '\n' + profile[k].trim())
    .join('\n\n');
}

export interface SiteSnapshot {
  url: string;
  title: string;
  text: string;
  image?: string;
  extraImages?: string[];
  coverage?: 'complete' | 'partial';
  capturedAt: string;
  notes?: string;
}
export const maxSiteImages = 24;
export function siteImages(site: SiteSnapshot) {
  return site.image ? [site.image, ...(site.extraImages ?? [])] : [];
}
export function profileSiteUrl(value: string): string {
  try {
    let input = value.trim();
    if (/^www\./i.test(input)) input = 'https://' + input;
    const url = new URL(input);
    if (url.protocol === 'http:') url.protocol = 'https:';
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !url.hostname.includes('.') || input.length > 4096) return '';
    if (/(^|\.)linkedin\.com$/i.test(url.hostname)) {
      // A URL copied from a Chinese sentence can include its closing punctuation.
      url.pathname = url.pathname.replace(/(?:(?:%EF%BC%89|%E3%80%82)|[).,])+\/?$/i, '');
      if (!/^\/in\/[^/]+\/?$/i.test(url.pathname)) return '';
      url.search = '';
      url.pathname = url.pathname.replace(/\/$/,'');
    }
    url.hash = '';
    return url.href;
  } catch { return ''; }
}
export function readSiteSnapshot(value: unknown): SiteSnapshot {
  const s = value as SiteSnapshot;
  const validImage = (image:unknown) => typeof image === 'string' && image.length <= 2000000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(image);
  if (!s || typeof s.url !== 'string' || profileSiteUrl(s.url) !== s.url || !s.url ||
      typeof s.title !== 'string' || s.title.length > 240 ||
      typeof s.text !== 'string' || s.text.length > 85000 ||
      typeof s.capturedAt !== 'string' || !Number.isFinite(Date.parse(s.capturedAt)) ||
      (s.image !== undefined && !validImage(s.image)) ||
      (s.extraImages !== undefined && (!s.image || !Array.isArray(s.extraImages) || s.extraImages.length >= maxSiteImages || !s.extraImages.every(validImage))) ||
      (s.coverage !== undefined && !['complete','partial'].includes(s.coverage)) ||
      (!s.text.trim() && !s.image) || (s.notes !== undefined && (typeof s.notes !== 'string' || s.notes.length > 85000))) throw Error('履历网站快照格式无效。');
  return {url:s.url,title:s.title,text:s.text,capturedAt:s.capturedAt,...(s.image?{image:s.image}:{}),
    ...(s.extraImages?.length ? {extraImages:s.extraImages.slice()} : {}), ...(s.coverage ? {coverage:s.coverage} : {}), ...(s.notes?{notes:s.notes}:{})};
}
