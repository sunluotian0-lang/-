import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkAnswer,
  generateMathQuestion,
  generateQuestionSet,
  getAllowedTopicsForGrade,
  getAnswerInputMode,
  isTopicAllowedForGrade,
} from './mathGenerator';
import { ALL_GRADES, MATH_TOPICS } from '../types/study';

/**
 * Evaluates a generated elementary arithmetic stem safely to verify exact answer correctness
 * and ensure no intermediate subtraction ever dips below zero.
 */
function evaluateStem(stem: string): number {
  const expr = stem
    .replace(/\s*=\s*\?$/, '')
    .replace(/×/g, '*')
    .replace(/÷/g, '/');

  // Ensure expression only contains safe arithmetic characters
  assert.match(expr, /^[0-9+\-*/() ]+$/, `Unexpected characters in stem: ${stem}`);

  // Check parentheses inner value is non-negative when present
  const parenMatch = expr.match(/\(([^()]+)\)/);
  if (parenMatch) {
    const innerVal = Function(`"use strict"; return (${parenMatch[1]});`)() as number;
    assert.ok(Number.isInteger(innerVal) && innerVal >= 0, `Negative or non-integer parenthesis in "${stem}": ${innerVal}`);
  }

  const value = Function(`"use strict"; return (${expr});`)() as number;
  assert.ok(Number.isInteger(value), `Non-integer result for "${stem}": ${value}`);
  return value;
}

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

test('all grades (1-6) and all topics never produce negative results or non-integer answers', () => {
  const rng = createSeededRng(42);

  for (const grade of ALL_GRADES) {
    for (const topic of MATH_TOPICS) {
      for (let i = 0; i < 120; i++) {
        const q = generateMathQuestion(grade, topic, i, rng);
        const evaluated = evaluateStem(q.stem);
        const expected = Number(q.answer);

        assert.equal(evaluated, expected, `Answer mismatch for G${grade} ${topic}: ${q.stem} => ${expected} vs ${evaluated}`);
        assert.ok(expected >= 0, `Negative answer generated for G${grade} ${topic}: ${q.stem} = ${expected}`);
        assert.ok(q.explanation.trim().length > 0, `Missing explanation for ${q.stem}`);

        // Grade 1 add_sub strictly within 0..20
        if (grade === 1 && topic === 'add_sub') {
          assert.ok(expected <= 20, `Grade 1 add_sub exceeded 20: ${q.stem} = ${expected}`);
        }

        // Grade 1 mixed strictly within 0..20 with non-negative intermediate value
        if (grade === 1 && topic === 'mixed') {
          assert.ok(expected <= 20, `Grade 1 mixed exceeded 20: ${q.stem} = ${expected}`);
          const tokens = q.stem.replace(/\s*=\s*\?$/, '').split(/\s+/);
          const first = Number(tokens[0]);
          const op1 = tokens[1];
          const second = Number(tokens[2]);
          const mid = op1 === '+' ? first + second : first - second;
          assert.ok(mid >= 0 && mid <= 20, `Grade 1 mixed intermediate out of bounds [0,20]: ${q.stem} (mid=${mid})`);
        }

        // two_digit_mul always uses two 2-digit numbers (10..99)
        if (topic === 'two_digit_mul') {
          const m = q.stem.match(/^(\d+)\s*×\s*(\d+)\s*=\s*\?$/);
          assert.ok(m, `Invalid two_digit_mul format: ${q.stem}`);
          const a = Number(m[1]);
          const b = Number(m[2]);
          assert.ok(a >= 10 && a <= 99, `First operand not two-digit: ${q.stem}`);
          assert.ok(b >= 10 && b <= 99, `Second operand not two-digit: ${q.stem}`);
        }
      }
    }
  }
});

test('generateQuestionSet returns exactly 10 questions', () => {
  const rng = createSeededRng(99);
  const set = generateQuestionSet(2, 'add_sub', 10, rng);
  assert.equal(set.length, 10);
});

test('grade-level topic restrictions match elementary school curriculum', () => {
  assert.deepEqual(getAllowedTopicsForGrade(1), ['add_sub', 'mixed']);
  assert.equal(isTopicAllowedForGrade(1, 'mul_div'), false);
  assert.equal(isTopicAllowedForGrade(1, 'two_digit_mul'), false);

  assert.deepEqual(getAllowedTopicsForGrade(2), ['add_sub', 'mul_div', 'mixed']);
  assert.equal(isTopicAllowedForGrade(2, 'two_digit_mul'), false);

  for (const g of [3, 4, 5, 6] as const) {
    assert.deepEqual(getAllowedTopicsForGrade(g), ['add_sub', 'mul_div', 'mixed', 'two_digit_mul']);
  }
});

test('checkAnswer matches integers, decimals, reduced fractions, and case-insensitive strings', () => {
  // Integers
  assert.equal(checkAnswer('42', '42'), true);
  assert.equal(checkAnswer(' 42 ', '42'), true);
  assert.equal(checkAnswer('042', '42'), true);
  assert.equal(checkAnswer('41', '42'), false);
  assert.equal(checkAnswer('', '42'), false);
  assert.equal(checkAnswer('   ', '42'), false);

  // Decimals
  assert.equal(checkAnswer('0.5', '.5'), true);
  assert.equal(checkAnswer('.5', '0.5'), true);
  assert.equal(checkAnswer('0.75', '0.750'), true);
  assert.equal(checkAnswer('0.750', '0.75'), true);
  assert.equal(checkAnswer('1.0', '1'), true);
  assert.equal(checkAnswer('0.75', '0.76'), false);
  assert.equal(checkAnswer('.', '0.5'), false);

  // Fractions (with gcd reduction and zero-denominator guard)
  assert.equal(checkAnswer('2/4', '1/2'), true);
  assert.equal(checkAnswer('6/9', '2/3'), true);
  assert.equal(checkAnswer(' 3 / 6 ', '1/2'), true);
  assert.equal(checkAnswer('0/5', '0/3'), true);
  assert.equal(checkAnswer('2/3', '3/4'), false);
  assert.equal(checkAnswer('1/0', '2/0'), false);
  assert.equal(checkAnswer('1/0', '1/0'), false);
  assert.equal(checkAnswer('1/0', '1/2'), false);

  // Strings (trimmed, ASCII case-insensitive)
  assert.equal(checkAnswer('a', 'A'), true);
  assert.equal(checkAnswer('  AbC ', 'abc'), true);
  assert.equal(checkAnswer('直角三角形', ' 直角三角形 '), true);
  assert.equal(checkAnswer('a', 'B'), false);
});

test('getAnswerInputMode classifies integer, decimal, fraction, and text answers accurately', () => {
  assert.equal(getAnswerInputMode('42'), 'integer');
  assert.equal(getAnswerInputMode('0.75'), 'decimal');
  assert.equal(getAnswerInputMode('.5'), 'decimal');
  assert.equal(getAnswerInputMode('1/2'), 'fraction');
  assert.equal(getAnswerInputMode('A'), 'text');
  assert.equal(getAnswerInputMode('正方形'), 'text');
});
