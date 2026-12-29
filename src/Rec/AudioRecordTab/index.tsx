import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { AudioWaveformPreview } from "./components/AudioWaveformPreview";
import { RecordingControls, SimpleAudioLevel } from "./components/RecordingControls";
import { SettingsPanel, type Option } from "./components/SettingsPanel";
import { AUDIO_LEVEL_POLL_INTERVAL_MS, AUDIO_VOLUME_DEFAULT, AudioRecordTabProps, AudioRecordHistoryView, RecordedAudioClip } from "./types";
import { formatDuration, getWaveformBars, rmsToMeterLevel, logAudioRecord, warnAudioRecord, errorAudioRecord } from "./utils";
import { AudioMode } from "../ScreenRecordTab/types";
import { useRealtimePcm } from "./hooks/useRealtimePcm";
import { generalCommands } from "../../command/General";
import screenRecordCommands from "../../command/ScreenRecord";
import { showDialog, DialogType } from "../../components/Dialog";
import { showToast, ToastType } from "../../components/Toast";
import { materialsPreviewCommands } from "../../command/MaterialsPreview";
const HISTORY_CARD_SIZE = 158;
/**
 * Thickness of the custom scrollbar thumb.
 */
const SCROLLBAR_THICKNESS = 5;
/**
 * Minimum length of the custom scrollbar thumb.
 */
const SCROLLBAR_MIN_LENGTH = 20;
/**
 * Generate a fresh task id for a new audio recording.
 */
const generateTaskId = (): string => {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
  } catch {
    // ignore
  }
  return `audio-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
};
export const AudioRecordTab: React.FC<AudioRecordTabProps> = ({ t, sessionId, language = "zh" }) => {
  const isZh = t("i18n") === "zh";
  const [audioMode, setAudioMode] = useState<AudioMode>("both");
  const [microphoneVolume, setMicrophoneVolume] = useState<number>(AUDIO_VOLUME_DEFAULT);
  const [systemVolume, setSystemVolume] = useState<number>(AUDIO_VOLUME_DEFAULT);
  const [microphoneMuted, setMicrophoneMuted] = useState<boolean>(false);
  const [systemMuted, setSystemMuted] = useState<boolean>(false);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [isStopping, setIsStopping] = useState<boolean>(false);
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const [micLevel, setMicLevel] = useState<SimpleAudioLevel>({ level: 0, active: false });
  const [systemLevel, setSystemLevel] = useState<SimpleAudioLevel>({ level: 0, active: false });
  const [clips, setClips] = useState<RecordedAudioClip[]>([]);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [hoveredClipId, setHoveredClipId] = useState<string | null>(null);
  const [historyItems, setHistoryItems] = useState<AudioRecordHistoryView[]>([]);
  const [isHistoryLoading, setIsHistoryLoading] = useState<boolean>(false);
  const [isHistoryBatchMode, setIsHistoryBatchMode] = useState<boolean>(false);
  const [selectedHistoryIds, setSelectedHistoryIds] = useState<Set<string>>(new Set());
  const [hoveredHistoryId, setHoveredHistoryId] = useState<string | null>(null);
  const [showHistoryLeftArrow, setShowHistoryLeftArrow] = useState(false);
  const [showHistoryRightArrow, setShowHistoryRightArrow] = useState(false);
  /**
   * Per-session material mapping cache: task_id -> material_id.
   */
  const [sessionMaterialMap, setSessionMaterialMap] = useState<Record<string, string>>({});
  /**
   * Task ids whose material registration is currently in flight.
   */
  const [registeringIds, setRegisteringIds] = useState<Set<string>>(new Set());
  const historyScrollRef = useRef<HTMLDivElement>(null);
  const audioRefs = useRef<Map<string, HTMLAudioElement>>(new Map());
  const [historyContextMenu, setHistoryContextMenu] = useState<{ x: number; y: number; item: AudioRecordHistoryView } | null>(null);
  /** Task id of the in-flight audio recording, if any. */
  const currentTaskIdRef = useRef<string | null>(null);
  const timerRef = useRef<number | null>(null);
  const elapsedStartRef = useRef<number>(0);
  const elapsedAccumRef = useRef<number>(0);
  /**
   * Custom scrollbar state for the outer vertical scroll container.
   */
  const outerScrollRef = useRef<HTMLDivElement>(null);
  const [outerScrollTop, setOuterScrollTop] = useState(0);
  const [outerThumbHeight, setOuterThumbHeight] = useState(0);
  const [outerTrackHeight, setOuterTrackHeight] = useState(0);
  const isDraggingOuterScrollbar = useRef(false);
  const outerScrollbarStartY = useRef(0);
  const outerScrollbarStartScrollTop = useRef(0);
  const outerScrollbarMoveRef = useRef<(e: MouseEvent) => void>(() => {});
  // --- Real-time PCM integration ---
  const enableMicPcm = audioMode === "microphone" || audioMode === "both";
  const enableSystemPcm = audioMode === "system" || audioMode === "both";
  const realtimePcm = useRealtimePcm({ enableMic: enableMicPcm, enableSystem: enableSystemPcm });
  const audioModeOptions = useMemo<Option<AudioMode>[]>(
    () => [
      { value: "microphone", label: isZh ? "仅麦克风" : "Microphone Only" },
      { value: "system", label: isZh ? "仅系统声音" : "System Only" },
      { value: "both", label: isZh ? "麦克风和系统声音" : "Mic + System" },
    ],
    [isZh],
  );
  // Reuse the screen-record audio-level commands directly.
  useEffect(() => {
    let disposed = false;
    let timer: number | null = null;
    const tick = async () => {
      if (disposed) return;
      try {
        const [mic, sys] = await Promise.all([screenRecordCommands.getMicrophoneAudioLevel().catch(() => null), screenRecordCommands.getSystemAudioLevel().catch(() => null)]);
        if (disposed) return;
        if (mic) {
          setMicLevel({ level: rmsToMeterLevel(mic.level), active: mic.active });
        }
        if (sys) {
          setSystemLevel({ level: rmsToMeterLevel(sys.level), active: sys.active });
        }
      } catch {
        // ignore
      }
      if (disposed) return;
      timer = window.setTimeout(tick, AUDIO_LEVEL_POLL_INTERVAL_MS);
    };
    void tick();
    return () => {
      disposed = true;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, []);
  const loadHistory = useCallback(async () => {
    setIsHistoryLoading(true);
    try {
      const items = await screenRecordCommands.listAudioRecords();
      const views: AudioRecordHistoryView[] = (items || []).map((item) => ({
        ...item,
        waveform_path: (item as any).waveform_path ?? null,
        waveformBars: getWaveformBars(item.task_id || item.output_path || String(item.started_at_unix)),
      }));
      setHistoryItems(views);
      logAudioRecord("loadHistory: loaded", views.length, "items");
    } catch (err) {
      errorAudioRecord("loadHistory failed:", err);
      showToast(ToastType.ERROR, isZh ? "加载录音历史失败" : "Failed to load recording history");
    } finally {
      setIsHistoryLoading(false);
    }
  }, [isZh]);
  /**
   * Refresh the per-session material mapping for every audio history task.
   */
  const reloadSessionMaterialMap = useCallback(async () => {
    if (!sessionId) {
      setSessionMaterialMap({});
      return;
    }
    try {
      const tasks = await screenRecordCommands.listAudioRecords();
      const entries = await Promise.all(
        (tasks || []).map(async (task) => {
          try {
            const materialId = await screenRecordCommands.getAudioRecordMaterialForSession(task.task_id, sessionId);
            return [task.task_id, materialId] as const;
          } catch {
            return [task.task_id, null] as const;
          }
        }),
      );
      const next: Record<string, string> = {};
      for (const [taskId, materialId] of entries) {
        if (materialId) next[taskId] = materialId;
      }
      setSessionMaterialMap(next);
    } catch (err) {
      errorAudioRecord("reloadSessionMaterialMap failed:", err);
    }
  }, [sessionId]);
  // Load the history once on mount.
  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);
  // Reload the session material mapping whenever the session changes or the
  // history list is refreshed.
  useEffect(() => {
    void reloadSessionMaterialMap();
  }, [reloadSessionMaterialMap, historyItems.length]);
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    let disposed = false;
    void (async () => {
      try {
        const fn = await listen("audio-record://history-refresh", () => {
          if (disposed) return;
          void loadHistory();
        });
        if (disposed) {
          fn();
        } else {
          unlisten = fn;
        }
      } catch (err) {
        warnAudioRecord("failed to listen for audio-record history refresh:", err);
      }
    })();
    return () => {
      disposed = true;
      if (unlisten) unlisten();
    };
  }, [loadHistory]);
  const startTimer = useCallback(() => {
    if (timerRef.current !== null) return;
    elapsedStartRef.current = performance.now();
    timerRef.current = window.setInterval(() => {
      const elapsed = elapsedAccumRef.current + (performance.now() - elapsedStartRef.current);
      setElapsedMs(elapsed);
    }, 100);
  }, []);
  const pauseTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    elapsedAccumRef.current += performance.now() - elapsedStartRef.current;
  }, []);
  const stopTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    elapsedAccumRef.current = 0;
    setElapsedMs(0);
  }, []);
  /**
   * Start a new audio recording via the backend `cmd_start_audio_record`.
   */
  const handleStartRecording = useCallback(async () => {
    if (isRecording) return;
    const taskId = generateTaskId();
    currentTaskIdRef.current = taskId;
    setElapsedMs(0);
    elapsedAccumRef.current = 0;
    try {
      await screenRecordCommands.startAudioRecord({
        task_id: taskId,
        record_audio: audioMode,
        microphone_volume: microphoneMuted ? 0 : microphoneVolume,
        system_volume: systemMuted ? 0 : systemVolume,
      });
      setIsRecording(true);
      setIsPaused(false);
      startTimer();
      showToast(ToastType.INFO, isZh ? "开始录音" : "Recording started");
    } catch (err) {
      currentTaskIdRef.current = null;
      errorAudioRecord("startAudioRecord failed:", err);
      showToast(ToastType.ERROR, isZh ? "开始录音失败" : "Failed to start recording");
    }
  }, [audioMode, isRecording, isZh, microphoneMuted, microphoneVolume, startTimer, systemMuted, systemVolume]);
  /**
   * Pause / resume the current audio recording.
   */
  const handleTogglePause = useCallback(async () => {
    if (!isRecording) return;
    if (!isPaused) {
      try {
        await screenRecordCommands.pauseAudioRecord();
        pauseTimer();
        setIsPaused(true);
      } catch (err) {
        errorAudioRecord("pauseAudioRecord failed:", err);
        showToast(ToastType.ERROR, isZh ? "暂停录音失败" : "Failed to pause recording");
      }
    } else {
      try {
        await screenRecordCommands.resumeAudioRecord({
          microphone_volume: microphoneMuted ? 0 : microphoneVolume,
          system_volume: systemMuted ? 0 : systemVolume,
        });
        startTimer();
        setIsPaused(false);
      } catch (err) {
        errorAudioRecord("resumeAudioRecord failed:", err);
        showToast(ToastType.ERROR, isZh ? "继续录音失败" : "Failed to resume recording");
      }
    }
  }, [isPaused, isRecording, isZh, microphoneMuted, microphoneVolume, pauseTimer, startTimer, systemMuted, systemVolume]);
  /**
   * Stop the current audio recording.
   */
  const handleStop = useCallback(async () => {
    if (!isRecording) return;
    setIsStopping(true);
    stopTimer();
    try {
      await screenRecordCommands.stopAudioRecord();
      setIsRecording(false);
      setIsPaused(false);
      showToast(ToastType.INFO, isZh ? "录音已停止" : "Recording stopped");
      // Give the backend finalize thread a moment, then refresh the list.
      setTimeout(() => {
        void loadHistory();
      }, 400);
    } catch (err) {
      errorAudioRecord("stopAudioRecord failed:", err);
      showToast(ToastType.ERROR, isZh ? "停止录音失败" : "Failed to stop recording");
    } finally {
      setIsStopping(false);
      currentTaskIdRef.current = null;
    }
  }, [isRecording, isZh, loadHistory, stopTimer]);
  const handleToggleRecording = useCallback(() => {
    if (isRecording) {
      void handleStop();
    } else {
      void handleStartRecording();
    }
  }, [handleStartRecording, handleStop, isRecording]);
  const handleOpenFolder = useCallback(
    async (clip: RecordedAudioClip) => {
      if (!clip.filePath) {
        showToast(ToastType.WARNING, isZh ? "录音文件尚未保存到磁盘" : "Recording not saved to disk");
        return;
      }
      try {
        const result = await generalCommands.openExplorer(clip.filePath);
        if (!result.success) {
          showToast(ToastType.ERROR, result.message || (isZh ? "无法打开文件夹" : "Failed to open folder"));
        }
      } catch {
        showToast(ToastType.ERROR, isZh ? "无法打开文件夹" : "Failed to open folder");
      }
    },
    [isZh],
  );
  const handleDownload = useCallback((clip: RecordedAudioClip) => {
    if (!clip.previewUrl) return;
    const a = document.createElement("a");
    a.href = clip.previewUrl;
    a.download = clip.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }, []);
  const handleDelete = useCallback(
    (clip: RecordedAudioClip) => {
      showDialog(
        DialogType.WARNING,
        isZh ? "删除" : "Delete",
        isZh ? "确定要删除这条录音记录吗？" : "Delete this recording?",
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
  const handleAddToTrack = useCallback(
    async (_clip: RecordedAudioClip) => {
      if (!sessionId) {
        showToast(ToastType.ERROR, isZh ? "请先打开一个会话" : "Please open a session first");
        return;
      }
      setIsSaving(true);
      setTimeout(() => {
        setIsSaving(false);
        showToast(ToastType.INFO, isZh ? "添加到轨道（占位）" : "Add to track (placeholder)");
      }, 400);
    },
    [isZh, sessionId],
  );
  const toggleHistoryBatchMode = useCallback(() => {
    setIsHistoryBatchMode((prev) => {
      const next = !prev;
      if (!next) {
        setSelectedHistoryIds(new Set());
      }
      return next;
    });
  }, []);
  const handleToggleHistorySelection = useCallback((id: string) => {
    setSelectedHistoryIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const handleHistorySelectAll = useCallback(() => {
    if (selectedHistoryIds.size === historyItems.length && historyItems.length > 0) {
      setSelectedHistoryIds(new Set());
    } else {
      setSelectedHistoryIds(new Set(historyItems.map((it) => it.task_id)));
    }
  }, [historyItems, selectedHistoryIds]);
  /**
   * Delete every selected persisted audio-record task via the backend, then
   * refresh the list.
   */
  const handleHistoryBatchDelete = useCallback(async () => {
    if (selectedHistoryIds.size === 0) return;
    const ids = Array.from(selectedHistoryIds);
    try {
      for (const id of ids) {
        await screenRecordCommands.deleteAudioRecord(id);
      }
      showToast(ToastType.SUCCESS, isZh ? "已删除选中录音" : "Selected recordings deleted");
    } catch (err) {
      errorAudioRecord("batch delete failed:", err);
      showToast(ToastType.ERROR, isZh ? "删除失败" : "Delete failed");
    }
    setSelectedHistoryIds(new Set());
    setIsHistoryBatchMode(false);
    setSessionMaterialMap((prev) => {
      const next = { ...prev };
      for (const id of ids) delete next[id];
      return next;
    });
    void loadHistory();
  }, [isZh, loadHistory, selectedHistoryIds]);
  const checkHistoryScrollButtons = useCallback(() => {
    const el = historyScrollRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    setShowHistoryLeftArrow(scrollLeft > 0);
    setShowHistoryRightArrow(scrollWidth > clientWidth && scrollLeft + clientWidth < scrollWidth - 5);
  }, []);
  // Recompute the scroll-arrow visibility whenever the list changes.
  useEffect(() => {
    checkHistoryScrollButtons();
  }, [historyItems, checkHistoryScrollButtons]);
  const scrollHistory = useCallback(
    (direction: "left" | "right") => {
      const el = historyScrollRef.current;
      if (!el) return;
      const scrollAmount = HISTORY_CARD_SIZE + 8;
      el.scrollTo({
        left: el.scrollLeft + (direction === "left" ? -scrollAmount : scrollAmount),
        behavior: "smooth",
      });
      setTimeout(checkHistoryScrollButtons, 200);
    },
    [checkHistoryScrollButtons],
  );
  const handleHistoryOpenDirectory = useCallback(
    async (item: AudioRecordHistoryView) => {
      const path = item.output_path || item.task_dir;
      if (!path) {
        showToast(ToastType.WARNING, isZh ? "目录不存在" : "Directory not found");
        return;
      }
      try {
        const result = await generalCommands.openExplorer(path);
        if (!result.success) {
          showToast(ToastType.ERROR, result.message || (isZh ? "无法打开文件夹" : "Failed to open folder"));
        }
      } catch {
        showToast(ToastType.ERROR, isZh ? "无法打开文件夹" : "Failed to open folder");
      }
    },
    [isZh],
  );
  /**
   * Delete a single persisted audio-record task via the backend, then refresh the list.
   */
  const handleHistoryDelete = useCallback(
    async (item: AudioRecordHistoryView) => {
      showDialog(
        DialogType.WARNING,
        isZh ? "删除" : "Delete",
        isZh ? "确定要删除这条录音记录吗？" : "Delete this recording?",
        () => {
          void (async () => {
            try {
              await screenRecordCommands.deleteAudioRecord(item.task_id);
              showToast(ToastType.SUCCESS, isZh ? "已删除" : "Deleted");
            } catch (err) {
              errorAudioRecord("deleteAudioRecord failed:", err);
              showToast(ToastType.ERROR, isZh ? "删除失败" : "Delete failed");
            }
            setSessionMaterialMap((prev) => {
              if (!(item.task_id in prev)) return prev;
              const next = { ...prev };
              delete next[item.task_id];
              return next;
            });
            void loadHistory();
          })();
        },
        () => {},
        isZh ? "删除" : "Delete",
        isZh ? "取消" : "Cancel",
      );
    },
    [isZh, loadHistory],
  );
  /**
   * Open the audio preview window for a history item.
   */
  const handleHistoryPreview = useCallback(
    async (item: AudioRecordHistoryView) => {
      if (!item.output_path || !item.output_exists) {
        showToast(ToastType.WARNING, isZh ? "录音文件不存在" : "Recording file not found");
        return;
      }
      try {
        if (materialsPreviewCommands?.openMaterialPreview) {
          const fileName = item.output_path.split(/[\\/]/).pop() ?? item.task_id;
          await materialsPreviewCommands.openMaterialPreview({
            id: item.task_id,
            name: fileName,
            file_path: item.output_path,
            type: "audio",
          });
          return;
        }
      } catch (err) {
        warnAudioRecord("openMaterialPreview failed, falling back to audio element:", err);
      }
      const el = audioRefs.current.get(item.task_id);
      if (el) {
        try {
          el.currentTime = 0;
          await el.play();
        } catch (err) {
          errorAudioRecord("audio preview play failed:", err);
          showToast(ToastType.ERROR, isZh ? "无法播放录音" : "Failed to play recording");
        }
      }
    },
    [isZh],
  );
  /**
   * Build the context-menu items for an audio history entry.
   */
  const getHistoryContextMenuItems = useCallback(
    (item: AudioRecordHistoryView) => {
      const hasOutput = !!item.output_path && item.output_exists;
      const isRegistered = !!sessionMaterialMap[item.task_id];
      const isRegistering = registeringIds.has(item.task_id);
      return [
        {
          id: "preview",
          label: t("videoEditor.preview") || (isZh ? "预览" : "Preview"),
          onClick: (): void => {
            void handleHistoryPreview(item);
          },
          disabled: !hasOutput,
        },
        {
          id: "openDirectory",
          label: t("videoEditor.openDirectory") || (isZh ? "打开目录" : "Open Directory"),
          onClick: () => void handleHistoryOpenDirectory(item),
        },
        {
          id: "divider1",
          label: "",
          onClick: () => {},
          divider: true,
        },
        {
          id: "delete",
          label: t("videoEditor.delete") || (isZh ? "删除" : "Delete"),
          onClick: () => void handleHistoryDelete(item),
        },
      ];
    },
    [isZh, sessionId, sessionMaterialMap, registeringIds, t, handleHistoryPreview, handleHistoryOpenDirectory, handleHistoryDelete],
  );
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
  }, [clips.length, historyItems.length]);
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
  return (
    <div style={{ display: "flex", flex: 1, minHeight: 0, flexDirection: "column", background: "var(--bg-secondary)", overflow: "hidden", position: "relative" }}>
      {/* Native scrollbar hidden; custom thumb rendered below */}
      <div ref={outerScrollRef} onScroll={handleOuterScroll} style={{ flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column", scrollbarWidth: "none", msOverflowStyle: "none" }}>
        <div style={{ display: "flex", flex: 1, minHeight: 0, flexDirection: "row" }}>
          {/* Left: settings panel (40%) */}
          <div style={{ width: "40%", flexShrink: 0, display: "flex", flexDirection: "column", borderRight: "1px solid var(--border-color)", overflowY: "auto" }}>
            <SettingsPanel audioMode={audioMode} setAudioMode={setAudioMode} audioModeOptions={audioModeOptions} isRecording={isRecording} isZh={isZh} />
            <RecordingControls isRecording={isRecording} isPaused={isPaused} isStopping={isStopping} elapsedMs={elapsedMs} onToggleRecording={handleToggleRecording} onTogglePause={handleTogglePause} onStop={handleStop} microphoneMuted={microphoneMuted} setMicrophoneMuted={setMicrophoneMuted} microphoneVolume={microphoneVolume} setMicrophoneVolume={setMicrophoneVolume} systemMuted={systemMuted} setSystemMuted={setSystemMuted} systemVolume={systemVolume} setSystemVolume={setSystemVolume} micLevel={micLevel} systemLevel={systemLevel} isZh={isZh} />
          </div>
          {/* Right: waveform preview (60%) */}
          <div style={{ width: "60%", flexShrink: 0, display: "flex", flexDirection: "column" }}>
            <AudioWaveformPreview isRecording={isRecording} isPaused={isPaused} isStopping={isStopping} micLive={realtimePcm.micLive} systemLive={realtimePcm.systemLive} micBuffer={realtimePcm.micBuffer} micWriteIndex={realtimePcm.micWriteIndex} micCount={realtimePcm.micCount} systemBuffer={realtimePcm.systemBuffer} systemWriteIndex={realtimePcm.systemWriteIndex} systemCount={realtimePcm.systemCount} sampleRate={realtimePcm.sampleRate} isZh={isZh} />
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
        @keyframes audio-record-spin {
          from { transform: rotate(0deg); }
          to   { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
};
export default AudioRecordTab;
