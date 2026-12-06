import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  appendLegacyPractice,
  applyBoardEdit,
  boardSources,
  parseBoard,
} from '../shared/interview-board';
import { boardFixture } from './interview-board-fixture';

const sources = boardSources('Research engineer', '', {
  items: [],
  revision: '1',
  warnings: [],
  imageCount: 0,
  textCount: 0,
});
const parse = (data: ReturnType<typeof boardFixture>) =>
  parseBoard(JSON.stringify(data), sources, randomUUID);
test('all main topics have two or three follow-ups, with genuinely matching citations, pressure and closing rounds', () => {
  assert.throws(() => parse(boardFixture(19)), /不完整/);
  assert.throws(() => parse(boardFixture(26)), /不完整/);
  const data = boardFixture();
  data.topics[0].followUps.pop();
  assert.throws(() => parse(data), /不完整/);
  const calm = boardFixture();
  calm.topics.forEach((t) => {
    t.kind = 'open';
  });
  assert.throws(() => parse(calm), /不完整/);
  const valid = parse(boardFixture());
  assert.equal(valid.intel.company[0].citation?.quote, 'engineer');
  assert.equal(valid.intel.strategy[0].citation, undefined);
  const unknown = boardFixture();
  unknown.intel.role[0] = { ...unknown.intel.role[0], sourceId: 'unknown' };
  assert.equal(parse(unknown).intel.role[0].citation, undefined);
});
test('moving an answered topic keeps its children and answers; deleting a follow-up leaves the original intact', () => {
  const original = parse(boardFixture());
  const [first, second] = original.topics;
  const answer = { zh: '真实经历。', en: '' };
  const saved = applyBoardEdit(
    original,
    { type: 'answer', id: first.followUps[0].id, list: first.id, text: answer },
    randomUUID,
  );
  const moved = applyBoardEdit(
    saved,
    { type: 'move', id: second.id, list: 'topics', before: first.id },
    randomUUID,
  );
  assert.deepEqual(moved.topics[1].followUps[0].answer, answer);
  const removed = applyBoardEdit(
    moved,
    { type: 'remove', id: first.followUps[0].id, list: first.id },
    randomUUID,
  );
  assert.equal(removed.topics[1].followUps.length, 1);
  assert.equal(original.topics[0].followUps.length, 2);
  assert.equal(original.topics[0].followUps[0].answer, undefined);
});
test('older custom topics and interviewer questions are appended without replacing the generated outline', () => {
  const board = parse(boardFixture());
  appendLegacyPractice(
    board,
    [{ question: 'My original topic?', followUps: ['真实的追问？', ''] }],
    [
      {
        id: 'old',
        layer: 'role',
        page: 1,
        quote: 'engineering',
        question: 'A question I prepared?',
      },
    ],
    randomUUID,
  );
  assert.equal(board.topics.length, 23);
  assert.deepEqual(
    board.topics.at(-1)?.followUps.map((q) => q.text.zh),
    ['真实的追问？'],
  );
  assert.equal(board.closing.at(-1)?.text.en, 'A question I prepared?');
});
