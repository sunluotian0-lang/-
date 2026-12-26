import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  GRADE_LABELS,
  type MistakeRecord,
} from '../types/study';
import {
  checkAnswer,
  getAnswerInputMode,
  getTopicDisplayLabel,
} from '../logic/mathGenerator';
import {
  applyReviewResult,
  formatDueStatus,
  formatShortDateTime,
  getDueMistakes,
  getStageLabel,
  getTodayWrongMistakes,
  getUnmasteredMistakes,
  isMistakeDue,
  MASTERY_STREAK_TARGET,
} from '../logic/mistakeScheduler';
import { deleteMistake, saveMistake } from '../storage/studyDb';
import { NumericKeypad } from './NumericKeypad';
import {
  ScratchpadCanvas,
  type ScratchpadHandle,
  type Stroke,
} from './ScratchpadCanvas';

type ReviewMode = 'due' | 'early' | 'today';

interface ReviewAttemptState {
  userAnswer: string;
  submitted: boolean;
  isCorrect: boolean;
  wasDue: boolean;
  updatedRecord: MistakeRecord | null;
}

interface MistakeReviewViewProps {
  mistakes: MistakeRecord[];
  initialStartMode?: 'auto' | 'today';
  onGoHome: () => void;
  onGoMath: () => void;
  onDataChanged: () => Promise<void>;
}

const TEXT_QUICK_CHOICES = ['A', 'B', 'C', 'D'] as const;
const EMPTY_STROKES: Stroke[] = [];

export function MistakeReviewView({
  mistakes,
  initialStartMode = 'auto',
  onGoHome,
  onGoMath,
  onDataChanged,
}: MistakeReviewViewProps) {
  const [activeTab, setActiveTab] = useState<'review' | 'list'>('review');
  const [listFilter, setListFilter] = useState<'unmastered' | 'mastered' | 'all'>('unmastered');

  const dueMistakes = useMemo(() => getDueMistakes(mistakes), [mistakes]);
  const todayWrongMistakes = useMemo(() => getTodayWrongMistakes(mistakes), [mistakes]);
  const unmasteredMistakes = useMemo(() => getUnmasteredMistakes(mistakes), [mistakes]);
  const masteredCount = useMemo(
    () => mistakes.filter((m) => m.mastered).length,
    [mistakes]
  );

  // Active review queue snapshot so items don't jump mid-question when saved
  const [reviewQueue, setReviewQueue] = useState<MistakeRecord[]>([]);
  const [reviewModeLabel, setReviewModeLabel] = useState<ReviewMode>('due');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [attempts, setAttempts] = useState<Record<string, ReviewAttemptState>>({});
  const [strokesById, setStrokesById] = useState<Record<string, Stroke[]>>({});
  const [showExplanation, setShowExplanation] = useState(false);
  const [validationError, setValidationError] = useState('');
  const [sessionFinished, setSessionFinished] = useState(false);

  const [previewDraft, setPreviewDraft] = useState<{
    stem: string;
    dataUrl: string;
  } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const scratchpadRef = useRef<ScratchpadHandle | null>(null);

  const startReviewSession = useCallback(
    (items: MistakeRecord[], mode: ReviewMode) => {
      setReviewQueue(items);
      setReviewModeLabel(mode);
      setCurrentIndex(0);
      setAttempts({});
      setStrokesById({});
      setShowExplanation(false);
      setValidationError('');
      setSessionFinished(false);
      setActiveTab('review');
    },
    []
  );

  // Auto-load requested queue on first visit
  const initializedRef = useRef(false);
  useEffect(() => {
    if (initializedRef.current || activeTab !== 'review') return;
    if (initialStartMode === 'today' && todayWrongMistakes.length > 0) {
      initializedRef.current = true;
      startReviewSession(todayWrongMistakes, 'today');
      return;
    }
    if (dueMistakes.length > 0) {
      initializedRef.current = true;
      startReviewSession(dueMistakes, 'due');
    }
  }, [activeTab, initialStartMode, todayWrongMistakes, dueMistakes, startReviewSession]);

  const currentItem = reviewQueue[currentIndex] ?? null;
  const currentAttempt: ReviewAttemptState = currentItem
    ? attempts[currentItem.id] ?? {
        userAnswer: '',
        submitted: false,
        isCorrect: false,
        wasDue: false,
        updatedRecord: null,
      }
    : {
        userAnswer: '',
        submitted: false,
        isCorrect: false,
        wasDue: false,
        updatedRecord: null,
      };

  const answerInputMode = useMemo(
    () => (currentItem ? getAnswerInputMode(currentItem.correctAnswer) : 'integer'),
    [currentItem]
  );
  const showDecimalKey = answerInputMode === 'decimal';
  const showFractionKey = answerInputMode === 'fraction';
  const isTextAnswerMode = answerInputMode === 'text';

  const updateInput = useCallback(
    (updater: (prev: string) => string) => {
      if (!currentItem) return;
      setValidationError('');
      setAttempts((prev) => {
        const existing = prev[currentItem.id] ?? {
          userAnswer: '',
          submitted: false,
          isCorrect: false,
          wasDue: false,
          updatedRecord: null,
        };
        if (existing.submitted) return prev;
        const maxLen = isTextAnswerMode ? 32 : 16;
        return {
          ...prev,
          [currentItem.id]: {
            ...existing,
            userAnswer: updater(existing.userAnswer).slice(0, maxLen),
          },
        };
      });
    },
    [currentItem, isTextAnswerMode]
  );

  const handleSubmit = useCallback(async () => {
    if (!currentItem || currentAttempt.submitted) return;
    const trimmed = currentAttempt.userAnswer.trim();
    if (!trimmed) {
      setValidationError(
        isTextAnswerMode ? '请先输入文字答案后再提交。' : '请先输入答案后再提交。'
      );
      return;
    }

    const now = Date.now();
    const isCorrect = checkAnswer(trimmed, currentItem.correctAnswer);
    const forceEarly = reviewModeLabel === 'today';
    const wasDue = !forceEarly && isMistakeDue(currentItem, now);
    const draftDataUrl = scratchpadRef.current?.exportThumbnail() ?? null;
    const updated = applyReviewResult(currentItem, isCorrect, trimmed, draftDataUrl, now, forceEarly);

    await saveMistake(updated);
    await onDataChanged();

    setAttempts((prev) => ({
      ...prev,
      [currentItem.id]: {
        userAnswer: trimmed,
        submitted: true,
        isCorrect,
        wasDue,
        updatedRecord: updated,
      },
    }));
    setValidationError('');
  }, [currentItem, currentAttempt, isTextAnswerMode, reviewModeLabel, onDataChanged]);

  // Keyboard support during review (digits, '.', '/', Backspace, Enter)
  useEffect(() => {
    if (activeTab !== 'review' || !currentItem || sessionFinished || previewDraft || isTextAnswerMode) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        updateInput((p) => p + e.key);
      } else if (e.key === '.' && showDecimalKey) {
        e.preventDefault();
        updateInput((p) => p + '.');
      } else if (e.key === '/' && showFractionKey) {
        e.preventDefault();
        updateInput((p) => p + '/');
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        updateInput((p) => p.slice(0, -1));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        void handleSubmit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTab,
    currentItem,
    sessionFinished,
    previewDraft,
    isTextAnswerMode,
    showDecimalKey,
    showFractionKey,
    updateInput,
    handleSubmit,
  ]);

  const handleDeleteRecord = async (id: string) => {
    await deleteMistake(id);
    setConfirmDeleteId(null);
    await onDataChanged();
  };

  const filteredList = useMemo(() => {
    if (listFilter === 'unmastered') return mistakes.filter((m) => !m.mastered);
    if (listFilter === 'mastered') return mistakes.filter((m) => m.mastered);
    return mistakes;
  }, [mistakes, listFilter]);

  const isInActiveReview =
    activeTab === 'review' && reviewQueue.length > 0 && !sessionFinished && currentItem !== null;

  const modeDisplayName =
    reviewModeLabel === 'due'
      ? '到期复习'
      : reviewModeLabel === 'today'
        ? '今日当场重练'
        : '提前复习';

  return (
    <div className={`min-h-screen bg-white text-black flex flex-col ${isInActiveReview ? 'pb-[152px] sm:pb-[88px]' : ''}`}>
      {/* Top Bar */}
      <header className="border-b-2 border-black px-5 py-3 bg-white">
        <div className="max-w-[1360px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onGoHome}
              className="eink-btn px-4 whitespace-nowrap"
            >
              ← 返回首页
            </button>
            <h1 className="text-[30px] font-bold whitespace-nowrap">错题复习</h1>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-pressed={activeTab === 'review'}
                onClick={() => setActiveTab('review')}
                className={`eink-btn px-4 whitespace-nowrap ${
                  activeTab === 'review' ? 'eink-btn-active' : ''
                }`}
              >
                开始复习
              </button>
              <button
                type="button"
                aria-pressed={activeTab === 'list'}
                onClick={() => setActiveTab('list')}
                className={`eink-btn px-4 whitespace-nowrap tabular-nums ${
                  activeTab === 'list' ? 'eink-btn-active' : ''
                }`}
              >
                错题本记录（{mistakes.length}）
              </button>
            </div>
          </div>

          {isInActiveReview ? (
            <div className="text-[28px] font-bold tabular-nums whitespace-nowrap">
              {modeDisplayName} · 第 {currentIndex + 1}/{reviewQueue.length} 题
            </div>
          ) : (
            <div className="text-[24px] tabular-nums whitespace-nowrap">
              今日到期 {dueMistakes.length} 题 · 今日新错 {todayWrongMistakes.length} 题 · 已掌握{' '}
              {masteredCount} 题
            </div>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 px-5 py-5">
        <div className="max-w-[1360px] mx-auto">
          {/* ==================== Review Tab ==================== */}
          {activeTab === 'review' && (
            <>
              {isInActiveReview && currentItem ? (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                  <div className="lg:col-span-6 flex flex-col gap-4">
                    <section className="eink-panel p-5 flex flex-col gap-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[24px] text-[#333333] border-b-2 border-black pb-3 tabular-nums">
                        <span>
                          {GRADE_LABELS[currentItem.grade]} ·{' '}
                          {getTopicDisplayLabel(currentItem.grade, currentItem.topic)} ·{' '}
                          {getStageLabel(currentItem.stage, currentItem.mastered)} · 连续答对{' '}
                          {currentItem.consecutiveCorrect}/{MASTERY_STREAK_TARGET} 次
                        </span>
                        {currentItem.draftDataUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewDraft({
                                stem: currentItem.stem,
                                dataUrl: currentItem.draftDataUrl!,
                              })
                            }
                            className="eink-btn px-4 whitespace-nowrap"
                          >
                            查看历史草稿
                          </button>
                        )}
                      </div>

                      <div className="text-[24px] text-[#333333] tabular-nums">
                        上次错答：<strong>{currentItem.lastUserAnswer}</strong> · 累计答错{' '}
                        <strong>{currentItem.wrongCount}</strong> 次 · 原定复习：
                        <strong>{formatShortDateTime(currentItem.nextReviewAt)}</strong>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div
                          className="text-[36px] md:text-[42px] font-bold leading-tight tabular-nums break-words"
                          data-testid="review-stem"
                        >
                          {currentItem.stem}
                        </div>

                        {isTextAnswerMode ? (
                          <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto flex-1 justify-end">
                            <input
                              type="text"
                              value={currentAttempt.userAnswer}
                              disabled={currentAttempt.submitted}
                              aria-label="错题文字答案输入框"
                              data-testid="review-text-input"
                              placeholder="输入文字答案"
                              onChange={(e) => {
                                const val = e.target.value;
                                updateInput(() => val);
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
                            aria-label="错题复习答案输入"
                            data-testid="review-answer-display"
                            className="min-w-[180px] flex-1 sm:flex-none sm:min-w-[200px] min-h-[58px] border-2 border-black rounded-[4px] px-4 flex items-center text-[32px] font-bold tabular-nums bg-white"
                          >
                            {currentAttempt.userAnswer || (
                              <span className="text-[24px] font-normal text-[#777777]">输入答案</span>
                            )}
                          </div>
                        )}
                      </div>

                      {validationError && (
                        <div
                          role="alert"
                          className="border-2 border-black rounded-[4px] px-4 py-2 text-[24px] font-bold bg-[#EFEFEF]"
                        >
                          提示：{validationError}
                        </div>
                      )}

                      {currentAttempt.submitted && currentAttempt.updatedRecord && (
                        <div
                          role="status"
                          data-testid="review-feedback"
                          className={`border-2 border-black rounded-[4px] px-4 py-3 text-[24px] font-bold tabular-nums ${
                            currentAttempt.isCorrect
                              ? 'bg-white text-black'
                              : 'bg-black text-white'
                          }`}
                        >
                          {currentAttempt.isCorrect ? (
                            !currentAttempt.wasDue ? (
                              reviewModeLabel === 'today' ? (
                                <span>
                                  ✓ 答对了！已订正，仍将在原定日期（
                                  {formatShortDateTime(currentAttempt.updatedRecord.nextReviewAt)}
                                  ）再次检验。
                                </span>
                              ) : (
                                <span>
                                  ✓ 答对了！已提前巩固，仍将在原定日期（
                                  {formatShortDateTime(currentAttempt.updatedRecord.nextReviewAt)}
                                  ）再次检验。
                                </span>
                              )
                            ) : currentAttempt.updatedRecord.mastered ? (
                              <span>
                                ✓ 答对了！已按间隔连续答对 {MASTERY_STREAK_TARGET}{' '}
                                次，标记为「已掌握」，后续不再出现。
                              </span>
                            ) : (
                              <span>
                                ✓ 答对了！已连续答对 {currentAttempt.updatedRecord.consecutiveCorrect}/
                                {MASTERY_STREAK_TARGET} 次，进入「
                                {getStageLabel(currentAttempt.updatedRecord.stage, false)}」，下次检验：
                                {formatShortDateTime(currentAttempt.updatedRecord.nextReviewAt)}。
                              </span>
                            )
                          ) : (
                            <span>
                              ✕ 仍未答对 · 正确答案：{currentItem.correctAnswer}（已重置为第1天复习间隔）
                            </span>
                          )}
                        </div>
                      )}

                      {showExplanation && (
                        <div className="border-2 border-black rounded-[4px] p-4 bg-[#F4F4F4] text-[24px]">
                          <div className="font-bold mb-1">解题解析：</div>
                          <div>{currentItem.explanation}</div>
                          <div className="mt-2 font-bold tabular-nums">
                            正确答案：{currentItem.correctAnswer}
                          </div>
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
                              disabled={currentAttempt.submitted}
                              onClick={() => updateInput(() => letter)}
                              className={`eink-btn min-h-[58px] text-[28px] font-bold ${
                                currentAttempt.userAnswer.trim().toUpperCase() === letter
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
                            disabled={currentAttempt.submitted}
                            onClick={() => updateInput(() => '')}
                            className="eink-btn min-h-[58px] text-[24px] font-bold whitespace-nowrap"
                          >
                            清空答案
                          </button>
                          <button
                            type="button"
                            disabled={currentAttempt.submitted}
                            onClick={() => updateInput((p) => p.slice(0, -1))}
                            className="eink-btn min-h-[58px] text-[24px] font-bold whitespace-nowrap"
                          >
                            退格
                          </button>
                        </div>
                      </div>
                    ) : (
                      <NumericKeypad
                        onDigit={(d) => updateInput((p) => p + d)}
                        onBackspace={() => updateInput((p) => p.slice(0, -1))}
                        onClear={() => updateInput(() => '')}
                        disabled={currentAttempt.submitted}
                        showDecimal={showDecimalKey}
                        showFraction={showFractionKey}
                      />
                    )}
                  </div>

                  <div className="lg:col-span-6 flex flex-col">
                    <ScratchpadCanvas
                      ref={scratchpadRef}
                      resetKey={currentItem.id}
                      strokes={strokesById[currentItem.id] ?? EMPTY_STROKES}
                      onStrokesChange={(next) =>
                        setStrokesById((prev) => ({
                          ...prev,
                          [currentItem.id]: next,
                        }))
                      }
                      title="复习草稿板"
                    />
                  </div>
                </div>
              ) : sessionFinished ? (
                <section className="eink-panel p-6 max-w-[920px] mx-auto flex flex-col gap-5">
                  <h2 className="text-[34px] font-bold">本轮错题复习已完成</h2>
                  <p className="text-[24px] tabular-nums">
                    当前状态：今日已到期 <strong>{dueMistakes.length}</strong> 题 · 今日新错{' '}
                    <strong>{todayWrongMistakes.length}</strong> 题 · 未掌握共{' '}
                    <strong>{unmasteredMistakes.length}</strong> 题 · 已掌握{' '}
                    <strong>{masteredCount}</strong> 题。
                  </p>
                  <div className="flex flex-wrap gap-3">
                    {dueMistakes.length > 0 && (
                      <button
                        type="button"
                        onClick={() => startReviewSession(dueMistakes, 'due')}
                        className="eink-btn eink-btn-active px-6 whitespace-nowrap"
                      >
                        继续复习到期错题（{dueMistakes.length}题）
                      </button>
                    )}
                    {todayWrongMistakes.length > 0 && (
                      <button
                        type="button"
                        onClick={() => startReviewSession(todayWrongMistakes, 'today')}
                        className={`eink-btn px-6 whitespace-nowrap ${
                          dueMistakes.length === 0 ? 'eink-btn-active' : ''
                        }`}
                      >
                        今日错题当场重练（{todayWrongMistakes.length}题）
                      </button>
                    )}
                    {unmasteredMistakes.length > 0 && (
                      <button
                        type="button"
                        onClick={() => startReviewSession(unmasteredMistakes, 'early')}
                        className="eink-btn px-6 whitespace-nowrap"
                      >
                        提前复习全部未掌握错题（{unmasteredMistakes.length}题）
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveTab('list')}
                      className="eink-btn px-6 whitespace-nowrap"
                    >
                      查看错题本记录
                    </button>
                    <button
                      type="button"
                      onClick={onGoHome}
                      className="eink-btn px-6 whitespace-nowrap"
                    >
                      返回首页
                    </button>
                  </div>
                </section>
              ) : (
                <section className="eink-panel p-6 max-w-[960px] mx-auto flex flex-col gap-5">
                  <h2 className="text-[34px] font-bold">
                    {dueMistakes.length > 0
                      ? `今日有 ${dueMistakes.length} 道到期错题待复习`
                      : todayWrongMistakes.length > 0
                        ? `今日刚做错 ${todayWrongMistakes.length} 道题，可当场重练订正`
                        : unmasteredMistakes.length > 0
                          ? '今日已到期错题已全部完成'
                          : '暂无待复习错题'}
                  </h2>
                  <p className="text-[24px] text-[#333333]">
                    复习规则：按第 1、2、4、7 天间隔到期检验，连续答对 4 次后标记为「已掌握」；提前复习与今日当场重练仅作巩固，不计入掌握进度。
                  </p>
                  <div className="text-[24px] tabular-nums">
                    今日已到期：<strong>{dueMistakes.length}</strong> 题 · 今日新错：
                    <strong>{todayWrongMistakes.length}</strong> 题 · 未掌握总数：
                    <strong>{unmasteredMistakes.length}</strong> 题 · 已掌握：
                    <strong>{masteredCount}</strong> 题
                  </div>
                  <div className="flex flex-wrap gap-3 pt-2">
                    {dueMistakes.length > 0 && (
                      <button
                        type="button"
                        onClick={() => startReviewSession(dueMistakes, 'due')}
                        className="eink-btn eink-btn-active px-6 whitespace-nowrap"
                      >
                        开始复习到期错题（{dueMistakes.length}题）
                      </button>
                    )}
                    {todayWrongMistakes.length > 0 && (
                      <button
                        type="button"
                        data-testid="today-repractice-btn"
                        onClick={() => startReviewSession(todayWrongMistakes, 'today')}
                        className={`eink-btn px-6 whitespace-nowrap ${
                          dueMistakes.length === 0 ? 'eink-btn-active' : ''
                        }`}
                      >
                        今日错题当场重练（{todayWrongMistakes.length}题）
                      </button>
                    )}
                    {unmasteredMistakes.length > 0 && (
                      <button
                        type="button"
                        onClick={() => startReviewSession(unmasteredMistakes, 'early')}
                        className="eink-btn px-6 whitespace-nowrap"
                      >
                        提前复习未掌握错题（{unmasteredMistakes.length}题）
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onGoMath}
                      className="eink-btn px-6 whitespace-nowrap"
                    >
                      去数学口算练习
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('list')}
                      className="eink-btn px-6 whitespace-nowrap"
                    >
                      查看错题本记录
                    </button>
                  </div>
                </section>
              )}
            </>
          )}

          {/* ==================== Mistake Notebook List Tab ==================== */}
          {activeTab === 'list' && (
            <div className="flex flex-col gap-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    aria-pressed={listFilter === 'unmastered'}
                    onClick={() => setListFilter('unmastered')}
                    className={`eink-btn px-5 whitespace-nowrap tabular-nums ${
                      listFilter === 'unmastered' ? 'eink-btn-active' : ''
                    }`}
                  >
                    未掌握（{unmasteredMistakes.length}）
                  </button>
                  <button
                    type="button"
                    aria-pressed={listFilter === 'mastered'}
                    onClick={() => setListFilter('mastered')}
                    className={`eink-btn px-5 whitespace-nowrap tabular-nums ${
                      listFilter === 'mastered' ? 'eink-btn-active' : ''
                    }`}
                  >
                    已掌握（{masteredCount}）
                  </button>
                  <button
                    type="button"
                    aria-pressed={listFilter === 'all'}
                    onClick={() => setListFilter('all')}
                    className={`eink-btn px-5 whitespace-nowrap tabular-nums ${
                      listFilter === 'all' ? 'eink-btn-active' : ''
                    }`}
                  >
                    全部（{mistakes.length}）
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {todayWrongMistakes.length > 0 && (
                    <button
                      type="button"
                      onClick={() => startReviewSession(todayWrongMistakes, 'today')}
                      className="eink-btn eink-btn-active px-5 whitespace-nowrap"
                    >
                      今日错题当场重练（{todayWrongMistakes.length}题）
                    </button>
                  )}
                  {unmasteredMistakes.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        startReviewSession(
                          dueMistakes.length > 0 ? dueMistakes : unmasteredMistakes,
                          dueMistakes.length > 0 ? 'due' : 'early'
                        )
                      }
                      className={`eink-btn px-5 whitespace-nowrap ${
                        todayWrongMistakes.length === 0 ? 'eink-btn-active' : ''
                      }`}
                    >
                      {dueMistakes.length > 0
                        ? `复习到期错题（${dueMistakes.length}题）`
                        : `提前复习全部未掌握（${unmasteredMistakes.length}题）`}
                    </button>
                  )}
                </div>
              </div>

              {filteredList.length === 0 ? (
                <div className="eink-panel p-6 text-[24px] text-[#333333]">
                  当前分类下暂无错题记录。
                </div>
              ) : (
                <div className="flex flex-col gap-4" data-testid="mistake-list">
                  {filteredList.map((item) => (
                    <article
                      key={item.id}
                      className="eink-panel p-5 flex flex-col gap-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="text-[32px] font-bold tabular-nums">
                          {item.stem}
                        </div>
                        <div className="text-[24px] font-bold whitespace-nowrap tabular-nums">
                          {getStageLabel(item.stage, item.mastered)} · 连续答对{' '}
                          {item.consecutiveCorrect}/{MASTERY_STREAK_TARGET} 次
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[24px] text-[#333333] tabular-nums">
                        <span>
                          {GRADE_LABELS[item.grade]} · {getTopicDisplayLabel(item.grade, item.topic)}
                        </span>
                        <span>我的错答：<strong>{item.lastUserAnswer}</strong></span>
                        <span>正确答案：<strong>{item.correctAnswer}</strong></span>
                        <span>答错时间：{formatShortDateTime(item.lastWrongAt)}</span>
                        <span>复习状态：{formatDueStatus(item)}</span>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        {item.draftDataUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewDraft({
                                stem: item.stem,
                                dataUrl: item.draftDataUrl!,
                              })
                            }
                            className="eink-btn px-5 whitespace-nowrap"
                          >
                            查看历史草稿
                          </button>
                        )}
                        {confirmDeleteId === item.id ? (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleDeleteRecord(item.id)}
                              className="eink-btn eink-btn-active px-5 whitespace-nowrap"
                            >
                              确认删除
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="eink-btn px-5 whitespace-nowrap"
                            >
                              取消
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(item.id)}
                            className="eink-btn px-5 whitespace-nowrap"
                          >
                            删除此错题
                          </button>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      {/* Fixed Bottom 4 Buttons when actively reviewing */}
      {isInActiveReview && (
        <footer className="fixed bottom-0 left-0 right-0 bg-white border-t-2 border-black px-4 py-3 z-20">
          <div className="max-w-[1360px] mx-auto grid grid-cols-2 sm:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => {
                if (currentIndex > 0) {
                  setCurrentIndex((i) => i - 1);
                  setShowExplanation(false);
                  setValidationError('');
                }
              }}
              disabled={currentIndex === 0}
              className="eink-btn min-h-[60px] whitespace-nowrap"
            >
              上一题
            </button>
            <button
              type="button"
              onClick={() => void handleSubmit()}
              disabled={currentAttempt.submitted}
              className={`eink-btn min-h-[60px] whitespace-nowrap ${
                !currentAttempt.submitted ? 'eink-btn-active' : ''
              }`}
            >
              {currentAttempt.submitted ? '已提交' : '提交答案'}
            </button>
            <button
              type="button"
              onClick={() => {
                if (currentIndex < reviewQueue.length - 1) {
                  setCurrentIndex((i) => i + 1);
                  setShowExplanation(false);
                  setValidationError('');
                } else {
                  setSessionFinished(true);
                }
              }}
              className="eink-btn min-h-[60px] whitespace-nowrap"
            >
              {currentIndex === reviewQueue.length - 1 ? '完成本轮' : '下一题'}
            </button>
            <button
              type="button"
              aria-expanded={showExplanation}
              onClick={() => setShowExplanation((prev) => !prev)}
              className={`eink-btn min-h-[60px] whitespace-nowrap ${
                showExplanation ? 'eink-btn-active' : ''
              }`}
            >
              {showExplanation ? '收起解析' : '看解析'}
            </button>
          </div>
        </footer>
      )}

      {/* Historical Handwritten Draft Modal (solid opaque backdrop for e-ink) */}
      {previewDraft && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="历史手写草稿"
          className="fixed inset-0 bg-[#EFEFEF] z-50 flex items-center justify-center p-5"
        >
          <div className="border-[3px] border-black rounded-[4px] w-full max-w-[740px] p-5 flex flex-col gap-4 bg-white">
            <div className="flex items-center justify-between gap-4 border-b-2 border-black pb-3">
              <h2 className="text-[28px] font-bold tabular-nums">
                历史手写草稿：{previewDraft.stem}
              </h2>
              <button
                type="button"
                onClick={() => setPreviewDraft(null)}
                className="eink-btn px-5 whitespace-nowrap"
              >
                关闭
              </button>
            </div>
            <div className="border-2 border-black rounded-[4px] bg-white p-2 flex items-center justify-center">
              <img
                src={previewDraft.dataUrl}
                alt={`题目 ${previewDraft.stem} 的历史手写草稿`}
                className="max-w-full max-h-[60vh] block bg-white"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
