# Heliodon

An interactive 3D architectural sun-path, cast-shadow, and daylight exposure simulator built with React, TypeScript, Tailwind CSS, and Three.js (WebGL).

## Features

- **Astronomical Solar Engine**: Computes solar altitude, singularity-free azimuth (clockwise from True North), atmospheric refraction, equation of time, declination, sunrise/solar noon/sunset, daylight duration (including polar day and polar night), 3D seasonal arcs, and the 365-day analemma using NOAA/Spencer equations.
- **Interactive 3D Site Builder**: Place, select, drag (with optional 1 m grid snapping), resize, rotate, duplicate, re-finish, and remove multi-part procedural structures (`Flat pavilion`, `Gable house`, `Timber pergola`, `Screen wall`, `Broadleaf tree`, `Cypress tree`) on a 44 × 44 m engraved drafting plot, backed by undo/redo history.
- **Daylight Exposure Probe & Ground Sun Map**: Drop or drag the 3D survey probe to calculate real-time direct sunlight hours, a clickable 24-hour sun/shade/night timeline, solstice/equinox comparisons, and an on-demand 32 × 32 ground daylight-hours heatmap using analytical ray-vs-structure occlusion.
- **Global Locations & Presets**: Includes 9 city presets across Northern, Equatorial, and Southern latitudes, validated custom latitude/longitude/UTC inputs, and 4 starter site presets (`Courtyard House`, `Urban Rowhouses`, `Backyard Garden`, `Empty Plot`).
- **Save & Export**: Auto-saves the active site to `localStorage`, exports PNG viewport snapshots, and exports/imports schema-validated JSON site files.

## Architecture

- `src/engine/solar.ts` — Pure TypeScript NOAA solar-position math and formatting utilities (`+X = East`, `+Y = Up`, `-Z = North`).
- `src/engine/shapes.ts` — Shared parametric layout definitions (pergola slats, gable pitch, tree canopy lobes) so rendered 3D shadows and analytical raycast exposure match.
- `src/engine/exposure.ts` — Fast analytical ray-vs-OBB, gable-prism, and ellipsoid occlusion for the exposure probe and ground heatmap.
- `src/engine/textures.ts` — Zero-dependency procedural HTML5 Canvas textures (plaster, board-formed concrete, limestone, slate, cedar, drafting grid, calibrated compass dial, terrain, heatmap ramp).
- `src/engine/models.ts` — Composite multi-part PBR `THREE.Group` builders, contact shadows, hit proxies, probe pin, and selection bracket.
- `src/engine/sky.ts` — Atmospheric gradient sky-dome shader and altitude-driven daylight/twilight/night lighting interpolation.
- `src/engine/HeliodonEngine.ts` — React-free Three.js controller with `RoomEnvironment` IBL, on-demand coalesced rendering, software-WebGL pacing, raycast dragging, and smoothly damped camera presets.
- `src/utils/storage.ts` — Strict runtime validation for JSON imports and `localStorage`.
- `src/components/` — `ViewportHud`, `ControlDock`, and `ExposureStrip`.

## Running Locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.

### Scripts

- `npm run dev` — Start the Vite development server on port 3000.
- `npm run build` — Build the production bundle into `dist/`.
- `npm run lint` — Run TypeScript type checking (`tsc --noEmit`).
- `npm run preview` — Preview the production build locally.

## Keyboard Shortcuts

- `Space` — Play / pause day cycle
- `H` — Hide / show bottom controls
- `R` / `Shift + R` — Rotate selected structure ±15°
- `Delete` / `Backspace` — Remove selected structure
- `Escape` — Deselect structure or cancel probe placement
- `Ctrl/Cmd + Z` / `Ctrl/Cmd + Shift + Z` — Undo / redo
