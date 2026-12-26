import React from 'react';

interface NumericKeypadProps {
  onDigit: (digit: string) => void;
  onBackspace: () => void;
  onClear: () => void;
  disabled?: boolean;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

export function NumericKeypad({
  onDigit,
  onBackspace,
  onClear,
  disabled = false,
}: NumericKeypadProps) {
  return (
    <div
      className="grid grid-cols-3 gap-2"
      role="group"
      aria-label="大号数字键盘"
    >
      {KEYS.map((digit) => (
        <button
          key={digit}
          type="button"
          disabled={disabled}
          onClick={() => onDigit(digit)}
          className="eink-btn min-h-[58px] py-1 text-[28px] font-bold tabular-nums"
        >
          {digit}
        </button>
      ))}
      <button
        type="button"
        disabled={disabled}
        onClick={onClear}
        className="eink-btn min-h-[58px] py-1 text-[24px] font-bold whitespace-nowrap"
      >
        清空
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onDigit('0')}
        className="eink-btn min-h-[58px] py-1 text-[28px] font-bold tabular-nums"
      >
        0
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={onBackspace}
        className="eink-btn min-h-[58px] py-1 text-[24px] font-bold whitespace-nowrap"
      >
        退格
      </button>
    </div>
  );
}
