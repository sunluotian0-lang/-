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
  /** Pass question/item id so switching questions immediately wipes active/residual canvas state */
  resetKey?: string;
}

function computePenWidth(pressure: number): number {
  const clamped = Math.max(0.1, Math.min(1, pressure));
  return 1.8 + clamped * 5.2;
}

function drawDotOnContext(
  ctx: CanvasRenderingContext2D,
  tool: 'pen' | 'eraser',
  point: StrokePoint,
  width: number,
  height: number
): void {
  ctx.fillStyle = tool === 'eraser' ? '#FFFFFF' : '#000000';
  const radius = tool === 'eraser' ? 12 : computePenWidth(point.pressure) * 0.5;
  ctx.beginPath();
  ctx.arc(point.x * width, point.y * height, radius, 0, Math.PI * 2);
  ctx.fill();
}

function drawSegmentOnContext(
  ctx: CanvasRenderingContext2D,
  tool: 'pen' | 'eraser',
  from: StrokePoint,
  to: StrokePoint,
  width: number,
  height: number
): void {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = tool === 'eraser' ? '#FFFFFF' : '#000000';
  ctx.lineWidth =
    tool === 'eraser'
      ? 24
      : computePenWidth((from.pressure + to.pressure) / 2);
  ctx.beginPath();
  ctx.moveTo(from.x * width, from.y * height);
  ctx.lineTo(to.x * width, to.y * height);
  ctx.stroke();
}

function drawStrokeOnContext(
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  width: number,
  height: number
): void {
  if (stroke.points.length === 0) return;

  if (stroke.points.length === 1) {
    drawDotOnContext(ctx, stroke.tool, stroke.points[0], width, height);
    return;
  }

  for (let i = 1; i < stroke.points.length; i++) {
    drawSegmentOnContext(ctx, stroke.tool, stroke.points[i - 1], stroke.points[i], width, height);
  }
}

export const ScratchpadCanvas = React.forwardRef<ScratchpadHandle, ScratchpadCanvasProps>(
  function ScratchpadCanvas({ strokes, onStrokesChange, title = '手写草稿区', resetKey }, ref) {
    const [tool, setTool] = useState<'pen' | 'eraser'>('pen');
    const [isDrawing, setIsDrawing] = useState(false);
    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);

    const activeStrokeRef = useRef<Stroke | null>(null);
    const activePointerIdRef = useRef<number | null>(null);
    const strokesRef = useRef<Stroke[]>(strokes);
    strokesRef.current = strokes;

    // Track the exact stroke array committed locally by a pen stroke so we skip redundant full redraw
    const lastLocalPenStrokesRef = useRef<Stroke[] | null>(null);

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

      // Pure solid white background (no gray grid lines, minimizes e-ink ghosting)
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, cssWidth, cssHeight);

      for (const s of list) {
        drawStrokeOnContext(ctx, s, cssWidth, cssHeight);
      }
      if (active) {
        drawStrokeOnContext(ctx, active, cssWidth, cssHeight);
      }
      ctx.restore();
    }, []);

    const drawIncremental = useCallback(
      (strokeTool: 'pen' | 'eraser', prev: StrokePoint | null, curr: StrokePoint) => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const dpr = window.devicePixelRatio || 1;
        const cssWidth = canvas.width / dpr;
        const cssHeight = canvas.height / dpr;

        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (prev === null) {
          drawDotOnContext(ctx, strokeTool, curr, cssWidth, cssHeight);
        } else {
          drawSegmentOnContext(ctx, strokeTool, prev, curr, cssWidth, cssHeight);
        }
        ctx.restore();
      },
      []
    );

    // Resize canvas cleanly while preserving normalized strokes
    const initializedSizeRef = useRef(false);
    useEffect(() => {
      const container = containerRef.current;
      const canvas = canvasRef.current;
      if (!container || !canvas) return;

      const syncSize = () => {
        const rect = container.getBoundingClientRect();
        const width = Math.max(240, Math.floor(rect.width));
        const height = Math.max(240, Math.floor(rect.height));
        const dpr = window.devicePixelRatio || 1;
        const targetW = Math.floor(width * dpr);
        const targetH = Math.floor(height * dpr);
        if (initializedSizeRef.current && canvas.width === targetW && canvas.height === targetH) {
          return;
        }
        initializedSizeRef.current = true;
        canvas.width = targetW;
        canvas.height = targetH;
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
        redrawAll(strokesRef.current, activeStrokeRef.current);
      };

      syncSize();
      const observer = new ResizeObserver(syncSize);
      observer.observe(container);
      return () => observer.disconnect();
    }, [redrawAll]);

    // Explicitly reset active stroke and redraw when question changes
    useEffect(() => {
      activeStrokeRef.current = null;
      activePointerIdRef.current = null;
      lastLocalPenStrokesRef.current = null;
      setIsDrawing(false);
      redrawAll(strokesRef.current, null);
    }, [resetKey, redrawAll]);

    // Redraw whenever strokes prop changes externally (undo, clear, eraser finished, question switch)
    useEffect(() => {
      if (lastLocalPenStrokesRef.current === strokes) {
        lastLocalPenStrokesRef.current = null;
        return;
      }
      activeStrokeRef.current = null;
      activePointerIdRef.current = null;
      setIsDrawing(false);
      redrawAll(strokes, null);
    }, [strokes, redrawAll]);

    const getNormalizedPoint = (e: React.PointerEvent<HTMLCanvasElement>): StrokePoint => {
      const canvas = canvasRef.current!;
      const rect = canvas.getBoundingClientRect();
      const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
      const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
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
      setIsDrawing(true);
      // Incremental single dot draw — no full redraw
      drawIncremental(tool, null, pt);
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (activePointerIdRef.current !== e.pointerId || !activeStrokeRef.current) return;
      e.preventDefault();
      const pt = getNormalizedPoint(e);
      const points = activeStrokeRef.current.points;
      const prev = points[points.length - 1];
      points.push(pt);
      // Incremental segment draw (prev -> curr) — never redraw all historical strokes on move
      drawIncremental(activeStrokeRef.current.tool, prev, pt);
    };

    const finishStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (activePointerIdRef.current !== e.pointerId || !activeStrokeRef.current) return;
      e.preventDefault();
      const finished = activeStrokeRef.current;
      activeStrokeRef.current = null;
      activePointerIdRef.current = null;
      setIsDrawing(false);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if already released
      }
      const nextStrokes = [...strokesRef.current, finished];
      if (finished.tool === 'pen') {
        // Ink is already drawn incrementally; avoid redundant full redraw when strokes prop updates
        lastLocalPenStrokesRef.current = nextStrokes;
      } else {
        // Eraser finished: let strokes effect perform a clean full redraw
        lastLocalPenStrokesRef.current = null;
      }
      onStrokesChange(nextStrokes);
    };

    const handleUndo = () => {
      if (strokes.length === 0) return;
      lastLocalPenStrokesRef.current = null;
      onStrokesChange(strokes.slice(0, -1));
    };

    const handleClear = useCallback(() => {
      activeStrokeRef.current = null;
      activePointerIdRef.current = null;
      lastLocalPenStrokesRef.current = null;
      setIsDrawing(false);
      redrawAll([], null);
      onStrokesChange([]);
    }, [onStrokesChange, redrawAll]);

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
          {strokes.length === 0 && !isDrawing && (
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
