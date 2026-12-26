import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';

export interface StrokePoint {
  x: number;
  y: number;
  pressure: number;
}

export interface Stroke {
  tool: 'pen' | 'eraser';
  points: StrokePoint[];
}

export interface ScratchpadHandle {
  clear: () => void;
  exportThumbnail: () => string | null;
  hasContent: () => boolean;
}

interface ScratchpadCanvasProps {
  strokes: Stroke[];
  onStrokesChange: (next: Stroke[]) => void;
  title?: string;
}

function computePenWidth(pressure: number): number {
  const clamped = Math.max(0.1, Math.min(1, pressure));
  return 1.8 + clamped * 5.2;
}

function drawStrokeOnContext(
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  width: number,
  height: number
): void {
  if (stroke.points.length === 0) return;

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = stroke.tool === 'eraser' ? '#FFFFFF' : '#000000';
  ctx.fillStyle = stroke.tool === 'eraser' ? '#FFFFFF' : '#000000';

  if (stroke.points.length === 1) {
    const p = stroke.points[0];
    const radius =
      stroke.tool === 'eraser' ? 12 : computePenWidth(p.pressure) * 0.5;
    ctx.beginPath();
    ctx.arc(p.x * width, p.y * height, radius, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  for (let i = 1; i < stroke.points.length; i++) {
    const prev = stroke.points[i - 1];
    const curr = stroke.points[i];
    ctx.beginPath();
    ctx.lineWidth =
      stroke.tool === 'eraser'
        ? 24
        : computePenWidth((prev.pressure + curr.pressure) / 2);
    ctx.moveTo(prev.x * width, prev.y * height);
    ctx.lineTo(curr.x * width, curr.y * height);
    ctx.stroke();
  }
}

export const ScratchpadCanvas = React.forwardRef<ScratchpadHandle, ScratchpadCanvasProps>(
  function ScratchpadCanvas({ strokes, onStrokesChange, title = '手写草稿区' }, ref) {
    const [tool, setTool] = useState<'pen' | 'eraser'>('pen');
    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);

    const activeStrokeRef = useRef<Stroke | null>(null);
    const activePointerIdRef = useRef<number | null>(null);
    const strokesRef = useRef<Stroke[]>(strokes);
    strokesRef.current = strokes;

    const redrawAll = useCallback((list: Stroke[], active?: Stroke | null) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;
      const cssWidth = canvas.width / dpr;
      const cssHeight = canvas.height / dpr;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Solid white background (optimal for e-ink)
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, cssWidth, cssHeight);

      // Subtle e-ink drafting grid lines in crisp light gray
      ctx.strokeStyle = '#E5E5E5';
      ctx.lineWidth = 1;
      const step = 36;
      ctx.beginPath();
      for (let x = step; x < cssWidth; x += step) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, cssHeight);
      }
      for (let y = step; y < cssHeight; y += step) {
        ctx.moveTo(0, y);
        ctx.lineTo(cssWidth, y);
      }
      ctx.stroke();

      for (const s of list) {
        drawStrokeOnContext(ctx, s, cssWidth, cssHeight);
      }
      if (active) {
        drawStrokeOnContext(ctx, active, cssWidth, cssHeight);
      }
      ctx.restore();
    }, []);

    // Resize canvas cleanly while preserving normalized strokes
    useEffect(() => {
      const container = containerRef.current;
      const canvas = canvasRef.current;
      if (!container || !canvas) return;

      const syncSize = () => {
        const rect = container.getBoundingClientRect();
        const width = Math.max(240, Math.floor(rect.width));
        const height = Math.max(240, Math.floor(rect.height));
        const dpr = window.devicePixelRatio || 1;
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
        redrawAll(strokesRef.current, activeStrokeRef.current);
      };

      syncSize();
      const observer = new ResizeObserver(syncSize);
      observer.observe(container);
      return () => observer.disconnect();
    }, [redrawAll]);

    useEffect(() => {
      redrawAll(strokes, activeStrokeRef.current);
    }, [strokes, redrawAll]);

    const getNormalizedPoint = (e: React.PointerEvent<HTMLCanvasElement>): StrokePoint => {
      const canvas = canvasRef.current!;
      const rect = canvas.getBoundingClientRect();
      const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
      const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
      // Use real stylus pressure when available; fall back to clean 0.45 for mouse/touch
      const rawPressure =
        e.pointerType === 'pen' && e.pressure > 0
          ? e.pressure
          : e.pressure > 0 && e.pressure !== 0.5
            ? e.pressure
            : 0.45;
      return { x, y, pressure: rawPressure };
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      activePointerIdRef.current = e.pointerId;
      const pt = getNormalizedPoint(e);
      const nextStroke: Stroke = { tool, points: [pt] };
      activeStrokeRef.current = nextStroke;
      redrawAll(strokesRef.current, nextStroke);
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (activePointerIdRef.current !== e.pointerId || !activeStrokeRef.current) return;
      e.preventDefault();
      const pt = getNormalizedPoint(e);
      activeStrokeRef.current.points.push(pt);
      redrawAll(strokesRef.current, activeStrokeRef.current);
    };

    const finishStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (activePointerIdRef.current !== e.pointerId || !activeStrokeRef.current) return;
      e.preventDefault();
      const finished = activeStrokeRef.current;
      activeStrokeRef.current = null;
      activePointerIdRef.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if already released
      }
      onStrokesChange([...strokesRef.current, finished]);
    };

    const handleUndo = () => {
      if (strokes.length === 0) return;
      onStrokesChange(strokes.slice(0, -1));
    };

    const handleClear = useCallback(() => {
      activeStrokeRef.current = null;
      onStrokesChange([]);
    }, [onStrokesChange]);

    const exportThumbnail = useCallback((): string | null => {
      const current = strokesRef.current;
      const hasInk = current.some((s) => s.tool === 'pen' && s.points.length > 0);
      if (!hasInk) return null;

      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = 480;
      exportCanvas.height = 320;
      const ctx = exportCanvas.getContext('2d');
      if (!ctx) return null;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);

      for (const s of current) {
        drawStrokeOnContext(ctx, s, exportCanvas.width, exportCanvas.height);
      }

      return exportCanvas.toDataURL('image/png');
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        clear: handleClear,
        exportThumbnail,
        hasContent: () => strokesRef.current.some((s) => s.tool === 'pen' && s.points.length > 0),
      }),
      [handleClear, exportThumbnail]
    );

    return (
      <section
        className="eink-panel flex flex-col h-full min-h-[360px]"
        aria-label={title}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-black p-3">
          <span className="text-[24px] font-bold text-black whitespace-nowrap">
            {title}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setTool('pen')}
              aria-pressed={tool === 'pen'}
              className={`eink-btn px-4 whitespace-nowrap ${tool === 'pen' ? 'eink-btn-active' : ''}`}
            >
              黑笔
            </button>
            <button
              type="button"
              onClick={() => setTool('eraser')}
              aria-pressed={tool === 'eraser'}
              className={`eink-btn px-4 whitespace-nowrap ${tool === 'eraser' ? 'eink-btn-active' : ''}`}
            >
              橡皮擦
            </button>
            <button
              type="button"
              onClick={handleUndo}
              disabled={strokes.length === 0}
              className="eink-btn px-4 whitespace-nowrap"
            >
              撤销
            </button>
            <button
              type="button"
              onClick={handleClear}
              disabled={strokes.length === 0}
              className="eink-btn px-4 whitespace-nowrap"
            >
              一键清空
            </button>
          </div>
        </div>

        <div
          ref={containerRef}
          className="relative flex-1 min-h-[280px] bg-white overflow-hidden"
        >
          <canvas
            ref={canvasRef}
            data-testid="scratchpad-canvas"
            data-stroke-count={strokes.length}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishStroke}
            onPointerCancel={finishStroke}
            className="block w-full h-full touch-none cursor-crosshair"
            aria-label="手写草稿画板，支持压感笔与触控书写"
          />
          {strokes.length === 0 && (
            <div
              className="pointer-events-none absolute inset-0 flex items-center justify-center text-[24px] text-[#777777] select-none px-4 text-center"
              aria-hidden="true"
            >
              在此列竖式或打草稿（支持压感手写）
            </div>
          )}
        </div>
      </section>
    );
  }
);
