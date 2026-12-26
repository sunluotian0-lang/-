import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyReviewResult,
  buildMistakeOnWrong,
  DAY_MS,
  getDueMistakes,
  getStageIntervalDays,
  getTodayWrongMistakes,
  isMistakeDue,
  MASTERY_STREAK_TARGET,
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

test('REVIEW_INTERVALS_DAYS matches [1, 2, 4, 7, 15] and mastery target is 4', () => {
  assert.deepEqual([...REVIEW_INTERVALS_DAYS], [1, 2, 4, 7, 15]);
  assert.equal(MASTERY_STREAK_TARGET, 4);
  assert.equal(getStageIntervalDays(0), 1);
  assert.equal(getStageIntervalDays(1), 2);
  assert.equal(getStageIntervalDays(2), 4);
  assert.equal(getStageIntervalDays(3), 7);
  assert.equal(getStageIntervalDays(4), 15);
});

test('buildMistakeOnWrong schedules first review after 1 day with stage 0 and streak 0', () => {
  const m = buildMistakeOnWrong(SAMPLE_QUESTION, '9', 'data:image/png;base64,AAA', null, BASE_TIME);
  assert.equal(m.stage, 0);
  assert.equal(m.consecutiveCorrect, 0);
  assert.equal(m.mastered, false);
  assert.equal(m.wrongCount, 1);
  assert.equal(m.nextReviewAt, BASE_TIME + 1 * DAY_MS);
  assert.equal(m.draftDataUrl, 'data:image/png;base64,AAA');

  assert.equal(isMistakeDue(m, BASE_TIME + 12 * 3600 * 1000), false);
  assert.equal(getDueMistakes([m], BASE_TIME + 12 * 3600 * 1000).length, 0);
  assert.equal(isMistakeDue(m, BASE_TIME + 1 * DAY_MS), true);
  assert.equal(getDueMistakes([m], BASE_TIME + 1 * DAY_MS).length, 1);
});

test('提前复习不刷掌握：到期前答对不增加连续答对次数、不升阶段、不改下次复习时间', () => {
  const initial = buildMistakeOnWrong(SAMPLE_QUESTION, '9', null, null, BASE_TIME);
  const originalDue = initial.nextReviewAt;

  // Answer correctly 2 hours later (well before nextReviewAt)
  const earlyTime = BASE_TIME + 2 * 3600 * 1000;
  const afterEarly = applyReviewResult(initial, true, '7', null, earlyTime);

  assert.equal(afterEarly.consecutiveCorrect, 0);
  assert.equal(afterEarly.stage, 0);
  assert.equal(afterEarly.mastered, false);
  assert.equal(afterEarly.nextReviewAt, originalDue);
  assert.equal(afterEarly.lastReviewedAt, earlyTime);
});

test('10秒内连续答对不会毕业：高频刷提前复习无法触发掌握', () => {
  let m = buildMistakeOnWrong(SAMPLE_QUESTION, '9', null, null, BASE_TIME);
  const originalDue = m.nextReviewAt;

  // Rapidly answer right 10 times within 10 seconds right after making the mistake
  for (let i = 1; i <= 10; i++) {
    m = applyReviewResult(m, true, '7', null, BASE_TIME + i * 1000);
    assert.equal(m.consecutiveCorrect, 0);
    assert.equal(m.stage, 0);
    assert.equal(m.mastered, false);
    assert.equal(m.nextReviewAt, originalDue);
  }

  // Even after completing 1st due review on Day 1, rapid answers 10 seconds later must NOT advance
  const day1 = BASE_TIME + 1 * DAY_MS;
  m = applyReviewResult(m, true, '7', null, day1);
  assert.equal(m.consecutiveCorrect, 1);
  assert.equal(m.stage, 1);
  assert.equal(m.mastered, false);
  const dueAfterDay1 = m.nextReviewAt;
  assert.equal(dueAfterDay1, day1 + 2 * DAY_MS);

  for (let i = 1; i <= 5; i++) {
    m = applyReviewResult(m, true, '7', null, day1 + i * 2000);
    assert.equal(m.consecutiveCorrect, 1);
    assert.equal(m.stage, 1);
    assert.equal(m.mastered, false);
    assert.equal(m.nextReviewAt, dueAfterDay1);
  }
});

test('提前复习答错时仍需重置阶段、清空连对并重新按1天间隔调度', () => {
  let m = buildMistakeOnWrong(SAMPLE_QUESTION, '9', null, null, BASE_TIME);
  // Pass 1st due review on Day 1 -> stage 1, streak 1, next due in 2 days
  const day1 = BASE_TIME + 1 * DAY_MS;
  m = applyReviewResult(m, true, '7', null, day1);
  assert.equal(m.stage, 1);
  assert.equal(m.consecutiveCorrect, 1);

  // Answer wrong early (6 hours later) -> must reset to stage 0, streak 0, next due +1 day
  const earlyWrongTime = day1 + 6 * 3600 * 1000;
  m = applyReviewResult(m, false, '5', 'data:image/png;base64,ERR', earlyWrongTime);
  assert.equal(m.stage, 0);
  assert.equal(m.consecutiveCorrect, 0);
  assert.equal(m.mastered, false);
  assert.equal(m.wrongCount, 2);
  assert.equal(m.lastUserAnswer, '5');
  assert.equal(m.nextReviewAt, earlyWrongTime + 1 * DAY_MS);
  assert.equal(m.draftDataUrl, 'data:image/png;base64,ERR');
});

test('按间隔走4次后掌握：依次经过 1天 -> 2天 -> 4天 -> 7天 到期答对后标记 mastered', () => {
  let m = buildMistakeOnWrong(SAMPLE_QUESTION, '9', null, null, BASE_TIME);

  // 1st due review (+1 day): streak 1, stage 1, next +2 days
  const t1 = BASE_TIME + 1 * DAY_MS;
  m = applyReviewResult(m, true, '7', null, t1);
  assert.equal(m.consecutiveCorrect, 1);
  assert.equal(m.stage, 1);
  assert.equal(m.mastered, false);
  assert.equal(m.nextReviewAt, t1 + 2 * DAY_MS);

  // 2nd due review (+2 days): streak 2, stage 2, next +4 days
  const t2 = t1 + 2 * DAY_MS;
  m = applyReviewResult(m, true, '7', null, t2);
  assert.equal(m.consecutiveCorrect, 2);
  assert.equal(m.stage, 2);
  assert.equal(m.mastered, false);
  assert.equal(m.nextReviewAt, t2 + 4 * DAY_MS);

  // 3rd due review (+4 days): streak 3, stage 3, next +7 days
  const t3 = t2 + 4 * DAY_MS;
  m = applyReviewResult(m, true, '7', null, t3);
  assert.equal(m.consecutiveCorrect, 3);
  assert.equal(m.stage, 3);
  assert.equal(m.mastered, false);
  assert.equal(m.nextReviewAt, t3 + 7 * DAY_MS);

  // 4th due review (+7 days): streak 4, stage 4, mastered = true, nextReviewAt = null
  const t4 = t3 + 7 * DAY_MS;
  m = applyReviewResult(m, true, '7', null, t4);
  assert.equal(m.consecutiveCorrect, 4);
  assert.equal(m.stage, 4);
  assert.equal(m.mastered, true);
  assert.equal(m.nextReviewAt, null);

  // Never appears in due queue again
  assert.equal(getDueMistakes([m], t4 + 30 * DAY_MS).length, 0);
});

test('到期复习中途答错会重置连对和阶段回到第1天间隔', () => {
  let m = buildMistakeOnWrong(SAMPLE_QUESTION, '9', null, null, BASE_TIME);
  const t1 = BASE_TIME + 1 * DAY_MS;
  m = applyReviewResult(m, true, '7', null, t1);
  const t2 = t1 + 2 * DAY_MS;
  m = applyReviewResult(m, true, '7', null, t2);
  assert.equal(m.consecutiveCorrect, 2);
  assert.equal(m.stage, 2);

  const t3 = t2 + 4 * DAY_MS;
  m = applyReviewResult(m, false, '6', 'data:image/png;base64,NEW', t3);
  assert.equal(m.consecutiveCorrect, 0);
  assert.equal(m.stage, 0);
  assert.equal(m.mastered, false);
  assert.equal(m.wrongCount, 2);
  assert.equal(m.lastUserAnswer, '6');
  assert.equal(m.nextReviewAt, t3 + 1 * DAY_MS);
  assert.equal(m.draftDataUrl, 'data:image/png;base64,NEW');
});

test('getTodayWrongMistakes only returns unmastered mistakes wrong today', () => {
  const now = new Date(2026, 5, 10, 15, 30, 0).getTime();
  const earlierToday = new Date(2026, 5, 10, 9, 0, 0).getTime();
  const yesterday = new Date(2026, 5, 9, 20, 0, 0).getTime();

  const mToday = buildMistakeOnWrong(SAMPLE_QUESTION, '9', null, null, earlierToday);
  const mYesterday = buildMistakeOnWrong(
    { ...SAMPLE_QUESTION, stem: '12 - 5 = ?' },
    '6',
    null,
    null,
    yesterday
  );
  const mMasteredToday = {
    ...buildMistakeOnWrong({ ...SAMPLE_QUESTION, stem: '9 + 6 = ?' }, '14', null, null, earlierToday),
    mastered: true,
    nextReviewAt: null,
  };

  const todayList = getTodayWrongMistakes([mToday, mYesterday, mMasteredToday], now);
  assert.equal(todayList.length, 1);
  assert.equal(todayList[0].id, mToday.id);
});

test('今日错题当场重练按提前复习处理：即使显式传入 forceEarly 也不增加掌握进度', () => {
  const initial = buildMistakeOnWrong(SAMPLE_QUESTION, '9', null, null, BASE_TIME);
  const dueTime = BASE_TIME + 1 * DAY_MS;
  const afterTodayCorrect = applyReviewResult(initial, true, '7', null, dueTime, true);
  assert.equal(afterTodayCorrect.consecutiveCorrect, 0);
  assert.equal(afterTodayCorrect.stage, 0);
  assert.equal(afterTodayCorrect.mastered, false);
  assert.equal(afterTodayCorrect.nextReviewAt, initial.nextReviewAt);
});
