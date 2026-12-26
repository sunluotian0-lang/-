import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ALL_GRADES,
  GRADE_LABELS,
  MATH_TOPICS,
  type Grade,
  type MathTopic,
  type PracticeQuestion,
} from '../types/study';
import {
  checkAnswer,
  generateQuestionSet,
  getAllowedTopicsForGrade,
  getAnswerInputMode,
  getTopicDisabledHint,
  getTopicDisplayLabel,
  isTopicAllowedForGrade,
} from '../logic/mathGenerator';
import { buildMistakeOnWrong } from '../logic/mistakeScheduler';
import {
  findMistakeByStem,
  loadPracticePrefs,
  saveMistake,
  savePracticePrefs,
} from '../storage/studyDb';
import { NumericKeypad } from './NumericKeypad';
import {
  ScratchpadCanvas,
  type ScratchpadHandle,
  type Stroke,
} from './ScratchpadCanvas';

interface AnswerRecord {
  userAnswer: string;
  submitted: boolean;
  isCorrect: boolean;
  savedToMistakes: boolean;
}

interface MathPracticeViewProps {
  initialCustomQuestions?: PracticeQuestion[] | null;
  autoStart?: boolean;
  onGoHome: () => void;
  onGoMistakes: () => void;
  onGoTodayMistakes?: () => void;
  onDataChanged: () => void;
}

const TEXT_QUICK_CHOICES = ['A', 'B', 'C', 'D'] as const;
const EMPTY_STROKES: Stroke[] = [];

export function MathPracticeView({
  initialCustomQuestions = null,
  autoStart = false,
  onGoHome,
  onGoMistakes,
  onGoTodayMistakes,
  onDataChanged,
}: MathPracticeViewProps) {
  const initialPrefs = loadPracticePrefs();
  const [grade, setGrade] = useState<Grade>(initialPrefs.grade);
  const [topic, setTopic] = useState<MathTopic>(initialPrefs.topic);
  const [topicSwitchNotice, setTopicSwitchNotice] = useState('');

  const [questions, setQuestions] = useState<PracticeQuestion[]>(() => {
    if (initialCustomQuestions && initialCustomQuestions.length > 0) {
      return initialCustomQuestions;
    }
    if (autoStart) {
      return generateQuestionSet(initialPrefs.grade, initialPrefs.topic, 10);
    }
    return [];
  });

  const [isCustomSession, setIsCustomSession] = useState<boolean>(
    Boolean(initialCustomQuestions && initialCustomQuestions.length > 0)
  );
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, AnswerRecord>>({});
  const [strokesByQuestion, setStrokesByQuestion] = useState<Record<string, Stroke[]>>({});
  const [showExplanation, setShowExplanation] = useState(false);
  const [validationError, setValidationError] = useState('');
  const [showSummary, setShowSummary] = useState(false);

  const scratchpadRef = useRef<ScratchpadHandle | null>(null);

  const handleSelectGrade = (nextGrade: Grade) => {
    setGrade(nextGrade);
    if (!isTopicAllowedForGrade(nextGrade, topic)) {
      const fallbackTopic = getAllowedTopicsForGrade(nextGrade)[0];
      setTopic(fallbackTopic);
      savePracticePrefs({ grade: nextGrade, topic: fallbackTopic });
      setTopicSwitchNotice(
        `已为你切换到${GRADE_LABELS[nextGrade]}可用题型「${getTopicDisplayLabel(nextGrade, fallbackTopic)}」。`
      );
    } else {
      savePracticePrefs({ grade: nextGrade, topic });
      setTopicSwitchNotice('');
    }
  };

  const handleSelectTopic = (nextTopic: MathTopic) => {
    if (!isTopicAllowedForGrade(grade, nextTopic)) return;
    setTopic(nextTopic);
    setTopicSwitchNotice('');
    savePracticePrefs({ grade, topic: nextTopic });
  };

  const startNewGeneratedSession = useCallback(
    (targetGrade: Grade, targetTopic: MathTopic) => {
      const safeTopic = isTopicAllowedForGrade(targetGrade, targetTopic)
        ? targetTopic
        : getAllowedTopicsForGrade(targetGrade)[0];
      const nextSet = generateQuestionSet(targetGrade, safeTopic, 10);
      setIsCustomSession(false);
      setQuestions(nextSet);
      setCurrentIndex(0);
      setAnswers({});
      setStrokesByQuestion({});
      setShowExplanation(false);
      setValidationError('');
      setShowSummary(false);
    },
    []
  );

  const currentQuestion = questions[currentIndex] ?? null;
  const currentRecord: AnswerRecord = currentQuestion
    ? answers[currentQuestion.id] ?? {
        userAnswer: '',
        submitted: false,
        isCorrect: false,
        savedToMistakes: false,
      }
    : {
        userAnswer: '',
        submitted: false,
        isCorrect: false,
        savedToMistakes: false,
      };

  const answerInputMode = useMemo(
    () => (currentQuestion ? getAnswerInputMode(currentQuestion.answer) : 'integer'),
    [currentQuestion]
  );
  const showDecimalKey = answerInputMode === 'decimal';
  const showFractionKey = answerInputMode === 'fraction';
  const isTextAnswerMode = answerInputMode === 'text';

  const updateCurrentInput = useCallback(
    (updater: (prev: string) => string) => {
      if (!currentQuestion) return;
      setValidationError('');
      setAnswers((prev) => {
        const existing = prev[currentQuestion.id] ?? {
          userAnswer: '',
          submitted: false,
          isCorrect: false,
          savedToMistakes: false,
        };
        if (existing.submitted) return prev;
        const maxLen = isTextAnswerMode ? 32 : 16;
        const nextVal = updater(existing.userAnswer).slice(0, maxLen);
        return {
          ...prev,
          [currentQuestion.id]: {
            ...existing,
            userAnswer: nextVal,
          },
        };
      });
    },
    [currentQuestion, isTextAnswerMode]
  );

  const handleDigit = useCallback(
    (digit: string) => {
      updateCurrentInput((prev) => prev + digit);
    },
    [updateCurrentInput]
  );

  const handleBackspace = useCallback(() => {
    updateCurrentInput((prev) => prev.slice(0, -1));
  }, [updateCurrentInput]);

  const handleClearInput = useCallback(() => {
    updateCurrentInput(() => '');
  }, [updateCurrentInput]);

  const handleSubmit = useCallback(async () => {
    if (!currentQuestion) return;
    if (currentRecord.submitted) return;

    const trimmed = currentRecord.userAnswer.trim();
    if (!trimmed) {
      setValidationError(
        isTextAnswerMode ? '请先输入文字答案后再提交。' : '请先输入答案后再提交。'
      );
      return;
    }

    const isCorrect = checkAnswer(trimmed, currentQuestion.answer);
    let savedToMistakes = false;

    if (!isCorrect) {
      try {
        const draftDataUrl = scratchpadRef.current?.exportThumbnail() ?? null;
        const existing = await findMistakeByStem(currentQuestion.stem);
        const mistakeRecord = buildMistakeOnWrong(
          currentQuestion,
          trimmed,
          draftDataUrl,
          existing
        );
        await saveMistake(mistakeRecord);
        savedToMistakes = true;
        onDataChanged();
      } catch {
        // Still grade locally even if IndexedDB write fails
      }
    }

    setAnswers((prev) => ({
      ...prev,
      [currentQuestion.id]: {
        userAnswer: trimmed,
        submitted: true,
        isCorrect,
        savedToMistakes,
      },
    }));
    setValidationError('');
  }, [currentQuestion, currentRecord, isTextAnswerMode, onDataChanged]);

  const handlePrev = () => {
    if (currentIndex > 0) {
      setCurrentIndex((i) => i - 1);
      setShowExplanation(false);
      setValidationError('');
    }
  };

  const handleNext = () => {
    if (currentIndex < questions.length - 1) {
      setCurrentIndex((i) => i + 1);
      setShowExplanation(false);
      setValidationError('');
    } else {
      setShowSummary(true);
    }
  };

  // Support physical keyboard input for digits, '.', '/', Backspace, Enter while practicing
  useEffect(() => {
    if (!currentQuestion || showSummary || isTextAnswerMode) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === '.' && showDecimalKey) {
        e.preventDefault();
        handleDigit('.');
      } else if (e.key === '/' && showFractionKey) {
        e.preventDefault();
        handleDigit('/');
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        void handleSubmit();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    currentQuestion,
    showSummary,
    isTextAnswerMode,
    showDecimalKey,
    showFractionKey,
    handleDigit,
    handleBackspace,
    handleSubmit,
  ]);

  // ==================== 1. Setup Screen ====================
  if (questions.length === 0) {
    return (
      <div className="min-h-screen bg-white text-black flex flex-col">
        <header className="border-b-2 border-black px-5 py-4">
          <div className="max-w-[1160px] mx-auto flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={onGoHome}
                className="eink-btn px-5 whitespace-nowrap"
              >
                ← 返回首页
              </button>
              <h1 className="text-[32px] font-bold whitespace-nowrap">数学口算</h1>
            </div>
            <span className="text-[24px] text-[#333333] whitespace-nowrap">
              本地随机出题 · 每组 10 题
            </span>
          </div>
        </header>

        <main className="flex-1 px-5 py-6">
          <div className="max-w-[1160px] mx-auto flex flex-col gap-7">
            <section aria-labelledby="grade-heading">
              <h2 id="grade-heading" className="text-[28px] font-bold mb-3">
                第一步：选择年级
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
                {ALL_GRADES.map((g) => (
                  <button
                    key={g}
                    type="button"
                    aria-pressed={grade === g}
                    onClick={() => handleSelectGrade(g)}
                    className={`eink-btn min-h-[64px] whitespace-nowrap ${
                      grade === g ? 'eink-btn-active' : ''
                    }`}
                  >
                    {GRADE_LABELS[g]}
                  </button>
                ))}
              </div>
            </section>

            <section aria-labelledby="topic-heading">
              <h2 id="topic-heading" className="text-[28px] font-bold mb-3">
                第二步：选择题型
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {MATH_TOPICS.map((t) => {
                  const allowed = isTopicAllowedForGrade(grade, t);
                  const disabledHint = getTopicDisabledHint(grade, t);
                  const label = getTopicDisplayLabel(grade, t);
                  return (
                    <button
                      key={t}
                      type="button"
                      disabled={!allowed}
                      aria-pressed={allowed && topic === t}
                      onClick={() => handleSelectTopic(t)}
                      className={`eink-btn min-h-[68px] whitespace-nowrap ${
                        allowed && topic === t ? 'eink-btn-active' : ''
                      }`}
                    >
                      {disabledHint ? `${label}（${disabledHint}）` : label}
                    </button>
                  );
                })}
              </div>

              {topicSwitchNotice && (
                <div
                  role="status"
                  data-testid="topic-switch-notice"
                  className="mt-3 border-2 border-black rounded-[4px] px-4 py-2.5 bg-[#EFEFEF] text-[24px] font-bold"
                >
                  提示：{topicSwitchNotice}
                </div>
              )}
            </section>

            <section className="eink-panel p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="text-[24px]">
                当前已选：
                <strong className="font-bold">
                  {GRADE_LABELS[grade]} · {getTopicDisplayLabel(grade, topic)}
                </strong>
                （共 10 题，含手写草稿板与精确判分）
              </div>
              <button
                type="button"
                onClick={() => startNewGeneratedSession(grade, topic)}
                className="eink-btn eink-btn-active min-h-[68px] px-8 text-[28px] whitespace-nowrap w-full sm:w-auto"
              >
                开始练习（10道题）
              </button>
            </section>
          </div>
        </main>
      </div>
    );
  }

  // ==================== 2. Session Summary Screen ====================
  if (showSummary) {
    const total = questions.length;
    const submittedCount = questions.filter((q) => answers[q.id]?.submitted).length;
    const correctCount = questions.filter((q) => answers[q.id]?.isCorrect).length;
    const wrongCount = questions.filter(
      (q) => answers[q.id]?.submitted && !answers[q.id]?.isCorrect
    ).length;

    return (
      <div className="min-h-screen bg-white text-black flex flex-col">
        <header className="border-b-2 border-black px-5 py-4">
          <div className="max-w-[1160px] mx-auto flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={onGoHome}
                className="eink-btn px-5 whitespace-nowrap"
              >
                ← 返回首页
              </button>
              <h1 className="text-[32px] font-bold">练习成绩单</h1>
            </div>
            <span className="text-[28px] font-bold tabular-nums">
              答对 {correctCount} / {total} 题
            </span>
          </div>
        </header>

        <main className="flex-1 px-5 py-6">
          <div className="max-w-[1160px] mx-auto flex flex-col gap-6">
            <section className="eink-panel p-5 flex flex-wrap items-center justify-between gap-4 text-[24px] tabular-nums">
              <div>
                已完成：<strong>{submittedCount}</strong> 题 · 答对：
                <strong>{correctCount}</strong> 题 · 答错：
                <strong>{wrongCount}</strong> 题（错题已自动存入本地错题本）
              </div>
              <div className="flex flex-wrap gap-3">
                {wrongCount > 0 && onGoTodayMistakes && (
                  <button
                    type="button"
                    onClick={onGoTodayMistakes}
                    className="eink-btn eink-btn-active px-6 whitespace-nowrap"
                  >
                    今日错题当场重练
                  </button>
                )}
                {!isCustomSession && (
                  <button
                    type="button"
                    onClick={() => startNewGeneratedSession(grade, topic)}
                    className={`eink-btn px-6 whitespace-nowrap ${
                      wrongCount === 0 ? 'eink-btn-active' : ''
                    }`}
                  >
                    再来一组
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setShowSummary(false);
                    setQuestions([]);
                  }}
                  className="eink-btn px-6 whitespace-nowrap"
                >
                  重选年级题型
                </button>
                <button
                  type="button"
                  onClick={onGoMistakes}
                  className="eink-btn px-6 whitespace-nowrap"
                >
                  去错题复习
                </button>
              </div>
            </section>

            <section aria-label="答题明细" className="flex flex-col gap-3">
              {questions.map((q, idx) => {
                const rec = answers[q.id];
                const statusText = !rec?.submitted
                  ? '未作答'
                  : rec.isCorrect
                    ? '✓ 正确'
                    : '✕ 错误（已入错题本）';
                return (
                  <div
                    key={q.id}
                    className="eink-panel p-4 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div className="flex flex-wrap items-baseline gap-4">
                      <span className="text-[24px] font-bold tabular-nums">
                        {idx + 1}.
                      </span>
                      <span className="text-[32px] font-bold tabular-nums">
                        {q.stem}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-5 text-[24px] tabular-nums">
                      <span>我的答案：{rec?.submitted ? rec.userAnswer : '—'}</span>
                      <span>正确答案：{q.answer}</span>
                      <span className="font-bold">{statusText}</span>
                    </div>
                  </div>
                );
              })}
            </section>
          </div>
        </main>
      </div>
    );
  }

  // ==================== 3. Active Question Workspace ====================
  const headerSubject = isCustomSession
    ? '题库练习'
    : `数学口算 · ${GRADE_LABELS[grade]} · ${getTopicDisplayLabel(grade, topic)}`;
  const currentStrokes = currentQuestion
    ? strokesByQuestion[currentQuestion.id] ?? EMPTY_STROKES
    : EMPTY_STROKES;

  return (
    <div className="min-h-screen bg-white text-black flex flex-col pb-[152px] sm:pb-[88px]">
      {/* Top Bar: Subject / Progress */}
      <header className="border-b-2 border-black px-4 py-2.5 bg-white">
        <div className="max-w-[1360px] mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onGoHome}
              className="eink-btn px-4 whitespace-nowrap"
            >
              ← 首页
            </button>
            {!isCustomSession && (
              <button
                type="button"
                onClick={() => setQuestions([])}
                className="eink-btn px-4 whitespace-nowrap"
              >
                换题型
              </button>
            )}
            <span className="text-[24px] font-bold whitespace-nowrap">
              {headerSubject}
            </span>
          </div>
          <div
            className="text-[26px] font-bold tabular-nums whitespace-nowrap"
            data-testid="question-progress"
          >
            第 {currentIndex + 1}/{questions.length} 题
          </div>
        </div>
      </header>

      {/* Middle Area: Stem + Answer + Keypad (Left) & Scratchpad (Right) */}
      <main className="flex-1 px-4 py-3">
        <div className="max-w-[1360px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* Left Column: Stem + Input + Feedback + Keypad */}
          <div className="lg:col-span-6 flex flex-col gap-3">
            <section className="eink-panel p-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div
                  className="text-[36px] md:text-[42px] font-bold leading-tight tracking-wide tabular-nums break-words"
                  data-testid="question-stem"
                >
                  {currentQuestion?.stem}
                </div>

                {isTextAnswerMode ? (
                  <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto flex-1 justify-end">
                    <input
                      type="text"
                      value={currentRecord.userAnswer}
                      disabled={currentRecord.submitted}
                      aria-label="文字答案输入框"
                      data-testid="answer-text-input"
                      placeholder="输入文字答案"
                      onChange={(e) => {
                        const val = e.target.value;
                        updateCurrentInput(() => val);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleSubmit();
                        }
                      }}
                      className="min-w-[200px] flex-1 sm:max-w-[280px] min-h-[58px] border-2 border-black rounded-[4px] px-4 text-[30px] font-bold bg-white text-black"
                    />
                    <span className="text-[24px] text-[#333333] whitespace-nowrap">
                      请直接输入文字答案
                    </span>
                  </div>
                ) : (
                  <div
                    role="textbox"
                    aria-readonly="true"
                    aria-label="当前输入的答案"
                    data-testid="answer-display"
                    className="min-w-[180px] flex-1 sm:flex-none sm:min-w-[200px] min-h-[58px] border-2 border-black rounded-[4px] px-4 flex items-center text-[32px] font-bold tabular-nums bg-white"
                  >
                    {currentRecord.userAnswer || (
                      <span className="text-[24px] font-normal text-[#777777]">输入答案</span>
                    )}
                  </div>
                )}
              </div>

              {validationError && (
                <div
                  role="alert"
                  className="border-2 border-black rounded-[4px] px-3 py-2 text-[24px] font-bold bg-[#EFEFEF]"
                >
                  提示：{validationError}
                </div>
              )}

              {currentRecord.submitted && (
                <div
                  role="status"
                  data-testid="grade-feedback"
                  className={`border-2 border-black rounded-[4px] px-3 py-2 text-[24px] font-bold tabular-nums ${
                    currentRecord.isCorrect
                      ? 'bg-white text-black'
                      : 'bg-black text-white'
                  }`}
                >
                  {currentRecord.isCorrect ? (
                    <span>✓ 回答正确！答案：{currentQuestion?.answer}</span>
                  ) : (
                    <span>
                      ✕ 回答错误 · 正确答案：{currentQuestion?.answer}
                      {currentRecord.savedToMistakes ? '（已存错题本）' : ''}
                    </span>
                  )}
                </div>
              )}

              {showExplanation && currentQuestion && (
                <div
                  data-testid="explanation-box"
                  className="border-2 border-black rounded-[4px] px-3 py-2.5 bg-[#F4F4F4] text-[24px] text-black leading-snug"
                >
                  <span className="font-bold">解析：</span>
                  <span>{currentQuestion.explanation}</span>
                </div>
              )}
            </section>

            {isTextAnswerMode ? (
              <div
                className="flex flex-col gap-2"
                role="group"
                aria-label="文字答案快捷按键"
              >
                <div className="grid grid-cols-4 gap-2">
                  {TEXT_QUICK_CHOICES.map((letter) => (
                    <button
                      key={letter}
                      type="button"
                      disabled={currentRecord.submitted}
                      onClick={() => updateCurrentInput(() => letter)}
                      className={`eink-btn min-h-[58px] text-[28px] font-bold ${
                        currentRecord.userAnswer.trim().toUpperCase() === letter
                          ? 'eink-btn-active'
                          : ''
                      }`}
                    >
                      {letter}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={currentRecord.submitted}
                    onClick={handleClearInput}
                    className="eink-btn min-h-[58px] text-[24px] font-bold whitespace-nowrap"
                  >
                    清空答案
                  </button>
                  <button
                    type="button"
                    disabled={currentRecord.submitted}
                    onClick={handleBackspace}
                    className="eink-btn min-h-[58px] text-[24px] font-bold whitespace-nowrap"
                  >
                    退格
                  </button>
                </div>
              </div>
            ) : (
              <NumericKeypad
                onDigit={handleDigit}
                onBackspace={handleBackspace}
                onClear={handleClearInput}
                disabled={currentRecord.submitted}
                showDecimal={showDecimalKey}
                showFraction={showFractionKey}
              />
            )}
          </div>

          {/* Right Column: Pressure-Sensitive Handwriting Scratchpad */}
          <div className="lg:col-span-6 flex flex-col">
            <ScratchpadCanvas
              ref={scratchpadRef}
              resetKey={currentQuestion?.id}
              strokes={currentStrokes}
              onStrokesChange={(next) => {
                if (!currentQuestion) return;
                setStrokesByQuestion((prev) => ({
                  ...prev,
                  [currentQuestion.id]: next,
                }));
              }}
            />
          </div>
        </div>
      </main>

      {/* Fixed Bottom Bar: Four Large Buttons */}
      <footer className="fixed bottom-0 left-0 right-0 bg-white border-t-2 border-black px-3 py-2.5 z-20">
        <div className="max-w-[1360px] mx-auto grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <button
            type="button"
            onClick={handlePrev}
            disabled={currentIndex === 0}
            className="eink-btn min-h-[58px] whitespace-nowrap"
          >
            上一题
          </button>
          <button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={currentRecord.submitted}
            className={`eink-btn min-h-[58px] whitespace-nowrap ${
              !currentRecord.submitted ? 'eink-btn-active' : ''
            }`}
          >
            {currentRecord.submitted ? '已提交' : '提交答案'}
          </button>
          <button
            type="button"
            onClick={handleNext}
            className="eink-btn min-h-[58px] whitespace-nowrap"
          >
            {currentIndex === questions.length - 1 ? '查看成绩' : '下一题'}
          </button>
          <button
            type="button"
            aria-expanded={showExplanation}
            onClick={() => setShowExplanation((prev) => !prev)}
            className={`eink-btn min-h-[58px] whitespace-nowrap ${
              showExplanation ? 'eink-btn-active' : ''
            }`}
          >
            {showExplanation ? '收起解析' : '看解析'}
          </button>
        </div>
      </footer>
    </div>
  );
}
