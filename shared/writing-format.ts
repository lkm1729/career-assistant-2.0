import { fromMarkdown } from 'mdast-util-from-markdown';
import type { Paragraph, PhrasingContent } from 'mdast';

export const cvWritingDirections = [
  '默认按一页 A4、正文 10 pt、行距 1.15× 撰写。用户明确要求长版时遵循其要求。',
  '一页版用单栏 ATS 标准标题，保留约 3–5 个栏目、2–3 项最相关经历，每项 1–2 条 CAR 要点（挑战、行动、可核实的结果）。将每条控制在一至两行。',
  '根据已确认的目标岗位裁剪经历，用 Challenge、本人 Action 和有证据的 Result 组织要点。只在履历能佐证时自然使用职位描述中的关键字和常用缩写。量化成果须能追溯到输入，没有数字时描述可核实的定性结果。',
  '技能可按精通、熟练、基础分级。能独立交付的技能才列为熟练，精通应有深度实践佐证。没有证据的等级省略，也不为凑数量添加技能。',
  '若提供明确的目标职位，在姓名或联系信息下按生成语言写「目标职位：岗位名」或「Target Position: job title」。也可在 Summary 以 Seeking the … role to … 结合真实经历说明目标，两种写法择一。没有明确目标时保留通用简历。',
  '姓名、联系方式等个人基本资料之后直接接 Profile、Introduction、Summary 或个人简介标题，不插入 Markdown 分隔线。章节标题已带线条的版式也无需额外分隔线。',
  '先选材再成稿。中文正文约 450–650 字，英文约 280–360 词，避免把全部履历逐条搬入；有依据的关键信息优先。把重复或次要说明留在正文外。',
  '用 Markdown **粗体** 写学校名称、学位和工作职位等次标题；日期、地点和说明保持常规字重。邮箱和个人网页沿用用户给出的真实地址，可使用 Markdown 链接。',
].join('\n');

export const letterWritingDirections =
  '在信件正文首次提及实际申请的目标岗位时，用 Markdown **粗体** 仅标出岗位名称；保留其他段落和局部强调。';

const cvIntroHeading = /^(?:(?:(?:professional|career|personal|executive|candidate)\s+)?(?:profile|introduction|summary|objective)(?: statement)?|(?:(?:个人|個人|职业|職業|专业|專業|求职|求職)?(?:简介|簡介|摘要|概况|概況|概述|概要|概覽|概览|自我介绍|自我介紹)|(?:求职|求職)目标|(?:求职|求職)目標))[:：]?$/i;
const cvContactHeading = /^(?:contact(?: (?:details|information))?|(?:个人|個人)(?:基本)?(?:资料|資料|信息|資訊)|联系方式|聯絡方式|聯繫方式)[:：]?$/i;
export const isCvIntroHeading = (text: string) => cvIntroHeading.test(text.trim());
export const isCvContactHeading = (text: string) => cvContactHeading.test(text.trim());

/** Omit top-level Markdown dividers between the contact header and the first profile section. */
export function withoutCvIntroRule(markdown: string): string {
  if (!/^[ \t]{0,3}(?:[-*_][ \t]*){3,}\r?$/m.test(markdown)) return markdown;
  const blocks = fromMarkdown(markdown).children;
  const headingText = (nodes: PhrasingContent[]): string => nodes.map(node =>
    'value' in node ? node.value : 'children' in node ? headingText(node.children) : '',
  ).join('');
  let header = false;
  for (const [index, block] of blocks.entries()) {
    if (block.type === 'thematicBreak' || block.type === 'definition') continue;
    if (block.type === 'paragraph' || block.type === 'list' || block.type === 'blockquote') {
      header = true;
      continue;
    }
    if (block.type !== 'heading') break;
    const title = headingText(block.children).trim();
    if (isCvIntroHeading(title)) {
      let first = index;
      while (blocks[first - 1]?.type === 'thematicBreak') first--;
      if (!header || first === index) break;
      const start = blocks[first].position?.start.offset;
      const end = blocks[index - 1].position?.end.offset;
      if (start === undefined || end === undefined) break;
      return markdown.slice(0, markdown.lastIndexOf('\n', start - 1) + 1) +
        markdown.slice(end).replace(/^[ \t]*\r?\n/, '');
    }
    if ((!header && block.depth === 1) || isCvContactHeading(title)) {
      header = true;
      continue;
    }
    break;
  }
  return markdown;
}

/** Keep the role supplied by the selected posting; a generic CV needs no label. */
export function addCvTarget(markdown:string, title:string | undefined, language:'en'|'zh'){
  const role=title?.trim();
  if(!role || role.length>240 || /[\r\n]/.test(role)) return markdown;
  const intro=markdown.split(/^\s*##\s+(?!summary|profile|objective|摘要|简介|求职目标)/im,1)[0];
  if(/(?:目标职位|目标岗位|Target (?:Position|Role))\s*[:：]/i.test(intro) ||
    intro.toLowerCase().includes(role.toLowerCase()) && /seeking|applying for|申请|应聘|寻求/i.test(intro))
    return markdown;
  const literalRole=role.replace(/[\\*_`[\]<>~#|]/g,'\\$&');
  const line=(language==='en' ? 'Target Position: ' : '目标职位：')+literalRole;
  const heading=/^#(?!#)\s+[^\r\n]+/m.exec(markdown);
  if(!heading)return line+'\n\n'+markdown;
  const at=heading.index+heading[0].length;
  return markdown.slice(0,at)+'\n\n'+line+markdown.slice(at);
}

/** Some models use a plain stand-alone entry under Education/Experience. Style the label,
 * not the accompanying date, city or achievements. Source offsets preserve the author's Markdown. */
export function emphasizeCvEntries(markdown: string): string {
  let section: 'education' | 'work' | undefined;
  const marks: { start: number; end: number }[] = [];
  for (const block of fromMarkdown(markdown).children) {
    if (block.type === 'heading' && block.depth <= 2) {
      const title = block.children
        .map((n) => ('value' in n ? n.value : ''))
        .join('')
        .trim();
      section =
        /^(?:(?:education(?:al)?(?: background| qualifications)?|academic (?:background|qualifications))|(?:教育|學歷|学历)(?:背景|经历|經歷)?)$/i.test(
          title,
        )
          ? 'education'
          : /^(?:(?:(?:professional|work|relevant|internship) )?experience|employment history|(?:工作|实习|實習|专业|專業)(?:经历|经验|經歷|經驗))$/i.test(
                title,
              )
            ? 'work'
            : undefined;
      continue;
    }
    if (
      !section ||
      block.type !== 'paragraph' ||
      block.children.some((n) => !['text', 'strong'].includes(n.type))
    )
      continue;
    const offset = block.position?.start.offset;
    if (offset === undefined) continue;
    const line = markdown.slice(offset, block.position!.end.offset);
    if (line.length > 230 || /[\r\n]/.test(line)) continue;
    for (const cell of line.matchAll(/[^|｜·•–—]+/g)) {
      const value = cell[0].trim();
      if (!value || value.length > 95 || /[*_`<>\[\]\\。；;!?！？]/.test(value)) continue;
      const recognizable =
        section === 'education'
          ? /(?:\b(?:university|college|polytechnic|bachelor|master|doctorate|diploma|ph\.?d\.?|(?:b|m)\.?sc\.?|b\.?a\.?|m\.?a\.?|mba)\b|大学|大學|学院|學院|学士|學士|硕士|碩士|博士)/i
          : /(?:\b(?:assistant|analyst|associate|coordinator|designer|director|engineer|intern|lead|manager|officer|researcher|specialist|supervisor)(?:\s*\([^()]*\))?$|(?:助理|经理|經理|工程师|工程師|专员|專員|實習生|实习生|设计师|設計師|分析师|分析師|總監|总监)$)/i;
      if (
        !recognizable.test(value) ||
        /^(?:(?:I|we|my|our|supported|worked|led|trained|assisted|managed|joined|studied|earned|obtained)\b|我|曾在|负责|負責|就读|就讀)/i.test(
          value,
        )
      )
        continue;
      const start = offset + cell.index + cell[0].indexOf(value);
      marks.push({ start, end: start + value.length });
    }
  }
  for (const { start, end } of marks.reverse()) {
    markdown =
      markdown.slice(0, start) + '**' + markdown.slice(start, end) + '**' + markdown.slice(end);
  }
  return markdown;
}

/** Apply the requested emphasis to model output only, for a known posting and a literal body mention. */
export function emphasizeTargetRole(markdown: string, title?: string): string {
  const role = title?.trim();
  if (!role || role.length > 240 || /[\n\r*_`<>\[\]\\]/.test(role)) return markdown;
  const root = fromMarkdown(markdown);
  const paragraphs = root.children.filter((n): n is Paragraph => n.type === 'paragraph');
  const visible = (nodes: PhrasingContent[]): string =>
    nodes
      .map((n) => ('children' in n ? visible(n.children) : 'value' in n ? n.value : ' '))
      .join('');
  const greeting = /^(?:Dear\b|To whom it may concern|尊敬的|敬爱的|敬愛的|致招聘|致人力)/i;
  const closing =
    /^(?:Sincerely\b|Yours (?:sincerely|faithfully|truly)\b|(?:Best|Kind|Warm) regards\b|Regards[,，\s]*$|此致|敬礼|敬禮)/i;
  const start = paragraphs.findIndex((p) => greeting.test(visible(p.children).trim()));
  const escapedRole = role.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // English titles must not match embedded words such as “Analyst” in “Analysts”.
  const target = new RegExp(
    (/^[a-z\d]/i.test(role) ? '(?<![a-z0-9])' : '') +
      escapedRole +
      (/[a-z\d]$/i.test(role) ? '(?![a-z0-9])' : ''),
    'i',
  );
  for (const p of paragraphs.slice(Math.max(start, 0))) {
    const line = visible(p.children).trim();
    if (closing.test(line)) break;
    // The salutation and the opening can also share one paragraph via a hard break.
    const greetingEnd = greeting.test(line) ? line.search(/[:：,，]\s|\n/) : -1;
    if (greeting.test(line) && greetingEnd < 0) continue;
    const after = greeting.test(line) ? (p.position?.start.offset ?? 0) + greetingEnd + 1 : 0;
    function find(
      nodes: PhrasingContent[],
      bold = false,
    ): { offset: number; length: number; bold: boolean } | undefined {
      for (const n of nodes) {
        if (n.type === 'emphasis' || n.type === 'strong') {
          const match = find(n.children, bold || n.type === 'strong');
          if (match) return match;
        } else if (
          n.type === 'text' &&
          n.position?.start.offset !== undefined &&
          n.position.end.offset !== undefined
        ) {
          const offset = Math.max(n.position.start.offset, after);
          const match = target.exec(markdown.slice(offset, n.position.end.offset));
          if (match) return { offset: offset + match.index, length: match[0].length, bold };
        }
      }
    }
    const match = find(p.children);
    if (match)
      return match.bold
        ? markdown
        : markdown.slice(0, match.offset) +
            '**' +
            markdown.slice(match.offset, match.offset + match.length) +
            '**' +
            markdown.slice(match.offset + match.length);
  }
  return markdown;
}
