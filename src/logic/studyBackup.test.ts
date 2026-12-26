import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BACKUP_SCHEMA_VERSION,
  buildBackupFilename,
  createBackupPayload,
  parseAndValidateBackup,
} from './studyBackup';
import type { BankQuestion, MistakeRecord } from '../types/study';

const SAMPLE_MISTAKE: MistakeRecord = {
  id: 'm-1',
  stem: '12 - 5 = ?',
  correctAnswer: '7',
  explanation: '12 - 5 = 7',
  grade: 1,
  topic: 'add_sub',
  lastUserAnswer: '6',
  wrongCount: 1,
  firstWrongAt: 1700000000000,
  lastWrongAt: 1700000000000,
  stage: 0,
  consecutiveCorrect: 0,
  mastered: false,
  nextReviewAt: 1700086400000,
  lastReviewedAt: null,
  draftDataUrl: null,
};

const SAMPLE_BANK: BankQuestion = {
  id: 'b-1',
  grade: 5,
  topic: 'custom',
  stem: '3 ÷ 4 = ?（小数）',
  answer: '0.75',
  explanation: '3 ÷ 4 = 0.75',
  createdAt: 1700000000000,
  updatedAt: 1700000000000,
};

test('buildBackupFilename formats date as study-backup-YYYY-MM-DD.json', () => {
  const filename = buildBackupFilename(new Date(2026, 11, 26));
  assert.equal(filename, 'study-backup-2026-12-26.json');
});

test('createBackupPayload and parseAndValidateBackup round-trip cleanly', () => {
  const payload = createBackupPayload([SAMPLE_MISTAKE], [SAMPLE_BANK], new Date(2026, 11, 26));
  assert.equal(payload.version, BACKUP_SCHEMA_VERSION);
  const raw = JSON.stringify(payload);
  const parsed = parseAndValidateBackup(raw);
  assert.equal(parsed.version, BACKUP_SCHEMA_VERSION);
  assert.equal(parsed.mistakes.length, 1);
  assert.equal(parsed.mistakes[0].id, 'm-1');
  assert.equal(parsed.questionBank.length, 1);
  assert.equal(parsed.questionBank[0].answer, '0.75');
});

test('parseAndValidateBackup rejects malformed JSON and invalid schemas', () => {
  assert.throws(() => parseAndValidateBackup('{not json'), /JSON/);
  assert.throws(() => parseAndValidateBackup(JSON.stringify({ mistakes: [], questionBank: [] })), /版本号/);
  assert.throws(() => parseAndValidateBackup(JSON.stringify({ version: 1, mistakes: [] })), /数组/);
  assert.throws(
    () =>
      parseAndValidateBackup(
        JSON.stringify({
          version: 1,
          mistakes: [],
          questionBank: [{ id: 'b1', grade: 9, topic: 'custom', stem: '1+1=?', answer: '2' }],
        })
      ),
    /年级/
  );
});
