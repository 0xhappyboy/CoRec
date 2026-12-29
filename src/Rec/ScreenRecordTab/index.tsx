import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MonitorPlay, FolderOpen, Trash2, Download } from "lucide-react";
import { RecordingControls } from "./components/RecordingControls";
import { SettingsPanel, type Option } from "./components/SettingsPanel";
import { PreviewPanel } from "./components/PreviewPanel";
import { SourceCards } from "./components/SourceCards";
import { HistoryStrip } from "./components/HistoryStrip";
import { overlayBtnStyle } from "./components/widgets";
import { useCaptureSources } from "./hooks/useCaptureSources";
import { useRecording } from "./hooks/useRecording";
import { useAudioLevelPolling, useRawCaptureLoop } from "./hooks/usePreviewLoop";
import { useHistory } from "./hooks/useHistory";
import { AUDIO_VOLUME_DEFAULT, HISTORY_CARD_SIZE, PREVIEW_MIN_FRAME_INTERVAL_MS, RecordedClip, ScreenRecordTabProps, AudioMode, CaptureBackend, VideoFps, VideoResolution } from "./types";
import { errorCapture, formatDuration, injectStripsStyles, loadPersistedRecordState, logCapture } from "./utils";
import { MediaContextMenu } from "../components/MediaContextMenu";
import { generalCommands } from "../../command/General";
import screenRecordCommands, { RecordSource, RawFrame } from "../../command/ScreenRecord";
import windowsCommands from "../../command/windows";
import { showDialog, DialogType } from "../../components/Dialog";
import { showToast, ToastType } from "../../components/Toast";
/**
 * Lower frame rate used by the main preview canvas while a recording is in progress.
 */
const RECORDING_PREVIEW_TARGET_FPS = 10;
/**
 * Thickness of the custom scrollbar thumb.
 */
const SCROLLBAR_THICKNESS = 5;
/**
 * Minimum length of the custom scrollbar thumb.
 */
const SCROLLBAR_MIN_LENGTH = 20;
export const ScreenRecordTab: React.FC<ScreenRecordTabProps> = ({ t, sessionId, language = "zh", togglePanel: _togglePanel }) => {
  const isZh = t("i18n") === "zh";
  /**
   * Initial recording state restored from `sessionStorage` (if any).
   */
  const restoredState = useMemo(() => loadPersistedRecordState(), []);
  // Base UI state (source selection, audio settings, misc)
  const [source, setSource] = useState<RecordSource>("screen");
  const [audioMode, setAudioMode] = useState<AudioMode>("both");
  const [microphoneVolume, setMicrophoneVolume] = useState<number>(AUDIO_VOLUME_DEFAULT);
  const [systemVolume, setSystemVolume] = useState<number>(AUDIO_VOLUME_DEFAULT);
  /**
   * Whether the microphone audio is currently muted by the user.
   */
  const [microphoneMuted, setMicrophoneMuted] = useState<boolean>(false);
  /**
   * Whether the system audio is currently muted by the user.
   */
  const [systemMuted, setSystemMuted] = useState<boolean>(false);
  const [fps, setFps] = useState<VideoFps>(30);
  const [resolution, setResolution] = useState<VideoResolution>("1080p");
  const [previewStream, setPreviewStream] = useState<MediaStream | null>(null);
  const [isRequestingStream, setIsRequestingStream] = useState<boolean>(false);
  const [clips, setClips] = useState<RecordedClip[]>([]);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [hoveredClipId, setHoveredClipId] = useState<string | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewStreamRef = useRef<MediaStream | null>(null);
  const sourceStripRef = useRef<HTMLDivElement>(null);
  const [showSourceLeftArrow, setShowSourceLeftArrow] = useState(false);
  const [showSourceRightArrow, setShowSourceRightArrow] = useState(false);
  const prevSourceRef = useRef<RecordSource>("screen");
  const capture = useCaptureSources(source);
  const recording = useRecording({
    source,
    effectiveRegion: capture.effectiveRegion,
    selectedScreenId: capture.selectedScreenId,
    selectedWindowId: capture.selectedWindowId,
    selectedCameraId: capture.selectedCameraId,
    fps,
    resolution,
    microphoneVolume,
    systemVolume,
    microphoneMuted,
    systemMuted,
    audioMode,
    backend: capture.backend,
    mouseFollowSize: capture.mouseFollowSize,
    isZh,
    restoredState,
    regionOverlayOpenRef: capture.regionOverlayOpenRef,
  });
  const { micLevel, systemLevel } = useAudioLevelPolling(true);
  const history = useHistory({ isZh, sessionId, t });
  /**
   * Custom scrollbar state for the outer vertical scroll container.
   * Follows the timeline's JS-rendered scrollbar pattern.
   */
  const outerScrollRef = useRef<HTMLDivElement>(null);
  const [outerScrollTop, setOuterScrollTop] = useState(0);
  const [outerThumbHeight, setOuterThumbHeight] = useState(0);
  const [outerTrackHeight, setOuterTrackHeight] = useState(0);
  const isDraggingOuterScrollbar = useRef(false);
  const outerScrollbarStartY = useRef(0);
  const outerScrollbarStartScrollTop = useRef(0);
  const outerScrollbarMoveRef = useRef<(e: MouseEvent) => void>(() => {});
  useEffect(() => {
    previewStreamRef.current = previewStream;
  }, [previewStream]);
  useEffect(() => {
    const video = previewVideoRef.current;
    if (!video) return;
    const effective = previewStream;
    if (effective) {
      try {
        video.srcObject = effective;
        video.muted = true;
        video.play().catch(() => {});
      } catch {}
    } else {
      try {
        video.srcObject = null;
      } catch {}
    }
  }, [previewStream]);
  /**
   * Inject the capture-source strip stylesheet once per mount.
   */
  useEffect(() => {
    injectStripsStyles();
  }, []);
  const releasePreviewStream = useCallback(() => {
    const stream = previewStreamRef.current;
    if (stream) {
      for (const track of stream.getTracks()) {
        try {
          track.stop();
        } catch {}
      }
    }
    previewStreamRef.current = null;
    setPreviewStream(null);
    const video = previewVideoRef.current;
    if (video) {
      try {
        video.srcObject = null;
      } catch {}
    }
  }, []);
  /**
   * Open the region‑selection overlay window.
   */
  const openRegionSelectOverlay = useCallback(async () => {
    try {
      logCapture("openRegionSelectOverlay: opening overlay");
      capture.regionOverlayOpenRef.current = true;
      await windowsCommands.openRegionSelectWindow();
    } catch (err) {
      errorCapture("openRegionSelectOverlay: failed", err);
      capture.regionOverlayOpenRef.current = false;
      showToast(ToastType.ERROR, "Failed to open region selector / 无法打开选区窗口");
    }
  }, [capture.regionOverlayOpenRef]);
  /**
   * When the capture source transitions INTO `"region"`, open the region‑selection overlay exactly once.
   */
  useEffect(() => {
    const prev = prevSourceRef.current;
    prevSourceRef.current = source;
    if (source === "region" && prev !== "region") {
      void openRegionSelectOverlay();
    }
  }, [source, openRegionSelectOverlay]);
  const mainRawFetcher = useMemo<(() => Promise<RawFrame>) | null>(() => {
    // console.log("[capture] mainRawFetcher recalc: source =", source, "selectedCameraId =", capture.selectedCameraId);
    if (source === "screen") {
      if (!capture.selectedScreenId) {
        logCapture("mainRawFetcher: source=screen but no screen selected");
        return null;
      }
      const id = capture.selectedScreenId;
      logCapture("mainRawFetcher: source=screen, id=", id);
      return () => screenRecordCommands.captureScreenFrameRaw(id);
    }
    if (source === "window") {
      if (!capture.selectedWindowId) {
        logCapture("mainRawFetcher: source=window but no window selected");
        return null;
      }
      const id = capture.selectedWindowId;
      const useWgc = capture.backend === "wgc" && capture.wgcAvailable && capture.currentOs === "windows";
      logCapture("mainRawFetcher: source=window, id=", id, "useWgc=", useWgc);
      if (useWgc) {
        return () => screenRecordCommands.wgcCaptureWindowFrameRaw(id);
      }
      return () => screenRecordCommands.captureWindowFrameRaw(id);
    }
    if (source === "webcam") {
      const id = capture.selectedCameraId;
      if (!id) {
        logCapture("mainRawFetcher: source=webcam but no camera selected");
        return null;
      }
      logCapture("mainRawFetcher: source=webcam, id=", id);
      return async () => {
        // console.log("[capture] calling captureWebcamFrameRaw id =", id);
        try {
          const frame = await screenRecordCommands.captureWebcamFrameRaw(id);
          // console.log("[capture] got webcam frame", frame.width, "x", frame.height, "bytes =", frame.data.length);
          return frame;
        } catch (e) {
          // console.error("[capture] captureWebcamFrameRaw FAILED", e);
          throw e;
        }
      };
    }
    if (source === "mouse-follow") {
      const size = capture.mouseFollowSize;
      logCapture("mainRawFetcher: source=mouse-follow, size=", size);
      return () => {
        const cursor = capture.globalCursorRef.current;
        if (!cursor) {
          return screenRecordCommands.captureScreenRectRaw(0, 0, Math.max(1, Math.round(size.width)), Math.max(1, Math.round(size.height)));
        }
        const halfW = Math.floor(size.width / 2);
        const halfH = Math.floor(size.height / 2);
        const x = cursor.x - halfW;
        const y = cursor.y - halfH;
        return screenRecordCommands.captureScreenRectRaw(Math.round(x), Math.round(y), Math.max(1, Math.round(size.width)), Math.max(1, Math.round(size.height)));
      };
    }
    // source === "region"
    const r = capture.effectiveRegion;
    logCapture("mainRawFetcher: source=", source, "rect=", r);
    return () => screenRecordCommands.captureScreenRectRaw(Math.round(r.x), Math.round(r.y), Math.max(1, Math.round(r.width)), Math.max(1, Math.round(r.height)));
  }, [source, capture.selectedScreenId, capture.selectedWindowId, capture.selectedCameraId, capture.effectiveRegion, capture.backend, capture.wgcAvailable, capture.currentOs, capture.mouseFollowSize, capture.globalCursorRef]);
  /**
   * Keep the main preview canvas live at all times.
   */
  const previewMinFrameIntervalMs = recording.isRecording ? Math.floor(1000 / RECORDING_PREVIEW_TARGET_FPS) : PREVIEW_MIN_FRAME_INTERVAL_MS;
  useRawCaptureLoop({
    canvasRef: previewCanvasRef,
    fetchFrame: mainRawFetcher,
    isActive: mainRawFetcher !== null,
    minFrameIntervalMs: previewMinFrameIntervalMs,
  });
  // Source strip scroll arrows
  const checkSourceStripScrollButtons = useCallback(() => {
    const el = sourceStripRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    setShowSourceLeftArrow(scrollLeft > 0);
    setShowSourceRightArrow(scrollWidth > clientWidth && scrollLeft + clientWidth < scrollWidth - 5);
  }, []);
  const scrollSourceStrip = (direction: "left" | "right") => {
    const el = sourceStripRef.current;
    if (!el) return;
    const scrollAmount = 148 + 8;
    el.scrollTo({
      left: el.scrollLeft + (direction === "left" ? -scrollAmount : scrollAmount),
      behavior: "smooth",
    });
    setTimeout(checkSourceStripScrollButtons, 200);
  };
  useEffect(() => {
    checkSourceStripScrollButtons();
    window.addEventListener("resize", checkSourceStripScrollButtons);
    return () => window.removeEventListener("resize", checkSourceStripScrollButtons);
  }, [checkSourceStripScrollButtons]);
  useEffect(() => {
    const timer = setTimeout(checkSourceStripScrollButtons, 50);
    return () => clearTimeout(timer);
  }, [capture.screens.length, capture.windows.length, capture.cameras.length, source, checkSourceStripScrollButtons]);
  // Cleanup on unmount
  useEffect(() => {
    return () => {
      releasePreviewStream();
      for (const clip of clips) {
        if (clip.previewUrl) {
          try {
            URL.revokeObjectURL(clip.previewUrl);
          } catch {}
        }
      }
    };
  }, []);
  /**
   * Outer vertical scrollbar metrics synchronization.
   */
  useEffect(() => {
    const el = outerScrollRef.current;
    if (!el) return;
    const updateMetrics = () => {
      const clientHeight = el.clientHeight;
      const scrollHeight = el.scrollHeight;
      const trackHeight = clientHeight;
      const thumbHeight = Math.max(Math.min((clientHeight / Math.max(scrollHeight, 1)) * trackHeight, trackHeight), SCROLLBAR_MIN_LENGTH);
      setOuterTrackHeight(trackHeight);
      setOuterThumbHeight(thumbHeight);
      setOuterScrollTop(el.scrollTop);
    };
    updateMetrics();
    const resizeObserver = new ResizeObserver(updateMetrics);
    resizeObserver.observe(el);
    const mutationObserver = new MutationObserver(updateMetrics);
    mutationObserver.observe(el, { childList: true, subtree: true, attributes: true });
    return () => {
      resizeObserver.disconnect();
      mutationObserver.disconnect();
    };
  }, [clips.length, history.historyItems.length, source]);
  /**
   * Sync outer scroll position on native scroll events.
   */
  const handleOuterScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    setOuterScrollTop(e.currentTarget.scrollTop);
  }, []);
  /**
   * Outer vertical scrollbar drag handlers.
   */
  const handleOuterScrollbarMouseMove = useCallback(
    (e: MouseEvent) => {
      if (!isDraggingOuterScrollbar.current) return;
      const container = outerScrollRef.current;
      if (!container) return;
      const deltaY = e.clientY - outerScrollbarStartY.current;
      const maxScrollTop = container.scrollHeight - container.clientHeight;
      const scrollableTrackHeight = Math.max(outerTrackHeight - outerThumbHeight, 0);
      if (scrollableTrackHeight <= 0) return;
      const scrollDelta = (deltaY / scrollableTrackHeight) * maxScrollTop;
      container.scrollTop = Math.max(0, Math.min(maxScrollTop, outerScrollbarStartScrollTop.current + scrollDelta));
    },
    [outerTrackHeight, outerThumbHeight],
  );
  useEffect(() => {
    outerScrollbarMoveRef.current = handleOuterScrollbarMouseMove;
  }, [handleOuterScrollbarMouseMove]);
  const handleOuterScrollbarMouseUp = useCallback(() => {
    isDraggingOuterScrollbar.current = false;
    document.removeEventListener("mousemove", outerScrollbarMoveRef.current);
    document.removeEventListener("mouseup", handleOuterScrollbarMouseUp);
  }, []);
  const handleOuterScrollbarMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    isDraggingOuterScrollbar.current = true;
    outerScrollbarStartY.current = e.clientY;
    outerScrollbarStartScrollTop.current = outerScrollRef.current?.scrollTop || 0;
    document.addEventListener("mousemove", outerScrollbarMoveRef.current);
    document.addEventListener("mouseup", handleOuterScrollbarMouseUp);
  }, []);
  // Dropdown options
  const sourceOptions = useMemo<Option<RecordSource>[]>(
    () => [
      { value: "screen", label: isZh ? "全屏" : "Full Screen" },
      { value: "window", label: isZh ? "窗口" : "Window" },
      { value: "region", label: isZh ? "选区" : "Region" },
      { value: "mouse-follow", label: isZh ? "跟随鼠标" : "Follow Mouse" },
      { value: "webcam", label: isZh ? "摄像头" : "Webcam" },
    ],
    [isZh],
  );
  const audioModeOptions = useMemo<Option<AudioMode>[]>(
    () => [
      { value: "microphone", label: isZh ? "仅麦克风" : "Microphone Only" },
      { value: "system", label: isZh ? "仅系统声音" : "System Only" },
      { value: "both", label: isZh ? "麦克风和系统声音" : "Mic + System" },
    ],
    [isZh],
  );
  const resolutionOptions = useMemo<Option<VideoResolution>[]>(
    () => [
      { value: "720p", label: "720p" },
      { value: "1080p", label: "1080p" },
      { value: "1440p", label: "1440p" },
      { value: "2160p", label: "2160p" },
    ],
    [],
  );
  /**
   * capture backend dropdown options.
   */
  const backendOptions = useMemo<Option<CaptureBackend>[]>(() => {
    const opts: Option<CaptureBackend>[] = [{ value: "gdi", label: "GDI" }];
    if (capture.wgcAvailable) {
      opts.push({ value: "wgc", label: "WGC" });
    }
    return opts;
  }, [capture.wgcAvailable]);
  /**
   * Mouse-follow size dropdown options.
   */
  const mouseFollowSizeOptions = useMemo<Option[]>(
    () => [
      { value: "320x240", label: "320x240 (4:3)" },
      { value: "480x268", label: "480x268 (16:9)" },
      { value: "480x360", label: "480x360 (4:3)" },
      { value: "640x360", label: "640x360 (16:9)" },
      { value: "640x480", label: "640x480 (4:3)" },
      { value: "848x480", label: "848x480 (16:9)" },
      { value: "1024x768", label: "1024x768 (4:3)" },
      { value: "1280x720", label: "1280x720 (16:9)" },
      { value: "960x960", label: "960x960 (1:1)" },
    ],
    [],
  );
  /**
   * Whether to show the backend selector.
   */
  const showBackendSelector = capture.currentOs === "windows" && capture.wgcAvailable && source === "window";
  /**
   * Whether to show the mouse-follow size selector.
   */
  const showMouseFollowSizeSelector = source === "mouse-follow";
  /**
   * The secondary options row is shown when either the backend selector or the mouse-follow size selector is active.
   */
  const showSecondaryOptionsRow = showBackendSelector || showMouseFollowSizeSelector;
  // Clip (legacy local list) helpers — preserved for behavior parity
  const handleOpenFolder = useCallback(
    async (clip: RecordedClip) => {
      if (!clip.filePath) {
        showToast(ToastType.WARNING, isZh ? "录制文件尚未保存到磁盘" : "Recording not saved to disk");
        return;
      }
      try {
        const result = await generalCommands.openExplorer(clip.filePath);
        if (!result.success) {
          showToast(ToastType.ERROR, result.message || (isZh ? "无法打开文件夹" : "Failed to open folder"));
        }
      } catch (err) {
        showToast(ToastType.ERROR, isZh ? "无法打开文件夹" : "Failed to open folder");
      }
    },
    [isZh],
  );
  const handleDownload = useCallback((clip: RecordedClip) => {
    if (!clip.previewUrl) return;
    const a = document.createElement("a");
    a.href = clip.previewUrl;
    a.download = clip.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }, []);
  const handleDelete = useCallback(
    (clip: RecordedClip) => {
      showDialog(
        DialogType.WARNING,
        isZh ? "删除" : "Delete",
        isZh ? "确定要删除这条录制记录吗？" : "Delete this recording?",
        () => {
          setClips((prev) => prev.filter((c) => c.id !== clip.id));
          if (clip.previewUrl) {
            try {
              URL.revokeObjectURL(clip.previewUrl);
            } catch {}
          }
          showToast(ToastType.SUCCESS, isZh ? "已删除" : "Deleted");
        },
        () => {},
        isZh ? "删除" : "Delete",
        isZh ? "取消" : "Cancel",
      );
    },
    [isZh],
  );
  return (
    <div style={{ display: "flex", flex: 1, minHeight: 0, flexDirection: "column", background: "var(--bg-secondary)", overflow: "hidden", position: "relative" }}>
      {/* Native scrollbar hidden; custom thumb rendered below */}
      <div ref={outerScrollRef} onScroll={handleOuterScroll} style={{ flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column", scrollbarWidth: "none", msOverflowStyle: "none" }}>
        <div style={{ display: "flex", flex: 1, minHeight: 0, flexDirection: "row" }}>
          {/* Left: settings panel (40%) */}
          <div style={{ width: "40%", flexShrink: 0, display: "flex", flexDirection: "column", borderRight: "1px solid var(--border-color)", overflowY: "auto" }}>
            <SourceCards source={source} screens={capture.screens} windows={capture.windows} cameras={capture.cameras} selectedScreenId={capture.selectedScreenId} selectedWindowId={capture.selectedWindowId} selectedCameraId={capture.selectedCameraId} isRecording={recording.isRecording} isZh={isZh} sourceRefreshToken={capture.sourceRefreshToken} sourceStripRef={sourceStripRef} showSourceLeftArrow={showSourceLeftArrow} showSourceRightArrow={showSourceRightArrow} onSelectScreen={capture.setSelectedScreenId} onSelectWindow={capture.setSelectedWindowId} onSelectCamera={capture.setSelectedCameraId} onScroll={checkSourceStripScrollButtons} scrollSourceStrip={scrollSourceStrip} />
            <SettingsPanel source={source} setSource={setSource} audioMode={audioMode} setAudioMode={setAudioMode} backend={capture.backend} setBackend={capture.setBackend} showBackendSelector={showBackendSelector} backendOptions={backendOptions} mouseFollowSizeKey={capture.mouseFollowSizeKey} setMouseFollowSizeKey={capture.setMouseFollowSizeKey} showMouseFollowSizeSelector={showMouseFollowSizeSelector} mouseFollowSizeOptions={mouseFollowSizeOptions} showSecondaryOptionsRow={showSecondaryOptionsRow} fps={fps} setFps={setFps} resolution={resolution} setResolution={setResolution} sourceOptions={sourceOptions} audioModeOptions={audioModeOptions} resolutionOptions={resolutionOptions} isRecording={recording.isRecording} isZh={isZh} onOpenRegionSelect={openRegionSelectOverlay} />
            <RecordingControls isRecording={recording.isRecording} isPaused={recording.isPaused} isStopping={recording.isStopping} elapsedMs={recording.elapsedMs} onToggleRecording={recording.handleToggleRecording} onTogglePause={() => void recording.togglePauseRecording()} onStop={() => void recording.stopRecording()} microphoneMuted={microphoneMuted} setMicrophoneMuted={setMicrophoneMuted} microphoneVolume={microphoneVolume} setMicrophoneVolume={setMicrophoneVolume} systemMuted={systemMuted} setSystemMuted={setSystemMuted} systemVolume={systemVolume} setSystemVolume={setSystemVolume} micLevel={micLevel} systemLevel={systemLevel} isZh={isZh} />
          </div>
          {/* Right: preview panel (60%) */}
          <div style={{ width: "60%", flexShrink: 0, display: "flex", flexDirection: "column" }}>
            <PreviewPanel previewStream={previewStream} source={source} mainRawFetcher={mainRawFetcher} previewVideoRef={previewVideoRef} previewCanvasRef={previewCanvasRef} isRequestingStream={isRequestingStream} isRecording={recording.isRecording} isPaused={recording.isPaused} effectiveRegion={capture.effectiveRegion} mouseFollowSize={capture.mouseFollowSize} isZh={isZh} />
          </div>
        </div>
        <div style={{ height: "6px", flexShrink: 0 }} />
      </div>
      {/* Custom vertical scrollbar thumb for the outer scroll container (only when overflowing) */}
      {outerScrollRef.current && outerScrollRef.current.scrollHeight > outerScrollRef.current.clientHeight && (
        <div
          style={{
            position: "absolute",
            right: 0,
            top: 0,
            width: `${SCROLLBAR_THICKNESS}px`,
            height: "100%",
            zIndex: 200,
            pointerEvents: "none",
            overflow: "hidden",
          }}
        >
          <div
            onMouseDown={handleOuterScrollbarMouseDown}
            style={{
              position: "absolute",
              top: `${(outerScrollTop / Math.max(outerScrollRef.current.scrollHeight - outerScrollRef.current.clientHeight, 1)) * Math.max(outerTrackHeight - outerThumbHeight, 0)}px`,
              width: `${SCROLLBAR_THICKNESS}px`,
              height: `${outerThumbHeight}px`,
              background: "var(--border-color)",
              borderRadius: "4px",
              pointerEvents: "auto",
              cursor: "pointer",
              transition: "background 0.2s",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = "var(--text-tertiary)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = "var(--border-color)";
            }}
          />
        </div>
      )}
      <style>{`
        @keyframes screen-record-pulse {
          0%   { transform: scale(1);   opacity: 0.85; }
          70%  { transform: scale(2.4); opacity: 0;    }
          100% { transform: scale(2.4); opacity: 0;    }
        }
        @keyframes screen-record-spin {
          from { transform: rotate(0deg); }
          to   { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
};
export default ScreenRecordTab;
