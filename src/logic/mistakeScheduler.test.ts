import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyReviewResult,
  buildMistakeOnWrong,
  DAY_MS,
  getDueMistakes,
  getStageIntervalDays,
  REVIEW_INTERVALS_DAYS,
} from './mistakeScheduler';

const BASE_TIME = Date.UTC(2026, 0, 1, 8, 0, 0);

const SAMPLE_QUESTION = {
  stem: '15 - 8 = ?',
  answer: '7',
  explanation: '破十法：10 - 8 = 2，2 + 5 = 7。',
  grade: 1 as const,
  topic: 'add_sub' as const,
};

test('REVIEW_INTERVALS_DAYS matches 1, 2, 4, 7, 15 day schedule', () => {
  assert.deepEqual([...REVIEW_INTERVALS_DAYS], [1, 2, 4, 7, 15]);
  assert.equal(getStageIntervalDays(0), 1);
  assert.equal(getStageIntervalDays(1), 2);
  assert.equal(getStageIntervalDays(2), 4);
  assert.equal(getStageIntervalDays(3), 7);
  assert.equal(getStageIntervalDays(4), 15);
});

test('buildMistakeOnWrong schedules first review after 1 day with 0 consecutive correct', () => {
  const m = buildMistakeOnWrong(SAMPLE_QUESTION, '9', 'data:image/png;base64,AAA', null, BASE_TIME);
  assert.equal(m.stage, 0);
  assert.equal(m.consecutiveCorrect, 0);
  assert.equal(m.mastered, false);
  assert.equal(m.wrongCount, 1);
  assert.equal(m.nextReviewAt, BASE_TIME + 1 * DAY_MS);
  assert.equal(m.draftDataUrl, 'data:image/png;base64,AAA');

  // Not due immediately, due after 1 day
  assert.equal(getDueMistakes([m], BASE_TIME + 12 * 3600 * 1000).length, 0);
  assert.equal(getDueMistakes([m], BASE_TIME + 1 * DAY_MS).length, 1);
});

test('two consecutive correct reviews mark mistake as mastered and remove it from due queue', () => {
  let m = buildMistakeOnWrong(SAMPLE_QUESTION, '9', null, null, BASE_TIME);

  // Day 1 review: 1st correct -> stage advances to index 1 (2 days), streak = 1, still not mastered
  const day1 = BASE_TIME + 1 * DAY_MS;
  m = applyReviewResult(m, true, '7', null, day1);
  assert.equal(m.consecutiveCorrect, 1);
  assert.equal(m.stage, 1);
  assert.equal(m.mastered, false);
  assert.equal(m.nextReviewAt, day1 + 2 * DAY_MS);

  // Day 3 review (+2 days): 2nd consecutive correct -> mastered = true
  const day3 = day1 + 2 * DAY_MS;
  m = applyReviewResult(m, true, '7', null, day3);
  assert.equal(m.consecutiveCorrect, 2);
  assert.equal(m.mastered, true);
  assert.equal(m.nextReviewAt, null);

  // Never appears in due queue again even far in the future
  assert.equal(getDueMistakes([m], day3 + 30 * DAY_MS).length, 0);
});

test('answering wrong during review resets consecutiveCorrect and stage back to Day 1', () => {
  let m = buildMistakeOnWrong(SAMPLE_QUESTION, '9', null, null, BASE_TIME);
  const day1 = BASE_TIME + 1 * DAY_MS;
  m = applyReviewResult(m, true, '7', null, day1);
  assert.equal(m.consecutiveCorrect, 1);
  assert.equal(m.stage, 1);

  const day3 = day1 + 2 * DAY_MS;
  m = applyReviewResult(m, false, '6', 'data:image/png;base64,NEW', day3);
  assert.equal(m.consecutiveCorrect, 0);
  assert.equal(m.stage, 0);
  assert.equal(m.mastered, false);
  assert.equal(m.wrongCount, 2);
  assert.equal(m.lastUserAnswer, '6');
  assert.equal(m.nextReviewAt, day3 + 1 * DAY_MS);
  assert.equal(m.draftDataUrl, 'data:image/png;base64,NEW');
});
