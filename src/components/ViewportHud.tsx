import { X } from 'lucide-react';
import type { LocationConfig, SunPosition } from '../types';
import { formatClock, formatDayOfYear } from '../engine/solar';

export interface HudNotice {
  id: number;
  tone: 'info' | 'error';
  message: string;
}

interface ViewportHudProps {
  location: LocationConfig;
  dayOfYear: number;
  minutes: number;
  sun: SunPosition;
  probePlaceMode: boolean;
  onCancelProbePlace: () => void;
  notice: HudNotice | null;
  onDismissNotice: () => void;
}

export function ViewportHud({
  location,
  dayOfYear,
  minutes,
  sun,
  probePlaceMode,
  onCancelProbePlace,
  notice,
  onDismissNotice,
}: ViewportHudProps) {
  return (
    <div className="fixed top-4 left-4 z-20 flex flex-col items-start gap-2 pointer-events-none max-w-[calc(100vw-32px)]">
      <div className="pointer-events-auto bg-[#11161d]/92 border border-white/12 rounded-lg px-4 py-2.5 shadow-lg">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <h1 className="font-display text-base font-semibold tracking-tight text-slate-50 whitespace-nowrap shrink-0">
            Heliodon
          </h1>
          <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-300 font-mono tabular-nums">
            <span className="font-sans text-slate-200 truncate max-w-[140px]">{location.name}</span>
            <span className="text-slate-500" aria-hidden="true">·</span>
            <span>{formatDayOfYear(dayOfYear)}</span>
            <span className="text-slate-500" aria-hidden="true">·</span>
            <span className="text-amber-400 font-medium">{formatClock(minutes)}</span>
            <span className="text-slate-500 hidden sm:inline" aria-hidden="true">·</span>
            <span className="hidden sm:inline">Alt {sun.altitudeDeg.toFixed(1)}°</span>
            <span className="text-slate-500 hidden sm:inline" aria-hidden="true">·</span>
            <span className="hidden sm:inline">Az {sun.azimuthDeg.toFixed(1)}°</span>
          </div>
        </div>
      </div>

      {probePlaceMode && (
        <div className="pointer-events-auto flex items-center gap-3 bg-[#11161d]/94 border border-amber-500/45 rounded-lg px-3.5 py-2 text-xs text-slate-100 shadow-lg">
          <span>Click anywhere on the site plot to move the daylight probe.</span>
          <button
            type="button"
            onClick={onCancelProbePlace}
            className="text-amber-400 hover:text-amber-300 font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            Cancel
          </button>
        </div>
      )}

      {notice && (
        <div
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={`pointer-events-auto flex items-center gap-3 rounded-lg px-3.5 py-2 text-xs shadow-lg border bg-[#11161d]/95 ${
            notice.tone === 'error'
              ? 'border-rose-400/50 text-rose-200'
              : 'border-white/15 text-slate-100'
          }`}
        >
          <span>{notice.message}</span>
          <button
            type="button"
            onClick={onDismissNotice}
            aria-label="Dismiss notification"
            className="text-slate-400 hover:text-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
