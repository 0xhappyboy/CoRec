import React, { useCallback, useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { SOURCE_CARD_DECODE_MAX_WIDTH, SOURCE_CARD_HEIGHT, SOURCE_CARD_WIDTH } from "../types";
import { errorCapture, logCapture, warnCapture } from "../utils";
import screenRecordCommands, { CapturedFrame, RecordSource, ScreenInfo, WindowInfo, CameraInfo } from "../../../command/ScreenRecord";
interface CaptureSourceCardProps {
  mapKey: string;
  label: string;
  sublabel: string;
  active: boolean;
  disabled: boolean;
  fetchFrame: () => Promise<CapturedFrame>;
  refreshToken: number;
  onSelect: () => void;
}
const CaptureSourceCard: React.FC<CaptureSourceCardProps> = ({ mapKey, label, sublabel, active, disabled, fetchFrame, refreshToken, onSelect }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const offscreenCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const fetchFrameRef = useRef<() => Promise<CapturedFrame>>(fetchFrame);
  useEffect(() => {
    fetchFrameRef.current = fetchFrame;
  }, [fetchFrame]);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);
  useEffect(() => {
    logCapture("CaptureSourceCard mounted:", mapKey);
    return () => {
      logCapture("CaptureSourceCard unmounted:", mapKey);
    };
  }, [mapKey]);
  /**
   * Release the per-card offscreen buffer on unmount.
   */
  const releaseOffscreenCanvas = useCallback(() => {
    const canvas = offscreenCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
      canvas.width = 0;
      canvas.height = 0;
    }
    offscreenCanvasRef.current = null;
  }, []);
  useEffect(() => {
    return () => {
      releaseOffscreenCanvas();
    };
  }, [releaseOffscreenCanvas]);
  /**
   * Capture exactly one frame and paint it onto the card canvas.
   */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    (async () => {
      let bitmap: ImageBitmap | null = null;
      try {
        logCapture("CaptureSourceCard: one-shot capture start", mapKey);
        const frame = await fetchFrameRef.current();
        if (cancelled || !isMountedRef.current) {
          logCapture("CaptureSourceCard: capture cancelled (unmounted or token changed)", mapKey);
          return;
        }
        if (!frame.data || frame.data.size === 0) {
          warnCapture("CaptureSourceCard: empty frame payload", mapKey);
          return;
        }
        const sourceWidth = frame.width || 0;
        const sourceHeight = frame.height || 0;
        let bitmapOptions: ImageBitmapOptions | undefined;
        if (sourceWidth > 0 && sourceWidth > SOURCE_CARD_DECODE_MAX_WIDTH) {
          const scale = SOURCE_CARD_DECODE_MAX_WIDTH / sourceWidth;
          bitmapOptions = {
            resizeWidth: SOURCE_CARD_DECODE_MAX_WIDTH,
            resizeHeight: Math.max(1, Math.round(sourceHeight * scale)),
            resizeQuality: "low",
          };
        } else {
          bitmapOptions = { resizeQuality: "low" };
        }
        bitmap = await createImageBitmap(frame.data, bitmapOptions);
        if (cancelled || !isMountedRef.current || !bitmap) return;
        const w = bitmap.width;
        const h = bitmap.height;
        if (w === 0 || h === 0) return;
        let off = offscreenCanvasRef.current;
        if (!off) {
          off = document.createElement("canvas");
          offscreenCanvasRef.current = off;
        }
        if (off.width !== w || off.height !== h) {
          off.width = w;
          off.height = h;
        }
        const offCtx = off.getContext("2d");
        if (!offCtx) return;
        offCtx.clearRect(0, 0, off.width, off.height);
        offCtx.drawImage(bitmap, 0, 0);
        const liveCanvas = canvasRef.current;
        if (!liveCanvas) return;
        if (liveCanvas.width !== w || liveCanvas.height !== h) {
          liveCanvas.width = w;
          liveCanvas.height = h;
        }
        const displayCtx = liveCanvas.getContext("2d");
        if (!displayCtx) return;
        displayCtx.clearRect(0, 0, liveCanvas.width, liveCanvas.height);
        displayCtx.drawImage(off, 0, 0);
        logCapture("CaptureSourceCard: painted one-shot frame", mapKey, w, "x", h);
      } catch (err) {
        errorCapture("CaptureSourceCard: one-shot capture FAILED", mapKey, err);
      } finally {
        if (bitmap) {
          try {
            bitmap.close();
          } catch {
            // Ignore.
          }
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshToken, mapKey]);
  return (
    <div
      onPointerDown={(e) => {
        e.stopPropagation();
        if (disabled) return;
        onSelect();
      }}
      style={{
        position: "relative",
        width: `${SOURCE_CARD_WIDTH}px`,
        flexShrink: 0,
        borderRadius: "6px",
        border: active ? "2px solid var(--accent-color)" : "1px solid var(--border-color)",
        background: "var(--bg-tertiary)",
        overflow: "hidden",
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled && !active ? 0.6 : 1,
        transition: "border-color 0.15s ease, opacity 0.15s ease",
        touchAction: "pan-y",
      }}
    >
      <canvas
        ref={canvasRef}
        style={{
          display: "block",
          width: "100%",
          height: `${SOURCE_CARD_HEIGHT}px`,
          background: "#000",
          pointerEvents: "none",
        }}
      />
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "1px",
          padding: "4px 6px",
          background: "var(--bg-secondary)",
          pointerEvents: "none",
        }}
      >
        <span
          style={{
            fontSize: "11px",
            color: "var(--text-primary)",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
            fontWeight: active ? 600 : 400,
          }}
          title={label}
        >
          {label}
        </span>
        <span
          style={{
            fontSize: "10px",
            color: "var(--text-tertiary)",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
            fontVariantNumeric: "tabular-nums",
          }}
          title={sublabel}
        >
          {sublabel}
        </span>
      </div>
    </div>
  );
};
interface SourceCardsProps {
  source: RecordSource;
  screens: ScreenInfo[];
  windows: WindowInfo[];
  cameras: CameraInfo[];
  selectedScreenId: string | null;
  selectedWindowId: string | null;
  selectedCameraId: string | null;
  isRecording: boolean;
  isZh: boolean;
  sourceRefreshToken: number;
  sourceStripRef: React.RefObject<HTMLDivElement | null>;
  showSourceLeftArrow: boolean;
  showSourceRightArrow: boolean;
  onSelectScreen: (id: string) => void;
  onSelectWindow: (id: string) => void;
  onSelectCamera: (id: string) => void;
  onScroll: () => void;
  scrollSourceStrip: (direction: "left" | "right") => void;
}
export const SourceCards: React.FC<SourceCardsProps> = ({ source, screens, windows, cameras, selectedScreenId, selectedWindowId, selectedCameraId, isRecording, isZh, sourceRefreshToken, sourceStripRef, showSourceLeftArrow, showSourceRightArrow, onSelectScreen, onSelectWindow, onSelectCamera, onScroll, scrollSourceStrip }) => {
  const isScreen = source === "screen";
  const isWindow = source === "window";
  const isCamera = source === "webcam";
  if (!isScreen && !isWindow && !isCamera) return null;
  const items: Array<{ id: string; label: string; sublabel: string }> = isScreen
    ? screens.map((s) => ({
        id: s.id,
        label: s.name,
        sublabel: `${s.width}×${s.height}${s.is_primary ? (isZh ? " · 主屏" : " · Primary") : ""}`,
      }))
    : isWindow
      ? windows.map((w) => ({
          id: w.id,
          label: w.app_name ?? (isZh ? "未知应用" : "Unknown App"),
          sublabel: `${w.title || (isZh ? "未命名窗口" : "Untitled")} · ${w.width}×${w.height}`,
        }))
      : cameras.map((c) => ({
          id: c.id,
          label: c.name,
          sublabel: c.width > 0 && c.height > 0 ? `${c.width}×${c.height}` : isZh ? "摄像头" : "Webcam",
        }));
  if (items.length === 0) return null;
  const selectedId = isScreen ? selectedScreenId : isWindow ? selectedWindowId : selectedCameraId;
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "6px",
        padding: "0 10px 4px 10px",
        flexShrink: 0,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          height: "28px",
          flexShrink: 0,
          gap: "8px",
        }}
      >
        <span
          style={{
            fontSize: "12px",
            fontWeight: 600,
            color: "var(--text-secondary)",
            letterSpacing: "0.5px",
            flexShrink: 0,
          }}
        >
          {isScreen ? (isZh ? "选择屏幕" : "Select Screen") : isWindow ? (isZh ? "选择窗口" : "Select Window") : isZh ? "选择摄像头" : "Select Webcam"}
        </span>
        <div style={{ display: "flex", alignItems: "center", gap: "4px", flexShrink: 0 }}>
          {showSourceLeftArrow && (
            <button
              onClick={() => scrollSourceStrip("left")}
              title={isZh ? "向左滚动" : "Scroll left"}
              style={{
                width: "24px",
                height: "24px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: "var(--bg-secondary)",
                border: "1px solid var(--border-color)",
                borderRadius: "5px",
                cursor: "pointer",
                color: "var(--text-secondary)",
                fontSize: "14px",
                flexShrink: 0,
                userSelect: "none",
              }}
            >
              <ChevronLeft size={13} />
            </button>
          )}
          <span
            style={{
              fontSize: "11px",
              color: "var(--text-tertiary)",
              fontVariantNumeric: "tabular-nums",
              minWidth: "16px",
              textAlign: "center",
              userSelect: "none",
            }}
          >
            {items.length}
          </span>
          {showSourceRightArrow && (
            <button
              onClick={() => scrollSourceStrip("right")}
              title={isZh ? "向右滚动" : "Scroll right"}
              style={{
                width: "24px",
                height: "24px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: "var(--bg-secondary)",
                border: "1px solid var(--border-color)",
                borderRadius: "5px",
                cursor: "pointer",
                color: "var(--text-secondary)",
                fontSize: "14px",
                flexShrink: 0,
                userSelect: "none",
              }}
            >
              <ChevronRight size={13} />
            </button>
          )}
        </div>
      </div>
      <div
        ref={sourceStripRef}
        onScroll={onScroll}
        className="screen-record-source-strip"
        style={{
          display: "flex",
          gap: "8px",
          overflowX: "auto",
          overflowY: "hidden",
        }}
      >
        {items.map((item) => {
          const active = selectedId === item.id;
          const mapKey = `${isScreen ? "screen" : isWindow ? "window" : "webcam"}:${item.id}`;
          const fetchFrame: (() => Promise<CapturedFrame>) | null = isScreen ? () => screenRecordCommands.captureScreenFrame(item.id, "jpeg") : isWindow ? () => screenRecordCommands.captureWindowFrame(item.id, "jpeg") : null;
          return fetchFrame ? (
            <CaptureSourceCard
              key={mapKey}
              mapKey={mapKey}
              label={item.label}
              sublabel={item.sublabel}
              active={active}
              disabled={isRecording}
              fetchFrame={fetchFrame}
              refreshToken={sourceRefreshToken}
              onSelect={() => {
                if (isRecording) return;
                if (isScreen) onSelectScreen(item.id);
                else if (isWindow) onSelectWindow(item.id);
                else onSelectCamera(item.id);
              }}
            />
          ) : (
            <div
              key={mapKey}
              onPointerDown={(e) => {
                e.stopPropagation();
                if (isRecording) return;
                onSelectCamera(item.id);
              }}
              style={{
                position: "relative",
                width: `${SOURCE_CARD_WIDTH}px`,
                flexShrink: 0,
                borderRadius: "6px",
                border: active ? "2px solid var(--accent-color)" : "1px solid var(--border-color)",
                background: "var(--bg-tertiary)",
                overflow: "hidden",
                cursor: isRecording ? "not-allowed" : "pointer",
                opacity: isRecording && !active ? 0.6 : 1,
                transition: "border-color 0.15s ease, opacity 0.15s ease",
                touchAction: "pan-y",
              }}
            >
              <div
                style={{
                  width: "100%",
                  height: `${SOURCE_CARD_HEIGHT}px`,
                  background: "#000",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "var(--text-tertiary)",
                  fontSize: "11px",
                }}
              >
                {isZh ? "摄像头" : "Webcam"}
              </div>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "1px",
                  padding: "4px 6px",
                  background: "var(--bg-secondary)",
                  pointerEvents: "none",
                }}
              >
                <span
                  style={{
                    fontSize: "11px",
                    color: "var(--text-primary)",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    fontWeight: active ? 600 : 400,
                  }}
                  title={item.label}
                >
                  {item.label}
                </span>
                <span
                  style={{
                    fontSize: "10px",
                    color: "var(--text-tertiary)",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    fontVariantNumeric: "tabular-nums",
                  }}
                  title={item.sublabel}
                >
                  {item.sublabel}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
export default SourceCards;
