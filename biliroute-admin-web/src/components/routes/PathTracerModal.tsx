import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Layer, Map, Marker, NavigationControl, Source } from 'react-map-gl/maplibre';
import type { MapLayerMouseEvent, MarkerDragEvent } from 'react-map-gl/maplibre';
import 'maplibre-gl/dist/maplibre-gl.css';
import { OSM_RASTER_STYLE } from '../../constants/map';

type LngLat = [number, number];

/** A fixed place the path starts or ends at (e.g. a port), shown as a labelled pin. */
export interface TracerAnchor {
  label: string;
  coordinate: LngLat;
  role: 'start' | 'end';
}

interface Props {
  /** Existing path to edit, as GeoJSON [lng, lat] pairs. Empty to start a fresh trace. */
  initial: LngLat[];
  title: string;
  /** The two places the path joins. A fresh trace begins as a straight line between them. */
  anchors?: TracerAnchor[];
  /** Offer "also save the opposite direction" (sea lanes). */
  mirrorLabel?: string;
  busy?: boolean;
  onApply: (coordinates: LngLat[], options: { mirrorReverse: boolean }) => void;
  onClose: () => void;
}

const BILIRAN_CENTER = { longitude: 124.47, latitude: 11.58, zoom: 10 };

/** A click this close (in screen pixels) to the line inserts a point there instead of appending. */
const INSERT_RADIUS_PX = 12;

const round = (n: number) => Number(n.toFixed(6));

/** Distance in pixels from point [p] to the segment a–b. */
function pixelDistanceToSegment(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/**
 * Click-to-trace path editor for a route leg. Used for sea lanes (no routing engine covers open
 * water, so boats can't be auto-routed like roads) and any road/trail auto-routing handles badly.
 *
 * Click the map to add a point at the end; click ON the line to insert a point between two others;
 * drag any point to move it; click a point to select it and delete it. When the two ports are given
 * they are shown as pins, a new trace starts as a straight line between them, and "Snap ends to
 * ports" puts the first and last points exactly on them.
 */
export const PathTracerModal: React.FC<Props> = ({ initial, title, anchors = [], mirrorLabel, busy = false, onApply, onClose }) => {
  const start = anchors.find((a) => a.role === 'start');
  const end = anchors.find((a) => a.role === 'end');

  const [points, setPoints] = useState<LngLat[]>(() =>
    initial.length === 0 && start && end ? [start.coordinate, end.coordinate] : initial,
  );
  const [selected, setSelected] = useState<number | null>(null);
  const [mirror, setMirror] = useState<boolean>(false);
  const [mapError, setMapError] = useState<string | null>(null);

  const initialView = useMemo(() => {
    const basis = points.length > 0 ? points : anchors.map((a) => a.coordinate);
    if (basis.length === 0) return BILIRAN_CENTER;
    const lng = basis.reduce((s, p) => s + p[0], 0) / basis.length;
    const lat = basis.reduce((s, p) => s + p[1], 0) / basis.length;
    return { longitude: lng, latitude: lat, zoom: 11 };
    // Only the opening view: later edits must not move the camera.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleClick = (e: MapLayerMouseEvent) => {
    const clicked: LngLat = [round(e.lngLat.lng), round(e.lngLat.lat)];
    // Near an existing segment → insert there; otherwise add to the end.
    let insertAfter = -1;
    let best = INSERT_RADIUS_PX;
    for (let i = 0; i < points.length - 1; i += 1) {
      const a = e.target.project(points[i]);
      const b = e.target.project(points[i + 1]);
      const d = pixelDistanceToSegment(e.point, a, b);
      if (d <= best) {
        best = d;
        insertAfter = i;
      }
    }
    if (insertAfter >= 0) {
      setPoints((prev) => [...prev.slice(0, insertAfter + 1), clicked, ...prev.slice(insertAfter + 1)]);
      setSelected(insertAfter + 1);
    } else {
      setPoints((prev) => [...prev, clicked]);
      setSelected(points.length);
    }
  };

  const handleDragEnd = (index: number, e: MarkerDragEvent) => {
    setPoints((prev) => prev.map((p, i) => (i === index ? [round(e.lngLat.lng), round(e.lngLat.lat)] : p)));
  };

  const deleteSelected = () => {
    if (selected === null) return;
    setPoints((prev) => prev.filter((_, i) => i !== selected));
    setSelected(null);
  };

  const snapEndsToPorts = () => {
    if (!start && !end) return;
    setPoints((prev) => {
      const next = [...prev];
      if (next.length === 0) return start && end ? [start.coordinate, end.coordinate] : next;
      if (start) next[0] = start.coordinate;
      if (end) {
        if (next.length === 1) next.push(end.coordinate);
        else next[next.length - 1] = end.coordinate;
      }
      return next;
    });
    setSelected(null);
  };

  const line = {
    type: 'Feature' as const,
    properties: {},
    geometry: { type: 'LineString' as const, coordinates: points },
  };

  const btn: React.CSSProperties = {
    padding: '0.5rem 1rem', borderRadius: 8, border: '1px solid #CBD5E1', background: '#fff',
    fontWeight: 600, fontSize: '0.8rem', cursor: 'pointer',
  };
  const pointColor = (i: number) => (i === 0 ? '#16A34A' : i === points.length - 1 ? '#DC2626' : '#0EA5E9');

  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 1200, background: 'rgba(15,23,42,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
      <div style={{ background: '#fff', borderRadius: 16, width: 'min(960px, 100%)', height: 'min(720px, 100%)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div style={{ padding: '0.9rem 1.1rem', borderBottom: '1px solid #E2E8F0' }}>
          <div style={{ fontWeight: 700 }}>Trace path — {title}</div>
          <div style={{ fontSize: '0.78rem', color: '#64748B', marginTop: 2 }}>
            Click the map to add a point at the end, click <strong>on the line</strong> to add one between two points,
            drag a point to move it, click a point to select and delete it. Follow the real lane over open water and
            keep clear of land. {points.length} point{points.length === 1 ? '' : 's'}.
          </div>
        </div>
        <div style={{ flex: 1, minHeight: 420, position: 'relative' }}>
          {mapError && (
            <div style={{ position: 'absolute', zIndex: 5, top: 8, left: 8, right: 60, background: '#FEF2F2', color: '#B91C1C', border: '1px solid #FECACA', borderRadius: 8, padding: '0.4rem 0.7rem', fontSize: '0.75rem' }}>
              Map tiles failed to load: {mapError}. Check your internet connection and reopen.
            </div>
          )}
          <Map
            initialViewState={initialView}
            mapStyle={OSM_RASTER_STYLE}
            style={{ position: 'absolute', inset: 0 }}
            cursor="crosshair"
            onClick={handleClick}
            onLoad={(e) => {
              // The modal is portalled and sized by flexbox, so the canvas can be measured before
              // layout settles — force a re-measure once the style is ready.
              e.target.resize();
              setTimeout(() => e.target.resize(), 150);
            }}
            onError={(e) => setMapError(String(e.error?.message ?? 'unknown error'))}
          >
            <NavigationControl position="top-right" />
            {points.length >= 2 && (
              <Source id="trace" type="geojson" data={line}>
                <Layer id="trace-line" type="line" paint={{ 'line-color': '#0EA5E9', 'line-width': 4, 'line-dasharray': [2, 1.5] }} />
              </Source>
            )}
            {anchors.map((a) => (
              <Marker key={`anchor-${a.role}`} longitude={a.coordinate[0]} latitude={a.coordinate[1]} anchor="bottom">
                <div title={a.label} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', pointerEvents: 'none' }}>
                  <div style={{ background: '#0F172A', color: '#fff', fontSize: '0.68rem', fontWeight: 700, padding: '2px 6px', borderRadius: 6, whiteSpace: 'nowrap' }}>
                    {a.role === 'start' ? 'Start: ' : 'End: '}{a.label}
                  </div>
                  <div style={{ width: 0, height: 0, borderLeft: '5px solid transparent', borderRight: '5px solid transparent', borderTop: '7px solid #0F172A' }} />
                </div>
              </Marker>
            ))}
            {points.map((p, i) => (
              <Marker
                key={i}
                longitude={p[0]}
                latitude={p[1]}
                anchor="center"
                draggable
                onDragEnd={(e) => handleDragEnd(i, e)}
                onClick={(e) => {
                  e.originalEvent.stopPropagation();
                  setSelected(i);
                }}
              >
                <div
                  title={`Point ${i + 1} — drag to move, click to select`}
                  style={{
                    width: selected === i ? 18 : 12, height: selected === i ? 18 : 12, borderRadius: '50%',
                    border: selected === i ? '3px solid #F59E0B' : '2px solid #fff',
                    background: pointColor(i),
                    boxShadow: '0 1px 4px rgba(0,0,0,0.4)', cursor: 'grab',
                  }}
                />
              </Marker>
            ))}
          </Map>
        </div>
        <div style={{ padding: '0.8rem 1.1rem', borderTop: '1px solid #E2E8F0', display: 'flex', gap: '0.5rem', justifyContent: 'space-between', flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button type="button" style={btn} disabled={points.length === 0} onClick={() => { setPoints((p) => p.slice(0, -1)); setSelected(null); }}>Undo last</button>
            <button type="button" style={btn} disabled={selected === null} onClick={deleteSelected}>Delete selected point</button>
            {(start || end) && (
              <button type="button" style={btn} onClick={snapEndsToPorts}>Snap ends to ports</button>
            )}
            <button type="button" style={btn} disabled={points.length === 0} onClick={() => { setPoints([]); setSelected(null); }}>Clear</button>
          </div>
          <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
            {mirrorLabel && (
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.78rem', color: '#334155', cursor: 'pointer' }}>
                <input type="checkbox" checked={mirror} onChange={(e) => setMirror(e.target.checked)} />
                {mirrorLabel}
              </label>
            )}
            <button type="button" style={btn} onClick={onClose} disabled={busy}>Cancel</button>
            <button
              type="button"
              disabled={points.length < 2 || busy}
              onClick={() => onApply(points, { mirrorReverse: mirror })}
              style={{ ...btn, background: 'var(--royal-blue)', color: '#fff', border: 'none', opacity: points.length < 2 || busy ? 0.5 : 1 }}
            >
              {busy ? 'Saving…' : 'Use this path'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};
