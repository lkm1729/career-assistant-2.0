export const canvaRedirect = 'http://127.0.0.1:43851/callback';
import { isPrintPreset, type PrintPreset } from './print-document';

export interface ResumeLayout {
  marginX?: number;
  marginY?: number;
  titleSize?: number;
  headingSize?: number;
  paragraphAfter?: number;
  headings?: HeadingFormat[];
  font?: string;
  size?: number;
  leading?: number;
  accent?: string;
  align?: 'left' | 'center';
  rule?: 'below' | 'left' | 'none' | 'above';
}
export interface HeadingFormat {
  text: string;
  size?: number;
  color?: string;
  align?: 'left'|'center'|'right';
  bold?: boolean;
  italic?: boolean;
  after?: number;
}
export const bodyTypography = {
  size: { min: 8, max: 24, step: 0.5 },
  leading: { min: 0.8, max: 3, step: 0.01 },
} as const;
export const sectionRule = { widthPt: 0.75, gapPt: 3 } as const;
/** A CV starts at the tested one-page settings. Letters retain their own template defaults. */
export function cvLayout(layout: ResumeLayout = {}): ResumeLayout {
  return {
    ...layout,
    size: layout.size ?? 10, leading: layout.leading ?? 1.15,
    marginX: layout.marginX ?? 15, marginY: layout.marginY ?? 13,
    titleSize: layout.titleSize ?? 17, headingSize: layout.headingSize ?? 12,
    paragraphAfter: layout.paragraphAfter ?? 2,
  };
}
/** Preserve every character and the selected body size / leading during local fitting. */
export function compactCvLayouts(layout: ResumeLayout): ResumeLayout[] {
  const v = cvLayout(layout);
  return [
    { marginX: 13, marginY: 11, titleSize: 16, headingSize: 11.5, paragraphAfter: 1.5 },
    { marginX: 10, marginY: 9, titleSize: 15, headingSize: 11, paragraphAfter: 1 },
  ].map(candidate => ({
    ...v,
    ...Object.fromEntries(Object.entries(candidate).map(([key, n]) =>
      [key, Math.min(n, v[key as keyof typeof candidate]!)])),
  }));
}
function bounded(value:unknown,min:number,max:number): value is number {
  return typeof value==='number' && Number.isFinite(value) && value>=min && value<=max;
}
function readHeading(value:unknown):HeadingFormat {
  const v=value as HeadingFormat;
  if (!v || typeof v.text!=='string' || !v.text.trim() || v.text.length>240 ||
    (v.size!==undefined && !bounded(v.size,9,36)) ||
    (v.after!==undefined && !bounded(v.after,0,24)) ||
    (v.color!==undefined && (typeof v.color!=='string' || !/^#[a-f0-9]{6}$/i.test(v.color))) ||
    (v.align!==undefined && !['left','right','center'].includes(v.align)) ||
    (v.bold!==undefined && typeof v.bold!=='boolean') || (v.italic!==undefined && typeof v.italic!=='boolean'))
    throw Error('Invalid heading format');
  return {text:v.text,size:v.size,color:v.color,align:v.align,bold:v.bold,italic:v.italic,after:v.after};
}
export interface DesignVersion {
  id: string;
  date: string;
  preset: PrintPreset;
  layout: ResumeLayout;
}
export function validFont(name: unknown): name is string {
  return typeof name === 'string' && /^[\p{L}\p{M}\p{N} ._()-]{1,100}$/u.test(name) && !!name.trim();
}
export function readLayout(value: unknown): ResumeLayout {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid layout');
  const v = value as ResumeLayout;
  if ((v.font !== undefined && !validFont(v.font)) ||
      (v.size !== undefined && !bounded(v.size, bodyTypography.size.min, bodyTypography.size.max)) ||
      (v.leading !== undefined && !bounded(v.leading, bodyTypography.leading.min, bodyTypography.leading.max)) ||
      (v.accent !== undefined && (typeof v.accent !== 'string' || !/^#[0-9a-f]{6}$/i.test(v.accent))) ||
      (v.align !== undefined && !['left','center'].includes(v.align)) ||
      (v.rule !== undefined && !['below','left','none','above'].includes(v.rule))) throw Error('Invalid layout');
  for(const [key,min,max] of [['marginX',8,30],['marginY',8,30],['titleSize',14,36],['headingSize',10,24],['paragraphAfter',0,24]] as const) {
    if(v[key]!==undefined && !bounded(v[key],min,max)) throw Error('Invalid layout dimension');
  }
  if(v.headings!==undefined && (!Array.isArray(v.headings)||v.headings.length>60)) throw Error('Invalid heading formats');
  return {marginX:v.marginX,marginY:v.marginY,titleSize:v.titleSize,headingSize:v.headingSize,paragraphAfter:v.paragraphAfter,headings:v.headings?.map(readHeading), font:v.font, size:v.size, leading:v.leading, accent:v.accent, align:v.align, rule:v.rule };
}
export function readDesignHistory(value: unknown): DesignVersion[] {
  if (!Array.isArray(value) || value.length > 40) throw Error('Invalid design history');
  return value.map(v => {
    if (!v || typeof v.id !== 'string' || !/^[a-zA-Z0-9-]{1,80}$/.test(v.id) ||
        !isPrintPreset(v.preset) || typeof v.date !== 'string' || v.date.length>40 || !Number.isFinite(Date.parse(v.date))) throw Error('Invalid design version');
    return {id:v.id, date:v.date, preset:v.preset, layout:readLayout(v.layout)};
  });
}
export function resolveLayout(preset: PrintPreset, input: unknown = {}) {
  const v = readLayout(input);
  const palette = {traditional:'#202539',technology:'#244e70',minimal:'#282828',executive:'#503d32',scientific:'#18252e'};
  const serif = preset === 'scientific';
  const body = v.font || (serif ? 'Cambria' : 'Calibri');
  return {
    marginX:v.marginX??17, marginY:v.marginY??15, titleSize:v.titleSize??19, headingSize:v.headingSize??13, paragraphAfter:v.paragraphAfter??4.5, headings:v.headings??[],
    body, heading:v.font || (preset==='executive' ? 'Georgia' : body),
    eastAsia: v.font || (serif || preset==='executive' ? 'SimSun' : 'Microsoft YaHei'),
    // Word stores body sizes in half-points and automatic line spacing in 240ths of a line.
    size: Math.round((v.size ?? 11) * 2) / 2,
    leading: Math.round((v.leading ?? (preset==='minimal' ? 1.42 : 1.36)) * 240) / 240,
    accent:v.accent ?? palette[preset], align:v.align ?? 'left',
    rule:v.rule ?? ({technology:'left',scientific:'above',minimal:'none',executive:'below',traditional:'below'} as const)[preset],
  };
}
export type DesignRequest = {revision:string; preset:PrintPreset; layout:ResumeLayout; brief:string; headings?:string[]; localBlocks?:import('./print-document').PrintBlock[]; referenceId?:string};
export type StyleReference = {id:string; name:string; image:string};
