import React from 'react';
import type { AppRoute } from '../types/study';

interface HomeViewProps {
  dueMistakeCount: number;
  unmasteredMistakeCount: number;
  masteredMistakeCount: number;
  bankCount: number;
  onNavigate: (route: AppRoute) => void;
}

export function HomeView({
  dueMistakeCount,
  unmasteredMistakeCount,
  masteredMistakeCount,
  bankCount,
  onNavigate,
}: HomeViewProps) {
  return (
    <div className="min-h-screen bg-white text-black flex flex-col">
      <header className="border-b-2 border-black px-6 py-5">
        <div className="max-w-[1100px] mx-auto flex flex-wrap items-baseline justify-between gap-4">
          <h1 className="text-[36px] md:text-[42px] font-bold tracking-tight text-black">
            家庭小学学练机
          </h1>
          <p className="text-[24px] text-[#333333] tabular-nums">
            一至六年级 · 墨水屏离线自习版
          </p>
        </div>
      </header>

      <main className="flex-1 px-6 py-8">
        <div className="max-w-[1100px] mx-auto flex flex-col gap-6">
          <section
            aria-label="今日学习概览"
            className="border-b-2 border-black pb-5 flex flex-wrap items-center gap-x-6 gap-y-2 text-[24px] tabular-nums"
          >
            <span>
              今日到期错题：<strong className="font-bold">{dueMistakeCount}</strong> 题
            </span>
            <span aria-hidden="true" className="text-[#777777]">/</span>
            <span>
              待复习错题：<strong className="font-bold">{unmasteredMistakeCount}</strong> 题
            </span>
            <span aria-hidden="true" className="text-[#777777]">/</span>
            <span>
              已掌握错题：<strong className="font-bold">{masteredMistakeCount}</strong> 题
            </span>
            <span aria-hidden="true" className="text-[#777777]">/</span>
            <span>
              自建题库：<strong className="font-bold">{bankCount}</strong> 题
            </span>
          </section>

          <nav
            aria-label="主功能入口"
            className="grid grid-cols-1 gap-5"
          >
            <button
              type="button"
              onClick={() => onNavigate('math')}
              className="eink-btn !min-h-[128px] !p-6 !border-[3px] w-full !flex-col !items-start !justify-center text-left gap-2"
            >
              <div className="w-full flex items-center justify-between gap-4">
                <span className="text-[34px] font-bold leading-tight">
                  1. 数学口算
                </span>
                <span className="text-[24px] font-bold whitespace-nowrap">
                  进入练习 →
                </span>
              </div>
              <span className="text-[24px] font-normal text-[#333333]">
                1–6年级加减、乘除、混合运算与两位数乘法，本地随机出题10道，配压感手写草稿与大号数字键盘。
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('mistakes')}
              className="eink-btn !min-h-[128px] !p-6 !border-[3px] w-full !flex-col !items-start !justify-center text-left gap-2"
            >
              <div className="w-full flex items-center justify-between gap-4">
                <span className="text-[34px] font-bold leading-tight">
                  2. 错题复习
                </span>
                <span className="text-[24px] font-bold whitespace-nowrap tabular-nums">
                  {dueMistakeCount > 0
                    ? `今日到期 ${dueMistakeCount} 题 →`
                    : unmasteredMistakeCount > 0
                      ? `待复习 ${unmasteredMistakeCount} 题 →`
                      : '查看错题本 →'}
                </span>
              </div>
              <span className="text-[24px] font-normal text-[#333333]">
                按第1、2、4、7、15天间隔自动安排复习，连续答对2次标记已掌握，支持查看历史手写草稿。
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('bank')}
              className="eink-btn !min-h-[128px] !p-6 !border-[3px] w-full !flex-col !items-start !justify-center text-left gap-2"
            >
              <div className="w-full flex items-center justify-between gap-4">
                <span className="text-[34px] font-bold leading-tight">
                  3. 题库管理
                </span>
                <span className="text-[24px] font-bold whitespace-nowrap tabular-nums">
                  共 {bankCount} 题 →
                </span>
              </div>
              <span className="text-[24px] font-normal text-[#333333]">
                手动添加、编辑、删除自定义题目并保存在本地，支持随时调出题库直接练习。
              </span>
            </button>
          </nav>
        </div>
      </main>
    </div>
  );
}
