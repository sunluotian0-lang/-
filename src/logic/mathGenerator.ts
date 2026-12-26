import type { Grade, MathTopic, PracticeQuestion } from '../types/study';

export type RandomFn = () => number;

function randInt(min: number, max: number, rng: RandomFn): number {
  return Math.floor(rng() * (max - min + 1)) + min;
}

function pick<T>(items: readonly T[], rng: RandomFn): T {
  return items[Math.floor(rng() * items.length)];
}

/**
 * Generates an addition or subtraction question tailored to grade 1..6.
 * Guarantees: result >= 0 and all operands are non-negative integers.
 */
function generateAddSub(grade: Grade, rng: RandomFn): { stem: string; answer: number; explanation: string } {
  const isAdd = rng() < 0.5;

  if (grade === 1) {
    // 1年级：20以内加减法，结果必须 >= 0 且 <= 20
    if (isAdd) {
      const a = randInt(1, 15, rng);
      const b = randInt(1, 20 - a, rng);
      const ans = a + b;
      const explanation =
        a + b > 10 && a < 10 && b < 10
          ? `用凑十法：${a} + ${10 - a} = 10，再加上剩下的 ${b - (10 - a)}，得到 ${ans}。`
          : `把 ${a} 和 ${b} 合起来：${a} + ${b} = ${ans}。`;
      return { stem: `${a} + ${b} = ?`, answer: ans, explanation };
    } else {
      const a = randInt(2, 20, rng);
      const b = randInt(1, a, rng); // b <= a => a - b >= 0
      const ans = a - b;
      const explanation =
        a > 10 && a % 10 < b && b < 10
          ? `用破十法：把 ${a} 分成 10 和 ${a - 10}，先算 10 - ${b} = ${10 - b}，再加 ${a - 10} 得到 ${ans}。`
          : `从 ${a} 里面减去 ${b}，剩下 ${ans}。`;
      return { stem: `${a} - ${b} = ?`, answer: ans, explanation };
    }
  }

  if (grade === 2) {
    // 2年级：100以内加减法
    if (isAdd) {
      const a = randInt(10, 79, rng);
      const b = randInt(5, 100 - a, rng);
      const ans = a + b;
      return {
        stem: `${a} + ${b} = ?`,
        answer: ans,
        explanation: `相同数位对齐相加：个位 ${(a % 10) + (b % 10)}，十位 ${Math.floor(a / 10) + Math.floor(b / 10)}，合起来等于 ${ans}。`,
      };
    } else {
      const a = randInt(20, 100, rng);
      const b = randInt(6, a - 1, rng);
      const ans = a - b;
      return {
        stem: `${a} - ${b} = ?`,
        answer: ans,
        explanation: `先减整十再减个位：${a} - ${Math.floor(b / 10) * 10} = ${a - Math.floor(b / 10) * 10}，再减 ${b % 10} 得到 ${ans}。`,
      };
    }
  }

  if (grade === 3) {
    // 3年级：1000以内加减法
    if (isAdd) {
      const a = randInt(100, 699, rng);
      const b = randInt(50, 999 - a, rng);
      const ans = a + b;
      return {
        stem: `${a} + ${b} = ?`,
        answer: ans,
        explanation: `从个位算起，满十进一：${a} + ${b} = ${ans}。`,
      };
    } else {
      const a = randInt(200, 999, rng);
      const b = randInt(50, a - 10, rng);
      const ans = a - b;
      return {
        stem: `${a} - ${b} = ?`,
        answer: ans,
        explanation: `从个位减起，不够减向前一位借 1 当 10：${a} - ${b} = ${ans}。`,
      };
    }
  }

  if (grade === 4) {
    // 4年级：万以内加减法
    if (isAdd) {
      const a = randInt(500, 5999, rng);
      const b = randInt(300, 9999 - a, rng);
      const ans = a + b;
      return {
        stem: `${a} + ${b} = ?`,
        answer: ans,
        explanation: `按数位对齐逐位相加，注意连续进位：${a} + ${b} = ${ans}。`,
      };
    } else {
      const a = randInt(1200, 9999, rng);
      const b = randInt(300, a - 100, rng);
      const ans = a - b;
      return {
        stem: `${a} - ${b} = ?`,
        answer: ans,
        explanation: `从个位开始相减，不够减时向前一位借位：${a} - ${b} = ${ans}。`,
      };
    }
  }

  if (grade === 5) {
    // 5年级：较大数加减与凑整口算
    if (isAdd) {
      const a = randInt(1000, 14999, rng);
      const b = randInt(500, 19999 - a, rng);
      const ans = a + b;
      return {
        stem: `${a} + ${b} = ?`,
        answer: ans,
        explanation: `按位对齐相加，可拆分整千、整百分别计算：${a} + ${b} = ${ans}。`,
      };
    } else {
      const a = randInt(3000, 19999, rng);
      const b = randInt(800, a - 200, rng);
      const ans = a - b;
      return {
        stem: `${a} - ${b} = ?`,
        answer: ans,
        explanation: `按位对齐相减，并用“差 + 减数 = 被减数”验算：${ans} + ${b} = ${a}。`,
      };
    }
  }

  // 6年级：多位数加减综合
  if (isAdd) {
    const a = randInt(2500, 49999, rng);
    const b = randInt(1500, 99999 - a, rng);
    const ans = a + b;
    return {
      stem: `${a} + ${b} = ?`,
      answer: ans,
      explanation: `相同数位对齐相加，进位准确：${a} + ${b} = ${ans}。`,
    };
  } else {
    const a = randInt(10000, 99999, rng);
    const b = randInt(2500, a - 500, rng);
    const ans = a - b;
    return {
      stem: `${a} - ${b} = ?`,
      answer: ans,
      explanation: `从个位起逐位相减，验算：${ans} + ${b} = ${a}。`,
    };
  }
}

/**
 * Generates multiplication or exact integer division tailored to grade 1..6.
 * Guarantees: exact integer quotient, divisor >= 2, no remainder.
 */
function generateMulDiv(grade: Grade, rng: RandomFn): { stem: string; answer: number; explanation: string } {
  const isMul = rng() < 0.55;

  if (grade === 1) {
    // 1年级启蒙：1-5表内乘除
    if (isMul) {
      const a = randInt(1, 5, rng);
      const b = randInt(1, 5, rng);
      const ans = a * b;
      return {
        stem: `${a} × ${b} = ?`,
        answer: ans,
        explanation: `${a} 个 ${b} 相加，用乘法口诀得 ${a} × ${b} = ${ans}。`,
      };
    } else {
      const b = randInt(1, 5, rng);
      const q = randInt(1, 5, rng);
      const a = b * q;
      return {
        stem: `${a} ÷ ${b} = ?`,
        answer: q,
        explanation: `想乘法口诀：${b} × ${q} = ${a}，所以 ${a} ÷ ${b} = ${q}。`,
      };
    }
  }

  if (grade === 2) {
    // 2年级：九九乘法口诀表内乘除
    if (isMul) {
      const a = randInt(2, 9, rng);
      const b = randInt(2, 9, rng);
      const ans = a * b;
      return {
        stem: `${a} × ${b} = ?`,
        answer: ans,
        explanation: `根据乘法口诀：${a} × ${b} = ${ans}。`,
      };
    } else {
      const b = randInt(2, 9, rng);
      const q = randInt(2, 9, rng);
      const a = b * q;
      return {
        stem: `${a} ÷ ${b} = ?`,
        answer: q,
        explanation: `用乘法口诀求商：因为 ${b} × ${q} = ${a}，所以 ${a} ÷ ${b} = ${q}。`,
      };
    }
  }

  if (grade === 3) {
    // 3年级：两位数乘一位数 / 相应整除
    if (isMul) {
      const a = randInt(12, 99, rng);
      const b = randInt(2, 9, rng);
      const ans = a * b;
      const tens = Math.floor(a / 10) * 10;
      const ones = a % 10;
      return {
        stem: `${a} × ${b} = ?`,
        answer: ans,
        explanation: `拆成整十和个位分别相乘：${tens} × ${b} = ${tens * b}，${ones} × ${b} = ${ones * b}，相加得 ${ans}。`,
      };
    } else {
      const b = randInt(2, 9, rng);
      const q = randInt(11, 49, rng);
      const a = b * q;
      return {
        stem: `${a} ÷ ${b} = ?`,
        answer: q,
        explanation: `从最高位除起，每次除得商后验算：${b} × ${q} = ${a}，商是 ${q}。`,
      };
    }
  }

  if (grade === 4) {
    // 4年级：三位数乘一位数 / 整除（除数一位或整十）
    if (isMul) {
      const a = randInt(105, 399, rng);
      const b = randInt(2, 9, rng);
      const ans = a * b;
      return {
        stem: `${a} × ${b} = ?`,
        answer: ans,
        explanation: `用 ${b} 分别乘 ${a} 的个位、十位、百位并注意进位，得 ${ans}。`,
      };
    } else {
      const b = randInt(3, 15, rng);
      const q = randInt(12, 65, rng);
      const a = b * q;
      return {
        stem: `${a} ÷ ${b} = ?`,
        answer: q,
        explanation: `先试商再逐位相除，验算 ${b} × ${q} = ${a}，所以结果是 ${q}。`,
      };
    }
  }

  if (grade === 5) {
    // 5年级：两位数乘两位数或三位数除以两位数
    if (isMul) {
      const a = randInt(15, 89, rng);
      const b = randInt(11, 45, rng);
      const ans = a * b;
      const tens = Math.floor(b / 10) * 10;
      const ones = b % 10;
      return {
        stem: `${a} × ${b} = ?`,
        answer: ans,
        explanation: `拆分法：${a} × ${tens} = ${a * tens}，${a} × ${ones} = ${a * ones}，相加得 ${ans}。`,
      };
    } else {
      const b = randInt(11, 32, rng);
      const q = randInt(12, 58, rng);
      const a = b * q;
      return {
        stem: `${a} ÷ ${b} = ?`,
        answer: q,
        explanation: `把除数 ${b} 看作近似整十数试商，验算 ${b} × ${q} = ${a}，商为 ${q}。`,
      };
    }
  }

  // 6年级：高位数乘除
  if (isMul) {
    const a = randInt(112, 320, rng);
    const b = randInt(12, 39, rng);
    const ans = a * b;
    const tens = Math.floor(b / 10) * 10;
    const ones = b % 10;
    return {
      stem: `${a} × ${b} = ?`,
      answer: ans,
      explanation: `分步计算：${a} × ${tens} = ${a * tens}，${a} × ${ones} = ${a * ones}，合计 ${ans}。`,
    };
  } else {
    const b = randInt(12, 45, rng);
    const q = randInt(15, 85, rng);
    const a = b * q;
    return {
      stem: `${a} ÷ ${b} = ?`,
      answer: q,
      explanation: `列竖式逐位试商，验算 ${b} × ${q} = ${a}，故商为 ${q}。`,
    };
  }
}

/**
 * Generates multi-step mixed operation questions tailored to grade 1..6.
 * Strictly guarantees EVERY intermediate step and the final result are non-negative integers.
 */
function generateMixed(grade: Grade, rng: RandomFn): { stem: string; answer: number; explanation: string } {
  if (grade === 1) {
    // 1年级：20以内连加、连减、加减混合，每一步结果都在 0..20 之间
    const pattern = pick(['add_sub', 'sub_add', 'sub_sub'] as const, rng);
    if (pattern === 'add_sub') {
      const a = randInt(3, 12, rng);
      const b = randInt(2, 20 - a, rng);
      const mid = a + b;
      const c = randInt(1, mid, rng);
      const ans = mid - c;
      return {
        stem: `${a} + ${b} - ${c} = ?`,
        answer: ans,
        explanation: `从左到右依次计算：先算 ${a} + ${b} = ${mid}，再算 ${mid} - ${c} = ${ans}。`,
      };
    }
    if (pattern === 'sub_add') {
      const a = randInt(5, 18, rng);
      const b = randInt(1, a, rng);
      const mid = a - b;
      const c = randInt(1, 20 - mid, rng);
      const ans = mid + c;
      return {
        stem: `${a} - ${b} + ${c} = ?`,
        answer: ans,
        explanation: `从左到右依次计算：先算 ${a} - ${b} = ${mid}，再算 ${mid} + ${c} = ${ans}。`,
      };
    }
    const a = randInt(8, 20, rng);
    const b = randInt(1, a - 2, rng);
    const mid = a - b;
    const c = randInt(1, mid, rng);
    const ans = mid - c;
    return {
      stem: `${a} - ${b} - ${c} = ?`,
      answer: ans,
      explanation: `从左到右依次计算：先算 ${a} - ${b} = ${mid}，再算 ${mid} - ${c} = ${ans}。`,
    };
  }

  if (grade === 2) {
    // 2年级：先乘除后加减（表内范围，无负数）
    const pattern = pick(['mul_add', 'mul_sub', 'sub_mul', 'div_add'] as const, rng);
    if (pattern === 'mul_add') {
      const a = randInt(2, 9, rng);
      const b = randInt(2, 9, rng);
      const c = randInt(3, 30, rng);
      const prod = a * b;
      const ans = prod + c;
      return {
        stem: `${a} × ${b} + ${c} = ?`,
        answer: ans,
        explanation: `先算乘法再算加法：先算 ${a} × ${b} = ${prod}，再算 ${prod} + ${c} = ${ans}。`,
      };
    }
    if (pattern === 'mul_sub') {
      const a = randInt(3, 9, rng);
      const b = randInt(3, 9, rng);
      const prod = a * b;
      const c = randInt(2, prod - 1, rng);
      const ans = prod - c;
      return {
        stem: `${a} × ${b} - ${c} = ?`,
        answer: ans,
        explanation: `先算乘法再算减法：先算 ${a} × ${b} = ${prod}，再算 ${prod} - ${c} = ${ans}。`,
      };
    }
    if (pattern === 'sub_mul') {
      const b = randInt(2, 8, rng);
      const c = randInt(2, 8, rng);
      const prod = b * c;
      const a = randInt(prod + 2, Math.min(100, prod + 35), rng);
      const ans = a - prod;
      return {
        stem: `${a} - ${b} × ${c} = ?`,
        answer: ans,
        explanation: `先算乘法再算减法：先算 ${b} × ${c} = ${prod}，再算 ${a} - ${prod} = ${ans}。`,
      };
    }
    const b = randInt(2, 9, rng);
    const q = randInt(2, 9, rng);
    const a = b * q;
    const c = randInt(5, 40, rng);
    const ans = q + c;
    return {
      stem: `${a} ÷ ${b} + ${c} = ?`,
      answer: ans,
      explanation: `先算除法再算加法：先算 ${a} ÷ ${b} = ${q}，再算 ${q} + ${c} = ${ans}。`,
    };
  }

  if (grade === 3) {
    // 3年级：含小括号的混合运算，非负整数
    const pattern = pick(['paren_add_mul', 'paren_sub_mul', 'add_div', 'sub_div'] as const, rng);
    if (pattern === 'paren_add_mul') {
      const a = randInt(6, 28, rng);
      const b = randInt(4, 25, rng);
      const c = randInt(2, 9, rng);
      const sum = a + b;
      const ans = sum * c;
      return {
        stem: `(${a} + ${b}) × ${c} = ?`,
        answer: ans,
        explanation: `有小括号先算括号里面：先算 ${a} + ${b} = ${sum}，再算 ${sum} × ${c} = ${ans}。`,
      };
    }
    if (pattern === 'paren_sub_mul') {
      const a = randInt(20, 65, rng);
      const b = randInt(5, a - 3, rng);
      const c = randInt(2, 9, rng);
      const diff = a - b;
      const ans = diff * c;
      return {
        stem: `(${a} - ${b}) × ${c} = ?`,
        answer: ans,
        explanation: `先算小括号里的减法：${a} - ${b} = ${diff}，再算 ${diff} × ${c} = ${ans}。`,
      };
    }
    if (pattern === 'add_div') {
      const c = randInt(2, 9, rng);
      const q = randInt(6, 25, rng);
      const b = c * q;
      const a = randInt(15, 90, rng);
      const ans = a + q;
      return {
        stem: `${a} + ${b} ÷ ${c} = ?`,
        answer: ans,
        explanation: `先算除法再算加法：先算 ${b} ÷ ${c} = ${q}，再算 ${a} + ${q} = ${ans}。`,
      };
    }
    const c = randInt(2, 9, rng);
    const q = randInt(5, 22, rng);
    const b = c * q;
    const a = randInt(q + 10, q + 80, rng);
    const ans = a - q;
    return {
      stem: `${a} - ${b} ÷ ${c} = ?`,
      answer: ans,
      explanation: `先算除法再算减法：先算 ${b} ÷ ${c} = ${q}，再算 ${a} - ${q} = ${ans}。`,
    };
  }

  // 4-6年级：多步括号与四则混合，数值随年级递增，每一步保持非负整数
  const scale = grade === 4 ? 1 : grade === 5 ? 2 : 3;
  const pattern = pick(['paren_div', 'mul_sub_mul', 'paren_mul_add', 'mul_add_div'] as const, rng);

  if (pattern === 'paren_div') {
    const c = randInt(3, 6 + scale * 3, rng);
    const q = randInt(8, 15 + scale * 10, rng);
    const total = c * q;
    const a = randInt(Math.floor(total * 0.25), Math.floor(total * 0.75), rng);
    const b = total - a;
    return {
      stem: `(${a} + ${b}) ÷ ${c} = ?`,
      answer: q,
      explanation: `先算括号内：${a} + ${b} = ${total}，再算除法：${total} ÷ ${c} = ${q}。`,
    };
  }

  if (pattern === 'mul_sub_mul') {
    const a = randInt(10 * scale, 25 * scale, rng);
    const b = randInt(4, 9 + scale, rng);
    const left = a * b;
    const c = randInt(4, Math.max(5, Math.floor(a * 0.6)), rng);
    const d = randInt(2, Math.min(b, 8), rng);
    const right = c * d;
    const ans = left - right;
    return {
      stem: `${a} × ${b} - ${c} × ${d} = ?`,
      answer: ans,
      explanation: `先分别算两个乘法：${a} × ${b} = ${left}，${c} × ${d} = ${right}，再相减：${left} - ${right} = ${ans}。`,
    };
  }

  if (pattern === 'paren_mul_add') {
    const a = randInt(25 * scale, 60 * scale, rng);
    const b = randInt(8 * scale, a - 5, rng);
    const diff = a - b;
    const c = randInt(3, 9 + scale, rng);
    const d = randInt(10, 40 * scale, rng);
    const prod = diff * c;
    const ans = prod + d;
    return {
      stem: `(${a} - ${b}) × ${c} + ${d} = ?`,
      answer: ans,
      explanation: `先算括号内 ${a} - ${b} = ${diff}，再算乘法 ${diff} × ${c} = ${prod}，最后加 ${d} 得 ${ans}。`,
    };
  }

  const d = randInt(3, 8 + scale * 2, rng);
  const q = randInt(6, 18 * scale, rng);
  const c = d * q;
  const a = randInt(8 * scale, 20 * scale, rng);
  const b = randInt(3, 9, rng);
  const prod = a * b;
  const ans = prod + q;
  return {
    stem: `${a} × ${b} + ${c} ÷ ${d} = ?`,
    answer: ans,
    explanation: `乘除法同级先算：${a} × ${b} = ${prod}，${c} ÷ ${d} = ${q}，最后相加：${prod} + ${q} = ${ans}。`,
  };
}

/**
 * Generates two-digit by two-digit multiplication (10..99 × 10..99).
 * Scales operand difficulty smoothly by grade while always remaining strictly two-digit × two-digit.
 */
function generateTwoDigitMul(grade: Grade, rng: RandomFn): { stem: string; answer: number; explanation: string } {
  const ranges: Record<Grade, [number, number, number, number]> = {
    1: [10, 19, 10, 19],
    2: [11, 25, 10, 19],
    3: [11, 39, 11, 29],
    4: [12, 69, 12, 49],
    5: [15, 89, 15, 79],
    6: [21, 99, 21, 99],
  };
  const [minA, maxA, minB, maxB] = ranges[grade];
  const a = randInt(minA, maxA, rng);
  const b = randInt(minB, maxB, rng);
  const ans = a * b;
  const tens = Math.floor(b / 10) * 10;
  const ones = b % 10;
  const part1 = a * tens;
  const part2 = a * ones;
  const explanation =
    ones === 0
      ? `${a} × ${b}：先算 ${a} × ${b / 10} = ${a * (b / 10)}，再在末尾添一个 0，得 ${ans}。`
      : `拆成两步算：${a} × ${tens} = ${part1}，${a} × ${ones} = ${part2}，再把两数相加：${part1} + ${part2} = ${ans}。`;

  return { stem: `${a} × ${b} = ?`, answer: ans, explanation };
}

/**
 * Generates a single curriculum-safe math question.
 */
export function generateMathQuestion(
  grade: Grade,
  topic: MathTopic,
  index: number,
  rng: RandomFn = Math.random
): PracticeQuestion {
  let generated: { stem: string; answer: number; explanation: string };
  switch (topic) {
    case 'add_sub':
      generated = generateAddSub(grade, rng);
      break;
    case 'mul_div':
      generated = generateMulDiv(grade, rng);
      break;
    case 'mixed':
      generated = generateMixed(grade, rng);
      break;
    case 'two_digit_mul':
      generated = generateTwoDigitMul(grade, rng);
      break;
  }

  return {
    id: `gen-${grade}-${topic}-${Date.now()}-${index}-${Math.floor(rng() * 100000)}`,
    grade,
    topic,
    stem: generated.stem,
    answer: String(generated.answer),
    explanation: generated.explanation,
    source: 'generated',
  };
}

/**
 * Generates a set of unique questions (default 10) locally using JS.
 */
export function generateQuestionSet(
  grade: Grade,
  topic: MathTopic,
  count = 10,
  rng: RandomFn = Math.random
): PracticeQuestion[] {
  const results: PracticeQuestion[] = [];
  const seenStems = new Set<string>();
  let attempts = 0;
  const maxAttempts = count * 20;

  while (results.length < count && attempts < maxAttempts) {
    attempts += 1;
    const q = generateMathQuestion(grade, topic, results.length, rng);
    if (!seenStems.has(q.stem) || attempts > maxAttempts - count) {
      seenStems.add(q.stem);
      results.push(q);
    }
  }

  return results;
}

/**
 * Normalizes and checks whether the user's answer matches the expected answer exactly.
 */
export function checkAnswer(userAnswer: string, correctAnswer: string): boolean {
  const cleanUser = userAnswer.trim().replace(/\s+/g, '');
  const cleanCorrect = correctAnswer.trim().replace(/\s+/g, '');
  if (!cleanUser) {
    return false;
  }
  if (cleanUser === cleanCorrect) {
    return true;
  }
  // Handle leading zeros on pure non-negative integer inputs (e.g. "05" vs "5")
  if (/^\d+$/.test(cleanUser) && /^\d+$/.test(cleanCorrect)) {
    return Number(cleanUser) === Number(cleanCorrect);
  }
  return false;
}
