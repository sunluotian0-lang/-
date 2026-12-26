import type { BankQuestion, Grade, MathTopic, MistakeRecord } from '../types/study';

export const BACKUP_SCHEMA_VERSION = 1;

export interface StudyBackupPayload {
  version: number;
  exportedAt: string;
  mistakes: MistakeRecord[];
  questionBank: BankQuestion[];
}

const VALID_GRADES = new Set<number>([1, 2, 3, 4, 5, 6]);
const VALID_TOPICS = new Set<string>(['add_sub', 'mul_div', 'mixed', 'two_digit_mul', 'custom']);

export function buildBackupFilename(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `study-backup-${year}-${month}-${day}.json`;
}

export function createBackupPayload(
  mistakes: MistakeRecord[],
  questionBank: BankQuestion[],
  now: Date = new Date()
): StudyBackupPayload {
  return {
    version: BACKUP_SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    mistakes,
    questionBank,
  };
}

function isRecordObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateGrade(value: unknown, context: string): Grade {
  if (typeof value !== 'number' || !VALID_GRADES.has(value)) {
    throw new Error(`${context}年级字段无效（需为 1-6 的整数）。`);
  }
  return value as Grade;
}

function validateTopic(value: unknown, context: string): MathTopic | 'custom' {
  if (typeof value !== 'string' || !VALID_TOPICS.has(value)) {
    throw new Error(`${context}题型字段无效。`);
  }
  return value as MathTopic | 'custom';
}

function validateMistakeItem(raw: unknown, index: number): MistakeRecord {
  const label = `第 ${index + 1} 条错题记录`;
  if (!isRecordObject(raw)) {
    throw new Error(`${label}格式不正确。`);
  }
  if (typeof raw.id !== 'string' || !raw.id.trim()) {
    throw new Error(`${label}缺少有效的 id。`);
  }
  if (typeof raw.stem !== 'string' || !raw.stem.trim()) {
    throw new Error(`${label}缺少题干。`);
  }
  if (typeof raw.correctAnswer !== 'string' || !raw.correctAnswer.trim()) {
    throw new Error(`${label}缺少正确答案。`);
  }
  const grade = validateGrade(raw.grade, label);
  const topic = validateTopic(raw.topic, label);
  const now = Date.now();

  const stage =
    typeof raw.stage === 'number' && Number.isFinite(raw.stage)
      ? Math.max(0, Math.min(4, Math.floor(raw.stage)))
      : 0;
  const consecutiveCorrect =
    typeof raw.consecutiveCorrect === 'number' && Number.isFinite(raw.consecutiveCorrect)
      ? Math.max(0, Math.floor(raw.consecutiveCorrect))
      : 0;
  const mastered = Boolean(raw.mastered);

  return {
    id: raw.id.trim(),
    stem: raw.stem,
    correctAnswer: raw.correctAnswer,
    explanation: typeof raw.explanation === 'string' ? raw.explanation : '',
    grade,
    topic,
    lastUserAnswer: typeof raw.lastUserAnswer === 'string' ? raw.lastUserAnswer : '未作答',
    wrongCount:
      typeof raw.wrongCount === 'number' && Number.isFinite(raw.wrongCount) && raw.wrongCount >= 1
        ? Math.floor(raw.wrongCount)
        : 1,
    firstWrongAt:
      typeof raw.firstWrongAt === 'number' && Number.isFinite(raw.firstWrongAt)
        ? raw.firstWrongAt
        : now,
    lastWrongAt:
      typeof raw.lastWrongAt === 'number' && Number.isFinite(raw.lastWrongAt)
        ? raw.lastWrongAt
        : now,
    stage,
    consecutiveCorrect,
    mastered,
    nextReviewAt:
      mastered
        ? null
        : typeof raw.nextReviewAt === 'number' && Number.isFinite(raw.nextReviewAt)
          ? raw.nextReviewAt
          : null,
    lastReviewedAt:
      typeof raw.lastReviewedAt === 'number' && Number.isFinite(raw.lastReviewedAt)
        ? raw.lastReviewedAt
        : null,
    draftDataUrl: typeof raw.draftDataUrl === 'string' ? raw.draftDataUrl : null,
  };
}

function validateBankItem(raw: unknown, index: number): BankQuestion {
  const label = `第 ${index + 1} 道题库题目`;
  if (!isRecordObject(raw)) {
    throw new Error(`${label}格式不正确。`);
  }
  if (typeof raw.id !== 'string' || !raw.id.trim()) {
    throw new Error(`${label}缺少有效的 id。`);
  }
  if (typeof raw.stem !== 'string' || !raw.stem.trim()) {
    throw new Error(`${label}缺少题干。`);
  }
  if (typeof raw.answer !== 'string' || !raw.answer.trim()) {
    throw new Error(`${label}缺少正确答案。`);
  }
  const grade = validateGrade(raw.grade, label);
  const topic = validateTopic(raw.topic, label);
  const now = Date.now();

  return {
    id: raw.id.trim(),
    grade,
    topic,
    stem: raw.stem,
    answer: raw.answer,
    explanation:
      typeof raw.explanation === 'string' && raw.explanation.trim()
        ? raw.explanation
        : `正确答案是 ${raw.answer.trim()}。`,
    createdAt:
      typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) ? raw.createdAt : now,
    updatedAt:
      typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : now,
  };
}

/**
 * Parses and strictly validates a JSON backup string exported from FamilyStudyMachineDB.
 */
export function parseAndValidateBackup(rawText: string): StudyBackupPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('备份文件不是合法的 JSON 格式。');
  }

  if (!isRecordObject(parsed)) {
    throw new Error('备份文件顶层结构必须为对象。');
  }

  if (typeof parsed.version !== 'number' || !Number.isInteger(parsed.version) || parsed.version < 1) {
    throw new Error('备份文件缺少有效的版本号（version）。');
  }

  if (!Array.isArray(parsed.mistakes) || !Array.isArray(parsed.questionBank)) {
    throw new Error('备份文件缺少 mistakes 或 questionBank 数组字段。');
  }

  const mistakes = parsed.mistakes.map((item, idx) => validateMistakeItem(item, idx));
  const questionBank = parsed.questionBank.map((item, idx) => validateBankItem(item, idx));

  const exportedAt =
    typeof parsed.exportedAt === 'string' && parsed.exportedAt.trim()
      ? parsed.exportedAt
      : new Date().toISOString();

  return {
    version: parsed.version,
    exportedAt,
    mistakes,
    questionBank,
  };
}
