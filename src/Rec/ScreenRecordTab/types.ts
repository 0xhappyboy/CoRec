import { RecordSource } from "../../command/ScreenRecord";
/**
 * Props for the screen record tab.
 */
export interface ScreenRecordTabProps {
  t: (key: string, params?: any) => string;
  sessionId?: string;
  language?: string;
  togglePanel?: () => void;
}
/**
 * Metadata for a single recorded clip kept in local state.
 */
export interface RecordedClip {
  id: string;
  name: string;
  filePath: string;
  duration: number;
  fileSize: number;
  hasAudio: boolean;
  createdAt: number;
  previewUrl?: string;
}
/**
 * Backend representation of a persisted screen-record history entry.
 */
export interface ScreenRecordHistoryItem {
  task_id: string;
  task_dir: string;
  output_path: string | null;
  thumbnail_path: string | null;
  metadata_path: string | null;
  frames_dir: string | null;
  pcm_path: string | null;
  source: RecordSource | null;
  fps: number;
  format: string;
  resolution_width: number;
  resolution_height: number;
  resolution_label: string;
  record_audio: "microphone" | "system" | "both" | null;
  microphone_volume: number;
  system_volume: number;
  started_at_unix: number;
  recorded_duration_ms: number;
  status: "idle" | "recording" | "paused" | "stopping" | "draining";
  output_exists: boolean;
  output_size: number;
}
/**
 * Local view-model for a screen-record history card.
 */
export interface ScreenRecordHistoryView extends ScreenRecordHistoryItem {
  /** Base64-encoded thumbnail loaded lazily from `thumbnail_path`. */
  thumbnailUrl: string;
}
/**
 * Persisted recording state stored in `sessionStorage`.
 */
export interface PersistedRecordState {
  /** Task id of the active recording. */
  taskId: string;
  /** Whether recording is currently active. */
  isRecording: boolean;
  /** Whether the active recording is paused. */
  isPaused: boolean;
  /**
   * Wall-clock timestamp (from `Date.now()`) at which the recording
   * started.
   */
  startTimestamp: number;
  /** Accumulated paused duration, in milliseconds. */
  pausedAccumulated: number;
  /**
   * Wall-clock timestamp (`Date.now()`) at which the recording was paused, or `null` when not paused.
   */
  pausedAt: number | null;
  /** Last computed elapsed time, in milliseconds. */
  elapsedMs: number;
}
/**
 * Source selection.
 *
 *   - "screen"        -> full screen capture.
 *   - "window"        -> a specific window.
 *   - "region"        -> a user-selected rectangular region.
 *   - "mouse-follow"  -> capture a region that follows the mouse cursor.
 *   - "webcam"        -> capture from the default webcam.
 */
export type VideoResolution = "720p" | "1080p" | "1440p" | "2160p";
export type VideoFps = 24 | 30 | 60;
export type AudioMode = "microphone" | "system" | "both";
/**
 * Which capture backend the recorder should use on Windows.
 */
export type CaptureBackend = "gdi" | "wgc";
/**
 * A rectangular capture region expressed in logical monitor coordinates
 * relative to the monitor origin.
 */
export interface SelectedRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}
/**
 * Preset sizes for the mouse-follow capture region.
 */
export interface MouseFollowSize {
  /** Unique value used by the dropdown (e.g. "640x360"). */
  value: string;
  /** Human readable label shown in the dropdown. */
  label: string;
  /** Region width in pixels. */
  width: number;
  /** Region height in pixels. */
  height: number;
}
/**
 * The available mouse-follow region sizes.
 *
 * Ordered exactly as requested:
 *   320x240 (4:3)
 *   480x268 (16:9)
 *   480x360 (4:3)
 *   640x360 (16:9)
 *   640x480 (4:3)
 *   848x480 (16:9)
 *   1024x768 (4:3)
 *   1280x720 (16:9)
 *   960x960 (1:1)
 */
export const MOUSE_FOLLOW_SIZES: MouseFollowSize[] = [
  { value: "320x240", label: "320x240 (4:3)", width: 320, height: 240 },
  { value: "480x268", label: "480x268 (16:9)", width: 480, height: 268 },
  { value: "480x360", label: "480x360 (4:3)", width: 480, height: 360 },
  { value: "640x360", label: "640x360 (16:9)", width: 640, height: 360 },
  { value: "640x480", label: "640x480 (4:3)", width: 640, height: 480 },
  { value: "848x480", label: "848x480 (16:9)", width: 848, height: 480 },
  { value: "1024x768", label: "1024x768 (4:3)", width: 1024, height: 768 },
  { value: "1280x720", label: "1280x720 (16:9)", width: 1280, height: 720 },
  { value: "960x960", label: "960x960 (1:1)", width: 960, height: 960 },
];
/**
 * Default mouse-follow size key.
 */
export const MOUSE_FOLLOW_DEFAULT_SIZE = "640x360";
/**
 * Event name emitted by the backend whenever the GLOBAL cursor moves.
 */
export const MOUSE_MOVED_EVENT = "screen-record://mouse-moved";
export const HISTORY_CARD_SIZE = 158;
export const SOURCE_CARD_WIDTH = 148;
export const SOURCE_CARD_HEIGHT = 92;
/**
 * Maximum width (in pixels) at which a source-card thumbnail is decoded.
 */
export const SOURCE_CARD_DECODE_MAX_WIDTH = 320;
export const AUDIO_VOLUME_MAX = 200;
export const AUDIO_VOLUME_DEFAULT = 100;
/**
 * Target preview frame rate for the MAIN preview canvas.
 */
export const PREVIEW_TARGET_FPS = 30;
export const PREVIEW_MIN_FRAME_INTERVAL_MS = Math.floor(1000 / PREVIEW_TARGET_FPS);
/**
 * Maximum width (in pixels) at which a raw frame is drawn onto the
 * preview canvas.
 */
export const PREVIEW_DRAW_MAX_WIDTH = 960;
/**
 * Polling interval for the audio level meters, in milliseconds.
 */
export const AUDIO_LEVEL_POLL_INTERVAL_MS = 100;
/**
 * Thresholds for the 4-row level meter.
 */
export const LEVEL_METER_ROW_THRESHOLDS = [0.05, 0.3, 0.6, 0.85];
/**
 * Default rect used when neither localStorage nor the shared state holds a valid screen-record region.
 */
export const DEFAULT_REGION_FALLBACK: SelectedRegion = { x: 0, y: 0, width: 640, height: 360 };
/**
 * Set to true to enable verbose logging of the capture-preview pipeline.
 */
export const DEBUG_CAPTURE_PREVIEW = true;
/**
 * Set to true to enable verbose logging of the audio-level polling
 * pipeline.
 */
export const DEBUG_AUDIO_LEVEL = true;
/**
 * Injected stylesheet for the capture-source strip.
 */
export const SOURCE_STRIP_STYLE_ID = "screen-record-source-strip-styles";
export const SOURCE_STRIP_CSS = `
  .screen-record-source-strip {
    scrollbar-width: none !important;
    -ms-overflow-style: none !important;
  }
  .screen-record-source-strip::-webkit-scrollbar {
    display: none !important;
    width: 0 !important;
    height: 0 !important;
  }
`;
/**
 * Injected stylesheet for the screen-record history strip.
 */
export const RECORD_HISTORY_STRIP_STYLE_ID = "screen-record-history-strip-styles";
export const RECORD_HISTORY_STRIP_CSS = `
  .screen-record-history-strip {
    scrollbar-width: none !important;
    -ms-overflow-style: none !important;
  }
  .screen-record-history-strip::-webkit-scrollbar {
    display: none !important;
    width: 0 !important;
    height: 0 !important;
  }
`;
/**
 * `sessionStorage` key used to persist the active recording state across panel switches.
 */
export const RECORD_STATE_STORAGE_KEY = "screen-record-active-state";
