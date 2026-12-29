import React, { useEffect, useRef } from "react";
import { Mic, Volume2 } from "lucide-react";
interface AudioWaveformPreviewProps {
  isRecording: boolean;
  isPaused: boolean;
  isStopping: boolean;
  micLive: boolean;
  systemLive: boolean;
  micBuffer: React.MutableRefObject<Float32Array>;
  micWriteIndex: React.MutableRefObject<number>;
  micCount: React.MutableRefObject<number>;
  systemBuffer: React.MutableRefObject<Float32Array>;
  systemWriteIndex: React.MutableRefObject<number>;
  systemCount: React.MutableRefObject<number>;
  sampleRate: number;
  isZh: boolean;
}
/** Visible time window for the scrolling (recording) waveform, in ms. */
const WAVEFORM_WINDOW_MS = 2000;
/** Read a CSS custom property from `document.documentElement`. */
const readCssVar = (name: string, fallback: string): string => {
  if (typeof window === "undefined" || typeof document === "undefined") return fallback;
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  } catch {
    return fallback;
  }
};
/**
 * A single waveform lane.
 */
const WaveformLane: React.FC<{
  laneKey: "mic" | "system";
  title: string;
  icon: React.ReactNode;
  buffer: React.MutableRefObject<Float32Array>;
  writeIndex: React.MutableRefObject<number>;
  count: React.MutableRefObject<number>;
  sampleRate: number;
  live: boolean;
  active: boolean;
  mode: "flow" | "bars";
  accent: string;
  accentDim: string;
  themeKey: string;
}> = ({ laneKey, title, icon, buffer, writeIndex, count, sampleRate, live, active, mode, accent, accentDim, themeKey }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const colorsRef = useRef<{ grid: string }>({ grid: "rgba(255,255,255,0.06)" });
  const activeColorRef = useRef<string>(accentDim);
  const modeRef = useRef<"flow" | "bars">(mode);
  const smoothedRef = useRef<Float32Array>(new Float32Array(0));
  useEffect(() => {
    colorsRef.current = {
      grid: readCssVar("--border-color", "rgba(255,255,255,0.06)"),
    };
  }, [themeKey]);
  activeColorRef.current = active ? accent : accentDim;
  modeRef.current = mode;
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let disposed = false;
    let raf: number | null = null;
    // --- Flow mode state ---
    /**
     * Samples per canvas column. Recomputed on resize.
     */
    let samplesPerColumn = 1;
    /**
     * Last observed write index.
     */
    let lastWriteIndex = writeIndex.current;
    /** Whether the initial centre line has been painted. */
    let centreLinePainted = false;
    const BAR_COUNT = 64;
    const BARS_WINDOW_MS = 300;
    const ATTACK = 0.45;
    const RELEASE = 0.08;
    const IDLE_DECAY = 0.9;
    const BARS_GAIN = 1.35;
    if (smoothedRef.current.length !== BAR_COUNT) {
      smoothedRef.current = new Float32Array(BAR_COUNT);
    }
    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const cssW = canvas.clientWidth;
      const cssH = canvas.clientHeight;
      if (cssW <= 0 || cssH <= 0) return;
      const pixelW = Math.round(cssW * dpr);
      const pixelH = Math.round(cssH * dpr);
      const changed = canvas.width !== pixelW || canvas.height !== pixelH;
      if (changed) {
        canvas.width = pixelW;
        canvas.height = pixelH;
      }
      const windowSamples = Math.max(1, Math.round((sampleRate * WAVEFORM_WINDOW_MS) / 1000));
      samplesPerColumn = Math.max(1, Math.floor(windowSamples / Math.max(1, canvas.width)));
      if (changed) {
        // Reset after a resize so we never show stale pixels.
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        lastWriteIndex = writeIndex.current;
        centreLinePainted = false;
      }
    };
    /** Paint the centre grid line across the full canvas width. */
    const paintCentreLine = () => {
      if (centreLinePainted) return;
      const mid = Math.floor(canvas.height / 2);
      ctx.fillStyle = colorsRef.current.grid;
      ctx.fillRect(0, mid, canvas.width, 1);
      centreLinePainted = true;
    };
    /** Clear the canvas and redraw the centre line (used on mode entry). */
    const resetCanvas = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      centreLinePainted = false;
      paintCentreLine();
    };
    /**
     * Shift the current canvas contents `columns` pixels to the LEFT and
     * paint `columns` new waveform columns on the right edge, sourced from
     * the ring buffer ending at `writeIdx`.
     */
    const offscreenRef = { current: null as HTMLCanvasElement | null };
    const ensureOffscreen = (): HTMLCanvasElement | null => {
      if (!offscreenRef.current) {
        const c = document.createElement("canvas");
        offscreenRef.current = c;
      }
      const off = offscreenRef.current;
      if (off.width !== canvas.width || off.height !== canvas.height) {
        off.width = canvas.width;
        off.height = canvas.height;
      }
      return off;
    };
    const scrollAndAppend = (columns: number, writeIdx: number) => {
      const w = canvas.width;
      const h = canvas.height;
      if (w <= 0 || h <= 0 || columns <= 0) return;
      const buf = buffer.current;
      const bufLen = buf.length;
      if (bufLen <= 0) return;
      const off = ensureOffscreen();
      if (!off) return;
      const offCtx = off.getContext("2d");
      if (!offCtx) return;
      // Snapshot current canvas into the offscreen buffer.
      offCtx.clearRect(0, 0, w, h);
      offCtx.drawImage(canvas, 0, 0);
      // Shift the offscreen buffer onto the canvas, moving `columns` px left.
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(off, -columns, 0);
      // Clear the exposed strip on the right so no stale pixels linger.
      const stripStart = Math.max(0, w - columns);
      ctx.clearRect(stripStart, 0, columns, h);
      ctx.fillStyle = colorsRef.current.grid;
      const mid = Math.floor(h / 2);
      ctx.fillRect(stripStart, mid, columns, 1);
      // Paint the newly arrived columns.
      const color = activeColorRef.current;
      ctx.fillStyle = color;
      // The newest sample in the ring buffer is at `writeIdx - 1`. We need
      // the `columns * samplesPerColumn` samples ending at `writeIdx`.
      const neededSamples = columns * samplesPerColumn;
      for (let col = 0; col < columns; col++) {
        // The column's samples cover the range [startSample, endSample).
        // `distanceFromRight` = pixels between this column and the rightmost
        // new pixel.
        const distanceFromRight = columns - 1 - col;
        const sampleEnd = writeIdx - distanceFromRight * samplesPerColumn;
        const sampleStart = sampleEnd - samplesPerColumn;
        if (sampleEnd <= 0) continue;
        let peak = 0;
        for (let s = sampleStart; s < sampleEnd; s++) {
          const idx = ((s % bufLen) + bufLen) % bufLen;
          const v = Math.abs(buf[idx]);
          if (v > peak) peak = v;
        }
        if (peak > 0) {
          const halfH = peak * (h * 0.45);
          const top = Math.max(0, mid - halfH);
          const height = Math.max(1, halfH * 2);
          const x = stripStart + col;
          ctx.fillRect(x, top, 1, height);
        }
        // Keep the centre line continuous across the new columns.
        ctx.fillStyle = colorsRef.current.grid;
        ctx.fillRect(stripStart + col, mid, 1, 1);
        ctx.fillStyle = color;
      }
      // Silence unused variable warning for `neededSamples`.
      void neededSamples;
    };
    /** Scrolling waveform renderer (data-driven). */
    const drawFlow = () => {
      const w = canvas.width;
      const h = canvas.height;
      if (w <= 0 || h <= 0) return;
      paintCentreLine();
      const bufLen = buffer.current.length;
      if (bufLen <= 0) return;
      if (count.current <= 0) return;
      const realWrite = writeIndex.current;
      let delta = realWrite - lastWriteIndex;
      if (delta < 0) delta += bufLen;
      if (delta === 0) return;
      lastWriteIndex = realWrite;
      // Convert the sample delta to a number of columns. If the delta is
      // smaller than one column, coalesce it with the next frame.
      const columns = Math.floor(delta / samplesPerColumn);
      if (columns <= 0) return;
      // Cap the per-frame scroll to one full canvas width so a long stall
      // never overflows the offscreen buffer logic.
      const cappedColumns = Math.min(columns, w);
      scrollAndAppend(cappedColumns, realWrite);
    };
    /** Static center-axis bars renderer. */
    const drawBars = () => {
      const w = canvas.width;
      const h = canvas.height;
      const mid = h / 2;
      const grid = colorsRef.current.grid;
      const color = activeColorRef.current;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = grid;
      ctx.fillRect(0, Math.floor(mid), w, 1);
      const buf = buffer.current;
      const bufLen = buf.length;
      if (bufLen <= 0 || w <= 0) return;
      const totalBuffered = count.current;
      const writeIdx = writeIndex.current;
      const smoothed = smoothedRef.current;
      if (totalBuffered <= 0) {
        for (let i = 0; i < BAR_COUNT; i++) smoothed[i] *= IDLE_DECAY;
      } else {
        const windowSamples = Math.max(1, Math.round((sampleRate * BARS_WINDOW_MS) / 1000));
        const available = Math.min(windowSamples, totalBuffered);
        const samplesPerBar = Math.max(1, Math.floor(available / BAR_COUNT));
        const windowStart = (((writeIdx - available) % bufLen) + bufLen) % bufLen;
        let readIdx = windowStart;
        for (let bar = 0; bar < BAR_COUNT; bar++) {
          let peak = 0;
          for (let s = 0; s < samplesPerBar; s++) {
            const v = Math.abs(buf[readIdx]);
            if (v > peak) peak = v;
            readIdx = (readIdx + 1) % bufLen;
          }
          const target = Math.min(1, peak * BARS_GAIN);
          const cur = smoothed[bar];
          const coeff = target > cur ? ATTACK : RELEASE;
          smoothed[bar] = cur + (target - cur) * coeff;
        }
      }
      const barWidth = w / BAR_COUNT;
      ctx.fillStyle = color;
      for (let bar = 0; bar < BAR_COUNT; bar++) {
        const peak = smoothed[bar];
        if (peak <= 0.001) continue;
        const halfH = peak * (h * 0.48);
        const top = mid - halfH;
        const height = Math.max(1, halfH * 2);
        const x = bar * barWidth;
        const bw = Math.max(1, barWidth - 1);
        ctx.fillRect(x, top, bw, height);
      }
    };
    const drawFrame = () => {
      if (modeRef.current === "flow") {
        drawFlow();
      } else {
        resetCanvas();
        drawBars();
      }
    };
    const frame = () => {
      if (disposed) return;
      drawFrame();
      raf = requestAnimationFrame(frame);
    };
    resize();
    const ro = new ResizeObserver(() => resize());
    ro.observe(canvas);
    raf = requestAnimationFrame(frame);
    return () => {
      disposed = true;
      ro.disconnect();
      if (raf !== null) cancelAnimationFrame(raf);
    };
  }, [buffer, writeIndex, count, sampleRate, themeKey, laneKey]);
  return (
    <div style={{ display: "flex", flexDirection: "column", minHeight: 0, flex: 1 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "2px 8px", fontSize: 10, color: "var(--text-tertiary)", flexShrink: 0 }}>
        <span style={{ display: "inline-flex", alignItems: "center", color: active ? accent : accentDim }}>{icon}</span>
        <span>{title}</span>
        <span style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 4 }}>
          <span
            className={live ? "audio-record-live-dot" : undefined}
            style={{
              display: "inline-block",
              width: 6,
              height: 6,
              borderRadius: "50%",
              background: live ? "#22c55e" : "var(--text-tertiary)",
              opacity: live ? 1 : 0.4,
              boxShadow: live ? "0 0 4px #22c55e" : "none",
            }}
          />
          <span>{live ? "LIVE" : "IDLE"}</span>
        </span>
      </div>
      <div style={{ position: "relative", flex: 1, minHeight: 0, background: "var(--bg-primary)", borderRadius: 4, overflow: "hidden", margin: "0 6px 4px 6px" }}>
        <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block" }} />
      </div>
    </div>
  );
};
export const AudioWaveformPreview: React.FC<AudioWaveformPreviewProps> = ({ isRecording, isPaused, isStopping, micLive, systemLive, micBuffer, micWriteIndex, micCount, systemBuffer, systemWriteIndex, systemCount, sampleRate, isZh }) => {
  const micActive = micLive;
  const systemActive = systemLive;
  const laneMode: "flow" | "bars" = isRecording ? "flow" : "bars";
  const [themeKey, setThemeKey] = React.useState<string>("");
  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    const read = () => {
      const attr = (root.getAttribute("data-theme") || "").toLowerCase();
      const cls = root.classList.contains("light") ? "light" : root.classList.contains("dark") ? "dark" : "";
      setThemeKey(`${attr}|${cls}`);
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(root, { attributes: true, attributeFilter: ["data-theme", "class"] });
    return () => observer.disconnect();
  }, []);
  return (
    <div style={{ padding: "10px 10px 6px 10px", flexShrink: 0 }}>
      <div
        style={{
          position: "relative",
          width: "100%",
          aspectRatio: "16 / 9",
          background: "var(--bg-primary)",
          borderRadius: 8,
          border: "1px solid var(--border-color)",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <WaveformLane
          laneKey="mic"
          title={isZh ? "麦克风" : "Microphone"}
          icon={<Mic size={11} />}
          buffer={micBuffer}
          writeIndex={micWriteIndex}
          count={micCount}
          sampleRate={sampleRate}
          live={micLive}
          active={micActive}
          mode={laneMode}
          accent="#38bdf8"
          accentDim="rgba(56,189,248,0.35)"
          themeKey={themeKey}
        />
        <div style={{ height: 1, background: "var(--border-color)", margin: "0 6px", flexShrink: 0 }} />
        <WaveformLane
          laneKey="system"
          title={isZh ? "系统声音" : "System Audio"}
          icon={<Volume2 size={11} />}
          buffer={systemBuffer}
          writeIndex={systemWriteIndex}
          count={systemCount}
          sampleRate={sampleRate}
          live={systemLive}
          active={systemActive}
          mode={laneMode}
          accent="#a78bfa"
          accentDim="rgba(167,139,250,0.35)"
          themeKey={themeKey}
        />
        {isRecording && (
          <div
            style={{
              position: "absolute",
              top: 8,
              left: 8,
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "3px 8px",
              borderRadius: 4,
              background: isPaused ? "rgba(234,179,8,0.85)" : "rgba(239,68,68,0.85)",
              color: "#fff",
              fontSize: 11,
              fontWeight: 600,
              letterSpacing: "0.3px",
              pointerEvents: "none",
              zIndex: 4,
            }}
          >
            <span style={{ display: "inline-flex", width: 7, height: 7, borderRadius: "50%", background: "#fff" }} />
            <span>{isPaused ? (isZh ? "已暂停" : "PAUSED") : isZh ? "录音中" : "REC"}</span>
          </div>
        )}
        {isRecording && isPaused && <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.35)", pointerEvents: "none", zIndex: 3 }} />}
      </div>
      <style>{`
        @keyframes audio-record-live-breathe {
          0%   { opacity: 1;    box-shadow: 0 0 4px #22c55e; }
          50%  { opacity: 0.35; box-shadow: 0 0 1px #22c55e; }
          100% { opacity: 1;    box-shadow: 0 0 4px #22c55e; }
        }
        .audio-record-live-dot {
          animation: audio-record-live-breathe 1.2s ease-in-out infinite;
        }
      `}</style>
    </div>
  );
};
export default AudioWaveformPreview;
