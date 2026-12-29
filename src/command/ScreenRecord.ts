import { invoke } from "@tauri-apps/api/core";
import { decode as msgpackDecode } from "@msgpack/msgpack";
/**
 * A single capturable screen / monitor.
 */
export interface ScreenInfo {
  /** Stable identifier used by `captureScreenFrame` to target this screen. */
  id: string;
  /** Human-readable name (e.g. "Display 1"). */
  name: string;
  /** Screen width in physical pixels. */
  width: number;
  /** Screen height in physical pixels. */
  height: number;
  /** X position of the screen in the virtual desktop coordinate space. */
  x: number;
  /** Y position of the screen in the virtual desktop coordinate space. */
  y: number;
  /** Whether this is the primary / main screen. */
  is_primary: boolean;
  /** Device pixel ratio of the screen (1.0 for non-HiDPI). */
  scale_factor: number;
}
/**
 * A single capturable window.
 */
export interface WindowInfo {
  /** Stable identifier used by `captureWindowFrame` to target this window. */
  id: string;
  /** Window title as reported by the OS. */
  title: string;
  /** Owning process / application name, when available. */
  app_name: string | null;
  /** Window width in physical pixels. */
  width: number;
  /** Window height in physical pixels. */
  height: number;
  /** X position of the window on screen. */
  x: number;
  /** Y position of the window on screen. */
  y: number;
  /** Whether the window is currently minimized. */
  is_minimized: boolean;
}
/**
 * A single capturable webcam.
 */
export interface CameraInfo {
  /** Stable identifier used by `captureWebcamFrameRaw` to target this camera. */
  id: string;
  /** Human-readable camera name (e.g. "Integrated Camera"). */
  name: string;
  /** Camera width in pixels (as negotiated with the device, 0 when unknown). */
  width: number;
  /** Camera height in pixels (as negotiated with the device, 0 when unknown). */
  height: number;
}
/**
 * Frame header returned by the frame-capture commands.
 */
export interface CapturedFrameMeta {
  /** Width of the captured frame in pixels. */
  width: number;
  /** Height of the captured frame in pixels. */
  height: number;
  /** Image format of the payload ("jpeg" or "png"). */
  format: string;
  /** Length of the msgpack header prefix, in bytes. */
  header_len: number;
  /** Length of the raw image bytes that follow the header, in bytes. */
  data_len: number;
}
/**
 * Raw frame payload returned by the frame-capture commands.
 */
export interface CapturedFrame {
  /** Width of the captured frame in pixels. */
  width: number;
  /** Height of the captured frame in pixels. */
  height: number;
  /** Image format of the payload ("jpeg" or "png"). */
  format: string;
  /** Decoded image bytes as a Blob. */
  data: Blob;
}
/**
 * Raw RGBA frame header returned by the raw capture commands.
 */
export interface RawFrameMeta {
  /** Width of the captured frame in pixels. */
  width: number;
  /** Height of the captured frame in pixels. */
  height: number;
  /** Pixel format tag. Currently always "rgba8". */
  pixel_format: string;
  /** Length of the msgpack header prefix, in bytes. */
  header_len: number;
  /** Length of the raw pixel bytes that follow the header, in bytes. */
  data_len: number;
}
/**
 * Raw RGBA frame payload returned by the raw capture commands.
 */
export interface RawFrame {
  /** Width of the captured frame in pixels. */
  width: number;
  /** Height of the captured frame in pixels. */
  height: number;
  /** Raw RGBA8 pixel bytes. */
  data: Uint8ClampedArray;
}
/**
 * Smoothed audio level snapshot returned by the level-meter commands.
 */
export interface AudioLevelResponse {
  /** Smoothed level, 0.0 (silent) ..= 1.0 (clipping). */
  level: number;
  /** Whether the underlying audio source is currently active. */
  active: boolean;
}
/**
 * Lifecycle state of the current recording task.
 */
export type RecordStatus = "idle" | "recording" | "paused" | "stopping" | "draining";
/**
 * Recording source selector.
 */
export type RecordSource = "screen" | "window" | "region" | "follow-mouse" | "mouse-follow" | "webcam";
/**
 * Frontend-only source selector. Extends `RecordSource` with two UI
 * conveniences that the backend does not know about.
 */
export type UiRecordSource = RecordSource | "mouse-follow" | "webcam";
/**
 * Recording audio selector.
 */
export type RecordAudio = "microphone" | "system" | "both";
/**
 * Metadata describing a single screen-recording task.
 */
export interface ScreenRecordTaskMetadata {
  /** Target frame rate (frames per second). */
  fps: number;
  /** Target capture resolution label (e.g. "1080p"). */
  resolution: string;
  /** Microphone volume percentage (0..=200). */
  microphone_volume: number;
  /** System audio volume percentage (0..=200). */
  system_volume: number;
  /** Which area / source is being captured. */
  record_source: RecordSource;
  /** Which audio sources are being captured. */
  record_audio: RecordAudio;
}
/**
 * Snapshot of the current recording task's status.
 */
export interface RecordStatusResponse {
  /** Current lifecycle status. */
  status: RecordStatus;
  /** Task identifier, when a task exists. */
  task_id: string | null;
  /** Number of frames currently buffered in memory. */
  buffered_frames: number;
  /** Number of frames written to disk so far. */
  written_frames: number;
  /** Number of frames dropped because the queue was full. */
  dropped_frames: number;
  /** Directory where frames are being written. */
  frames_dir: string | null;
  /** Frames per second requested for this task. */
  fps: number;
}
/**
 * Request payload accepted by `startScreenRecord`.
 */
export interface StartRecordRequest {
  /** Caller-supplied task identifier. */
  task_id: string;
  /** Which source to record. */
  source: RecordSource;
  /** Screen id when `source === "screen"`. */
  screen_id?: string | null;
  /** Window id when `source === "window"`. */
  window_id?: string | null;
  /** Region rectangle when `source === "region"` (x, y, width, height). */
  region?: [number, number, number, number] | null;
  /** Requested frames per second. */
  fps?: number | null;
  /** Output image format ("jpeg" or "png"). */
  format?: string | null;
  /** Concrete output width in pixels. */
  resolution_width?: number | null;
  /** Concrete output height in pixels. */
  resolution_height?: number | null;
  /** Optional recording metadata. */
  metadata?: ScreenRecordTaskMetadata | null;
  /** Optional capture backend selector. */
  backend?: "gdi" | "wgc" | null;
}
/**
 * Optional payload accepted by `resumeScreenRecord`.
 */
export interface ResumeRecordRequest {
  /** New microphone volume percentage, if the caller wants to update it. */
  microphone_volume?: number;
  /** New system-audio volume percentage, if the caller wants to update it. */
  system_volume?: number;
}
/**
 * Legacy frame payload kept for backwards compatibility.
 */
export interface LegacyCapturedFrame {
  /** Width of the captured frame in pixels. */
  width: number;
  /** Height of the captured frame in pixels. */
  height: number;
  /** Image format of the payload ("png"). */
  format: string;
  /** Base64-encoded image bytes. */
  data: string;
}
export interface ScreenRecordHistoryItem {
  /** Unique task id (the task directory name). */
  task_id: string;
  /** Absolute path of the task directory (the recording artifact directory). */
  task_dir: string;
  /** Absolute path of the exported video (`record.*`) when it exists. */
  output_path: string | null;
  /** Absolute path of the first captured frame, used as a thumbnail. */
  thumbnail_path: string | null;
  /** Absolute path of the persisted `metadata.json`. */
  metadata_path: string | null;
  /** Absolute path of the raw frame directory. */
  frames_dir: string | null;
  /** Absolute path of the raw PCM file. */
  pcm_path: string | null;
  /** Capture source (`screen` / `window` / `region` / `follow-mouse` / `webcam`). */
  source: RecordSource | null;
  /** Frames per second requested at record time. */
  fps: number;
  /** Frame image format ("jpeg" / "png"). */
  format: string;
  /** Output width in pixels. */
  resolution_width: number;
  /** Output height in pixels. */
  resolution_height: number;
  /** Canonical resolution label ("720p", "1080p", ...). */
  resolution_label: string;
  /** Which audio sources were captured. */
  record_audio: RecordAudio | null;
  /** Microphone volume at record time (percent). */
  microphone_volume: number;
  /** System audio volume at record time (percent). */
  system_volume: number;
  /** Unix timestamp (seconds) when the recording started. */
  started_at_unix: number;
  /** Wall-clock duration of the recording, in milliseconds. */
  recorded_duration_ms: number;
  /** Persisted lifecycle status. */
  status: RecordStatus;
  /** Whether the exported video exists on disk. */
  output_exists: boolean;
  /** Size of the exported video in bytes (0 when missing). */
  output_size: number;
}
/**
 * Request payload accepted by `startAudioRecord`.
 */
export interface StartAudioRecordRequest {
  /** Caller-supplied task identifier. */
  task_id: string;
  /** Which audio sources to record. */
  record_audio?: RecordAudio | null;
  /** Microphone volume percentage (0..=200). */
  microphone_volume?: number | null;
  /** System audio volume percentage (0..=200). */
  system_volume?: number | null;
  /** Optional full metadata for the audio task. */
  metadata?: ScreenRecordTaskMetadata | null;
}
/**
 * Optional payload accepted by `resumeAudioRecord`.
 */
export interface ResumeAudioRecordRequest {
  /** New microphone volume percentage, if the caller wants to update it. */
  microphone_volume?: number;
  /** New system-audio volume percentage, if the caller wants to update it. */
  system_volume?: number;
}
/**
 * Snapshot of the current audio-recording task's status.
 */
export interface AudioRecordStatusResponse {
  /** Current lifecycle status. */
  status: RecordStatus;
  /** Task identifier, when a task exists. */
  task_id: string | null;
  /** Number of audio packets currently buffered in memory. */
  buffered_audio_packets: number;
  /** Number of audio packets written to disk so far. */
  written_audio_packets: number;
  /** Number of audio bytes written to disk so far. */
  written_audio_bytes: number;
  /** Absolute path of the raw PCM file. */
  pcm_path: string | null;
}
/**
 * Persisted audio-record task, returned by `listAudioRecords`.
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
  record_audio: RecordAudio | null;
  /** Microphone volume at record time (percent). */
  microphone_volume: number;
  /** System audio volume at record time (percent). */
  system_volume: number;
  /** Unix timestamp (seconds) when the recording started. */
  started_at_unix: number;
  /** Wall-clock duration of the recording, in milliseconds. */
  recorded_duration_ms: number;
  /** Persisted lifecycle status. */
  status: RecordStatus;
  /** Whether the exported audio exists on disk. */
  output_exists: boolean;
  /** Size of the exported audio in bytes (0 when missing). */
  output_size: number;
}
/**
 * Sample rate used by the screen-record preview PCM read commands (16 kHz).
 */
export const SCREEN_RECORD_PREVIEW_PCM_SAMPLE_RATE = 16_000;
/**
 * Maximum number of 16 kHz samples a single preview read returns.
 */
export const SCREEN_RECORD_PREVIEW_MAX_SAMPLES = 1_024;
/**
 * Decode a binary `tauri::ipc::Response` produced by the frame-capture
 * commands into a `CapturedFrame`.
 */
function decodeCapturedFrame(raw: ArrayBuffer | Uint8Array): CapturedFrame {
  let bytes: Uint8Array;
  if (raw instanceof Uint8Array) {
    bytes = raw;
  } else if (raw instanceof ArrayBuffer) {
    bytes = new Uint8Array(raw);
  } else {
    bytes = new Uint8Array(raw as unknown as ArrayLike<number>);
  }
  if (bytes.length < 4) {
    throw new Error(`capture: buffer too small (${bytes.length} bytes) to contain a header length prefix`);
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerLen = view.getUint32(0, true);
  if (headerLen === 0 || 4 + headerLen > bytes.length) {
    throw new Error(`capture: invalid header_len (${headerLen}) for buffer of ${bytes.length} bytes`);
  }
  const headerBytes = bytes.slice(4, 4 + headerLen);
  const decoded = msgpackDecode(headerBytes) as CapturedFrameMeta;
  const dataLen = decoded.data_len;
  if (typeof dataLen !== "number" || dataLen < 0 || 4 + headerLen + dataLen > bytes.length) {
    throw new Error(`capture: invalid data_len (${dataLen}) for buffer of ${bytes.length} bytes ` + `with header_len=${headerLen}`);
  }
  const imageBytes = bytes.subarray(4 + headerLen, 4 + headerLen + dataLen);
  const imageCopy = new Uint8Array(imageBytes.length);
  imageCopy.set(imageBytes);
  const mime = decoded.format === "png" ? "image/png" : "image/jpeg";
  const data = new Blob([imageCopy], { type: mime });
  return {
    width: decoded.width,
    height: decoded.height,
    format: decoded.format,
    data,
  };
}
/**
 * Decode a binary `tauri::ipc::Response` produced by the raw capture commands into a `RawFrame`.
 */
function decodeRawFrame(raw: ArrayBuffer | Uint8Array): RawFrame {
  let bytes: Uint8Array;
  if (raw instanceof Uint8Array) {
    bytes = raw;
  } else if (raw instanceof ArrayBuffer) {
    bytes = new Uint8Array(raw);
  } else {
    bytes = new Uint8Array(raw as unknown as ArrayLike<number>);
  }
  if (bytes.length < 4) {
    throw new Error(`raw capture: buffer too small (${bytes.length} bytes) to contain a header length prefix`);
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerLen = view.getUint32(0, true);
  if (headerLen === 0 || 4 + headerLen > bytes.length) {
    throw new Error(`raw capture: invalid header_len (${headerLen}) for buffer of ${bytes.length} bytes`);
  }
  const headerBytes = bytes.slice(4, 4 + headerLen);
  const decoded = msgpackDecode(headerBytes) as RawFrameMeta;
  const dataLen = decoded.data_len;
  if (typeof dataLen !== "number" || dataLen < 0 || 4 + headerLen + dataLen > bytes.length) {
    throw new Error(`raw capture: invalid data_len (${dataLen}) for buffer of ${bytes.length} bytes ` + `with header_len=${headerLen}`);
  }
  const pixelBytes = bytes.subarray(4 + headerLen, 4 + headerLen + dataLen);
  const data = new Uint8ClampedArray(pixelBytes.length);
  data.set(pixelBytes);
  return {
    width: decoded.width,
    height: decoded.height,
    data,
  };
}
/**
 * Normalize the raw result of a Tauri binary command into an `ArrayBuffer`.
 */
function toArrayBuffer(raw: unknown): ArrayBuffer {
  if (raw == null) return new ArrayBuffer(0);
  const maybeBuf = raw as ArrayBuffer;
  if (typeof maybeBuf.byteLength === "number" && typeof maybeBuf.slice === "function") {
    return maybeBuf as ArrayBuffer;
  }
  const maybeView = raw as Uint8Array;
  if (ArrayBuffer.isView(maybeView)) {
    return maybeView.buffer.slice(maybeView.byteOffset, maybeView.byteOffset + maybeView.byteLength) as ArrayBuffer;
  }
  if (Array.isArray(raw)) {
    const u8 = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) u8[i] = (raw[i] as number) & 0xff;
    return u8.buffer;
  }
  const arr = raw as ArrayLike<number>;
  const len = typeof arr.length === "number" ? arr.length : 0;
  const u8 = new Uint8Array(len);
  for (let i = 0; i < len; i++) u8[i] = arr[i] & 0xff;
  return u8.buffer;
}
/**
 * Decode raw little-endian i16 PCM bytes into an `Int16Array`.
 */
function decodePcmBytes(buffer: ArrayBuffer): Int16Array {
  const sampleCount = Math.floor(buffer.byteLength / 2);
  return new Int16Array(buffer, 0, sampleCount);
}
/**
 * Convert a Blob into a data URL.
 */
function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("blobToDataUrl: FileReader did not return a string"));
      }
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error("blobToDataUrl: FileReader failed"));
    };
    reader.readAsDataURL(blob);
  });
}
/**
 * Screen, window, and webcam capture commands.
 */
export const screenRecordCommands = {
  async getScreens(): Promise<ScreenInfo[]> {
    return await invoke<ScreenInfo[]>("cmd_get_screens");
  },
  async captureScreenFrame(screenId: string, format?: string): Promise<CapturedFrame> {
    const raw = await invoke<ArrayBuffer | Uint8Array>("cmd_capture_screen_frame", { screenId, format });
    return decodeCapturedFrame(raw);
  },
  async getWindows(): Promise<WindowInfo[]> {
    return await invoke<WindowInfo[]>("cmd_get_windows");
  },
  async captureWindowFrame(windowId: string, format?: string): Promise<CapturedFrame> {
    const raw = await invoke<ArrayBuffer | Uint8Array>("cmd_capture_window_frame", { windowId, format });
    return decodeCapturedFrame(raw);
  },
  async getCameras(): Promise<CameraInfo[]> {
    return await invoke<CameraInfo[]>("cmd_enumerate_cameras");
  },
  async captureWebcamFrameRaw(cameraId: string): Promise<RawFrame> {
    const raw = await invoke<ArrayBuffer | Uint8Array>("cmd_capture_webcam_frame_raw", { cameraId });
    return decodeRawFrame(raw);
  },
  async releaseWebcamPreview(cameraId: string): Promise<void> {
    return await invoke<void>("cmd_release_webcam_preview", { cameraId });
  },
  async captureScreenFrameRaw(screenId: string): Promise<RawFrame> {
    const raw = await invoke<ArrayBuffer | Uint8Array>("cmd_capture_screen_frame_raw", { screenId });
    return decodeRawFrame(raw);
  },
  async captureWindowFrameRaw(windowId: string): Promise<RawFrame> {
    const raw = await invoke<ArrayBuffer | Uint8Array>("cmd_capture_window_frame_raw", { windowId });
    return decodeRawFrame(raw);
  },
  async captureScreenRectRaw(x: number, y: number, width: number, height: number): Promise<RawFrame> {
    const raw = await invoke<ArrayBuffer | Uint8Array>("cmd_capture_screen_rect_raw", { x, y, width, height });
    return decodeRawFrame(raw);
  },
  async captureScreenFrameDataUrl(screenId: string, format?: string): Promise<string> {
    const frame = await this.captureScreenFrame(screenId, format);
    return await blobToDataUrl(frame.data);
  },
  async captureWindowFrameDataUrl(windowId: string, format?: string): Promise<string> {
    const frame = await this.captureWindowFrame(windowId, format);
    return await blobToDataUrl(frame.data);
  },
  async getMicrophoneAudioLevel(): Promise<AudioLevelResponse> {
    return await invoke<AudioLevelResponse>("cmd_get_microphone_audio_level");
  },
  async getSystemAudioLevel(): Promise<AudioLevelResponse> {
    return await invoke<AudioLevelResponse>("cmd_get_system_audio_level");
  },
  async startScreenRecord(request: StartRecordRequest): Promise<RecordStatusResponse> {
    return await invoke<RecordStatusResponse>("cmd_start_screen_record", { request });
  },
  async pauseScreenRecord(): Promise<RecordStatusResponse> {
    return await invoke<RecordStatusResponse>("cmd_pause_screen_record");
  },
  async stopScreenRecord(): Promise<RecordStatusResponse> {
    return await invoke<RecordStatusResponse>("cmd_stop_screen_record");
  },
  async getScreenRecordStatus(): Promise<RecordStatusResponse> {
    return await invoke<RecordStatusResponse>("cmd_get_screen_record_status");
  },
  async resumeScreenRecord(request?: ResumeRecordRequest): Promise<RecordStatusResponse> {
    return await invoke<RecordStatusResponse>("cmd_resume_screen_record", { request: request ?? null });
  },
  async wgcIsAvailable(): Promise<boolean> {
    return await invoke<boolean>("cmd_wgc_is_available");
  },
  async wgcGetWindows(): Promise<WindowInfo[]> {
    return await invoke<WindowInfo[]>("cmd_wgc_get_windows");
  },
  async wgcCaptureWindowFrameRaw(windowId: string): Promise<RawFrame> {
    const raw = await invoke<ArrayBuffer | Uint8Array>("cmd_wgc_capture_window_frame_raw", { windowId });
    return decodeRawFrame(raw);
  },
  async listScreenRecords(): Promise<ScreenRecordHistoryItem[]> {
    return await invoke<ScreenRecordHistoryItem[]>("cmd_list_screen_records");
  },
  async deleteScreenRecord(taskId: string): Promise<void> {
    return await invoke<void>("cmd_delete_screen_record", { taskId });
  },
  async getScreenRecordPreviewFrame(taskId: string): Promise<string> {
    return await invoke<string>("cmd_get_screen_record_preview_frame", { taskId });
  },
  async getScreenRecordMaterialForSession(taskId: string, sessionId: string): Promise<string | null> {
    if (!taskId || taskId.trim() === "") {
      throw new Error("taskId is required for getScreenRecordMaterialForSession");
    }
    if (!sessionId || sessionId.trim() === "") {
      throw new Error("sessionId is required for getScreenRecordMaterialForSession");
    }
    return await invoke<string | null>("cmd_get_screen_record_material_for_session", {
      taskId,
      sessionId,
    });
  },
  async recordScreenRecordMaterialForSession(taskId: string, sessionId: string, materialId: string): Promise<void> {
    if (!taskId || taskId.trim() === "") {
      throw new Error("taskId is required for recordScreenRecordMaterialForSession");
    }
    if (!sessionId || sessionId.trim() === "") {
      throw new Error("sessionId is required for recordScreenRecordMaterialForSession");
    }
    if (!materialId || materialId.trim() === "") {
      throw new Error("materialId is required for recordScreenRecordMaterialForSession");
    }
    return await invoke("cmd_record_screen_record_material_for_session", {
      taskId,
      sessionId,
      materialId,
    });
  },
  async clearScreenRecordMaterialForSession(taskId: string, sessionId: string): Promise<void> {
    if (!taskId || taskId.trim() === "") {
      throw new Error("taskId is required for clearScreenRecordMaterialForSession");
    }
    if (!sessionId || sessionId.trim() === "") {
      throw new Error("sessionId is required for clearScreenRecordMaterialForSession");
    }
    return await invoke("cmd_clear_screen_record_material_for_session", {
      taskId,
      sessionId,
    });
  },
  /**
   * Returns the material id registered for the given audio-record task in the given session.
   */
  async getAudioRecordMaterialForSession(taskId: string, sessionId: string): Promise<string | null> {
    if (!taskId || taskId.trim() === "") {
      throw new Error("taskId is required for getAudioRecordMaterialForSession");
    }
    if (!sessionId || sessionId.trim() === "") {
      throw new Error("sessionId is required for getAudioRecordMaterialForSession");
    }
    return await invoke<string | null>("cmd_get_audio_record_material_for_session", {
      taskId,
      sessionId,
    });
  },
  /**
   * Records the material id bound to `sessionId` for the given audio-record task.
   */
  async recordAudioRecordMaterialForSession(taskId: string, sessionId: string, materialId: string): Promise<void> {
    if (!taskId || taskId.trim() === "") {
      throw new Error("taskId is required for recordAudioRecordMaterialForSession");
    }
    if (!sessionId || sessionId.trim() === "") {
      throw new Error("sessionId is required for recordAudioRecordMaterialForSession");
    }
    if (!materialId || materialId.trim() === "") {
      throw new Error("materialId is required for recordAudioRecordMaterialForSession");
    }
    return await invoke("cmd_record_audio_record_material_for_session", {
      taskId,
      sessionId,
      materialId,
    });
  },
  /**
   * Clears the material id bound to `sessionId` for the given audio-record task.
   */
  async clearAudioRecordMaterialForSession(taskId: string, sessionId: string): Promise<void> {
    if (!taskId || taskId.trim() === "") {
      throw new Error("taskId is required for clearAudioRecordMaterialForSession");
    }
    if (!sessionId || sessionId.trim() === "") {
      throw new Error("sessionId is required for clearAudioRecordMaterialForSession");
    }
    return await invoke("cmd_clear_audio_record_material_for_session", {
      taskId,
      sessionId,
    });
  },
  /**
   * Read up to `maxSamples` mono i16 microphone samples (16 kHz).
   */
  async readMicPcm(maxSamples: number = SCREEN_RECORD_PREVIEW_MAX_SAMPLES): Promise<Int16Array> {
    const raw = await invoke<unknown>("cmd_screen_record_read_mic_pcm", { maxSamples });
    return decodePcmBytes(toArrayBuffer(raw));
  },
  /**
   * Read up to `maxSamples` mono i16 system-audio samples (16 kHz).
   */
  async readSystemPcm(maxSamples: number = SCREEN_RECORD_PREVIEW_MAX_SAMPLES): Promise<Int16Array> {
    const raw = await invoke<unknown>("cmd_screen_record_read_system_pcm", { maxSamples });
    return decodePcmBytes(toArrayBuffer(raw));
  },
  /**
   * Return the PCM sample rate used by the preview read commands.
   */
  async getPcmSampleRate(): Promise<number> {
    return await invoke<number>("cmd_screen_record_get_pcm_sample_rate");
  },
  /**
   * Start a standalone audio-only capture session that feeds the recorder's PCM ring buffers.
   */
  async startAudioCapture(): Promise<void> {
    return await invoke<void>("cmd_screen_record_start_audio_capture");
  },
  /**
   * Stop the standalone audio-only capture session (if running).
   */
  async stopAudioCapture(): Promise<void> {
    return await invoke<void>("cmd_screen_record_stop_audio_capture");
  },
  /**
   * Start a new audio-only recording task.
   */
  async startAudioRecord(request: StartAudioRecordRequest): Promise<AudioRecordStatusResponse> {
    return await invoke<AudioRecordStatusResponse>("cmd_start_audio_record", { request });
  },
  /**
   * Pause the current audio recording task.
   */
  async pauseAudioRecord(): Promise<AudioRecordStatusResponse> {
    return await invoke<AudioRecordStatusResponse>("cmd_pause_audio_record");
  },
  /**
   * Resume the current audio recording task, optionally updating volumes.
   */
  async resumeAudioRecord(request?: ResumeAudioRecordRequest): Promise<AudioRecordStatusResponse> {
    return await invoke<AudioRecordStatusResponse>("cmd_resume_audio_record", { request: request ?? null });
  },
  /**
   * Stop and tear down the current audio recording task.
   */
  async stopAudioRecord(): Promise<AudioRecordStatusResponse> {
    return await invoke<AudioRecordStatusResponse>("cmd_stop_audio_record");
  },
  /**
   * Query the current audio recording task's status.
   */
  async getAudioRecordStatus(): Promise<AudioRecordStatusResponse> {
    return await invoke<AudioRecordStatusResponse>("cmd_get_audio_record_status");
  },
  /**
   * List every persisted audio-record task, newest-first. Used by the
   * list-refresh button.
   */
  async listAudioRecords(): Promise<AudioRecordHistoryItem[]> {
    return await invoke<AudioRecordHistoryItem[]>("cmd_list_audio_records");
  },
  /**
   * Delete a persisted audio-record task directory.
   */
  async deleteAudioRecord(taskId: string): Promise<void> {
    return await invoke<void>("cmd_delete_audio_record", { taskId });
  },
};
export default screenRecordCommands;
