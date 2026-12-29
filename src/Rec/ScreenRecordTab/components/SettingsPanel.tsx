import React from "react";
import { MonitorPlay } from "lucide-react";
import { AudioMode, CaptureBackend, VideoFps, VideoResolution } from "../types";
import { RecordSource } from "../../../command/ScreenRecord";
import CommonDropdown from "../../../components/CommonDropdown";
export interface Option<T extends string = string> {
  value: T;
  label: string;
}
interface SettingsPanelProps {
  source: RecordSource;
  setSource: (v: RecordSource) => void;
  audioMode: AudioMode;
  setAudioMode: (v: AudioMode) => void;
  backend: CaptureBackend;
  setBackend: (v: CaptureBackend) => void;
  showBackendSelector: boolean;
  backendOptions: Option<CaptureBackend>[];
  mouseFollowSizeKey: string;
  setMouseFollowSizeKey: (v: string) => void;
  showMouseFollowSizeSelector: boolean;
  mouseFollowSizeOptions: Option[];
  showSecondaryOptionsRow: boolean;
  fps: VideoFps;
  setFps: (v: VideoFps) => void;
  resolution: VideoResolution;
  setResolution: (v: VideoResolution) => void;
  sourceOptions: Option<RecordSource>[];
  audioModeOptions: Option<AudioMode>[];
  resolutionOptions: Option<VideoResolution>[];
  isRecording: boolean;
  isZh: boolean;
  onOpenRegionSelect: () => void;
}
export const SettingsPanel: React.FC<SettingsPanelProps> = ({ source, setSource, audioMode, setAudioMode, backend, setBackend, showBackendSelector, backendOptions, mouseFollowSizeKey, setMouseFollowSizeKey, showMouseFollowSizeSelector, mouseFollowSizeOptions, showSecondaryOptionsRow, fps, setFps, resolution, setResolution, sourceOptions, audioModeOptions, resolutionOptions, isRecording, isZh, onOpenRegionSelect }) => {
  return (
    <>
      <div style={{ display: "flex", flexDirection: "column", gap: "8px", padding: "8px 10px", flexShrink: 0 }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: "16px", flexWrap: "wrap" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: "4px", minWidth: "140px" }}>
            <span style={{ fontSize: "12px", color: "var(--text-secondary)", whiteSpace: "nowrap" }}>{isZh ? "选择录制区域" : "Capture Area"}</span>
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <CommonDropdown options={sourceOptions} value={source} onChange={(v) => !isRecording && setSource(v as RecordSource)} width={140} height={26} menuMinWidth={140} menuMaxWidth={200} disabled={isRecording} />
              {source === "region" && (
                <button
                  type="button"
                  onClick={onOpenRegionSelect}
                  disabled={isRecording}
                  title={isZh ? "打开选区" : "Open region selector"}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: "26px",
                    height: "26px",
                    borderRadius: "5px",
                    border: "1px solid var(--border-color)",
                    background: "var(--bg-tertiary)",
                    color: "var(--text-secondary)",
                    cursor: isRecording ? "not-allowed" : "pointer",
                    opacity: isRecording ? 0.5 : 1,
                    outline: "none",
                    flexShrink: 0,
                  }}
                >
                  <MonitorPlay size={13} />
                </button>
              )}
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "4px", minWidth: "150px" }}>
            <span style={{ fontSize: "12px", color: "var(--text-secondary)", whiteSpace: "nowrap" }}>{isZh ? "选择录制音频" : "Capture Audio"}</span>
            <CommonDropdown options={audioModeOptions} value={audioMode} onChange={(v) => !isRecording && setAudioMode(v as AudioMode)} width={150} height={26} menuMinWidth={150} menuMaxWidth={220} disabled={isRecording} />
          </div>
        </div>
        {showSecondaryOptionsRow && (
          <div style={{ display: "flex", alignItems: "flex-start", gap: "16px", flexWrap: "wrap" }}>
            {showBackendSelector && (
              <div style={{ display: "flex", flexDirection: "column", gap: "4px", minWidth: "120px" }}>
                <span style={{ fontSize: "12px", color: "var(--text-secondary)", whiteSpace: "nowrap" }}>{isZh ? "采集方式" : "Capture Method"}</span>
                <CommonDropdown options={backendOptions} value={backend} onChange={(v) => !isRecording && setBackend(v as CaptureBackend)} width={120} height={26} menuMinWidth={120} menuMaxWidth={160} disabled={isRecording} />
              </div>
            )}
            {showMouseFollowSizeSelector && (
              <div style={{ display: "flex", flexDirection: "column", gap: "4px", minWidth: "120px" }}>
                <span style={{ fontSize: "12px", color: "var(--text-secondary)", whiteSpace: "nowrap" }}>{isZh ? "跟随范围" : "Follow Size"}</span>
                <CommonDropdown options={mouseFollowSizeOptions} value={mouseFollowSizeKey} onChange={(v) => !isRecording && setMouseFollowSizeKey(v)} width={120} height={26} menuMinWidth={120} menuMaxWidth={200} disabled={isRecording} />
              </div>
            )}
          </div>
        )}
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "auto 1fr auto 1fr",
          alignItems: "center",
          columnGap: "10px",
          rowGap: "8px",
          padding: "8px 10px",
          margin: "0 10px",
          border: "1px solid var(--border-color)",
          borderRadius: "8px",
          background: "var(--bg-secondary)",
          flexShrink: 0,
        }}
      >
        <span style={{ fontSize: "12px", color: "var(--text-secondary)", whiteSpace: "nowrap" }}>{isZh ? "帧率" : "FPS"}</span>
        <CommonDropdown
          options={[
            { value: "24", label: "24" },
            { value: "30", label: "30" },
            { value: "60", label: "60" },
          ]}
          value={String(fps)}
          onChange={(v) => !isRecording && setFps(Number(v) as VideoFps)}
          width={80}
          height={26}
          menuMinWidth={80}
          menuMaxWidth={120}
          disabled={isRecording}
        />
        <span style={{ fontSize: "12px", color: "var(--text-secondary)", whiteSpace: "nowrap" }}>{isZh ? "分辨率" : "Resolution"}</span>
        <CommonDropdown options={resolutionOptions} value={resolution} onChange={(v) => !isRecording && setResolution(v as VideoResolution)} width={100} height={26} menuMinWidth={100} menuMaxWidth={140} disabled={isRecording} />
      </div>
    </>
  );
};
export default SettingsPanel;
