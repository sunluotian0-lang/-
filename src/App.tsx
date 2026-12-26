import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { AppRoute, BankQuestion, MistakeRecord, PracticeQuestion } from './types/study';
import { getAllBankQuestions, getAllMistakes } from './storage/studyDb';
import {
  getDueMistakes,
  getTodayWrongMistakes,
  getUnmasteredMistakes,
} from './logic/mistakeScheduler';
import { HomeView } from './components/HomeView';
import { MathPracticeView } from './components/MathPracticeView';
import { MistakeReviewView } from './components/MistakeReviewView';
import { QuestionBankView } from './components/QuestionBankView';

function isAutoStartEnabled(): boolean {
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') === '1';
  } catch {
    return false;
  }
}

export default function App() {
  const autoStart = useMemo(() => isAutoStartEnabled(), []);
  const [route, setRoute] = useState<AppRoute>(autoStart ? 'math' : 'home');
  const [mistakes, setMistakes] = useState<MistakeRecord[]>([]);
  const [bankQuestions, setBankQuestions] = useState<BankQuestion[]>([]);
  const [customPracticeSet, setCustomPracticeSet] = useState<PracticeQuestion[] | null>(null);
  const [mistakeStartMode, setMistakeStartMode] = useState<'auto' | 'today'>('auto');
  const [loading, setLoading] = useState(true);

  const refreshLocalData = useCallback(async () => {
    try {
      const [loadedMistakes, loadedBank] = await Promise.all([
        getAllMistakes(),
        getAllBankQuestions(),
      ]);
      setMistakes(loadedMistakes);
      setBankQuestions(loadedBank);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshLocalData();
  }, [refreshLocalData]);

  const dueMistakes = useMemo(() => getDueMistakes(mistakes), [mistakes]);
  const todayWrongMistakes = useMemo(() => getTodayWrongMistakes(mistakes), [mistakes]);
  const unmasteredMistakes = useMemo(() => getUnmasteredMistakes(mistakes), [mistakes]);
  const masteredCount = useMemo(
    () => mistakes.filter((m) => m.mastered).length,
    [mistakes]
  );

  if (loading) {
    return (
      <div className="min-h-screen bg-white text-black flex items-center justify-center p-6 text-[28px] font-bold">
        正在读取本地学习数据...
      </div>
    );
  }

  if (route === 'math') {
    return (
      <MathPracticeView
        initialCustomQuestions={customPracticeSet}
        autoStart={autoStart && !customPracticeSet}
        onGoHome={() => {
          setCustomPracticeSet(null);
          setRoute('home');
        }}
        onGoMistakes={() => {
          setCustomPracticeSet(null);
          setMistakeStartMode('auto');
          setRoute('mistakes');
        }}
        onGoTodayMistakes={() => {
          setCustomPracticeSet(null);
          setMistakeStartMode('today');
          setRoute('mistakes');
        }}
        onDataChanged={() => {
          void refreshLocalData();
        }}
      />
    );
  }

  if (route === 'mistakes') {
    return (
      <MistakeReviewView
        mistakes={mistakes}
        initialStartMode={mistakeStartMode}
        onGoHome={() => {
          setMistakeStartMode('auto');
          setRoute('home');
        }}
        onGoMath={() => {
          setCustomPracticeSet(null);
          setMistakeStartMode('auto');
          setRoute('math');
        }}
        onDataChanged={refreshLocalData}
      />
    );
  }

  if (route === 'bank') {
    return (
      <QuestionBankView
        bankQuestions={bankQuestions}
        onGoHome={() => setRoute('home')}
        onStartBankPractice={(questions) => {
          setCustomPracticeSet(questions);
          setRoute('math');
        }}
        onDataChanged={refreshLocalData}
      />
    );
  }

  return (
    <HomeView
      dueMistakeCount={dueMistakes.length}
      todayWrongMistakeCount={todayWrongMistakes.length}
      unmasteredMistakeCount={unmasteredMistakes.length}
      masteredMistakeCount={masteredCount}
      bankCount={bankQuestions.length}
      onNavigate={(nextRoute) => {
        setCustomPracticeSet(null);
        setMistakeStartMode('auto');
        setRoute(nextRoute);
      }}
      onStartTodayMistakes={() => {
        setCustomPracticeSet(null);
        setMistakeStartMode('today');
        setRoute('mistakes');
      }}
    />
  );
}
