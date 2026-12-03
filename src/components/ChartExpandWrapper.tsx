import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';

interface ChartExpandWrapperProps {
  title: string;
  subtitle?: string;
  headerRight?: React.ReactNode;
  exportKey?: string;
  children: (ctx: { isExpanded: boolean; zoom: number }) => React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 3.5;

function clampZoom(z: number): number {
  return Math.round(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z)) * 100) / 100;
}

function getTouchDistance(touches: TouchList): number {
  if (touches.length < 2) return 0;
  const dx = touches[0].clientX - touches[1].clientX;
  const dy = touches[0].clientY - touches[1].clientY;
  return Math.hypot(dx, dy);
}

interface PinchViewportProps {
  zoom: number;
  onZoomChange: (next: number) => void;
  chartTitle: string;
  isExpanded?: boolean;
  children: React.ReactNode;
}

const PinchZoomViewport: React.FC<PinchViewportProps> = ({
  zoom,
  onZoomChange,
  chartTitle,
  isExpanded = false,
  children,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const pinchStartRef = useRef<{ dist: number; zoom: number } | null>(null);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        const dist = getTouchDistance(e.touches);
        if (dist > 0) {
          pinchStartRef.current = { dist, zoom: zoomRef.current };
        }
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchStartRef.current) {
        e.preventDefault();
        const dist = getTouchDistance(e.touches);
        if (dist > 0) {
          const factor = dist / pinchStartRef.current.dist;
          onZoomChange(clampZoom(pinchStartRef.current.zoom * factor));
        }
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        pinchStartRef.current = null;
      }
    };

    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const delta = -e.deltaY * 0.0045;
        onZoomChange(clampZoom(zoomRef.current + delta));
      }
    };

    el.addEventListener('touchstart', handleTouchStart, { passive: true });
    el.addEventListener('touchmove', handleTouchMove, { passive: false });
    el.addEventListener('touchend', handleTouchEnd, { passive: true });
    el.addEventListener('touchcancel', handleTouchEnd, { passive: true });
    el.addEventListener('wheel', handleWheel, { passive: false });

    return () => {
      el.removeEventListener('touchstart', handleTouchStart);
      el.removeEventListener('touchmove', handleTouchMove);
      el.removeEventListener('touchend', handleTouchEnd);
      el.removeEventListener('touchcancel', handleTouchEnd);
      el.removeEventListener('wheel', handleWheel);
    };
  }, [onZoomChange]);

  const isZoomed = zoom > 1.01;

  return (
    <div
      ref={containerRef}
      data-export-chart-title={isExpanded ? undefined : chartTitle}
      className="relative w-full overflow-auto rounded-lg"
      style={{
        touchAction: isZoomed ? 'none' : 'pan-x pan-y',
        maxHeight: isExpanded ? '72vh' : isZoomed ? '460px' : undefined,
      }}
    >
      <div
        style={{
          width: isZoomed ? `${zoom * 100}%` : '100%',
          transition: 'width 80ms ease-out',
        }}
      >
        {children}
      </div>
    </div>
  );
};

export const ChartExpandWrapper: React.FC<ChartExpandWrapperProps> = ({
  title,
  subtitle,
  headerRight,
  children,
  footer,
  className = '',
}) => {
  const [inlineZoom, setInlineZoom] = useState<number>(1);
  const [modalZoom, setModalZoom] = useState<number>(1);
  const [isExpanded, setIsExpanded] = useState<boolean>(false);

  const handleCloseModal = useCallback(() => {
    setIsExpanded(false);
    setModalZoom(1);
  }, []);

  useEffect(() => {
    if (!isExpanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleCloseModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isExpanded, handleCloseModal]);

  const activeZoom = isExpanded ? modalZoom : inlineZoom;
  const setActiveZoom = isExpanded ? setModalZoom : setInlineZoom;

  const renderControls = (expandedView: boolean) => {
    const z = expandedView ? modalZoom : inlineZoom;
    const setZ = expandedView ? setModalZoom : setInlineZoom;

    return (
      <div className="inline-flex items-center gap-1 rounded-lg bg-[#F1F5F9] border border-slate-200 p-0.5 shrink-0">
        <button
          type="button"
          onClick={() => setZ((prev) => clampZoom(prev - 0.25))}
          disabled={z <= MIN_ZOOM}
          title="Zoom out"
          aria-label="Zoom out chart"
          className="p-1.5 rounded-md bg-transparent border-0 text-slate-600 hover:bg-white hover:text-[#1E3A8A] disabled:opacity-40 cursor-pointer transition-colors"
        >
          <ZoomOut size={13} />
        </button>
        <span
          className="px-1.5 text-[11px] font-bold text-[#1E3A8A] tabular-nums select-none"
          style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
        >
          {Math.round(z * 100)}%
        </span>
        <button
          type="button"
          onClick={() => setZ((prev) => clampZoom(prev + 0.25))}
          disabled={z >= MAX_ZOOM}
          title="Zoom in (or pinch to zoom)"
          aria-label="Zoom in chart"
          className="p-1.5 rounded-md bg-transparent border-0 text-slate-600 hover:bg-white hover:text-[#1E3A8A] disabled:opacity-40 cursor-pointer transition-colors"
        >
          <ZoomIn size={13} />
        </button>
        {z > 1.01 && (
          <button
            type="button"
            onClick={() => setZ(1)}
            title="Reset zoom"
            aria-label="Reset chart zoom"
            className="p-1.5 rounded-md bg-transparent border-0 text-slate-600 hover:bg-white hover:text-[#1D4ED8] cursor-pointer transition-colors"
          >
            <RotateCcw size={12} />
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            if (expandedView) {
              handleCloseModal();
            } else {
              setIsExpanded(true);
            }
          }}
          title={expandedView ? 'Close expanded chart' : 'Expand chart fullscreen'}
          aria-label={expandedView ? 'Close expanded chart' : 'Expand chart'}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white border border-slate-200 text-[11px] font-bold text-[#1D4ED8] hover:bg-[#EFF6FF] cursor-pointer transition-colors"
          style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
        >
          {expandedView ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
          <span>{expandedView ? 'Close' : 'Expand'}</span>
        </button>
      </div>
    );
  };

  return (
    <>
      <div
        className={`bg-white border border-slate-200 rounded-xl p-5 relative selectable-text ${className}`}
        style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
      >
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3 mb-3.5">
          <div>
            <div className="text-sm font-bold text-[#1E3A8A]">{title}</div>
            {subtitle && <div className="text-xs text-slate-500 mt-0.5">{subtitle}</div>}
          </div>
          <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2.5">
            {headerRight}
            {renderControls(false)}
          </div>
        </div>

        <PinchZoomViewport
          zoom={inlineZoom}
          onZoomChange={setInlineZoom}
          chartTitle={title}
        >
          {children({ isExpanded: false, zoom: inlineZoom })}
        </PinchZoomViewport>

        {footer}

        <div className="mt-2 flex items-center justify-between text-[10.5px] text-slate-400">
          <span>Tip: Pinch (touch/trackpad) or use +/- to zoom · Click Expand for large view</span>
          {activeZoom > 1.01 && (
            <button
              type="button"
              onClick={() => setActiveZoom(1)}
              className="text-[#1D4ED8] font-semibold bg-transparent border-0 p-0 cursor-pointer hover:underline"
            >
              Reset Zoom ({Math.round(activeZoom * 100)}%)
            </button>
          )}
        </div>
      </div>

      {isExpanded && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={`Expanded view: ${title}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) handleCloseModal();
          }}
        >
          <div
            className="bg-white border border-[#93C5FD] rounded-2xl shadow-2xl w-full max-w-[1320px] max-h-[92vh] flex flex-col p-5 sm:p-6 selectable-text"
            style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 mb-4 border-b border-slate-200">
              <div>
                <h3 className="text-base font-bold text-[#1E3A8A] m-0">{title}</h3>
                {subtitle && <p className="text-xs text-slate-500 mt-0.5 mb-0">{subtitle}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                {headerRight}
                {renderControls(true)}
              </div>
            </div>

            <PinchZoomViewport
              zoom={modalZoom}
              onZoomChange={setModalZoom}
              chartTitle={title}
              isExpanded
            >
              {children({ isExpanded: true, zoom: modalZoom })}
            </PinchZoomViewport>

            {footer && <div className="mt-3">{footer}</div>}
          </div>
        </div>
      )}
    </>
  );
};
