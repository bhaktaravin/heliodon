import type { MouseEvent } from 'react';
import type { ExposureSlot } from '../types';
import { formatClock } from '../engine/solar';

interface ExposureStripProps {
  slots: ExposureSlot[];
  currentMinutes: number;
  onSelectMinutes: (minutes: number) => void;
}

const SLOT_FILL = {
  night: '#1e293b',
  shade: '#475569',
  sun: '#f59e0b',
} as const;

export function ExposureStrip({ slots, currentMinutes, onSelectMinutes }: ExposureStripProps) {
  const width = 480;
  const height = 22;
  const barY = 2;
  const barH = 12;
  const count = Math.max(1, slots.length);
  const slotW = width / count;
  const cursorX = Math.max(1, Math.min(width - 1, (currentMinutes / 1440) * width));

  const handleClick = (event: MouseEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const snapped = Math.round((ratio * 1435) / 5) * 5;
    onSelectMinutes(Math.max(0, Math.min(1435, snapped)));
  };

  return (
    <div className="flex flex-col gap-1 min-w-0">
      <div className="flex items-center justify-between gap-4 text-[11px] text-slate-400">
        <span>24-hour probe exposure (click to jump)</span>
        <div className="flex items-center gap-3 font-mono tabular-nums whitespace-nowrap shrink-0">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-2 h-2 rounded-[2px] bg-[#f59e0b]" aria-hidden="true" />
            Sun
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-2 h-2 rounded-[2px] bg-[#475569]" aria-hidden="true" />
            Shade
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-2 h-2 rounded-[2px] bg-[#1e293b] border border-white/15" aria-hidden="true" />
            Night
          </span>
        </div>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height + 8}`}
        className="w-full h-7 cursor-pointer block"
        role="img"
        aria-label={`24-hour exposure timeline. Current time ${formatClock(currentMinutes)}.`}
        onClick={handleClick}
      >
        <defs>
          <clipPath id="exposure-bar-clip">
            <rect x="0" y={barY} width={width} height={barH} rx="3" />
          </clipPath>
        </defs>
        <g clipPath="url(#exposure-bar-clip)">
          {slots.map((slot, idx) => (
            <rect
              key={slot.minute}
              x={idx * slotW}
              y={barY}
              width={slotW + 0.4}
              height={barH}
              fill={SLOT_FILL[slot.state]}
            />
          ))}
        </g>
        <rect
          x="0"
          y={barY}
          width={width}
          height={barH}
          rx="3"
          fill="none"
          stroke="rgba(255,255,255,0.14)"
          strokeWidth="0.8"
        />
        {[0, 6, 12, 18, 24].map((hour) => {
          const x = (hour / 24) * width;
          const anchor = hour === 0 ? 'start' : hour === 24 ? 'end' : 'middle';
          return (
            <g key={hour}>
              <line
                x1={x}
                y1={barY + barH}
                x2={x}
                y2={barY + barH + 3}
                stroke="rgba(148,163,184,0.45)"
                strokeWidth="0.8"
              />
              <text
                x={x}
                y={height + 6}
                textAnchor={anchor}
                fill="#94a3b8"
                fontSize="8.5"
                fontFamily="IBM Plex Mono, monospace"
              >
                {`${String(hour).padStart(2, '0')}:00`}
              </text>
            </g>
          );
        })}
        <rect x={cursorX - 1.25} y={0} width={2.5} height={barH + 4} rx="1" fill="#f8fafc" />
      </svg>
    </div>
  );
}
