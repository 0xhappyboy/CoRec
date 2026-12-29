import React from "react";
import { Play, Pause, Square, Volume2, VolumeX } from "lucide-react";
import { AUDIO_VOLUME_DEFAULT, AUDIO_VOLUME_MAX } from "../types";
import { formatElapsed } from "../utils";
import { LevelMeter, SevenSegmentDisplay } from "./widgets";
import { SliderWithControls } from "../../../components/SliderWithControls";
/**
 * Minimal audio-level response shape used by the UI-only implementation.
 */
export interface SimpleAudioLevel {
  level: number;
  active: boolean;
}
interface RecordingControlsProps {
  isRecording: boolean;
  isPaused: boolean;
  isStopping: boolean;
  elapsedMs: number;
  onToggleRecording: () => void;
  onTogglePause: () => void;
  onStop: () => void;
  microphoneMuted: boolean;
  setMicrophoneMuted: React.Dispatch<React.SetStateAction<boolean>>;
  microphoneVolume: number;
  setMicrophoneVolume: (v: number) => void;
  systemMuted: boolean;
  setSystemMuted: React.Dispatch<React.SetStateAction<boolean>>;
  systemVolume: number;
  setSystemVolume: (v: number) => void;
  micLevel: SimpleAudioLevel;
  systemLevel: SimpleAudioLevel;
  isZh: boolean;
}
export const RecordingControls: React.FC<RecordingControlsProps> = ({
  isRecording,
  isPaused,
  isStopping,
  elapsedMs,
  onToggleRecording,
  onTogglePause,
  onStop,
  microphoneMuted,
  setMicrophoneMuted,
  microphoneVolume,
  setMicrophoneVolume,
  systemMuted,
  setSystemMuted,
  systemVolume,
  setSystemVolume,
  micLevel,
  systemLevel,
  isZh,
}) => {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "8px", padding: "8px 10px", flexShrink: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
          <button
            type="button"
            onClick={onToggleRecording}
            disabled={isRecording || isStopping}
            title={isZh ? "开始" : "Start"}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: "32px",
              height: "30px",
              borderRadius: "6px",
              border: "1px solid var(--border-color)",
              background: "var(--bg-tertiary)",
              color: isRecording || isStopping ? "var(--text-tertiary)" : "var(--text-secondary)",
              cursor: isRecording || isStopping ? "not-allowed" : "pointer",
              opacity: isRecording || isStopping ? 0.4 : 1,
              outline: "none",
            }}
          >
            <Play size={14} />
          </button>
          <button
            type="button"
            onClick={onTogglePause}
            disabled={!isRecording}
            title={isPaused ? (isZh ? "继续" : "Resume") : isZh ? "暂停" : "Pause"}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: "32px",
              height: "30px",
              borderRadius: "6px",
              border: "1px solid var(--border-color)",
              background: "var(--bg-tertiary)",
              color: isRecording ? "var(--text-secondary)" : "var(--text-tertiary)",
              cursor: isRecording ? "pointer" : "not-allowed",
              opacity: isRecording ? 1 : 0.4,
              outline: "none",
            }}
          >
            {isPaused ? <Play size={14} /> : <Pause size={14} />}
          </button>
          <button
            type="button"
            onClick={onStop}
            disabled={!isRecording || isStopping}
            title={isZh ? "停止" : "Stop"}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: "32px",
              height: "30px",
              borderRadius: "6px",
              border: "1px solid var(--border-color)",
              background: "var(--bg-tertiary)",
              color: isRecording && !isStopping ? "var(--accent-color)" : "var(--text-tertiary)",
              cursor: isRecording && !isStopping ? "pointer" : "not-allowed",
              opacity: isRecording && !isStopping ? 1 : 0.4,
              outline: "none",
            }}
          >
            <Square size={13} strokeWidth={2.5} />
          </button>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
          <span style={{ fontSize: "12px", color: "var(--text-secondary)", whiteSpace: "nowrap" }}>{isZh ? "时长:" : "Duration:"}</span>
          <SevenSegmentDisplay value={formatElapsed(elapsedMs)} active={isRecording && !isPaused} height={26} />
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
        <button
          type="button"
          onClick={() => setMicrophoneMuted((prev) => !prev)}
          title={microphoneMuted ? (isZh ? "取消静音" : "Unmute") : isZh ? "静音" : "Mute"}
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            width: "22px",
            height: "22px",
            borderRadius: "4px",
            border: "1px solid var(--border-color)",
            background: "var(--bg-tertiary)",
            color: microphoneMuted ? "#ef4444" : "var(--text-secondary)",
            cursor: "pointer",
            outline: "none",
            flexShrink: 0,
          }}
        >
          {microphoneMuted ? <VolumeX size={13} /> : <Volume2 size={13} />}
        </button>
        <SliderWithControls
          label={isZh ? "麦克风" : "Mic"}
          value={microphoneVolume}
          min={0}
          max={AUDIO_VOLUME_MAX}
          step={1}
          displayValue={`${microphoneVolume}%`}
          defaultValue={AUDIO_VOLUME_DEFAULT}
          onChange={(v) => setMicrophoneVolume(v)}
          onSave={(v) => setMicrophoneVolume(v)}
          onReset={() => setMicrophoneVolume(AUDIO_VOLUME_DEFAULT)}
          disabled={isRecording}
          labelWidth="64px"
          valueWidth="44px"
        />
        <LevelMeter level={micLevel.level} active={micLevel.active && !microphoneMuted} title={isZh ? "麦克风电平" : "Microphone level"} />
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
        <button
          type="button"
          onClick={() => setSystemMuted((prev) => !prev)}
          title={systemMuted ? (isZh ? "取消静音" : "Unmute") : isZh ? "静音" : "Mute"}
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            width: "22px",
            height: "22px",
            borderRadius: "4px",
            border: "1px solid var(--border-color)",
            background: "var(--bg-tertiary)",
            color: systemMuted ? "#ef4444" : "var(--text-secondary)",
            cursor: "pointer",
            outline: "none",
            flexShrink: 0,
          }}
        >
          {systemMuted ? <VolumeX size={13} /> : <Volume2 size={13} />}
        </button>
        <SliderWithControls
          label={isZh ? "系统声音" : "System"}
          value={systemVolume}
          min={0}
          max={AUDIO_VOLUME_MAX}
          step={1}
          displayValue={`${systemVolume}%`}
          defaultValue={AUDIO_VOLUME_DEFAULT}
          onChange={(v) => setSystemVolume(v)}
          onSave={(v) => setSystemVolume(v)}
          onReset={() => setSystemVolume(AUDIO_VOLUME_DEFAULT)}
          disabled={isRecording}
          labelWidth="64px"
          valueWidth="44px"
        />
        <LevelMeter level={systemLevel.level} active={systemLevel.active && !systemMuted} title={isZh ? "系统声音电平" : "System audio level"} />
      </div>
    </div>
  );
};
export default RecordingControls;
