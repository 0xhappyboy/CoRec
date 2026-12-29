/**
 * Props for the audio record tab.
 */
export interface AudioRecordTabProps {
  t: (key: string, params?: any) => string;
  sessionId?: string;
  language?: string;
  togglePanel?: () => void;
}
/**
 * Metadata for a single recorded audio clip kept in local state.
 */
export interface RecordedAudioClip {
  id: string;
  name: string;
  filePath: string;
  duration: number;
  fileSize: number;
  createdAt: number;
  previewUrl?: string;
}
/**
 * Backend representation of a persisted audio-record history entry.
 */
export interface AudioRecordHistoryItem {
  /** Unique task id (the task directory name). */
  task_id: string;
  /** Absolute path of the task directory. */
  task_dir: string;
  /** Absolute path of the exported audio (`record.*`) when it exists. */
  output_path: string | null;
  /** Absolute path of the persisted `metadata.json`. */
  metadata_path: string | null;
  /** Absolute path of the raw PCM file. */
  pcm_path: string | null;
  /** Which audio sources were captured. */
  record_audio: "microphone" | "system" | "both" | null;
  /** Microphone volume at record time (percent). */
  microphone_volume: number;
  /** System audio volume at record time (percent). */
  system_volume: number;
  /** Unix timestamp (seconds) when the recording started. */
  started_at_unix: number;
  /** Wall-clock duration of the recording, in milliseconds. */
  recorded_duration_ms: number;
  /** Persisted lifecycle status. */
  status: "idle" | "recording" | "paused" | "stopping" | "draining";
  /** Whether the exported audio exists on disk. */
  output_exists: boolean;
  /** Size of the exported audio in bytes (0 when missing). */
  output_size: number;
  /** Absolute path of the cached waveform PNG when it exists. */
  waveform_path: string | null;
}
/**
 * Local view-model for an audio-record history card.
 */
export interface AudioRecordHistoryView extends AudioRecordHistoryItem {
  /** Waveform bar heights derived from the recording (placeholder for now). */
  waveformBars: number[];
}
export const AUDIO_VOLUME_MAX = 200;
export const AUDIO_VOLUME_DEFAULT = 100;
export const AUDIO_LEVEL_POLL_INTERVAL_MS = 100;
export const LEVEL_METER_ROW_THRESHOLDS = [0.05, 0.3, 0.6, 0.85];
export const WAVEFORM_BAR_COUNT = 48;
export const DEBUG_AUDIO_RECORD = true;