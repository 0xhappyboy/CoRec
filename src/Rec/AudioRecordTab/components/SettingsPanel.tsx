import React from "react";
import { AudioMode } from "../../ScreenRecordTab/types";
import CommonDropdown from "../../../components/CommonDropdown";
export interface Option<T extends string = string> {
  value: T;
  label: string;
}
interface SettingsPanelProps {
  audioMode: AudioMode;
  setAudioMode: (v: AudioMode) => void;
  audioModeOptions: Option<AudioMode>[];
  isRecording: boolean;
  isZh: boolean;
}
/**
 * Audio-record settings panel.
 */
export const SettingsPanel: React.FC<SettingsPanelProps> = ({ audioMode, setAudioMode, audioModeOptions, isRecording, isZh }) => {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "8px", padding: "8px 10px", flexShrink: 0 }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: "16px", flexWrap: "wrap" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: "4px", minWidth: "150px" }}>
          <span style={{ fontSize: "12px", color: "var(--text-secondary)", whiteSpace: "nowrap" }}>{isZh ? "选择录制音频" : "Capture Audio"}</span>
          <CommonDropdown options={audioModeOptions} value={audioMode} onChange={(v) => !isRecording && setAudioMode(v as AudioMode)} width={150} height={26} menuMinWidth={150} menuMaxWidth={220} disabled={isRecording} />
        </div>
      </div>
    </div>
  );
};
export default SettingsPanel;
