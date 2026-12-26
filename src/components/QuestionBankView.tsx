import React, { useMemo, useState } from 'react';
import {
  ALL_GRADES,
  GRADE_LABELS,
  MATH_TOPICS,
  TOPIC_LABELS,
  type BankQuestion,
  type Grade,
  type MathTopic,
  type PracticeQuestion,
} from '../types/study';
import { deleteBankQuestion, saveBankQuestion } from '../storage/studyDb';

interface QuestionBankViewProps {
  bankQuestions: BankQuestion[];
  onGoHome: () => void;
  onStartBankPractice: (questions: PracticeQuestion[]) => void;
  onDataChanged: () => Promise<void>;
}

const ALL_BANK_TOPICS: (MathTopic | 'custom')[] = [...MATH_TOPICS, 'custom'];

export function QuestionBankView({
  bankQuestions,
  onGoHome,
  onStartBankPractice,
  onDataChanged,
}: QuestionBankViewProps) {
  const [gradeFilter, setGradeFilter] = useState<Grade | 'all'>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [formGrade, setFormGrade] = useState<Grade>(1);
  const [formTopic, setFormTopic] = useState<MathTopic | 'custom'>('add_sub');
  const [formStem, setFormStem] = useState('');
  const [formAnswer, setFormAnswer] = useState('');
  const [formExplanation, setFormExplanation] = useState('');
  const [formError, setFormError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filteredQuestions = useMemo(() => {
    if (gradeFilter === 'all') return bankQuestions;
    return bankQuestions.filter((q) => q.grade === gradeFilter);
  }, [bankQuestions, gradeFilter]);

  const openAddForm = () => {
    setEditingId(null);
    setFormGrade(gradeFilter === 'all' ? 1 : gradeFilter);
    setFormTopic('add_sub');
    setFormStem('');
    setFormAnswer('');
    setFormExplanation('');
    setFormError('');
    setShowForm(true);
  };

  const openEditForm = (q: BankQuestion) => {
    setEditingId(q.id);
    setFormGrade(q.grade);
    setFormTopic(q.topic);
    setFormStem(q.stem);
    setFormAnswer(q.answer);
    setFormExplanation(q.explanation);
    setFormError('');
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const stem = formStem.trim();
    const answer = formAnswer.trim();
    const explanation = formExplanation.trim();

    if (!stem) {
      setFormError('请输入题干内容。');
      return;
    }
    if (!answer) {
      setFormError('请输入正确答案。');
      return;
    }

    const now = Date.now();
    const existing = editingId
      ? bankQuestions.find((item) => item.id === editingId)
      : undefined;

    const record: BankQuestion = {
      id: existing ? existing.id : `bank-${now}-${Math.random().toString(36).slice(2, 7)}`,
      grade: formGrade,
      topic: formTopic,
      stem,
      answer,
      explanation: explanation || `正确答案是 ${answer}。`,
      createdAt: existing ? existing.createdAt : now,
      updatedAt: now,
    };

    await saveBankQuestion(record);
    await onDataChanged();
    setShowForm(false);
    setEditingId(null);
    setFormError('');
  };

  const handleDelete = async (id: string) => {
    await deleteBankQuestion(id);
    setConfirmDeleteId(null);
    await onDataChanged();
  };

  const handlePracticeFiltered = () => {
    if (filteredQuestions.length === 0) return;
    const practiceList: PracticeQuestion[] = filteredQuestions.map((q) => ({
      id: `practice-${q.id}-${Date.now()}`,
      grade: q.grade,
      topic: q.topic,
      stem: q.stem,
      answer: q.answer,
      explanation: q.explanation,
      source: 'bank',
    }));
    onStartBankPractice(practiceList);
  };

  return (
    <div className="min-h-screen bg-white text-black flex flex-col">
      <header className="border-b-2 border-black px-5 py-4">
        <div className="max-w-[1200px] mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={onGoHome}
              className="eink-btn px-5 whitespace-nowrap"
            >
              ← 返回首页
            </button>
            <h1 className="text-[32px] font-bold whitespace-nowrap">题库管理</h1>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {filteredQuestions.length > 0 && (
              <button
                type="button"
                onClick={handlePracticeFiltered}
                className="eink-btn px-5 whitespace-nowrap"
              >
                练习当前题库（{filteredQuestions.length}题）
              </button>
            )}
            <button
              type="button"
              onClick={openAddForm}
              className="eink-btn eink-btn-active px-6 whitespace-nowrap"
            >
              + 添加新题目
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 px-5 py-6">
        <div className="max-w-[1200px] mx-auto flex flex-col gap-6">
          {/* Add / Edit Form */}
          {showForm && (
            <form
              onSubmit={(e) => void handleSave(e)}
              className="eink-panel p-5 flex flex-col gap-5"
              aria-label={editingId ? '编辑题目表单' : '添加新题目表单'}
            >
              <div className="flex items-center justify-between gap-4 border-b-2 border-black pb-3">
                <h2 className="text-[28px] font-bold">
                  {editingId ? '编辑题目' : '添加新题目'}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setShowForm(false);
                    setEditingId(null);
                  }}
                  className="eink-btn px-5 whitespace-nowrap"
                >
                  取消
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="flex flex-col gap-2">
                  <span className="text-[24px] font-bold">适用年级</span>
                  <select
                    value={formGrade}
                    onChange={(e) => setFormGrade(Number(e.target.value) as Grade)}
                    className="min-h-[56px] border-2 border-black rounded-[4px] px-4 bg-white text-[24px]"
                  >
                    {ALL_GRADES.map((g) => (
                      <option key={g} value={g}>
                        {GRADE_LABELS[g]}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-2">
                  <span className="text-[24px] font-bold">题型分类</span>
                  <select
                    value={formTopic}
                    onChange={(e) => setFormTopic(e.target.value as MathTopic | 'custom')}
                    className="min-h-[56px] border-2 border-black rounded-[4px] px-4 bg-white text-[24px]"
                  >
                    {ALL_BANK_TOPICS.map((t) => (
                      <option key={t} value={t}>
                        {TOPIC_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="flex flex-col gap-2">
                <span className="text-[24px] font-bold">题干（必填）</span>
                <input
                  type="text"
                  value={formStem}
                  onChange={(e) => {
                    setFormStem(e.target.value);
                    setFormError('');
                  }}
                  placeholder="例如：36 + 64 = ?"
                  className="min-h-[58px] border-2 border-black rounded-[4px] px-4 bg-white text-[26px]"
                />
              </label>

              <label className="flex flex-col gap-2">
                <span className="text-[24px] font-bold">正确答案（必填）</span>
                <input
                  type="text"
                  value={formAnswer}
                  onChange={(e) => {
                    setFormAnswer(e.target.value);
                    setFormError('');
                  }}
                  placeholder="例如：100"
                  className="min-h-[58px] border-2 border-black rounded-[4px] px-4 bg-white text-[26px] tabular-nums"
                />
              </label>

              <label className="flex flex-col gap-2">
                <span className="text-[24px] font-bold">解题解析（选填）</span>
                <textarea
                  rows={2}
                  value={formExplanation}
                  onChange={(e) => setFormExplanation(e.target.value)}
                  placeholder="例如：个位 6+4=10，十位 30+60=90，合起来是 100。"
                  className="border-2 border-black rounded-[4px] p-4 bg-white text-[24px]"
                />
              </label>

              {formError && (
                <div
                  role="alert"
                  className="border-2 border-black rounded-[4px] px-4 py-2 text-[24px] font-bold bg-[#EFEFEF]"
                >
                  提示：{formError}
                </div>
              )}

              <div className="flex flex-wrap gap-3">
                <button
                  type="submit"
                  className="eink-btn eink-btn-active px-8 whitespace-nowrap"
                >
                  {editingId ? '保存修改' : '保存到本地题库'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowForm(false);
                    setEditingId(null);
                  }}
                  className="eink-btn px-6 whitespace-nowrap"
                >
                  取消
                </button>
              </div>
            </form>
          )}

          {/* Grade Filter Bar */}
          <section aria-label="按年级筛选题库" className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={gradeFilter === 'all'}
              onClick={() => setGradeFilter('all')}
              className={`eink-btn px-5 whitespace-nowrap tabular-nums ${
                gradeFilter === 'all' ? 'eink-btn-active' : ''
              }`}
            >
              全部（{bankQuestions.length}）
            </button>
            {ALL_GRADES.map((g) => {
              const count = bankQuestions.filter((q) => q.grade === g).length;
              return (
                <button
                  key={g}
                  type="button"
                  aria-pressed={gradeFilter === g}
                  onClick={() => setGradeFilter(g)}
                  className={`eink-btn px-4 whitespace-nowrap tabular-nums ${
                    gradeFilter === g ? 'eink-btn-active' : ''
                  }`}
                >
                  {GRADE_LABELS[g]}（{count}）
                </button>
              );
            })}
          </section>

          {/* Question List */}
          {filteredQuestions.length === 0 ? (
            <div className="eink-panel p-6 text-[24px] text-[#333333]">
              当前年级下暂无自定义题目，点击右上角「+ 添加新题目」即可创建。
            </div>
          ) : (
            <section className="flex flex-col gap-4" data-testid="bank-question-list">
              {filteredQuestions.map((item) => (
                <article
                  key={item.id}
                  className="eink-panel p-5 flex flex-col gap-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="text-[32px] font-bold tabular-nums">
                      {item.stem}
                    </div>
                    <div className="text-[24px] font-bold tabular-nums whitespace-nowrap">
                      答案：{item.answer}
                    </div>
                  </div>
                  <div className="text-[24px] text-[#333333]">
                    {GRADE_LABELS[item.grade]} · {TOPIC_LABELS[item.topic]} · 解析：{item.explanation}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      aria-label={`编辑题目 ${item.stem}`}
                      onClick={() => openEditForm(item)}
                      className="eink-btn px-6 whitespace-nowrap"
                    >
                      编辑
                    </button>
                    {confirmDeleteId === item.id ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleDelete(item.id)}
                          className="eink-btn eink-btn-active px-6 whitespace-nowrap"
                        >
                          确认删除
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="eink-btn px-6 whitespace-nowrap"
                        >
                          取消
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        aria-label={`删除题目 ${item.stem}`}
                        onClick={() => setConfirmDeleteId(item.id)}
                        className="eink-btn px-6 whitespace-nowrap"
                      >
                        删除
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
