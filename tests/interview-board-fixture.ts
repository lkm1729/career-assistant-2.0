const question = (i: number) => ({
  en: 'Describe project ' + i + '?',
  zh: '请介绍项目 ' + i + '？',
});
export function boardFixture(count = 22) {
  const fact = {
    en: 'The team needs engineering skills.',
    zh: '团队需要工程技能。',
    sourceId: 'job',
    quote: 'engineer',
  };
  return {
    intel: {
      company: [fact],
      role: [fact],
      strategy: [
        { en: 'Verify strategic priorities.', zh: '核实团队的优先事项。', sourceId: '', quote: '' },
      ],
    },
    topics: Array.from({ length: count }, (_, i) => ({
      ...question(i + 1),
      kind: ['STAR', '3F', 'open', 'pressure'][i % 4],
      followUps: [
        {
          en: 'Which part of project ' + (i + 1) + ' did you own?',
          zh: '你负责项目 ' + (i + 1) + ' 的哪一部分？',
        },
        { en: 'How did you verify that result?', zh: '你怎样验证这个结果？' },
      ],
    })),
    closing: [
      { en: 'What matters in the first month?', zh: '首月最看重什么？' },
      { en: 'How do teams collaborate?', zh: '团队如何协作？' },
      { en: 'What is changing this year?', zh: '今年有哪些变化？' },
    ],
  };
}
export const fixturePracticeAnswer = {
  en: 'I reviewed the simulation with my teammate.',
  zh: '我和队友一起核对了模拟结果。',
};

export function singleLanguageBoard(lang: 'zh' | 'en' = 'zh') {
  const board = boardFixture();
  const turn = (q: typeof fixturePracticeAnswer) => ({text:q[lang],answer:fixturePracticeAnswer[lang]});
  return {
    intel:Object.fromEntries(Object.entries(board.intel).map(([key,facts])=>[key,facts.map(f=>({text:f[lang],sourceId:f.sourceId,quote:f.quote}))])),
    topics:board.topics.map(q=>({...turn(q),kind:q.kind,followUps:q.followUps.map(turn)})),
    closing:board.closing.map(q=>({text:q[lang]}))
  };
}
