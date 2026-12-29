import { useCallback, useEffect, useRef, useState } from "react";
import { errorAudioRecord } from "../utils";
import screenRecordCommands, { SCREEN_RECORD_PREVIEW_PCM_SAMPLE_RATE } from "../../../command/ScreenRecord";
/**
 * Number of samples retained per stream. Two seconds at the preview sample rate is plenty for the visible waveform and keeps writes cheap.
 */
const REALTIME_BUFFER_SAMPLES = SCREEN_RECORD_PREVIEW_PCM_SAMPLE_RATE * 2;
/** Polling cadence for the binary read commands, in milliseconds. */
const PCM_POLL_INTERVAL_MS = 16;
/**
 * Number of samples requested per poll.
 */
const PREVIEW_SAMPLES_PER_TICK = Math.round((SCREEN_RECORD_PREVIEW_PCM_SAMPLE_RATE * PCM_POLL_INTERVAL_MS) / 1000);
/**
 * React hook that polls the screen-record module's PCM read commands on a fixed cadence and keeps the shared Float32Array ring buffers fed.
 *
 * @param options.enableMic    - Whether to read microphone PCM.
 * @param options.enableSystem - Whether to read system-audio PCM.
 * @param options.isRecording  - Kept for caller intent. Preview polling stays
 *                               active during recording; the standalone
 *                               capture is prevented from double-opening the
 *                               devices by the backend guard.
 */
export const useRealtimePcm = (options: { enableMic: boolean; enableSystem: boolean; isRecording?: boolean }) => {
  const { enableMic, enableSystem } = options;
  const micSamplesRef = useRef<Float32Array>(new Float32Array(REALTIME_BUFFER_SAMPLES));
  const micWriteIndexRef = useRef<number>(0);
  const micCountRef = useRef<number>(0);
  const systemSamplesRef = useRef<Float32Array>(new Float32Array(REALTIME_BUFFER_SAMPLES));
  const systemWriteIndexRef = useRef<number>(0);
  const systemCountRef = useRef<number>(0);
  const [sampleRate] = useState<number>(SCREEN_RECORD_PREVIEW_PCM_SAMPLE_RATE);
  const [micLive, setMicLive] = useState<boolean>(false);
  const [systemLive, setSystemLive] = useState<boolean>(false);
  // Flags so `setMicLive` / `setSystemLive` are only called once when data
  // first arrives, avoiding a re-render on every chunk.
  const micLiveFlagRef = useRef<boolean>(false);
  const systemLiveFlagRef = useRef<boolean>(false);
  const appendChunk = useCallback((target: Float32Array, writeIndexRef: React.MutableRefObject<number>, countRef: React.MutableRefObject<number>, samples: Int16Array) => {
    const total = samples.length;
    if (total === 0) return;
    const bufLen = target.length;
    let writeIndex = writeIndexRef.current;
    let count = countRef.current;
    for (let i = 0; i < total; i++) {
      const v = samples[i] / 32768;
      target[writeIndex] = v < -1 ? -1 : v > 1 ? 1 : v;
      writeIndex = (writeIndex + 1) % bufLen;
      if (count < bufLen) count += 1;
    }
    writeIndexRef.current = writeIndex;
    countRef.current = count;
  }, []);
  useEffect(() => {
    let disposed = false;
    let micTimer: number | null = null;
    let systemTimer: number | null = null;
    let startedAudioCapture = false;
    /**
     * Poll the microphone read command.
     */
    const pollMic = async () => {
      if (disposed) return;
      try {
        const samples = await screenRecordCommands.readMicPcm(PREVIEW_SAMPLES_PER_TICK);
        if (disposed) return;
        if (samples.length > 0) {
          appendChunk(micSamplesRef.current, micWriteIndexRef, micCountRef, samples);
          if (!micLiveFlagRef.current) {
            micLiveFlagRef.current = true;
            setMicLive(true);
          }
        }
      } catch (err) {
        errorAudioRecord("readMicPcm failed:", err);
      }
      if (disposed) return;
      micTimer = window.setTimeout(pollMic, PCM_POLL_INTERVAL_MS);
    };
    /**
     * Poll the system-audio read command.
     */
    const pollSystem = async () => {
      if (disposed) return;
      try {
        const samples = await screenRecordCommands.readSystemPcm(PREVIEW_SAMPLES_PER_TICK);
        if (disposed) return;
        if (samples.length > 0) {
          appendChunk(systemSamplesRef.current, systemWriteIndexRef, systemCountRef, samples);
          if (!systemLiveFlagRef.current) {
            systemLiveFlagRef.current = true;
            setSystemLive(true);
          }
        }
      } catch (err) {
        errorAudioRecord("readSystemPcm failed:", err);
      }
      if (disposed) return;
      systemTimer = window.setTimeout(pollSystem, PCM_POLL_INTERVAL_MS);
    };
    const start = async () => {
      try {
        await screenRecordCommands.startAudioCapture();
        startedAudioCapture = true;
      } catch (err) {
        errorAudioRecord("startAudioCapture failed:", err);
      }
      if (disposed) return;
      if (enableMic) void pollMic();
      if (enableSystem) void pollSystem();
    };
    void start();
    return () => {
      disposed = true;
      if (micTimer !== null) window.clearTimeout(micTimer);
      if (systemTimer !== null) window.clearTimeout(systemTimer);
      if (startedAudioCapture) {
        void screenRecordCommands.stopAudioCapture().catch(() => undefined);
      }
      micLiveFlagRef.current = false;
      systemLiveFlagRef.current = false;
      setMicLive(false);
      setSystemLive(false);
    };
  }, [enableMic, enableSystem, appendChunk]);
  return {
    micBuffer: micSamplesRef,
    micWriteIndex: micWriteIndexRef,
    micCount: micCountRef,
    systemBuffer: systemSamplesRef,
    systemWriteIndex: systemWriteIndexRef,
    systemCount: systemCountRef,
    sampleRate,
    micLive,
    systemLive,
  };
};
