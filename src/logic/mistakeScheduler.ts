import type { MistakeRecord, PracticeQuestion } from '../types/study';

export const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Spaced-repetition intervals in days: Day 1, 2, 4, 7, 15.
 */
export const REVIEW_INTERVALS_DAYS = [1, 2, 4, 7, 15] as const;

/**
 * Consecutive due-review correct answers required to mark a mistake as mastered:
 * 1 day -> 2 days -> 4 days -> 7 days (4th due-review correct => mastered).
 */
export const MASTERY_STREAK_TARGET = 4;

export function getStageIntervalDays(stage: number): number {
  const clamped = Math.max(0, Math.min(stage, REVIEW_INTERVALS_DAYS.length - 1));
  return REVIEW_INTERVALS_DAYS[clamped];
}

export function getStageLabel(stage: number, mastered: boolean): string {
  if (mastered) {
    return '已掌握';
  }
  const days = getStageIntervalDays(stage);
  return `第${days}天复习`;
}

/**
 * Checks whether a mistake record is currently due for scheduled spaced repetition.
 */
export function isMistakeDue(record: MistakeRecord, now: number = Date.now()): boolean {
  if (record.mastered) return false;
  if (record.nextReviewAt === null) return true;
  return now >= record.nextReviewAt;
}

/**
 * Checks whether two epoch timestamps fall on the same local calendar day.
 */
export function isSameLocalDay(tsA: number, tsB: number): boolean {
  const a = new Date(tsA);
  const b = new Date(tsB);
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/**
 * Creates a new MistakeRecord or updates an existing one when a student answers wrong in practice.
 * Always initializes stage=0, consecutiveCorrect=0, nextReviewAt = now + 1 day.
 */
export function buildMistakeOnWrong(
  question: Pick<PracticeQuestion, 'stem' | 'answer' | 'explanation' | 'grade' | 'topic'>,
  userAnswer: string,
  draftDataUrl: string | null,
  existing?: MistakeRecord | null,
  now: number = Date.now()
): MistakeRecord {
  const nextReviewAt = now + REVIEW_INTERVALS_DAYS[0] * DAY_MS;

  if (existing) {
    return {
      ...existing,
      correctAnswer: question.answer,
      explanation: question.explanation,
      lastUserAnswer: userAnswer.trim() || '未作答',
      wrongCount: existing.wrongCount + 1,
      lastWrongAt: now,
      stage: 0,
      consecutiveCorrect: 0,
      mastered: false,
      nextReviewAt,
      draftDataUrl: draftDataUrl ?? existing.draftDataUrl,
    };
  }

  return {
    id: `mistake-${now}-${Math.random().toString(36).slice(2, 8)}`,
    stem: question.stem,
    correctAnswer: question.answer,
    explanation: question.explanation,
    grade: question.grade,
    topic: question.topic,
    lastUserAnswer: userAnswer.trim() || '未作答',
    wrongCount: 1,
    firstWrongAt: now,
    lastWrongAt: now,
    stage: 0,
    consecutiveCorrect: 0,
    mastered: false,
    nextReviewAt,
    lastReviewedAt: null,
    draftDataUrl,
  };
}

/**
 * Applies a review attempt result to an existing MistakeRecord under strict interval rules:
 * - Wrong (both due and early review): resets stage=0, consecutiveCorrect=0, mastered=false,
 *   nextReviewAt = now + 1 day, increments wrongCount.
 * - Early review (now < nextReviewAt) & Correct: practice-only reinforcement.
 *   Does NOT change consecutiveCorrect, stage, mastered, or nextReviewAt.
 * - Due review (now >= nextReviewAt) & Correct:
 *   increments consecutiveCorrect and stage (capped at 4).
 *   Advances nextReviewAt by REVIEW_INTERVALS_DAYS[nextStage] (2, 4, 7, 15 days).
 *   Marks mastered = true and nextReviewAt = null once consecutiveCorrect reaches 4.
 */
export function applyReviewResult(
  record: MistakeRecord,
  isCorrect: boolean,
  userAnswer: string,
  draftDataUrl: string | null,
  now: number = Date.now(),
  forceEarly: boolean = false
): MistakeRecord {
  if (!isCorrect) {
    return {
      ...record,
      lastUserAnswer: userAnswer.trim() || '未作答',
      wrongCount: record.wrongCount + 1,
      lastWrongAt: now,
      lastReviewedAt: now,
      stage: 0,
      consecutiveCorrect: 0,
      mastered: false,
      nextReviewAt: now + REVIEW_INTERVALS_DAYS[0] * DAY_MS,
      draftDataUrl: draftDataUrl ?? record.draftDataUrl,
    };
  }

  if (record.mastered) {
    return {
      ...record,
      lastReviewedAt: now,
      draftDataUrl: draftDataUrl ?? record.draftDataUrl,
    };
  }

  // Early review (before scheduled due time or today's immediate re-practice):
  // do not advance mastery or schedule
  if (forceEarly || !isMistakeDue(record, now)) {
    return {
      ...record,
      lastReviewedAt: now,
      draftDataUrl: draftDataUrl ?? record.draftDataUrl,
    };
  }

  // Due review: advance streak & stage along [1, 2, 4, 7, 15]
  const nextStreak = record.consecutiveCorrect + 1;
  const nextStage = Math.min(record.stage + 1, REVIEW_INTERVALS_DAYS.length - 1);
  const isNowMastered = nextStreak >= MASTERY_STREAK_TARGET;
  const nextIntervalDays = REVIEW_INTERVALS_DAYS[nextStage];

  return {
    ...record,
    consecutiveCorrect: nextStreak,
    stage: nextStage,
    mastered: isNowMastered,
    nextReviewAt: isNowMastered ? null : now + nextIntervalDays * DAY_MS,
    lastReviewedAt: now,
    draftDataUrl: draftDataUrl ?? record.draftDataUrl,
  };
}

/**
 * Extracts all due mistakes (!mastered && nextReviewAt <= now), ordered oldest-due first.
 */
export function getDueMistakes(records: MistakeRecord[], now: number = Date.now()): MistakeRecord[] {
  return records
    .filter((item) => !item.mastered && item.nextReviewAt !== null && item.nextReviewAt <= now)
    .sort((a, b) => (a.nextReviewAt ?? 0) - (b.nextReviewAt ?? 0));
}

/**
 * Extracts unmastered mistakes whose lastWrongAt falls on the same local calendar day as `now`,
 * ordered most-recently-wrong first so students can immediately re-practice today's mistakes.
 */
export function getTodayWrongMistakes(
  records: MistakeRecord[],
  now: number = Date.now()
): MistakeRecord[] {
  return records
    .filter((item) => !item.mastered && isSameLocalDay(item.lastWrongAt, now))
    .sort((a, b) => b.lastWrongAt - a.lastWrongAt);
}

/**
 * Extracts all unmastered mistakes, ordered by soonest nextReviewAt first.
 */
export function getUnmasteredMistakes(records: MistakeRecord[]): MistakeRecord[] {
  return records
    .filter((item) => !item.mastered)
    .sort((a, b) => (a.nextReviewAt ?? Number.MAX_SAFE_INTEGER) - (b.nextReviewAt ?? Number.MAX_SAFE_INTEGER));
}

export function formatShortDateTime(ts: number | null): string {
  if (!ts) return '—';
  const d = new Date(ts);
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hours = String(d.getHours()).padStart(2, '0');
  const mins = String(d.getMinutes()).padStart(2, '0');
  return `${month}-${day} ${hours}:${mins}`;
}

export function formatDueStatus(record: MistakeRecord, now: number = Date.now()): string {
  if (record.mastered) return '已掌握';
  if (record.nextReviewAt === null) return '待复习';
  const diff = record.nextReviewAt - now;
  if (diff <= 0) return '今日已到期';
  const daysLeft = Math.ceil(diff / DAY_MS);
  return `${daysLeft}天后到期（${formatShortDateTime(record.nextReviewAt)}）`;
}
