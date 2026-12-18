import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Copy,
  Crosshair,
  Download,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import {
  CITY_PRESETS,
  ELEMENT_KIND_ORDER,
  ELEMENT_SPECS,
  FINISH_META,
  MAX_ELEMENTS,
  SEASON_MARKERS,
  SITE_PRESETS,
} from '../data/presets';
import {
  estimateUtcOffset,
  formatClock,
  formatDayOfYear,
  formatDuration,
  formatLatitude,
  formatLongitude,
} from '../engine/solar';
import type {
  CameraPreset,
  DaySummary,
  DockTab,
  ElementKind,
  FinishId,
  HeatmapData,
  LocationConfig,
  OverlayOptions,
  ProbeAnalysis,
  ProbePoint,
  SiteElement,
  SunPosition,
} from '../types';
import { ExposureStrip } from './ExposureStrip';

const FINISH_BG: Record<FinishId, string> = {
  plaster: 'bg-[#e7e5e0]',
  concrete: 'bg-[#b9bec4]',
  limestone: 'bg-[#d6d0c4]',
  slate: 'bg-[#5f6873]',
  cedar: 'bg-[#9c7858]',
};

const TABS: Array<{ id: DockTab; label: string }> = [
  { id: 'sun', label: 'Sun' },
  { id: 'build', label: 'Build' },
  { id: 'location', label: 'Location' },
  { id: 'analyze', label: 'Analyze' },
  { id: 'scene', label: 'Scene' },
];

const CAMERA_OPTIONS: Array<{ id: CameraPreset; label: string }> = [
  { id: 'perspective', label: 'Perspective' },
  { id: 'plan', label: 'Plan' },
  { id: 'south', label: 'South' },
  { id: 'east', label: 'East' },
];

interface ControlDockProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  activeTab: DockTab;
  onSelectTab: (tab: DockTab) => void;

  // Sun
  dayOfYear: number;
  minutes: number;
  onChangeDayOfYear: (day: number) => void;
  onChangeMinutes: (minutes: number) => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  playSpeed: number;
  onCyclePlaySpeed: () => void;
  sun: SunPosition;
  daySummary: DaySummary;
  overlays: OverlayOptions;
  onToggleOverlay: (key: keyof OverlayOptions) => void;

  // Build
  elementsCount: number;
  selectedElement: SiteElement | null;
  onAddElement: (kind: ElementKind) => void;
  onBeginEdit: () => void;
  onUpdateElement: (id: string, patch: Partial<SiteElement>, recordUndo?: boolean) => void;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
  onClearSite: () => void;
  snapToGrid: boolean;
  onToggleSnap: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;

  // Location
  location: LocationConfig;
  onChangeLocation: (loc: LocationConfig) => void;

  // Analyze
  probe: ProbePoint;
  probeAnalysis: ProbeAnalysis;
  probePlaceMode: boolean;
  onToggleProbePlaceMode: () => void;
  heatmap: HeatmapData | null;
  heatmapStale: boolean;
  onToggleHeatmap: () => void;
  onRefreshHeatmap: () => void;

  // Scene
  activePresetId: string;
  onLoadPreset: (presetId: string) => void;
  onSelectCamera: (preset: CameraPreset) => void;
  onExportPng: () => void;
  onExportJson: () => void;
  onImportJsonFile: (file: File) => void;
  onResetDefault: () => void;
}

export function ControlDock(props: ControlDockProps) {
  const {
    collapsed,
    onToggleCollapse,
    activeTab,
    onSelectTab,
    dayOfYear,
    minutes,
    onChangeDayOfYear,
    onChangeMinutes,
    isPlaying,
    onTogglePlay,
    playSpeed,
    onCyclePlaySpeed,
    sun,
    daySummary,
    overlays,
    onToggleOverlay,
    elementsCount,
    selectedElement,
    onAddElement,
    onBeginEdit,
    onUpdateElement,
    onDuplicateSelected,
    onDeleteSelected,
    onClearSite,
    snapToGrid,
    onToggleSnap,
    canUndo,
    canRedo,
    onUndo,
    onRedo,
    location,
    onChangeLocation,
    probe,
    probeAnalysis,
    probePlaceMode,
    onToggleProbePlaceMode,
    heatmap,
    heatmapStale,
    onToggleHeatmap,
    onRefreshHeatmap,
    activePresetId,
    onLoadPreset,
    onSelectCamera,
    onExportPng,
    onExportJson,
    onImportJsonFile,
    onResetDefault,
  } = props;

  const [latInput, setLatInput] = useState(location.latitude.toFixed(4));
  const [lonInput, setLonInput] = useState(location.longitude.toFixed(4));
  const [utcInput, setUtcInput] = useState(String(location.utcOffset));
  const [locError, setLocError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setLatInput(location.latitude.toFixed(4));
    setLonInput(location.longitude.toFixed(4));
    setUtcInput(String(location.utcOffset));
    setLocError(null);
  }, [location]);

  useEffect(() => {
    if (elementsCount === 0 || activeTab !== 'build') {
      setConfirmClear(false);
    }
  }, [elementsCount, activeTab]);

  const handleApplyCoords = (event: FormEvent) => {
    event.preventDefault();
    const lat = Number(latInput);
    const lon = Number(lonInput);
    const utc = Number(utcInput);
    if (!Number.isFinite(lat) || lat < -89.9 || lat > 89.9) {
      setLocError('Latitude must be between -89.9 and 89.9.');
      return;
    }
    if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
      setLocError('Longitude must be between -180 and 180.');
      return;
    }
    if (!Number.isFinite(utc) || utc < -12 || utc > 14) {
      setLocError('UTC offset must be between -12 and +14 hours.');
      return;
    }
    setLocError(null);
    onChangeLocation({
      name: 'Custom site',
      latitude: Math.round(lat * 10000) / 10000,
      longitude: Math.round(lon * 10000) / 10000,
      utcOffset: Math.round(utc * 4) / 4,
    });
  };

  const handleSyncUtc = () => {
    const lon = Number(lonInput);
    if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
      setLocError('Enter a valid longitude first to estimate UTC offset.');
      return;
    }
    setLocError(null);
    setUtcInput(String(estimateUtcOffset(lon)));
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      onImportJsonFile(file);
    }
    event.target.value = '';
  };

  const spec = selectedElement ? ELEMENT_SPECS[selectedElement.kind] : null;
  const exposureLabel =
    probeAnalysis.currentState === 'sun'
      ? 'Direct sun'
      : probeAnalysis.currentState === 'shade'
        ? 'In shadow'
        : 'Below horizon';

  const sunrisePct = daySummary.sunriseMinutes !== null ? (daySummary.sunriseMinutes / 1440) * 100 : null;
  const sunsetPct = daySummary.sunsetMinutes !== null ? (daySummary.sunsetMinutes / 1440) * 100 : null;

  return (
    <div
      className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-20 w-[min(940px,calc(100vw-24px))] transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-safe-transition ${
        collapsed ? 'translate-y-[calc(100%+16px)]' : 'translate-y-0'
      }`}
    >
      {/* Attached collapse / expand toggle */}
      <div className="absolute -top-9 left-1/2 -translate-x-1/2 flex justify-center">
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-expanded={!collapsed}
          aria-controls="heliodon-dock-panel"
          className="h-9 px-4 inline-flex items-center gap-1.5 rounded-t-lg bg-[#11161d]/94 border border-b-0 border-white/14 text-xs font-medium text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-lg"
        >
          {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          <span>{collapsed ? 'Show controls' : 'Hide controls'}</span>
        </button>
      </div>

      {/* Unified bottom control panel (solid alpha, zero backdrop-blur over WebGL) */}
      <section
        id="heliodon-dock-panel"
        aria-label="Simulation controls"
        className="bg-[#11161d]/95 border border-white/14 rounded-xl shadow-2xl text-slate-100 overflow-hidden"
      >
        {/* Dock tab navigation row */}
        <div className="flex items-center justify-between gap-4 px-4 h-11 border-b border-white/10">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar" role="tablist" aria-label="Control sections">
            {TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onSelectTab(tab.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white/12 text-amber-400'
                      : 'text-slate-300 hover:text-white hover:bg-white/5'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Pause day cycle' : 'Play day cycle'}
              className={`h-7 px-3 inline-flex items-center gap-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isPlaying
                  ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                  : 'bg-white/10 text-slate-100 hover:bg-white/16'
              }`}
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{isPlaying ? 'Pause' : 'Play'}</span>
            </button>
            <button
              type="button"
              onClick={() => onSelectCamera('perspective')}
              aria-label="Reset camera view"
              title="Reset camera view"
              className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Active tab content */}
        <div className="px-4 py-3.5">
          {activeTab === 'sun' && (
            <div className="flex flex-col gap-3">
              {/* Time of day scrubber */}
              <div className="grid grid-cols-[54px_1fr_auto] items-center gap-3">
                <label htmlFor="sun-time-slider" className="text-xs font-medium text-slate-300 whitespace-nowrap">
                  Time
                </label>
                <div className="relative flex flex-col justify-center">
                  <input
                    id="sun-time-slider"
                    type="range"
                    min={0}
                    max={1435}
                    step={5}
                    value={minutes}
                    onChange={(e) => onChangeMinutes(Number(e.target.value))}
                    className="heliodon-slider"
                    aria-label="Local time of day"
                  />
                  {daySummary.regime === 'normal' && sunrisePct !== null && sunsetPct !== null && (
                    <svg
                      viewBox="0 0 100 4"
                      preserveAspectRatio="none"
                      className="w-full h-1 -mt-1 pointer-events-none"
                      aria-hidden="true"
                    >
                      {sunsetPct >= sunrisePct ? (
                        <rect
                          x={sunrisePct}
                          y="1"
                          width={Math.max(1, sunsetPct - sunrisePct)}
                          height="2"
                          fill="rgba(245, 158, 11, 0.38)"
                        />
                      ) : (
                        <>
                          <rect x="0" y="1" width={sunsetPct} height="2" fill="rgba(245, 158, 11, 0.38)" />
                          <rect x={sunrisePct} y="1" width={100 - sunrisePct} height="2" fill="rgba(245, 158, 11, 0.38)" />
                        </>
                      )}
                    </svg>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono tabular-nums text-sm font-medium text-slate-50 w-12 text-right">
                    {formatClock(minutes)}
                  </span>
                  <button
                    type="button"
                    onClick={onCyclePlaySpeed}
                    title="Cycle playback speed"
                    className="h-6 px-2 rounded text-[11px] font-mono tabular-nums text-slate-300 hover:text-white bg-white/8 hover:bg-white/14 transition-colors cursor-pointer"
                  >
                    {playSpeed}×
                  </button>
                </div>
              </div>

              {/* Date scrubber & solstice/equinox shortcuts */}
              <div className="grid grid-cols-[54px_1fr_auto] items-center gap-3">
                <label htmlFor="sun-date-slider" className="text-xs font-medium text-slate-300 whitespace-nowrap">
                  Date
                </label>
                <input
                  id="sun-date-slider"
                  type="range"
                  min={1}
                  max={365}
                  step={1}
                  value={dayOfYear}
                  onChange={(e) => onChangeDayOfYear(Number(e.target.value))}
                  className="heliodon-slider heliodon-slider-neutral"
                  aria-label="Day of year"
                />
                <div className="flex items-center gap-1 shrink-0">
                  <span className="font-mono tabular-nums text-xs text-slate-200 w-14 text-right mr-1">
                    {formatDayOfYear(dayOfYear)}
                  </span>
                  <div className="hidden md:flex items-center gap-1">
                    {SEASON_MARKERS.map((marker) => {
                      const active = dayOfYear === marker.dayOfYear;
                      return (
                        <button
                          key={marker.dayOfYear}
                          type="button"
                          title={marker.title}
                          onClick={() => onChangeDayOfYear(marker.dayOfYear)}
                          className={`px-2 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            active
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'text-slate-300 hover:text-white hover:bg-white/8'
                          }`}
                        >
                          {marker.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Quiet solar summary & overlay toggles */}
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pt-2.5 border-t border-white/10 text-xs">
                <div className="flex flex-wrap items-center gap-x-2 text-slate-300 font-mono tabular-nums">
                  {daySummary.regime === 'normal' ? (
                    <>
                      <span>Rise {formatClock(daySummary.sunriseMinutes)}</span>
                      <span className="text-slate-500" aria-hidden="true">·</span>
                      <span>Noon {formatClock(daySummary.solarNoonMinutes)}</span>
                      <span className="text-slate-500" aria-hidden="true">·</span>
                      <span>Set {formatClock(daySummary.sunsetMinutes)}</span>
                      <span className="text-slate-500" aria-hidden="true">·</span>
                      <span>{formatDuration(daySummary.daylightMinutes)}</span>
                    </>
                  ) : daySummary.regime === 'polar-day' ? (
                    <span>Polar day · 24h daylight · Peak {daySummary.maxAltitudeDeg.toFixed(1)}°</span>
                  ) : (
                    <span>Polar night · Sun remains below horizon</span>
                  )}
                  <span className="text-slate-500 hidden sm:inline" aria-hidden="true">·</span>
                  <span className="hidden sm:inline text-slate-400">
                    {sun.shadowRatio !== null ? `Shadow 1:${sun.shadowRatio.toFixed(2)}` : 'No cast shadow'}
                  </span>
                </div>

                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                  {(
                    [
                      ['showSolarArc', 'Solar arc'],
                      ['showSolstices', 'Solstices'],
                      ['showAnalemma', 'Analemma'],
                      ['showCompass', 'Compass'],
                    ] as Array<[keyof OverlayOptions, string]>
                  ).map(([key, label]) => {
                    const on = overlays[key];
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={on}
                        onClick={() => onToggleOverlay(key)}
                        className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          on
                            ? 'bg-white/14 text-slate-50'
                            : 'text-slate-400 hover:text-slate-200 hover:bg-white/6'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'build' && (
            <div className="flex flex-col gap-3">
              {/* Add palette + undo/redo/snap */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {ELEMENT_KIND_ORDER.map((kind) => {
                    const item = ELEMENT_SPECS[kind];
                    const disabled = elementsCount >= MAX_ELEMENTS;
                    return (
                      <button
                        key={kind}
                        type="button"
                        disabled={disabled}
                        onClick={() => onAddElement(kind)}
                        className="h-8 px-2.5 inline-flex items-center gap-1 rounded-md bg-white/8 hover:bg-white/15 disabled:opacity-40 text-xs font-medium text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <Plus className="w-3.5 h-3.5 text-amber-400" />
                        <span>{item.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-pressed={snapToGrid}
                    onClick={onToggleSnap}
                    className={`h-8 px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      snapToGrid ? 'bg-white/14 text-amber-300' : 'text-slate-400 hover:text-white hover:bg-white/8'
                    }`}
                  >
                    Snap 1 m
                  </button>
                  <button
                    type="button"
                    onClick={onUndo}
                    disabled={!canUndo}
                    aria-label="Undo"
                    title="Undo (Ctrl+Z)"
                    className="h-8 w-8 inline-flex items-center justify-center rounded-md text-slate-300 hover:text-white hover:bg-white/10 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={onRedo}
                    disabled={!canRedo}
                    aria-label="Redo"
                    title="Redo (Ctrl+Shift+Z)"
                    className="h-8 w-8 inline-flex items-center justify-center rounded-md text-slate-300 hover:text-white hover:bg-white/10 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Redo2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Selected element inspector or empty hint */}
              <div className="pt-2.5 border-t border-white/10">
                {selectedElement && spec ? (
                  <div className="flex flex-col gap-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-medium text-slate-100 truncate">{selectedElement.label}</span>
                        <span className="text-slate-500" aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-slate-400">
                          {selectedElement.x.toFixed(1)} m, {selectedElement.z.toFixed(1)} m
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {spec.allowedFinishes.length > 0 && (
                          <div className="flex items-center gap-1.5 mr-1" role="group" aria-label="Surface finish">
                            {spec.allowedFinishes.map((fin) => {
                              const active = selectedElement.finish === fin;
                              return (
                                <button
                                  key={fin}
                                  type="button"
                                  title={FINISH_META[fin].label}
                                  aria-label={`Finish ${FINISH_META[fin].label}`}
                                  aria-pressed={active}
                                  onClick={() => onUpdateElement(selectedElement.id, { finish: fin }, true)}
                                  className={`w-4.5 h-4.5 rounded-full cursor-pointer transition-transform ${FINISH_BG[fin]} ${
                                    active ? 'ring-2 ring-amber-400 ring-offset-2 ring-offset-[#11161d] scale-105' : 'opacity-80 hover:opacity-100'
                                  }`}
                                />
                              );
                            })}
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={onDuplicateSelected}
                          disabled={elementsCount >= MAX_ELEMENTS}
                          className="h-7 px-2.5 inline-flex items-center gap-1 rounded-md text-xs text-slate-200 hover:text-white bg-white/8 hover:bg-white/14 disabled:opacity-40 whitespace-nowrap cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>Duplicate</span>
                        </button>
                        <button
                          type="button"
                          onClick={onDeleteSelected}
                          className="h-7 px-2.5 inline-flex items-center gap-1 rounded-md text-xs text-rose-300 hover:text-rose-200 bg-rose-500/12 hover:bg-rose-500/22 whitespace-nowrap cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-center text-xs">
                      <label className="flex flex-col gap-0.5">
                        <span className="flex justify-between text-[11px] text-slate-400">
                          <span>{selectedElement.kind.startsWith('tree') ? 'Canopy' : 'Width'}</span>
                          <span className="font-mono tabular-nums text-slate-200">{selectedElement.width.toFixed(1)} m</span>
                        </span>
                        <input
                          type="range"
                          min={spec.minWidth}
                          max={spec.maxWidth}
                          step={0.5}
                          value={selectedElement.width}
                          onPointerDown={onBeginEdit}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            if (selectedElement.kind.startsWith('tree')) {
                              onUpdateElement(selectedElement.id, { width: val, depth: val });
                            } else {
                              onUpdateElement(selectedElement.id, { width: val });
                            }
                          }}
                          className="heliodon-slider heliodon-slider-neutral"
                        />
                      </label>

                      {!selectedElement.kind.startsWith('tree') && (
                        <label className="flex flex-col gap-0.5">
                          <span className="flex justify-between text-[11px] text-slate-400">
                            <span>Depth</span>
                            <span className="font-mono tabular-nums text-slate-200">
                              {selectedElement.depth.toFixed(selectedElement.kind === 'wall' ? 2 : 1)} m
                            </span>
                          </span>
                          <input
                            type="range"
                            min={spec.minDepth}
                            max={spec.maxDepth}
                            step={selectedElement.kind === 'wall' ? 0.05 : 0.5}
                            value={selectedElement.depth}
                            onPointerDown={onBeginEdit}
                            onChange={(e) => onUpdateElement(selectedElement.id, { depth: Number(e.target.value) })}
                            className="heliodon-slider heliodon-slider-neutral"
                          />
                        </label>
                      )}

                      <label className="flex flex-col gap-0.5">
                        <span className="flex justify-between text-[11px] text-slate-400">
                          <span>Height</span>
                          <span className="font-mono tabular-nums text-slate-200">{selectedElement.height.toFixed(1)} m</span>
                        </span>
                        <input
                          type="range"
                          min={spec.minHeight}
                          max={spec.maxHeight}
                          step={0.2}
                          value={selectedElement.height}
                          onPointerDown={onBeginEdit}
                          onChange={(e) => onUpdateElement(selectedElement.id, { height: Number(e.target.value) })}
                          className="heliodon-slider heliodon-slider-neutral"
                        />
                      </label>

                      <label className="flex flex-col gap-0.5">
                        <span className="flex justify-between text-[11px] text-slate-400">
                          <span>Rotate</span>
                          <span className="font-mono tabular-nums text-slate-200">{selectedElement.rotationDeg}°</span>
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={355}
                          step={5}
                          value={selectedElement.rotationDeg}
                          onPointerDown={onBeginEdit}
                          onChange={(e) => onUpdateElement(selectedElement.id, { rotationDeg: Number(e.target.value) })}
                          className="heliodon-slider heliodon-slider-neutral"
                        />
                      </label>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400 py-1">
                    <span>Click any structure on the plot to select, resize, or drag it into position.</span>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono tabular-nums text-slate-300">
                        {elementsCount} / {MAX_ELEMENTS} elements
                      </span>
                      {elementsCount > 0 &&
                        (confirmClear ? (
                          <span className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmClear(false);
                                onClearSite();
                              }}
                              className="px-2.5 py-1 rounded bg-rose-500/25 text-rose-200 hover:bg-rose-500/35 font-medium cursor-pointer"
                            >
                              Confirm clear
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmClear(false)}
                              className="px-2 py-1 rounded text-slate-300 hover:text-white cursor-pointer"
                            >
                              Cancel
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmClear(true)}
                            className="text-slate-300 hover:text-rose-300 transition-colors cursor-pointer"
                          >
                            Clear site
                          </button>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'location' && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {CITY_PRESETS.map((city) => {
                  const active =
                    Math.abs(city.latitude - location.latitude) < 0.01 &&
                    Math.abs(city.longitude - location.longitude) < 0.01;
                  return (
                    <button
                      key={city.name}
                      type="button"
                      onClick={() => onChangeLocation({ ...city })}
                      className={`h-8 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-white/8 text-slate-200 hover:bg-white/15 hover:text-white'
                      }`}
                    >
                      {city.name}
                    </button>
                  );
                })}
              </div>

              <form
                onSubmit={handleApplyCoords}
                className="flex flex-wrap items-end justify-between gap-3 pt-2.5 border-t border-white/10"
              >
                <div className="flex flex-wrap items-end gap-3">
                  <label className="flex flex-col gap-1 text-[11px] text-slate-400">
                    <span>Latitude (°)</span>
                    <input
                      type="number"
                      step="0.0001"
                      min={-89.9}
                      max={89.9}
                      value={latInput}
                      onChange={(e) => setLatInput(e.target.value)}
                      className="w-28 h-8 px-2.5 rounded-md bg-white/7 border border-white/14 font-mono tabular-nums text-xs text-slate-100"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[11px] text-slate-400">
                    <span>Longitude (°)</span>
                    <input
                      type="number"
                      step="0.0001"
                      min={-180}
                      max={180}
                      value={lonInput}
                      onChange={(e) => setLonInput(e.target.value)}
                      className="w-28 h-8 px-2.5 rounded-md bg-white/7 border border-white/14 font-mono tabular-nums text-xs text-slate-100"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[11px] text-slate-400">
                    <span>UTC offset (h)</span>
                    <input
                      type="number"
                      step="0.25"
                      min={-12}
                      max={14}
                      value={utcInput}
                      onChange={(e) => setUtcInput(e.target.value)}
                      className="w-20 h-8 px-2.5 rounded-md bg-white/7 border border-white/14 font-mono tabular-nums text-xs text-slate-100"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={handleSyncUtc}
                    className="h-8 px-2.5 rounded-md text-xs text-slate-300 hover:text-white bg-white/7 hover:bg-white/14 whitespace-nowrap cursor-pointer"
                  >
                    Estimate UTC
                  </button>
                  <button
                    type="submit"
                    className="h-8 px-3.5 rounded-md text-xs font-medium bg-amber-500 text-slate-950 hover:bg-amber-400 whitespace-nowrap cursor-pointer"
                  >
                    Apply
                  </button>
                </div>

                <div className="text-xs font-mono tabular-nums text-slate-400 whitespace-nowrap">
                  {formatLatitude(location.latitude)} · {formatLongitude(location.longitude)} · Decl{' '}
                  {sun.declinationDeg >= 0 ? '+' : ''}
                  {sun.declinationDeg.toFixed(1)}°
                </div>
              </form>

              {locError && (
                <p role="alert" className="text-xs text-rose-300">
                  {locError}
                </p>
              )}
            </div>
          )}

          {activeTab === 'analyze' && (
            <div className="flex flex-col gap-3">
              {/* Probe numeric summary */}
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums">
                  <span>
                    <span className="font-sans text-slate-400 mr-1.5">Direct sun</span>
                    <span className="text-amber-400 font-medium">{probeAnalysis.directHours.toFixed(1)} h</span>
                  </span>
                  <span className="text-slate-500" aria-hidden="true">·</span>
                  <span>
                    <span className="font-sans text-slate-400 mr-1.5">Possible</span>
                    <span className="text-slate-100">{probeAnalysis.possibleHours.toFixed(1)} h</span>
                  </span>
                  <span className="text-slate-500" aria-hidden="true">·</span>
                  <span>
                    <span className="font-sans text-slate-400 mr-1.5">Share</span>
                    <span className="text-slate-100">{probeAnalysis.sharePercent}%</span>
                  </span>
                  <span className="text-slate-500" aria-hidden="true">·</span>
                  <span className="font-sans">
                    <span className="text-slate-400 mr-1.5">Now</span>
                    <span
                      className={
                        probeAnalysis.currentState === 'sun'
                          ? 'text-amber-300 font-medium'
                          : probeAnalysis.currentState === 'shade'
                            ? 'text-sky-300 font-medium'
                            : 'text-slate-300 font-medium'
                      }
                    >
                      {exposureLabel}
                    </span>
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono tabular-nums text-[11px] text-slate-400">
                    ({probe.x.toFixed(1)}, {probe.z.toFixed(1)} m)
                  </span>
                  <button
                    type="button"
                    aria-pressed={probePlaceMode}
                    onClick={onToggleProbePlaceMode}
                    className={`h-7 px-3 inline-flex items-center gap-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                      probePlaceMode
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-white/10 text-slate-100 hover:bg-white/16'
                    }`}
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                    <span>{probePlaceMode ? 'Cancel move' : 'Move probe'}</span>
                  </button>
                </div>
              </div>

              {/* 24-hour strip + ground heatmap action */}
              <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] items-center gap-4 pt-2.5 border-t border-white/10">
                <ExposureStrip
                  slots={probeAnalysis.slots}
                  currentMinutes={minutes}
                  onSelectMinutes={onChangeMinutes}
                />

                <div className="flex flex-col gap-1.5 md:pl-4 md:border-l md:border-white/10 shrink-0">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-pressed={heatmap !== null}
                      onClick={onToggleHeatmap}
                      className={`h-8 px-3 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                        heatmap
                          ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                          : 'bg-white/10 text-slate-100 hover:bg-white/16'
                      }`}
                    >
                      {heatmap ? 'Hide sun map' : 'Show sun map'}
                    </button>
                    {heatmap && heatmapStale && (
                      <button
                        type="button"
                        onClick={onRefreshHeatmap}
                        className="h-8 px-2.5 rounded-md text-xs font-medium bg-white/10 text-amber-300 hover:bg-white/16 whitespace-nowrap cursor-pointer"
                      >
                        Refresh
                      </button>
                    )}
                  </div>
                  {heatmap ? (
                    <div className="flex items-center gap-2 text-[10px] font-mono tabular-nums text-slate-300">
                      <span>0 h</span>
                      <svg viewBox="0 0 96 6" className="w-24 h-1.5 rounded-[2px] overflow-hidden" aria-hidden="true">
                        <defs>
                          <linearGradient id="sun-map-legend" x1="0" y1="0" x2="1" y2="0">
                            <stop offset="0%" stopColor="#1e345c" />
                            <stop offset="28%" stopColor="#2d6e92" />
                            <stop offset="54%" stopColor="#58a88a" />
                            <stop offset="78%" stopColor="#e0ba4e" />
                            <stop offset="100%" stopColor="#f28022" />
                          </linearGradient>
                        </defs>
                        <rect x="0" y="0" width="96" height="6" fill="url(#sun-map-legend)" />
                      </svg>
                      <span>{heatmap.maxHours.toFixed(0)} h</span>
                      <span className="text-slate-500" aria-hidden="true">·</span>
                      <span className="text-slate-400">Avg {heatmap.averageHours.toFixed(1)} h</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {probeAnalysis.seasonal.map((s, idx) => (
                        <span key={s.dayOfYear}>
                          {idx > 0 && <span className="text-slate-600 mr-2" aria-hidden="true">·</span>}
                          {s.label}: <span className="text-slate-200">{s.directHours.toFixed(1)}h</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'scene' && (
            <div className="flex flex-col gap-3">
              {/* Site presets + camera views */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {SITE_PRESETS.map((preset) => {
                    const active = activePresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        title={preset.summary}
                        onClick={() => onLoadPreset(preset.id)}
                        className={`h-8 px-3 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                          active
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-white/8 text-slate-200 hover:bg-white/15 hover:text-white'
                        }`}
                      >
                        {preset.name}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-1 shrink-0" role="group" aria-label="Camera views">
                  {CAMERA_OPTIONS.map((cam) => (
                    <button
                      key={cam.id}
                      type="button"
                      onClick={() => onSelectCamera(cam.id)}
                      className="h-8 px-2.5 rounded-md text-xs font-medium text-slate-300 hover:text-white bg-white/6 hover:bg-white/14 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                    >
                      {cam.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Export / Import / Reset + shortcuts */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-white/10">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onExportPng}
                    className="h-8 px-3 inline-flex items-center gap-1.5 rounded-md text-xs font-medium bg-white/10 text-slate-100 hover:bg-white/16 whitespace-nowrap cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Save PNG</span>
                  </button>
                  <button
                    type="button"
                    onClick={onExportJson}
                    className="h-8 px-3 inline-flex items-center gap-1.5 rounded-md text-xs font-medium bg-white/8 text-slate-200 hover:bg-white/14 whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export JSON</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="h-8 px-3 inline-flex items-center gap-1.5 rounded-md text-xs font-medium bg-white/8 text-slate-200 hover:bg-white/14 whitespace-nowrap cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Import JSON</span>
                  </button>
                  <button
                    type="button"
                    onClick={onResetDefault}
                    className="h-8 px-3 rounded-md text-xs font-medium text-slate-400 hover:text-slate-100 hover:bg-white/8 whitespace-nowrap cursor-pointer"
                  >
                    Reset default
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json,.json"
                    onChange={handleFileChange}
                    className="hidden"
                    aria-label="Import site JSON file"
                  />
                </div>

                <span className="text-[11px] font-mono text-slate-400 hidden lg:inline whitespace-nowrap">
                  Space play · H hide · R rotate · Del remove
                </span>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
