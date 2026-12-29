import { DEBUG_AUDIO_RECORD, WAVEFORM_BAR_COUNT } from "./types";
/**
 * Debug logger for the audio-record pipeline.
 */
export const logAudioRecord = (...args: any[]) => {
  if (DEBUG_AUDIO_RECORD) {
    // console.log("[audio-record]", ...args);
  }
};
export const warnAudioRecord = (...args: any[]) => {
  if (DEBUG_AUDIO_RECORD) {
    // console.warn("[audio-record]", ...args);
  }
};
export const errorAudioRecord = (...args: any[]) => {
  if (DEBUG_AUDIO_RECORD) {
    // console.error("[audio-record]", ...args);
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
 * Generate a stable set of waveform bar heights from a string seed.
 */
export const getWaveformBars = (seed: string, count: number = WAVEFORM_BAR_COUNT): number[] => {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  const bars: number[] = [];
  let state = Math.abs(hash) || 1;
  for (let i = 0; i < count; i++) {
    // Simple LCG so the pattern looks organic but stays deterministic.
    state = (state * 1103515245 + 12345) & 0x7fffffff;
    const t = (state % 1000) / 1000;
    // Bias towards mid heights so the waveform reads like real audio.
    const shaped = 0.18 + Math.pow(t, 0.7) * 0.82;
    bars.push(shaped);
  }
  return bars;
};
