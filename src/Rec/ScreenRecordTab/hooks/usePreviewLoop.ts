import { useCallback, useEffect, useRef, useState } from "react";
import { AUDIO_LEVEL_POLL_INTERVAL_MS } from "../types";
import { errorAudio, errorCapture, logAudio, logCapture, rmsToMeterLevel, warnCapture } from "../utils";
import screenRecordCommands, { RawFrame, AudioLevelResponse } from "../../../command/ScreenRecord";
/**
 * Continuous raw-frame preview renderer for the MAIN preview canvas.
 */
export const useRawCaptureLoop = ({ canvasRef, fetchFrame, isActive, minFrameIntervalMs }: { canvasRef: React.RefObject<HTMLCanvasElement | null>; fetchFrame: (() => Promise<RawFrame>) | null; isActive: boolean; minFrameIntervalMs: number }) => {
  const fetchFrameRef = useRef<(() => Promise<RawFrame>) | null>(fetchFrame);
  useEffect(() => {
    fetchFrameRef.current = fetchFrame;
    logCapture("fetchFrame updated:", fetchFrame ? "set" : "null");
  }, [fetchFrame]);
  const isRunningRef = useRef<boolean>(false);
  const cancelRef = useRef<boolean>(false);
  const timeoutIdRef = useRef<number | null>(null);
  const offscreenCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const offscreenImageDataRef = useRef<ImageData | null>(null);
  const lastFrameTimeRef = useRef<number>(0);
  const isMountedRef = useRef<boolean>(true);
  const frameCounterRef = useRef<number>(0);
  const inFlightRef = useRef<boolean>(false);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);
  const releaseOffscreenCanvas = useCallback(() => {
    const canvas = offscreenCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
      canvas.width = 0;
      canvas.height = 0;
    }
    offscreenCanvasRef.current = null;
    offscreenImageDataRef.current = null;
  }, []);
  /**
   * Draw one raw RGBA frame onto the display canvas.
   */
  const drawFrame = useCallback(
    async (frame: RawFrame) => {
      const displayCanvas = canvasRef.current;
      if (!displayCanvas) {
        warnCapture("drawFrame: displayCanvas ref is null (React has not attached it yet)");
        return;
      }
      const w = frame.width;
      const h = frame.height;
      if (w === 0 || h === 0) {
        warnCapture("drawFrame: zero-size frame");
        return;
      }
      let off = offscreenCanvasRef.current;
      if (!off) {
        off = document.createElement("canvas");
        offscreenCanvasRef.current = off;
      }
      if (off.width !== w || off.height !== h) {
        off.width = w;
        off.height = h;
        offscreenImageDataRef.current = null;
      }
      const offCtx = off.getContext("2d");
      if (!offCtx) return;
      const imgData = new ImageData(new Uint8ClampedArray(frame.data.buffer as ArrayBuffer, frame.data.byteOffset, frame.data.byteLength), w, h);
      offCtx.putImageData(imgData, 0, 0);
      if (displayCanvas.width !== w || displayCanvas.height !== h) {
        displayCanvas.width = w;
        displayCanvas.height = h;
      }
      const displayCtx = displayCanvas.getContext("2d");
      if (!displayCtx) return;
      displayCtx.clearRect(0, 0, displayCanvas.width, displayCanvas.height);
      displayCtx.drawImage(off, 0, 0);
      frameCounterRef.current += 1;
      if (frameCounterRef.current % 30 === 1) {
        logCapture("drawFrame: PAINTED frame#", frameCounterRef.current, w, "x", h);
      }
    },
    [canvasRef],
  );
  useEffect(() => {
    logCapture("raw loop effect: isActive=", isActive, "fetchFrame=", fetchFrame ? "set" : "null");
    cancelRef.current = true;
    if (timeoutIdRef.current !== null) {
      window.clearTimeout(timeoutIdRef.current);
      timeoutIdRef.current = null;
    }
    isRunningRef.current = false;
    inFlightRef.current = false;
    if (!isActive) {
      logCapture("raw loop effect: not active, loop not started");
      return;
    }
    if (!fetchFrame) {
      logCapture("raw loop effect: fetchFrame is null, loop not started");
      return;
    }
    cancelRef.current = false;
    isRunningRef.current = true;
    lastFrameTimeRef.current = 0;
    logCapture("raw loop effect: STARTING loop, minFrameIntervalMs=", minFrameIntervalMs);
    const loop = async () => {
      if (cancelRef.current || !isMountedRef.current) return;
      if (!isRunningRef.current) return;
      const fetcher = fetchFrameRef.current;
      if (!fetcher) {
        timeoutIdRef.current = window.setTimeout(loop, minFrameIntervalMs);
        return;
      }
      if (inFlightRef.current) {
        timeoutIdRef.current = window.setTimeout(loop, minFrameIntervalMs);
        return;
      }
      const now = performance.now();
      const elapsed = now - lastFrameTimeRef.current;
      if (elapsed < minFrameIntervalMs) {
        timeoutIdRef.current = window.setTimeout(loop, minFrameIntervalMs - elapsed);
        return;
      }
      inFlightRef.current = true;
      try {
        const t0 = performance.now();
        const frame = await fetcher();
        const t1 = performance.now();
        if (frameCounterRef.current % 30 === 0) {
          logCapture("raw loop: fetched in", (t1 - t0).toFixed(1), "ms");
        }
        if (!cancelRef.current && isMountedRef.current) {
          await drawFrame(frame);
        }
      } catch (err) {
        errorCapture("raw loop: fetch FAILED", err);
      } finally {
        inFlightRef.current = false;
      }
      lastFrameTimeRef.current = performance.now();
      if (cancelRef.current || !isMountedRef.current) return;
      timeoutIdRef.current = window.setTimeout(loop, 0);
    };
    void loop();
    return () => {
      logCapture("raw loop effect cleanup: stopping loop");
      cancelRef.current = true;
      isRunningRef.current = false;
      inFlightRef.current = false;
      if (timeoutIdRef.current !== null) {
        window.clearTimeout(timeoutIdRef.current);
        timeoutIdRef.current = null;
      }
    };
  }, [isActive, fetchFrame, minFrameIntervalMs, drawFrame]);
  // Release the offscreen buffer on unmount.
  useEffect(() => {
    return () => {
      releaseOffscreenCanvas();
    };
  }, [releaseOffscreenCanvas]);
};
/**
 * Poll the microphone and system audio levels at a fixed interval.
 */
export const useAudioLevelPolling = (enabled: boolean) => {
  const [micLevel, setMicLevel] = useState<AudioLevelResponse>({ level: 0, active: false });
  const [systemLevel, setSystemLevel] = useState<AudioLevelResponse>({ level: 0, active: false });
  const isMountedRef = useRef<boolean>(true);
  const timerRef = useRef<number | null>(null);
  const tickCountRef = useRef<number>(0);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);
  useEffect(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (!enabled) {
      logAudio("polling disabled, resetting levels to 0");
      setMicLevel({ level: 0, active: false });
      setSystemLevel({ level: 0, active: false });
      return;
    }
    logAudio("polling enabled, interval =", AUDIO_LEVEL_POLL_INTERVAL_MS, "ms");
    let cancelled = false;
    const tick = async () => {
      if (cancelled || !isMountedRef.current) return;
      tickCountRef.current += 1;
      const tickIndex = tickCountRef.current;
      try {
        const [micResult, systemResult] = await Promise.allSettled([screenRecordCommands.getMicrophoneAudioLevel(), screenRecordCommands.getSystemAudioLevel()]);
        if (cancelled || !isMountedRef.current) return;
        if (micResult.status === "fulfilled") {
          const raw = micResult.value;
          const mapped: AudioLevelResponse = {
            level: rmsToMeterLevel(raw.level),
            active: raw.active,
          };
          logAudio(`tick#${tickIndex} mic raw =`, raw.level, "mapped =", mapped.level, "active =", mapped.active);
          setMicLevel(mapped);
        } else {
          errorAudio(`tick#${tickIndex} getMicrophoneAudioLevel FAILED:`, micResult.reason);
        }
        if (systemResult.status === "fulfilled") {
          const raw = systemResult.value;
          const mapped: AudioLevelResponse = {
            level: rmsToMeterLevel(raw.level),
            active: raw.active,
          };
          logAudio(`tick#${tickIndex} system raw =`, raw.level, "mapped =", mapped.level, "active =", mapped.active);
          setSystemLevel(mapped);
        } else {
          errorAudio(`tick#${tickIndex} getSystemAudioLevel FAILED:`, systemResult.reason);
        }
      } catch (err) {
        errorAudio(`tick#${tickIndex} unexpected error:`, err);
      }
      if (cancelled || !isMountedRef.current) return;
      timerRef.current = window.setTimeout(tick, AUDIO_LEVEL_POLL_INTERVAL_MS);
    };
    void tick();
    return () => {
      cancelled = true;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [enabled]);
  return { micLevel, systemLevel };
};
