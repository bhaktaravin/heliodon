import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ControlDock } from './components/ControlDock';
import { ViewportHud, type HudNotice } from './components/ViewportHud';
import {
  ELEMENT_SPECS,
  MAX_ELEMENTS,
  SITE_HALF,
  SITE_PRESETS,
  createDefaultDocument,
} from './data/presets';
import { analyzeProbeDay, computeSiteHeatmap, evaluateProbeAtMinute } from './engine/exposure';
import { HeliodonEngine, isWebGLAvailable } from './engine/HeliodonEngine';
import { computeDaySummary, computeSunPosition, formatClock, formatDayOfYear } from './engine/solar';
import type {
  CameraPreset,
  DockTab,
  ElementKind,
  HeatmapData,
  LocationConfig,
  OverlayOptions,
  SiteDocument,
  SiteElement,
} from './types';
import {
  clearSavedDocument,
  loadSavedDocument,
  saveDocument,
  validateSiteDocument,
} from './utils/storage';

const SPEEDS = [1, 3, 6] as const;
const MAX_HISTORY = 30;

function makeElementId(kind: ElementKind): string {
  return `${kind}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function clampCoord(v: number): number {
  const limit = SITE_HALF - 1.2;
  return Math.max(-limit, Math.min(limit, Math.round(v * 20) / 20));
}

function triggerDownload(url: string, filename: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export default function App() {
  const [doc, setDoc] = useState<SiteDocument>(() => loadSavedDocument());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DockTab>('sun');
  const [collapsed, setCollapsed] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 640,
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedIndex, setSpeedIndex] = useState(0);
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [probePlaceMode, setProbePlaceMode] = useState(false);
  const [overlays, setOverlays] = useState<OverlayOptions>({
    showSolarArc: true,
    showSolstices: true,
    showAnalemma: false,
    showCompass: true,
  });

  const [heatmap, setHeatmap] = useState<HeatmapData | null>(null);
  const [heatmapKey, setHeatmapKey] = useState('');

  const [undoStack, setUndoStack] = useState<SiteElement[][]>([]);
  const [redoStack, setRedoStack] = useState<SiteElement[][]>([]);

  const [webglSupported] = useState(() => isWebGLAvailable());
  const [contextLost, setContextLost] = useState(false);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState<HudNotice | null>(null);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<HeliodonEngine | null>(null);
  const docRef = useRef(doc);
  docRef.current = doc;
  const noticeTimerRef = useRef<number>(0);

  const showNotice = useCallback((message: string, tone: 'info' | 'error' = 'info') => {
    window.clearTimeout(noticeTimerRef.current);
    setNotice({ id: Date.now(), tone, message });
    noticeTimerRef.current = window.setTimeout(() => setNotice(null), 4200);
  }, []);

  const pushHistorySnapshot = useCallback((elements: SiteElement[]) => {
    setUndoStack((prev) => [...prev.slice(-(MAX_HISTORY - 1)), elements.map((e) => ({ ...e }))]);
    setRedoStack([]);
  }, []);

  // Derived solar & exposure calculations
  const sun = useMemo(
    () => computeSunPosition(doc.location, doc.dayOfYear, doc.minutes),
    [doc.location, doc.dayOfYear, doc.minutes],
  );

  const daySummary = useMemo(
    () => computeDaySummary(doc.location, doc.dayOfYear),
    [doc.location, doc.dayOfYear],
  );

  const probeDay = useMemo(
    () => analyzeProbeDay(doc.location, doc.dayOfYear, doc.probe, doc.elements),
    [doc.location, doc.dayOfYear, doc.probe, doc.elements],
  );

  const probeCurrentState = useMemo(
    () => evaluateProbeAtMinute(doc.location, doc.dayOfYear, doc.minutes, doc.probe, doc.elements),
    [doc.location, doc.dayOfYear, doc.minutes, doc.probe, doc.elements],
  );

  const probeAnalysis = useMemo(
    () => ({ ...probeDay, currentState: probeCurrentState }),
    [probeDay, probeCurrentState],
  );

  const selectedElement = useMemo(
    () => doc.elements.find((el) => el.id === selectedId) ?? null,
    [doc.elements, selectedId],
  );

  const currentHeatmapKey = useMemo(
    () =>
      JSON.stringify({
        lat: doc.location.latitude,
        lon: doc.location.longitude,
        utc: doc.location.utcOffset,
        day: doc.dayOfYear,
        els: doc.elements,
      }),
    [doc.location, doc.dayOfYear, doc.elements],
  );

  const heatmapStale = heatmap !== null && heatmapKey !== currentHeatmapKey;

  // Stable callbacks wired once into the isolated Three.js engine
  const handleSelectFromEngine = useCallback((id: string | null) => {
    setSelectedId(id);
    if (id !== null) {
      setActiveTab((prev) => (prev === 'sun' ? 'build' : prev));
    }
  }, []);

  const handleDragStartFromEngine = useCallback(() => {
    pushHistorySnapshot(docRef.current.elements);
  }, [pushHistorySnapshot]);

  const handleElementMoveFromEngine = useCallback((id: string, x: number, z: number) => {
    setDoc((prev) => ({
      ...prev,
      presetId: 'custom',
      elements: prev.elements.map((el) => (el.id === id ? { ...el, x, z } : el)),
    }));
  }, []);

  const handleProbeMoveFromEngine = useCallback((x: number, z: number, exitPlaceMode?: boolean) => {
    setDoc((prev) => ({ ...prev, probe: { x, z } }));
    if (exitPlaceMode) {
      setProbePlaceMode(false);
    }
  }, []);

  // Mount Three.js engine once
  useEffect(() => {
    if (!webglSupported || !mountRef.current) return;
    const engine = new HeliodonEngine(mountRef.current, {
      onSelectElement: handleSelectFromEngine,
      onDragStart: handleDragStartFromEngine,
      onElementMove: handleElementMoveFromEngine,
      onProbeMove: handleProbeMoveFromEngine,
      onFirstFrame: () => setReady(true),
      onContextLost: () => setContextLost(true),
      onContextRestored: () => setContextLost(false),
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [
    webglSupported,
    handleSelectFromEngine,
    handleDragStartFromEngine,
    handleElementMoveFromEngine,
    handleProbeMoveFromEngine,
  ]);

  // Sync scene overlays (must precede sun sync so analemma builds when toggled on)
  useEffect(() => {
    engineRef.current?.syncOverlays(overlays);
  }, [overlays]);

  // Sync sun lighting, atmosphere, and solar dome arcs
  useEffect(() => {
    engineRef.current?.syncSun(doc.location, doc.dayOfYear, doc.minutes, sun);
  }, [doc.location, doc.dayOfYear, doc.minutes, sun, overlays.showAnalemma]);

  // Sync 3D structures and selection bracket
  useEffect(() => {
    engineRef.current?.syncElements(doc.elements, selectedId);
  }, [doc.elements, selectedId]);

  // Sync exposure probe pin position and sunlit/shaded indicator
  useEffect(() => {
    engineRef.current?.syncProbe(doc.probe, probeAnalysis.currentState);
  }, [doc.probe, probeAnalysis.currentState]);

  // Sync pointer interaction modes
  useEffect(() => {
    engineRef.current?.syncInteractionOptions(snapToGrid, probePlaceMode);
  }, [snapToGrid, probePlaceMode]);

  // Sync optional ground heatmap overlay
  useEffect(() => {
    engineRef.current?.syncHeatmap(heatmap);
  }, [heatmap]);

  // Clear pending notice timeout on unmount
  useEffect(() => {
    return () => window.clearTimeout(noticeTimerRef.current);
  }, []);

  // Debounced auto-save to localStorage
  useEffect(() => {
    const id = window.setTimeout(() => saveDocument(doc), 400);
    return () => window.clearTimeout(id);
  }, [doc]);

  // Day-cycle playback loop using wall-clock elapsed delta
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let last = performance.now();
    let carry = 0;
    const speed = SPEEDS[speedIndex];
    const minutesPerSecond = 36 * speed; // 1x completes 24h in ~40s

    const step = (now: number) => {
      const dt = Math.min(0.15, (now - last) / 1000);
      last = now;
      carry += dt * minutesPerSecond;
      if (carry >= 2) {
        const deltaMin = Math.floor(carry);
        carry -= deltaMin;
        setDoc((prev) => ({
          ...prev,
          minutes: (prev.minutes + deltaMin) % 1440,
        }));
      }
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, speedIndex]);

  // Site editing actions
  const handleAddElement = useCallback(
    (kind: ElementKind) => {
      if (docRef.current.elements.length >= MAX_ELEMENTS) {
        showNotice(`Maximum of ${MAX_ELEMENTS} elements reached.`, 'error');
        return;
      }
      const spec = ELEMENT_SPECS[kind];
      const countOfKind = docRef.current.elements.filter((e) => e.kind === kind).length;
      const offset = (docRef.current.elements.length % 5) * 1.6 - 3.2;
      const next: SiteElement = {
        id: makeElementId(kind),
        kind,
        label: `${spec.defaultLabel} ${countOfKind + 1}`,
        x: clampCoord(offset),
        z: clampCoord(4 + (countOfKind % 3) * 1.5),
        width: spec.defaultWidth,
        depth: spec.defaultDepth,
        height: spec.defaultHeight,
        rotationDeg: 0,
        finish: spec.defaultFinish,
      };
      pushHistorySnapshot(docRef.current.elements);
      setDoc((prev) => ({
        ...prev,
        presetId: 'custom',
        elements: [...prev.elements, next],
      }));
      setSelectedId(next.id);
    },
    [pushHistorySnapshot, showNotice],
  );

  const handleUpdateElement = useCallback(
    (id: string, patch: Partial<SiteElement>, recordUndo = false) => {
      if (recordUndo) {
        pushHistorySnapshot(docRef.current.elements);
      }
      setDoc((prev) => ({
        ...prev,
        presetId: 'custom',
        elements: prev.elements.map((el) => {
          if (el.id !== id) return el;
          const spec = ELEMENT_SPECS[el.kind];
          const updated: SiteElement = { ...el, ...patch };
          updated.width = Math.max(spec.minWidth, Math.min(spec.maxWidth, updated.width));
          updated.depth = Math.max(spec.minDepth, Math.min(spec.maxDepth, updated.depth));
          updated.height = Math.max(spec.minHeight, Math.min(spec.maxHeight, updated.height));
          updated.rotationDeg = ((Math.round(updated.rotationDeg) % 360) + 360) % 360;
          return updated;
        }),
      }));
    },
    [pushHistorySnapshot],
  );

  const handleDuplicateSelected = useCallback(() => {
    if (!selectedId) return;
    const current = docRef.current.elements.find((e) => e.id === selectedId);
    if (!current || docRef.current.elements.length >= MAX_ELEMENTS) return;
    const copy: SiteElement = {
      ...current,
      id: makeElementId(current.kind),
      label: `${current.label.slice(0, 38)} copy`,
      x: clampCoord(current.x + 2),
      z: clampCoord(current.z + 2),
    };
    pushHistorySnapshot(docRef.current.elements);
    setDoc((prev) => ({
      ...prev,
      presetId: 'custom',
      elements: [...prev.elements, copy],
    }));
    setSelectedId(copy.id);
  }, [selectedId, pushHistorySnapshot]);

  const handleDeleteSelected = useCallback(() => {
    if (!selectedId) return;
    pushHistorySnapshot(docRef.current.elements);
    setDoc((prev) => ({
      ...prev,
      presetId: 'custom',
      elements: prev.elements.filter((el) => el.id !== selectedId),
    }));
    setSelectedId(null);
  }, [selectedId, pushHistorySnapshot]);

  const handleClearSite = useCallback(() => {
    if (docRef.current.elements.length === 0) return;
    pushHistorySnapshot(docRef.current.elements);
    setDoc((prev) => ({ ...prev, presetId: 'empty-plot', elements: [] }));
    setSelectedId(null);
    showNotice('Cleared all structures from the site.');
  }, [pushHistorySnapshot, showNotice]);

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const snapshot = prev[prev.length - 1];
      setRedoStack((r) => [...r.slice(-(MAX_HISTORY - 1)), docRef.current.elements.map((e) => ({ ...e }))]);
      setDoc((d) => ({ ...d, presetId: 'custom', elements: snapshot }));
      setSelectedId(null);
      return prev.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const snapshot = prev[prev.length - 1];
      setUndoStack((u) => [...u.slice(-(MAX_HISTORY - 1)), docRef.current.elements.map((e) => ({ ...e }))]);
      setDoc((d) => ({ ...d, presetId: 'custom', elements: snapshot }));
      setSelectedId(null);
      return prev.slice(0, -1);
    });
  }, []);

  const handleToggleHeatmap = useCallback(() => {
    if (heatmap) {
      setHeatmap(null);
      setHeatmapKey('');
      return;
    }
    const next = computeSiteHeatmap(doc.location, doc.dayOfYear, doc.elements, 32, 20.5);
    setHeatmap(next);
    setHeatmapKey(currentHeatmapKey);
  }, [heatmap, doc.location, doc.dayOfYear, doc.elements, currentHeatmapKey]);

  const handleRefreshHeatmap = useCallback(() => {
    const next = computeSiteHeatmap(doc.location, doc.dayOfYear, doc.elements, 32, 20.5);
    setHeatmap(next);
    setHeatmapKey(currentHeatmapKey);
  }, [doc.location, doc.dayOfYear, doc.elements, currentHeatmapKey]);

  const handleLoadPreset = useCallback(
    (presetId: string) => {
      const preset = SITE_PRESETS.find((p) => p.id === presetId);
      if (!preset) return;
      pushHistorySnapshot(docRef.current.elements);
      setDoc((prev) => ({
        ...prev,
        presetId: preset.id,
        probe: { ...preset.probe },
        elements: preset.elements.map((e) => ({ ...e })),
      }));
      setSelectedId(null);
      setHeatmap(null);
      showNotice(`Loaded ${preset.name}.`);
    },
    [pushHistorySnapshot, showNotice],
  );

  const handleSelectCamera = useCallback((preset: CameraPreset) => {
    engineRef.current?.setCameraPreset(preset);
  }, []);

  const handleExportPng = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    try {
      const dataUrl = engine.exportPngDataUrl();
      const dateSlug = formatDayOfYear(doc.dayOfYear).toLowerCase().replace(/\s+/g, '-');
      const timeSlug = formatClock(doc.minutes).replace(':', '');
      triggerDownload(dataUrl, `heliodon-${dateSlug}-${timeSlug}.png`);
      showNotice('Saved viewport snapshot as PNG.');
    } catch {
      showNotice('Unable to capture snapshot from this browser context.', 'error');
    }
  }, [doc.dayOfYear, doc.minutes, showNotice]);

  const handleExportJson = useCallback(() => {
    const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    triggerDownload(url, `heliodon-${doc.presetId || 'site'}.json`);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showNotice('Exported site configuration as JSON.');
  }, [doc, showNotice]);

  const handleImportJsonFile = useCallback(
    (file: File) => {
      if (file.size > 1_000_000) {
        showNotice('Site file is too large (limit 1 MB).', 'error');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed: unknown = JSON.parse(String(reader.result ?? ''));
          const validated = validateSiteDocument(parsed);
          if (!validated.ok) {
            showNotice(validated.error, 'error');
            return;
          }
          pushHistorySnapshot(docRef.current.elements);
          setDoc(validated.doc);
          setSelectedId(null);
          setHeatmap(null);
          setProbePlaceMode(false);
          showNotice(`Imported ${validated.doc.elements.length} elements.`);
        } catch {
          showNotice('Could not parse JSON file. Check file syntax.', 'error');
        }
      };
      reader.onerror = () => showNotice('Failed to read the selected file.', 'error');
      reader.readAsText(file);
    },
    [pushHistorySnapshot, showNotice],
  );

  const handleResetDefault = useCallback(() => {
    clearSavedDocument();
    const fresh = createDefaultDocument();
    setDoc(fresh);
    setSelectedId(null);
    setHeatmap(null);
    setProbePlaceMode(false);
    setIsPlaying(false);
    setUndoStack([]);
    setRedoStack([]);
    engineRef.current?.setCameraPreset('perspective');
    showNotice('Restored default Courtyard House site.');
  }, [showNotice]);

  const handleChangeLocation = useCallback((location: LocationConfig) => {
    setDoc((prev) => ({ ...prev, location }));
  }, []);

  // Global keyboard shortcuts (ignored while typing inside form controls)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if (event.code === 'Space') {
        event.preventDefault();
        setIsPlaying((p) => !p);
      } else if (event.key.toLowerCase() === 'h') {
        setCollapsed((c) => !c);
      } else if (event.key === 'Escape') {
        setProbePlaceMode(false);
        setSelectedId(null);
      } else if ((event.key === 'Delete' || event.key === 'Backspace') && selectedId) {
        event.preventDefault();
        handleDeleteSelected();
      } else if (event.key.toLowerCase() === 'r' && selectedId) {
        const el = docRef.current.elements.find((item) => item.id === selectedId);
        if (el) {
          const delta = event.shiftKey ? -15 : 15;
          handleUpdateElement(selectedId, { rotationDeg: el.rotationDeg + delta }, true);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedId, handleDeleteSelected, handleUpdateElement, handleUndo, handleRedo]);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0f141b] select-none">
      {/* Isolated WebGL canvas mount container (zero sibling DOM nodes inside) */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Polished initial loading backdrop while first 3D frame renders */}
      {webglSupported && !contextLost && !ready && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#0f141b] transition-opacity duration-300">
          <div className="text-center">
            <p className="font-display text-lg font-semibold tracking-tight text-slate-100">Heliodon</p>
            <p className="mt-1 text-xs text-slate-400">Preparing 3D solar viewport…</p>
          </div>
        </div>
      )}

      {/* Graceful fallback if WebGL is unavailable or context is lost */}
      {(!webglSupported || contextLost) && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#0f141b] p-6">
          <div className="max-w-md border border-white/12 bg-[#161c25] rounded-xl p-6 text-center">
            <h1 className="font-display text-xl font-semibold text-slate-100">
              {contextLost ? 'WebGL graphics context paused' : 'WebGL is required for Heliodon'}
            </h1>
            <p className="mt-2 text-sm text-slate-300 leading-relaxed">
              {contextLost
                ? 'Your browser temporarily suspended 3D rendering. Reload or wait a moment for the viewport to restore.'
                : 'Enable hardware acceleration or open Heliodon in a WebGL-capable browser to explore the 3D sun-path simulator.'}
            </p>
            <div className="mt-4 pt-4 border-t border-white/10 text-xs font-mono tabular-nums text-slate-300">
              {doc.location.name} · {formatDayOfYear(doc.dayOfYear)} · {formatClock(doc.minutes)} · Alt{' '}
              {sun.altitudeDeg.toFixed(1)}° · Az {sun.azimuthDeg.toFixed(1)}°
            </div>
          </div>
        </div>
      )}

      {/* Minimal top-left live solar readout */}
      <ViewportHud
        location={doc.location}
        dayOfYear={doc.dayOfYear}
        minutes={doc.minutes}
        sun={sun}
        probePlaceMode={probePlaceMode}
        onCancelProbePlace={() => setProbePlaceMode(false)}
        notice={notice}
        onDismissNotice={() => setNotice(null)}
      />

      {/* Unified collapsible bottom control dock */}
      <ControlDock
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((c) => !c)}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        dayOfYear={doc.dayOfYear}
        minutes={doc.minutes}
        onChangeDayOfYear={(dayOfYear) => setDoc((prev) => ({ ...prev, dayOfYear }))}
        onChangeMinutes={(minutes) => {
          setIsPlaying(false);
          setDoc((prev) => ({ ...prev, minutes }));
        }}
        isPlaying={isPlaying}
        onTogglePlay={() => setIsPlaying((p) => !p)}
        playSpeed={SPEEDS[speedIndex]}
        onCyclePlaySpeed={() => setSpeedIndex((i) => (i + 1) % SPEEDS.length)}
        sun={sun}
        daySummary={daySummary}
        overlays={overlays}
        onToggleOverlay={(key) => setOverlays((prev) => ({ ...prev, [key]: !prev[key] }))}
        elementsCount={doc.elements.length}
        selectedElement={selectedElement}
        onAddElement={handleAddElement}
        onBeginEdit={handleDragStartFromEngine}
        onUpdateElement={handleUpdateElement}
        onDuplicateSelected={handleDuplicateSelected}
        onDeleteSelected={handleDeleteSelected}
        onClearSite={handleClearSite}
        snapToGrid={snapToGrid}
        onToggleSnap={() => setSnapToGrid((s) => !s)}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        location={doc.location}
        onChangeLocation={handleChangeLocation}
        probe={doc.probe}
        probeAnalysis={probeAnalysis}
        probePlaceMode={probePlaceMode}
        onToggleProbePlaceMode={() => setProbePlaceMode((m) => !m)}
        heatmap={heatmap}
        heatmapStale={heatmapStale}
        onToggleHeatmap={handleToggleHeatmap}
        onRefreshHeatmap={handleRefreshHeatmap}
        activePresetId={doc.presetId}
        onLoadPreset={handleLoadPreset}
        onSelectCamera={handleSelectCamera}
        onExportPng={handleExportPng}
        onExportJson={handleExportJson}
        onImportJsonFile={handleImportJsonFile}
        onResetDefault={handleResetDefault}
      />
    </main>
  );
}
