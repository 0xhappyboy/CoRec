import { DEBUG_CAPTURE_PREVIEW, DEBUG_AUDIO_LEVEL, RECORD_STATE_STORAGE_KEY, SOURCE_STRIP_STYLE_ID, SOURCE_STRIP_CSS, RECORD_HISTORY_STRIP_STYLE_ID, RECORD_HISTORY_STRIP_CSS, PersistedRecordState } from "./types";
/**
 * Debug logger.
 */
export const logCapture = (...args: any[]) => {
  if (DEBUG_CAPTURE_PREVIEW) {
    // console.log("[capture]", ...args);
  }
};
export const warnCapture = (...args: any[]) => {
  if (DEBUG_CAPTURE_PREVIEW) {
    // console.warn("[capture]", ...args);
  }
};
export const errorCapture = (...args: any[]) => {
  if (DEBUG_CAPTURE_PREVIEW) {
    // console.error("[capture]", ...args);
  }
};
/**
 * Dedicated logger for the audio-level pipeline.
 */
export const logAudio = (...args: any[]) => {
  if (DEBUG_AUDIO_LEVEL) {
    // console.log("[audio]", ...args);
  }
};
export const warnAudio = (...args: any[]) => {
  if (DEBUG_AUDIO_LEVEL) {
    // console.warn("[audio]", ...args);
  }
};
export const errorAudio = (...args: any[]) => {
  if (DEBUG_AUDIO_LEVEL) {
    // console.error("[audio]", ...args);
  }
};
/**
 * Convert a raw linear RMS level (0.0 ..= 1.0) into a perceptual
 * 0..1 value suitable for a level meter.
 */
export const METER_GAIN = 8;
/** Floor of the dB scale, in dBFS. */
export const METER_DB_FLOOR = -60;
export const rmsToMeterLevel = (rms: number): number => {
  if (!Number.isFinite(rms) || rms <= 0) return 0;
  const amplified = rms * METER_GAIN;
  const db = 20 * Math.log10(amplified);
  const clampedDb = Math.max(METER_DB_FLOOR, Math.min(0, db));
  return (clampedDb - METER_DB_FLOOR) / -METER_DB_FLOOR;
};
/**
 * Read the persisted recording state from `sessionStorage`.
 */
export function loadPersistedRecordState(): PersistedRecordState | null {
  if (typeof window === "undefined" || !window.sessionStorage) return null;
  try {
    const raw = window.sessionStorage.getItem(RECORD_STATE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedRecordState;
    if (!parsed || typeof parsed.taskId !== "string" || !parsed.taskId) return null;
    if (typeof parsed.startTimestamp !== "number" || parsed.startTimestamp <= 0) return null;
    return {
      taskId: parsed.taskId,
      isRecording: !!parsed.isRecording,
      isPaused: !!parsed.isPaused,
      startTimestamp: parsed.startTimestamp,
      pausedAccumulated: typeof parsed.pausedAccumulated === "number" ? parsed.pausedAccumulated : 0,
      pausedAt: typeof parsed.pausedAt === "number" ? parsed.pausedAt : null,
      elapsedMs: typeof parsed.elapsedMs === "number" ? parsed.elapsedMs : 0,
    };
  } catch (err) {
    return null;
  }
}
/**
 * Write the given recording state to `sessionStorage`.
 */
export function savePersistedRecordState(state: PersistedRecordState | null) {
  if (typeof window === "undefined" || !window.sessionStorage) return;
  try {
    if (!state) {
      window.sessionStorage.removeItem(RECORD_STATE_STORAGE_KEY);
      return;
    }
    window.sessionStorage.setItem(RECORD_STATE_STORAGE_KEY, JSON.stringify(state));
  } catch (err) {}
}
export const formatElapsed = (ms: number): string => {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
};
export const formatDuration = (seconds: number): string => {
  if (!seconds || seconds <= 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, "0")}`;
};
/**
 * Format a millisecond duration into "m:ss".
 */
export const formatDurationMs = (ms: number): string => {
  if (!ms || ms <= 0) return "0:00";
  return formatDuration(Math.floor(ms / 1000));
};
/**
 * Format a byte count into a human-readable string.
 */
export const formatFileSize = (bytes: number): string => {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  const precision = value >= 100 || unitIndex === 0 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(precision)} ${units[unitIndex]}`;
};
/**
 * Inject the capture-source and history strip stylesheets once per mount.
 */
export function injectStripsStyles() {
  if (typeof document === "undefined") return;
  if (!document.getElementById(SOURCE_STRIP_STYLE_ID)) {
    const el = document.createElement("style");
    el.id = SOURCE_STRIP_STYLE_ID;
    el.textContent = SOURCE_STRIP_CSS;
    document.head.appendChild(el);
  }
  if (!document.getElementById(RECORD_HISTORY_STRIP_STYLE_ID)) {
    const el = document.createElement("style");
    el.id = RECORD_HISTORY_STRIP_STYLE_ID;
    el.textContent = RECORD_HISTORY_STRIP_CSS;
    document.head.appendChild(el);
  }
}
