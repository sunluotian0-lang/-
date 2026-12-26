export type Grade = 1 | 2 | 3 | 4 | 5 | 6;

export type MathTopic = 'add_sub' | 'mul_div' | 'mixed' | 'two_digit_mul';

export type QuestionSource = 'generated' | 'bank';

export interface PracticeQuestion {
  id: string;
  grade: Grade;
  topic: MathTopic | 'custom';
  stem: string;
  answer: string;
  explanation: string;
  source: QuestionSource;
}

export interface MistakeRecord {
  id: string;
  stem: string;
  correctAnswer: string;
  explanation: string;
  grade: Grade;
  topic: MathTopic | 'custom';
  lastUserAnswer: string;
  wrongCount: number;
  firstWrongAt: number;
  lastWrongAt: number;
  /** 0..4 index into REVIEW_INTERVALS_DAYS [1, 2, 4, 7, 15] */
  stage: number;
  /** Must reach 4 consecutive due-review correct answers (1->2->4->7 days) to become mastered */
  consecutiveCorrect: number;
  mastered: boolean;
  /** Epoch ms when next review becomes due; null when mastered */
  nextReviewAt: number | null;
  /** Last review timestamp in epoch ms */
  lastReviewedAt: number | null;
  /** Compact monochrome PNG data URL of handwritten scratchpad */
  draftDataUrl: string | null;
}

export interface BankQuestion {
  id: string;
  grade: Grade;
  topic: MathTopic | 'custom';
  stem: string;
  answer: string;
  explanation: string;
  createdAt: number;
  updatedAt: number;
}

export type AppRoute = 'home' | 'math' | 'mistakes' | 'bank';

export const GRADE_LABELS: Record<Grade, string> = {
  1: '一年级',
  2: '二年级',
  3: '三年级',
  4: '四年级',
  5: '五年级',
  6: '六年级',
};

export const TOPIC_LABELS: Record<MathTopic | 'custom', string> = {
  add_sub: '加减法',
  mul_div: '乘除法',
  mixed: '混合运算',
  two_digit_mul: '两位数乘法',
  custom: '自定义题',
};

export const MATH_TOPICS: MathTopic[] = ['add_sub', 'mul_div', 'mixed', 'two_digit_mul'];
export const ALL_GRADES: Grade[] = [1, 2, 3, 4, 5, 6];
