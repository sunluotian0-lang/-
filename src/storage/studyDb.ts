import type { BankQuestion, Grade, MathTopic, MistakeRecord } from '../types/study';
import { getAllowedTopicsForGrade, isTopicAllowedForGrade } from '../logic/mathGenerator';
import { createBackupPayload, type StudyBackupPayload } from '../logic/studyBackup';

const DB_NAME = 'FamilyStudyMachineDB';
const DB_VERSION = 1;
const STORE_MISTAKES = 'mistakes';
const STORE_BANK = 'questionBank';

const PREFS_KEY = 'family-study-machine:prefs';
const BANK_SEEDED_KEY = 'family-study-machine:bank-seeded';

export interface PracticePrefs {
  grade: Grade;
  topic: MathTopic;
}

const DEFAULT_PREFS: PracticePrefs = {
  grade: 1,
  topic: 'add_sub',
};

export function loadPracticePrefs(): PracticePrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<PracticePrefs>;
    const validGrade: Grade =
      parsed.grade && [1, 2, 3, 4, 5, 6].includes(parsed.grade) ? parsed.grade : DEFAULT_PREFS.grade;
    const rawTopic: MathTopic =
      parsed.topic && ['add_sub', 'mul_div', 'mixed', 'two_digit_mul'].includes(parsed.topic)
        ? parsed.topic
        : DEFAULT_PREFS.topic;
    const validTopic = isTopicAllowedForGrade(validGrade, rawTopic)
      ? rawTopic
      : getAllowedTopicsForGrade(validGrade)[0];
    return { grade: validGrade, topic: validTopic };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePracticePrefs(prefs: PracticePrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors for lightweight preference cache
  }
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openStudyDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_MISTAKES)) {
        const mistakeStore = db.createObjectStore(STORE_MISTAKES, { keyPath: 'id' });
        mistakeStore.createIndex('nextReviewAt', 'nextReviewAt', { unique: false });
        mistakeStore.createIndex('mastered', 'mastered', { unique: false });
        mistakeStore.createIndex('lastWrongAt', 'lastWrongAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_BANK)) {
        const bankStore = db.createObjectStore(STORE_BANK, { keyPath: 'id' });
        bankStore.createIndex('grade', 'grade', { unique: false });
        bankStore.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('无法打开本地数据库 IndexedDB'));
  });

  return dbPromise;
}

function runTx<T>(
  storeName: string,
  mode: IDBTransactionMode,
  executor: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openStudyDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = executor(store);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error('本地存储读写失败'));
      })
  );
}

// ==================== Mistakes Store ====================

export async function getAllMistakes(): Promise<MistakeRecord[]> {
  const list = await runTx<MistakeRecord[]>(STORE_MISTAKES, 'readonly', (store) => store.getAll());
  return list.sort((a, b) => b.lastWrongAt - a.lastWrongAt);
}

export async function findMistakeByStem(stem: string): Promise<MistakeRecord | null> {
  const all = await getAllMistakes();
  const normalized = stem.trim();
  return all.find((item) => item.stem.trim() === normalized) ?? null;
}

export async function saveMistake(record: MistakeRecord): Promise<void> {
  await runTx(STORE_MISTAKES, 'readwrite', (store) => store.put(record));
}

export async function deleteMistake(id: string): Promise<void> {
  await runTx(STORE_MISTAKES, 'readwrite', (store) => store.delete(id));
}

// ==================== Question Bank Store ====================

const INITIAL_BANK_SEED: Omit<BankQuestion, 'createdAt' | 'updatedAt'>[] = [
  {
    id: 'seed-bank-1',
    grade: 1,
    topic: 'add_sub',
    stem: '16 - 9 = ?',
    answer: '7',
    explanation: '破十法：把 16 分成 10 和 6，先算 10 - 9 = 1，再算 1 + 6 = 7。',
  },
  {
    id: 'seed-bank-2',
    grade: 2,
    topic: 'mul_div',
    stem: '7 × 8 = ?',
    answer: '56',
    explanation: '九九乘法口诀：七八五十六，所以 7 × 8 = 56。',
  },
  {
    id: 'seed-bank-3',
    grade: 3,
    topic: 'mixed',
    stem: '(24 + 16) × 3 = ?',
    answer: '120',
    explanation: '先算括号里 24 + 16 = 40，再算 40 × 3 = 120。',
  },
  {
    id: 'seed-bank-4',
    grade: 4,
    topic: 'two_digit_mul',
    stem: '25 × 16 = ?',
    answer: '400',
    explanation: '把 16 拆成 4 × 4，先算 25 × 4 = 100，再算 100 × 4 = 400。',
  },
];

export async function seedInitialBankIfNeeded(): Promise<void> {
  try {
    if (localStorage.getItem(BANK_SEEDED_KEY) === '1') {
      return;
    }
  } catch {
    // Proceed to check IndexedDB directly
  }

  const existing = await runTx<BankQuestion[]>(STORE_BANK, 'readonly', (store) => store.getAll());
  if (existing.length === 0) {
    const now = Date.now();
    const db = await openStudyDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_BANK, 'readwrite');
      const store = tx.objectStore(STORE_BANK);
      INITIAL_BANK_SEED.forEach((item, idx) => {
        store.put({
          ...item,
          createdAt: now - (INITIAL_BANK_SEED.length - idx) * 1000,
          updatedAt: now - (INITIAL_BANK_SEED.length - idx) * 1000,
        });
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('初始化示范题库失败'));
    });
  }

  try {
    localStorage.setItem(BANK_SEEDED_KEY, '1');
  } catch {
    // Ignore storage error
  }
}

export async function getAllBankQuestions(): Promise<BankQuestion[]> {
  await seedInitialBankIfNeeded();
  const list = await runTx<BankQuestion[]>(STORE_BANK, 'readonly', (store) => store.getAll());
  return list.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveBankQuestion(question: BankQuestion): Promise<void> {
  await runTx(STORE_BANK, 'readwrite', (store) => store.put(question));
}

export async function deleteBankQuestion(id: string): Promise<void> {
  await runTx(STORE_BANK, 'readwrite', (store) => store.delete(id));
}

// ==================== Backup Export / Import ====================

export async function exportAllStudyData(): Promise<StudyBackupPayload> {
  const [mistakes, questionBank] = await Promise.all([
    getAllMistakes(),
    getAllBankQuestions(),
  ]);
  return createBackupPayload(mistakes, questionBank);
}

export async function importStudyData(
  payload: StudyBackupPayload
): Promise<{ mistakeCount: number; bankCount: number }> {
  const db = await openStudyDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_MISTAKES, STORE_BANK], 'readwrite');
    const mistakeStore = tx.objectStore(STORE_MISTAKES);
    const bankStore = tx.objectStore(STORE_BANK);

    for (const m of payload.mistakes) {
      mistakeStore.put(m);
    }
    for (const q of payload.questionBank) {
      bankStore.put(q);
    }

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('写入本地数据库失败'));
    tx.onabort = () => reject(tx.error ?? new Error('导入事务被中止'));
  });

  try {
    localStorage.setItem(BANK_SEEDED_KEY, '1');
  } catch {
    // Ignore storage error
  }

  return {
    mistakeCount: payload.mistakes.length,
    bankCount: payload.questionBank.length,
  };
}
