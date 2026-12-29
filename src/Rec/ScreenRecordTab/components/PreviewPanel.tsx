import React from "react";
import { Loader2, MonitorPlay } from "lucide-react";
import { MouseFollowSize, SelectedRegion } from "../types";
import { RawFrame, RecordSource } from "../../../command/ScreenRecord";
interface PreviewPanelProps {
  previewStream: MediaStream | null;
  source: RecordSource;
  mainRawFetcher: (() => Promise<RawFrame>) | null;
  previewVideoRef: React.RefObject<HTMLVideoElement | null>;
  previewCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  isRequestingStream: boolean;
  isRecording: boolean;
  isPaused: boolean;
  effectiveRegion: SelectedRegion;
  mouseFollowSize: MouseFollowSize;
  isZh: boolean;
}
export const PreviewPanel: React.FC<PreviewPanelProps> = ({ previewStream, source, mainRawFetcher, previewVideoRef, previewCanvasRef, isRequestingStream, isRecording, isPaused, effectiveRegion, mouseFollowSize, isZh }) => {
  return (
    <div style={{ padding: "10px 10px 6px 10px", flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
      <div
        style={{
          position: "relative",
          width: "100%",
          flex: 1,
          minHeight: 0,
          background: "#0a0a0a",
          borderRadius: "8px",
          border: "1px solid var(--border-color)",
          overflow: "hidden",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <video
          ref={previewVideoRef}
          autoPlay
          muted
          playsInline
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "contain",
            background: "#0a0a0a",
            display: previewStream ? "block" : "none",
          }}
        />
        <canvas
          ref={previewCanvasRef}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "contain",
            background: "#0a0a0a",
            display: mainRawFetcher !== null ? "block" : "none",
          }}
        />
        {!previewStream && mainRawFetcher === null && (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: "8px",
              color: "var(--text-tertiary)",
              fontSize: "12px",
              pointerEvents: "none",
            }}
          >
            {isRequestingStream ? <Loader2 size={28} style={{ animation: "screen-record-spin 1s linear infinite" }} /> : <MonitorPlay size={32} style={{ opacity: 0.4 }} />}
            <span>{isRequestingStream ? (isZh ? "正在获取录制源…" : "Acquiring capture source…") : isZh ? "画面预览区" : "Preview"}</span>
          </div>
        )}
        {isRecording && (
          <div
            style={{
              position: "absolute",
              top: "8px",
              left: "8px",
              display: "flex",
              alignItems: "center",
              gap: "6px",
              padding: "3px 8px",
              borderRadius: "4px",
              background: "rgba(239, 68, 68, 0.85)",
              color: "#ffffff",
              fontSize: "11px",
              fontWeight: 600,
              letterSpacing: "0.3px",
              pointerEvents: "none",
            }}
          >
            <span style={{ display: "inline-flex", width: "7px", height: "7px", borderRadius: "50%", background: "#ffffff" }} />
            <span>{isPaused ? (isZh ? "已暂停" : "PAUSED") : isZh ? "录制中" : "REC"}</span>
          </div>
        )}
      </div>
      {(source === "region" || source === "mouse-follow") && (
        <div
          style={{
            marginTop: "6px",
            display: "flex",
            alignItems: "center",
            gap: "6px",
            fontSize: "11px",
            color: "var(--text-tertiary)",
            fontVariantNumeric: "tabular-nums",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {source === "region" ? (
            <>
              <span style={{ color: "var(--text-secondary)" }}>{isZh ? "已选区域:" : "Selected Region:"}</span>
              <span>{`x=${Math.round(effectiveRegion.x)}, y=${Math.round(effectiveRegion.y)}, ` + `${Math.round(effectiveRegion.width)} × ${Math.round(effectiveRegion.height)}`}</span>
            </>
          ) : (
            <>
              <span style={{ color: "var(--text-secondary)" }}>{isZh ? "跟随鼠标区域:" : "Follow Mouse Size:"}</span>
              <span>{`${mouseFollowSize.width} × ${mouseFollowSize.height}`}</span>
            </>
          )}
        </div>
      )}
    </div>
  );
};
export default PreviewPanel;