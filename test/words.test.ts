import assert from 'node:assert/strict';
import test from 'node:test';
import type { LogEvent, Question } from '../lib/types.ts';
import { WORDS_PER_DAY, answerWord, lookUp, sentenceWith, warmUp, wordStates } from '../lib/words.ts';

let next = 0;
const base = (day: number) => ({ id: `w${++next}`, t: new Date(2027, 0, day, 9).getTime(), device: 'd', attempt: '' });
const lookup = (day: number, word: string, found = true): LogEvent => ({ ...base(day), type: 'lookup', word, sentence: `A ${word}.`, found });
const card = (day: number, word: string, known: boolean): LogEvent => ({ ...base(day), type: 'word', word, sentence: '', known });
const question = (word: string, pos = 'n', text = 'The _____ is new.'): Question => ({ n: 101, text, options: [[word, pos, 'nghĩa']], answer: 0, kind: '', steps: [], explanation: '', marks: [] });
const dictionary = { budget: ['n · ngân sách'], well: ['adv · tốt'], known: ['adj · quen'], constructor: ['n · x'] };

test('lookups ignore case, possessives and hyphens, and never hit built-in properties', () => {
  assert.deepEqual(lookUp(dictionary, 'Budget’s'), ['n · ngân sách']);
  assert.deepEqual(lookUp(dictionary, 'well-known'), ['well: adv · tốt', 'known: adj · quen']);
  assert.deepEqual([lookUp(dictionary, 'toString'), lookUp(dictionary, 'zzz')], [[], []]);
});
test('the sentence around a word is kept, unless it is very long', () => {
  assert.equal(sentenceWith('Hello. The budget is new. Bye.', 'budget'), 'The budget is new.');
  assert.equal(sentenceWith(`${'long '.repeat(60)}budget.`, 'budget'), '');
});
test('a word is learned after three timely rounds and starts over when forgotten', () => {
  const state = (...events: LogEvent[]) => { const s = wordStates(events).get('budget'); return s && [s.level, s.due, s.mastered]; };
  assert.deepEqual(state(lookup(1, 'budget')), [0, '2027-01-02', false]);
  assert.deepEqual(state(lookup(1, 'budget'), card(1, 'budget', true)), [0, '2027-01-02', false]);
  assert.deepEqual(state(lookup(1, 'budget'), card(2, 'budget', true)), [1, '2027-01-05', false]);
  assert.equal(state(lookup(1, 'budget'), card(2, 'budget', true), card(5, 'budget', true), card(12, 'budget', true))![2], true);
  assert.deepEqual(state(lookup(1, 'budget'), card(2, 'budget', true), card(5, 'budget', false), card(5, 'budget', true)), [0, '2027-01-06', false]);
  assert.equal(state(lookup(1, 'budget', false)), undefined);
});
test('answers become cards only when they are content words in a sentence', () => {
  assert.deepEqual(answerWord(question('Budget')), { word: 'budget', sentence: 'The Budget is new.', meanings: ['n · nghĩa'] });
  assert.equal(answerWord(question('Budget', 'n', 'The ------- is new.'))!.sentence, 'The Budget is new.');
  for (const q of [question('since', 'prep'), question('any', 'det'), question('two words'), question('budget', 'n', '')]) assert.equal(answerWord(q), null);
});
test('the warm-up takes due words first, then answers, within the daily limit', () => {
  const answers = ['alpha', 'bravo', 'charlie', 'delta', 'echoes', 'foxtrot', 'golfer', 'hotel', 'india'].map((w) => question(w));
  const words = (events: LogEvent[], day: string) => warmUp(events, answers, dictionary, day).map((c) => c.word);
  assert.deepEqual(words([lookup(1, 'budget')], '2027-01-02').slice(0, 2), ['budget', 'alpha']);
  assert.equal(words([], '2027-01-02').length, WORDS_PER_DAY);
  assert.ok(!words([lookup(2, 'budget')], '2027-01-02').includes('budget'));
  assert.deepEqual(words([card(2, 'alpha', false)], '2027-01-02').length, WORDS_PER_DAY - 1);
  assert.ok(!words([card(2, 'alpha', false)], '2027-01-02').includes('alpha'));
});
