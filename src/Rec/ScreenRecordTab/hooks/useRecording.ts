import { useCallback, useEffect, useRef, useState } from "react";
import { AudioMode, CaptureBackend, MouseFollowSize, PersistedRecordState, SelectedRegion, VideoFps, VideoResolution } from "../types";
import { errorCapture, logCapture, savePersistedRecordState } from "../utils";
import { WINDOW_EVENTS } from "../../WindowEventManager";
import screenRecordCommands, { RecordSource, StartRecordRequest } from "../../../command/ScreenRecord";
import { showToast, ToastType } from "../../../components/Toast";
/**
 * Options accepted by the `useRecording` hook.
 */
export interface UseRecordingOptions {
  source: RecordSource;
  effectiveRegion: SelectedRegion;
  selectedScreenId: string | null;
  selectedWindowId: string | null;
  /**
   * Currently selected webcam id. Used only when `source === "webcam"`.
   */
  selectedCameraId: string | null;
  fps: VideoFps;
  resolution: VideoResolution;
  microphoneVolume: number;
  systemVolume: number;
  microphoneMuted: boolean;
  systemMuted: boolean;
  audioMode: AudioMode;
  backend: CaptureBackend;
  mouseFollowSize: MouseFollowSize;
  isZh: boolean;
  restoredState: PersistedRecordState | null;
  /** Ref that tracks whether the region overlay is currently open. */
  regionOverlayOpenRef: React.MutableRefObject<boolean>;
}
export const useRecording = (options: UseRecordingOptions) => {
  const { source, effectiveRegion, selectedScreenId, selectedWindowId, selectedCameraId, fps, resolution, microphoneVolume, systemVolume, microphoneMuted, systemMuted, audioMode, backend, mouseFollowSize, isZh, restoredState, regionOverlayOpenRef } = options;
  const [isRecording, setIsRecording] = useState<boolean>(restoredState?.isRecording ?? false);
  const [isPaused, setIsPaused] = useState<boolean>(restoredState?.isPaused ?? false);
  const [elapsedMs, setElapsedMs] = useState<number>(restoredState?.elapsedMs ?? 0);
  /**
   * Whether a stop operation is currently in flight on the backend.
   */
  const [isStopping, setIsStopping] = useState<boolean>(false);
  const timerRef = useRef<number | null>(null);
  const startTimestampRef = useRef<number>(restoredState?.startTimestamp ?? 0);
  const pausedAccumulatedRef = useRef<number>(restoredState?.pausedAccumulated ?? 0);
  const pausedAtRef = useRef<number | null>(restoredState?.pausedAt ?? null);
  const isMountedRef = useRef<boolean>(true);
  const currentTaskIdRef = useRef<string | null>(restoredState?.taskId ?? null);
  /**
   * Guards against re-entrant stop requests.
   */
  const stopInFlightRef = useRef<boolean>(false);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);
  /**
   * Persist the current recording state into `sessionStorage` whenever any of the relevant fields changes.
   */
  useEffect(() => {
    if (!currentTaskIdRef.current) {
      savePersistedRecordState(null);
      return;
    }
    savePersistedRecordState({
      taskId: currentTaskIdRef.current,
      isRecording,
      isPaused,
      startTimestamp: startTimestampRef.current,
      pausedAccumulated: pausedAccumulatedRef.current,
      pausedAt: pausedAtRef.current,
      elapsedMs,
    });
  }, [isRecording, isPaused, elapsedMs]);
  const stopTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);
  /**
   * (Re)start the elapsed-time ticker.
   */
  const startTimer = useCallback(() => {
    stopTimer();
    if (startTimestampRef.current <= 0) {
      startTimestampRef.current = Date.now();
    }
    timerRef.current = window.setInterval(() => {
      if (pausedAtRef.current !== null) {
        setElapsedMs(Math.max(0, pausedAtRef.current - startTimestampRef.current - pausedAccumulatedRef.current));
        return;
      }
      setElapsedMs(Math.max(0, Date.now() - startTimestampRef.current - pausedAccumulatedRef.current));
    }, 100);
  }, [stopTimer]);
  useEffect(() => {
    if (!restoredState) return;
    if (!restoredState.isRecording) return;
    if (restoredState.pausedAt !== null) {
      setElapsedMs(Math.max(0, restoredState.pausedAt - restoredState.startTimestamp - restoredState.pausedAccumulated));
    } else {
      setElapsedMs(Math.max(0, Date.now() - restoredState.startTimestamp - restoredState.pausedAccumulated));
    }
    startTimer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /**
   * Start a new recording task.
   */
  const startRecording = useCallback(async () => {
    if (isRecording) return;
    const backendSource: "screen" | "window" | "region" | "follow-mouse" | "webcam" = source === "screen" ? "screen" : source === "window" ? "window" : source === "mouse-follow" ? "follow-mouse" : source === "webcam" ? "webcam" : "region";
    // The webcam source must have a selected camera id before starting.
    if (backendSource === "webcam" && !selectedCameraId) {
      showToast(ToastType.WARNING, isZh ? "请先选择摄像头" : "Please select a webcam first");
      return;
    }
    const taskId = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `screen-record-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    currentTaskIdRef.current = taskId;
    // Reset the elapsed-time baseline for this recording.
    startTimestampRef.current = Date.now();
    pausedAccumulatedRef.current = 0;
    pausedAtRef.current = null;
    setElapsedMs(0);
    let regionTuple: [number, number, number, number] | null = null;
    if (source === "region") {
      regionTuple = [Math.round(effectiveRegion.x), Math.round(effectiveRegion.y), Math.max(1, Math.round(effectiveRegion.width)), Math.max(1, Math.round(effectiveRegion.height))];
    } else if (source === "mouse-follow") {
      regionTuple = [0, 0, Math.max(1, Math.round(mouseFollowSize.width)), Math.max(1, Math.round(mouseFollowSize.height))];
    }
    const effectiveMicVolume = microphoneMuted ? 0 : microphoneVolume;
    const effectiveSystemVolume = systemMuted ? 0 : systemVolume;
    const resolutionPixels: Record<VideoResolution, { w: number; h: number }> = {
      "720p": { w: 1280, h: 720 },
      "1080p": { w: 1920, h: 1080 },
      "1440p": { w: 2560, h: 1440 },
      "2160p": { w: 3840, h: 2160 },
    };
    const chosen = resolutionPixels[resolution];
    const request: StartRecordRequest = {
      task_id: taskId,
      // Use the normalized backend source so serde can deserialize it.
      source: backendSource as RecordSource,
      screen_id: backendSource === "screen" ? selectedScreenId : null,
      // For webcam, the camera id travels in the `window_id` slot so the
      // backend shape stays unchanged.
      window_id: backendSource === "window" ? selectedWindowId : backendSource === "webcam" ? selectedCameraId : null,
      region: regionTuple,
      fps: fps,
      format: "jpeg",
      resolution_width: chosen.w,
      resolution_height: chosen.h,
      backend: backend,
      metadata: {
        fps: fps,
        resolution: resolution,
        microphone_volume: effectiveMicVolume,
        system_volume: effectiveSystemVolume,
        // `record_source` must also be a backend `RecordSource`.
        record_source: backendSource as RecordSource,
        record_audio: audioMode as AudioMode,
      },
    };
    try {
      const status = await screenRecordCommands.startScreenRecord(request);
      logCapture("startScreenRecord: backend status =", status);
    } catch (err) {
      errorCapture("startScreenRecord FAILED:", err);
      showToast(ToastType.ERROR, isZh ? "开始录制失败" : "Failed to start recording");
      currentTaskIdRef.current = null;
      return;
    }
    setIsRecording(true);
    setIsPaused(false);
    startTimer();
    showToast(ToastType.INFO, isZh ? "开始录制" : "Recording started");
  }, [isRecording, source, effectiveRegion, selectedScreenId, selectedWindowId, selectedCameraId, fps, resolution, microphoneVolume, systemVolume, microphoneMuted, systemMuted, audioMode, backend, isZh, startTimer, mouseFollowSize]);
  /**
   * Stop the active recording task.
   */
  const stopRecording = useCallback(async () => {
    if (stopInFlightRef.current) {
      logCapture("stopRecording: already in flight, ignoring duplicate stop request");
      return;
    }
    stopInFlightRef.current = true;
    currentTaskIdRef.current = null;
    stopTimer();
    setIsRecording(false);
    setIsPaused(false);
    setIsStopping(true);
    pausedAtRef.current = null;
    // Clear the persisted recording state immediately so a remount after
    // this point starts in the idle state.
    savePersistedRecordState(null);
    try {
      const { emit } = await import("@tauri-apps/api/event");
      void emit(WINDOW_EVENTS.REGION_SELECT_CLOSE);
    } catch (err) {
      errorCapture("stopRecording: failed to emit REGION_SELECT_CLOSE", err);
    }
    regionOverlayOpenRef.current = false;
    showToast(ToastType.INFO, isZh ? "正在停止录制…" : "Stopping recording…");
    try {
      const status = await screenRecordCommands.stopScreenRecord();
      logCapture("stopScreenRecord: backend status =", status);
      showToast(ToastType.INFO, isZh ? "录制已停止" : "Recording stopped");
    } catch (err) {
      errorCapture("stopScreenRecord FAILED:", err);
    } finally {
      stopInFlightRef.current = false;
      if (isMountedRef.current) {
        setIsStopping(false);
      }
    }
  }, [isZh, stopTimer, regionOverlayOpenRef]);
  /**
   * Toggle pause / resume of the active recording task.
   */
  const togglePauseRecording = useCallback(async () => {
    if (!isRecording) return;
    if (!isPaused) {
      try {
        const status = await screenRecordCommands.pauseScreenRecord();
        logCapture("pauseScreenRecord: backend status =", status);
      } catch (err) {
        errorCapture("pauseScreenRecord FAILED:", err);
        showToast(ToastType.ERROR, isZh ? "暂停录制失败" : "Failed to pause recording");
        return;
      }
      pausedAtRef.current = Date.now();
      setIsPaused(true);
    } else {
      const effectiveMicVolume = microphoneMuted ? 0 : microphoneVolume;
      const effectiveSystemVolume = systemMuted ? 0 : systemVolume;
      try {
        const status = await screenRecordCommands.resumeScreenRecord({
          microphone_volume: effectiveMicVolume,
          system_volume: effectiveSystemVolume,
        });
        logCapture("resumeScreenRecord: backend status =", status);
      } catch (err) {
        errorCapture("resumeScreenRecord FAILED:", err);
        showToast(ToastType.ERROR, isZh ? "继续录制失败" : "Failed to resume recording");
        return;
      }
      if (pausedAtRef.current !== null) {
        pausedAccumulatedRef.current += Date.now() - pausedAtRef.current;
        pausedAtRef.current = null;
      }
      setIsPaused(false);
    }
  }, [isRecording, isPaused, microphoneMuted, systemMuted, microphoneVolume, systemVolume, isZh]);
  /**
   * Start / stop toggle used by the main play button.
   */
  const handleToggleRecording = useCallback(() => {
    if (isRecording) {
      void stopRecording();
    } else {
      void startRecording();
    }
  }, [isRecording, startRecording, stopRecording]);
  /**
   * Listen for recording control events emitted by the region overlay.
   */
  useEffect(() => {
    const unlisteners: Array<() => void> = [];
    (async () => {
      try {
        const { listen } = await import("@tauri-apps/api/event");
        const u1 = await listen(WINDOW_EVENTS.REGION_START_RECORDING, () => {
          if (!isRecording) {
            void startRecording();
          }
        });
        const u2 = await listen(WINDOW_EVENTS.REGION_PAUSE_RECORDING, () => {
          void togglePauseRecording();
        });
        const u3 = await listen(WINDOW_EVENTS.REGION_STOP_RECORDING, () => {
          if (isRecording) {
            void stopRecording();
          }
        });
        unlisteners.push(u1, u2, u3);
      } catch (err) {
        errorCapture("region recording listeners failed:", err);
      }
    })();
    return () => {
      for (const u of unlisteners) u();
    };
  }, [isRecording, startRecording, togglePauseRecording, stopRecording]);
  // Stop the timer on unmount; the backend keeps recording across panel switches.
  useEffect(() => {
    return () => {
      stopTimer();
    };
  }, [stopTimer]);
  return {
    isRecording,
    isPaused,
    elapsedMs,
    isStopping,
    currentTaskIdRef,
    startRecording,
    stopRecording,
    togglePauseRecording,
    handleToggleRecording,
  };
};
