export interface Field {
  name: string;
  type?: 'date' | 'long' | 'image' | 'path' | 'days' | 'hours';
  options?: string[];
}
const fields = (...names: string[]): Field[] => names.map((name) => ({ name }));
const date = (name: string): Field => ({ name, type: 'date' });
const long = (name: string): Field => ({ name, type: 'long' });
export const basicFields: Field[] = [
  ...fields('中文姓名', '英文姓名'),
  date('出生日期'),
  ...fields('居住地址', '国籍或地区', '居住资质'),
];
export const educationLists: Record<string, Field[]> = {
  课内外经历: [
    ...fields('项目名称'),
    long('内容'),
    ...fields('成绩'),
    date('开始日期'),
    date('结束日期'),
  ],
  修读课程: [...fields('课程编号', '课程名称'), long('课程内容'), ...fields('课程成绩', '学期')],
  奖项: [...fields('奖项名称','颁布机构'), long('奖项内容'), date('颁布日期')],
  证书: [...fields('证书名称','颁布机构'), long('证书内容'), date('颁布日期')],
};
export const recordLists: Record<string, Field[]> = {
  联系方式: fields('类型', '联系方式'),
  个人网站: fields('网站名称', '网址'),
  教育经历: [
    ...fields('院校名称', '学位', '主修科目', 'GPA', '院校地址'),
    date('开始日期'),
    date('结束日期'),
  ],
  工作经历: [
    ...fields('职位', '公司名称', '工作标签'),
    { name: '工作性质', options: ['全职', '兼职', '合约', '临时', '实习'] },
    date('开始日期'),
    date('结束日期'),
    long('工作内容'),
  ],
  个人能力: [
    ...fields('能力'),
    { name: '熟练度', options: ['专业', '高级', '进阶', '基本', '入门'] },
  ],
  语言能力: [
    ...fields('语言'),
    { name: '熟练度', options: ['母语', '商务会话', '流畅', '基本', '入门'] },
  ],
  个人项目: [
    ...fields('项目名称', '网页链接'),
    long('项目内容'),
    { name: '文件或文件夹路径', type: 'path' },
    { name: '项目图片', type: 'image' },
  ],
  个人爱好: [long('爱好内容')],
  个人期望薪资: [ ...fields('金额','币种'), {name:'计薪标准',options:['年薪','月薪','日薪','时薪']} ],
  求职方向: [long('求职方向内容')],
  其他内容: [...fields('标题'), long('内容')],
};
export const workingFields:Field[]=[{name:'最大接受通勤时间（小时）',type:'hours'},{name:'接受工作日子',type:'days'},{name:'接受工作时间'}];
export const weekdays=['周一','周二','周三','周四','周五','周六','周日'];
export interface Entry {
  id: string;
  values: Record<string, string>;
  children?: Record<string, Entry[]>;
}
export interface ProfileDetails {
  allowUse: boolean;
  basic: Record<string, string>;
  lists: Record<string, Entry[]>;
}
export const blankDetails = (): ProfileDetails => ({ allowUse: false, basic: {}, lists: {} });
function object(v: unknown): Record<string, unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('履历格式无效');
  return v as Record<string, unknown>;
}
function readValues(value: unknown, schema: Field[]) {
  const source = object(value),
    result: Record<string, string> = {};
  for (const field of schema) {
    const v = source[field.name];
    if (v === undefined) continue;
    if (typeof v !== 'string' || v.length > (field.type === 'image' ? 380000 : 18000))
      throw new Error('履历字段无效');
    if (field.type === 'image' && v && !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(v))
      throw new Error('图片格式无效');
    result[field.name] = v;
  }
  return result;
}
function readLists(value: unknown, schema: Record<string, Field[]>, nested: boolean) {
  const source = object(value),
    output: Record<string, Entry[]> = {};
  for (const [key, fields] of Object.entries(schema)) {
    if (source[key] === undefined) continue;
    const rows = source[key];
    if (!Array.isArray(rows) || rows.length > 150) throw new Error('每组最多 150 项');
    const ids = new Set();
    output[key] = rows.map((row) => {
      const item = object(row);
      if (typeof item.id !== 'string' || item.id.length > 100 || !item.id || ids.has(item.id))
        throw new Error('履历条目标识无效');
      ids.add(item.id);
      return {
        id: item.id,
        values: readValues(item.values, fields),
        ...(nested && key === '教育经历' && item.children
          ? { children: readLists(item.children, educationLists, false) }
          : {}),
      };
    });
  }
  return output;
}
export function readDetails(input: unknown): ProfileDetails {
  const v = object(input);
  if (typeof v.allowUse !== 'boolean' || JSON.stringify(input).length > 10000000)
    throw new Error('履历资料格式或大小超出范围');
  return {
    allowUse: v.allowUse,
    basic: readValues(v.basic, [...basicFields,...workingFields]),
    lists: readLists(v.lists, recordLists, true),
  };
}
export function fieldText(values: Record<string, string>, schema: Field[]) {
  return schema
    .filter((f) => f.type !== 'image' && f.type !== 'path' && values[f.name]?.trim())
    .map((f) => f.name + '：' + values[f.name].trim())
    .join('\n');
}
export function listText(entries: Entry[], schema: Field[]): string {
  return entries
    .map((item) =>
      [
        fieldText(item.values, schema),
        ...Object.entries(item.children ?? {}).map(([name, children]) => {
          const text = listText(children, educationLists[name]);
          return text ? name + '\n' + text : '';
        }),
      ]
        .filter(Boolean)
        .join('\n'),
    )
    .filter(Boolean)
    .join('\n\n');
}
