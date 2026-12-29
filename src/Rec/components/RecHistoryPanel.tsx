import React, { useState, useEffect, useCallback, useRef } from "react";
import { X, ClipboardList, Trash2, RefreshCw, Loader2, Eye, FolderOpen, ChevronLeft, ChevronRight } from "lucide-react";
import { convertFileSrc } from "@tauri-apps/api/core";
import screenRecordCommands from "../../command/ScreenRecord";
import { generalCommands } from "../../command/General";
import { showDialog, DialogType } from "../../components/Dialog";
import { showToast, ToastType } from "../../components/Toast";
import { AudioRecordHistoryView } from "../AudioRecordTab/types";
import { getWaveformBars } from "../AudioRecordTab/utils";
import { ScreenRecordHistoryView } from "../ScreenRecordTab/types";
import { formatDurationMs } from "../ScreenRecordTab/utils";
import { CheckSquareIcon, SquareCheckIcon, overlayBtnStyle } from "../ScreenRecordTab/components/widgets";
import CommonContextMenu, { CommonContextMenuItem } from "../../components/CommonContextMenu";
import { materialsPreviewCommands } from "../../command/MaterialsPreview";
interface RecHistoryPanelProps {
  isOpen: boolean;
  onClose: () => void;
  activeTab: "screen" | "audio";
  onTabChange: (tab: "screen" | "audio") => void;
  t: (key: string, params?: any) => string;
}
/** Height of the waveform thumbnail on audio history cards. */
const AUDIO_WAVEFORM_HEIGHT = 44;
/** Max height of the audio history list area. */
const AUDIO_LIST_MAX_HEIGHT = 260;
export const RecHistoryPanel: React.FC<RecHistoryPanelProps> = ({ isOpen, onClose, activeTab, onTabChange, t }) => {
  const isZh = t("i18n") === "zh";
  // Screen history state
  const [screenItems, setScreenItems] = useState<ScreenRecordHistoryView[]>([]);
  const [screenLoading, setScreenLoading] = useState(false);
  const [screenBatchMode, setScreenBatchMode] = useState(false);
  const [screenSelectedIds, setScreenSelectedIds] = useState<Set<string>>(new Set());
  const [hoveredScreenId, setHoveredScreenId] = useState<string | null>(null);
  const screenVideoRefs = useRef<Map<string, HTMLVideoElement>>(new Map());
  const screenHoverTimerRef = useRef<number | null>(null);
  // Audio history state
  const [audioItems, setAudioItems] = useState<AudioRecordHistoryView[]>([]);
  const [audioLoading, setAudioLoading] = useState(false);
  const [audioBatchMode, setAudioBatchMode] = useState(false);
  const [audioSelectedIds, setAudioSelectedIds] = useState<Set<string>>(new Set());
  const audioRefs = useRef<Map<string, HTMLAudioElement>>(new Map());
  // Add state for context menus
  const [screenContextMenu, setScreenContextMenu] = useState<{ x: number; y: number; item: ScreenRecordHistoryView } | null>(null);
  const [audioContextMenu, setAudioContextMenu] = useState<{ x: number; y: number; item: AudioRecordHistoryView } | null>(null);
  const loadScreenHistory = useCallback(async () => {
    setScreenLoading(true);
    try {
      const items = await screenRecordCommands.listScreenRecords();
      const views: ScreenRecordHistoryView[] = (items || [])
        .filter((it) => it.output_exists)
        .map((item) => ({
          ...item,
          thumbnailUrl: item.thumbnail_path ? convertFileSrc(item.thumbnail_path) : "",
        }));
      setScreenItems(views);
    } catch (err) {
      showToast(ToastType.ERROR, isZh ? "加载录屏历史失败" : "Failed to load screen recordings");
    } finally {
      setScreenLoading(false);
    }
  }, [isZh]);
  const loadAudioHistory = useCallback(async () => {
    setAudioLoading(true);
    try {
      const items = await screenRecordCommands.listAudioRecords();
      const views: AudioRecordHistoryView[] = (items || [])
        .filter((it) => it.output_exists)
        .map((item) => ({
          ...item,
          waveform_path: (item as any).waveform_path ?? null,
          waveformBars: getWaveformBars(item.task_id || item.output_path || String(item.started_at_unix)),
        }));
      setAudioItems(views);
    } catch (err) {
      showToast(ToastType.ERROR, isZh ? "加载录音历史失败" : "Failed to load audio recordings");
    } finally {
      setAudioLoading(false);
    }
  }, [isZh]);
  useEffect(() => {
    if (isOpen) {
      loadScreenHistory();
      loadAudioHistory();
    }
  }, [isOpen, loadScreenHistory, loadAudioHistory]);
  // Cleanup screen preview videos on unmount
  useEffect(() => {
    return () => {
      if (screenHoverTimerRef.current !== null) {
        window.clearTimeout(screenHoverTimerRef.current);
      }
      screenVideoRefs.current.forEach((video) => {
        try {
          video.pause();
          video.currentTime = 0;
        } catch {}
      });
      screenVideoRefs.current.clear();
    };
  }, []);
  const handleScreenPreview = async (item: ScreenRecordHistoryView) => {
    if (!item.output_path) return;
    try {
      await materialsPreviewCommands.openMaterialPreview({
        id: item.task_id,
        name: item.task_id,
        file_path: item.output_path,
        type: "video",
      });
    } catch (err) {
      showToast(ToastType.ERROR, isZh ? "预览失败" : "Preview failed");
    }
  };
  const handleAudioPreview = async (item: AudioRecordHistoryView) => {
    if (!item.output_path) return;
    try {
      await materialsPreviewCommands.openMaterialPreview({
        id: item.task_id,
        name: item.task_id,
        file_path: item.output_path,
        type: "audio",
      });
    } catch (err) {
      showToast(ToastType.ERROR, isZh ? "预览失败" : "Preview failed");
    }
  };
  const handleOpenDirectory = async (path: string | null) => {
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
  };
  const handleDeleteScreen = (item: ScreenRecordHistoryView) => {
    showDialog(
      DialogType.WARNING,
      isZh ? "删除" : "Delete",
      isZh ? "确定要删除这条录屏记录吗？" : "Delete this screen recording?",
      async () => {
        try {
          await screenRecordCommands.deleteScreenRecord(item.task_id);
          showToast(ToastType.SUCCESS, isZh ? "已删除" : "Deleted");
          loadScreenHistory();
        } catch (err) {
          showToast(ToastType.ERROR, isZh ? "删除失败" : "Delete failed");
        }
      },
      () => {},
      isZh ? "删除" : "Delete",
      isZh ? "取消" : "Cancel",
    );
  };
  const handleDeleteAudio = (item: AudioRecordHistoryView) => {
    showDialog(
      DialogType.WARNING,
      isZh ? "删除" : "Delete",
      isZh ? "确定要删除这条录音记录吗？" : "Delete this audio recording?",
      async () => {
        try {
          await screenRecordCommands.deleteAudioRecord(item.task_id);
          showToast(ToastType.SUCCESS, isZh ? "已删除" : "Deleted");
          loadAudioHistory();
        } catch (err) {
          showToast(ToastType.ERROR, isZh ? "删除失败" : "Delete failed");
        }
      },
      () => {},
      isZh ? "删除" : "Delete",
      isZh ? "取消" : "Cancel",
    );
  };
  const handleBatchDeleteScreen = async () => {
    if (screenSelectedIds.size === 0) return;
    const ids = Array.from(screenSelectedIds);
    try {
      for (const id of ids) {
        await screenRecordCommands.deleteScreenRecord(id);
      }
      showToast(ToastType.SUCCESS, isZh ? "已删除选中项" : "Selected items deleted");
      setScreenSelectedIds(new Set());
      setScreenBatchMode(false);
      loadScreenHistory();
    } catch (err) {
      showToast(ToastType.ERROR, isZh ? "删除失败" : "Delete failed");
    }
  };
  const handleBatchDeleteAudio = async () => {
    if (audioSelectedIds.size === 0) return;
    const ids = Array.from(audioSelectedIds);
    try {
      for (const id of ids) {
        await screenRecordCommands.deleteAudioRecord(id);
      }
      showToast(ToastType.SUCCESS, isZh ? "已删除选中项" : "Selected items deleted");
      setAudioSelectedIds(new Set());
      setAudioBatchMode(false);
      loadAudioHistory();
    } catch (err) {
      showToast(ToastType.ERROR, isZh ? "删除失败" : "Delete failed");
    }
  };
  const toggleScreenSelection = (id: string) => {
    setScreenSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const toggleAudioSelection = (id: string) => {
    setAudioSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const selectAllScreen = () => {
    if (screenSelectedIds.size === screenItems.length && screenItems.length > 0) {
      setScreenSelectedIds(new Set());
    } else {
      setScreenSelectedIds(new Set(screenItems.map((it) => it.task_id)));
    }
  };
  const selectAllAudio = () => {
    if (audioSelectedIds.size === audioItems.length && audioItems.length > 0) {
      setAudioSelectedIds(new Set());
    } else {
      setAudioSelectedIds(new Set(audioItems.map((it) => it.task_id)));
    }
  };
  // Screen card hover preview handlers (1:1 with HistoryStrip)
  const handleScreenCardEnter = useCallback((item: ScreenRecordHistoryView) => {
    if (screenHoverTimerRef.current !== null) {
      window.clearTimeout(screenHoverTimerRef.current);
      screenHoverTimerRef.current = null;
    }
    setHoveredScreenId(item.task_id);
    const isVideoReady = !!item.output_path && item.output_exists;
    if (!isVideoReady) return;
    screenHoverTimerRef.current = window.setTimeout(() => {
      const video = screenVideoRefs.current.get(item.task_id);
      if (video) {
        try {
          video.currentTime = 0;
          video.muted = true;
          void video.play().catch(() => {});
        } catch {}
      }
      screenHoverTimerRef.current = null;
    }, 50);
  }, []);
  const handleScreenCardLeave = useCallback((item: ScreenRecordHistoryView) => {
    if (screenHoverTimerRef.current !== null) {
      window.clearTimeout(screenHoverTimerRef.current);
      screenHoverTimerRef.current = null;
    }
    setHoveredScreenId((prev) => (prev === item.task_id ? null : prev));
    const video = screenVideoRefs.current.get(item.task_id);
    if (video) {
      try {
        video.pause();
        video.currentTime = 0;
      } catch {}
    }
  }, []);
  // Build screen context menu items
  const getScreenContextMenuItems = useCallback(
    (item: ScreenRecordHistoryView): CommonContextMenuItem[] => {
      const hasOutput = !!item.output_path && item.output_exists;
      const items: CommonContextMenuItem[] = [
        {
          id: "preview",
          label: t("videoEditor.preview") || (isZh ? "预览" : "Preview"),
          disabled: !hasOutput,
        },
        {
          id: "openDirectory",
          label: t("videoEditor.openDirectory") || (isZh ? "打开目录" : "Open Directory"),
        },
        {
          id: "divider1",
          label: "",
          divider: true,
        },
        {
          id: "delete",
          label: t("videoEditor.delete") || (isZh ? "删除" : "Delete"),
          danger: true,
        },
      ];
      return items;
    },
    [isZh, t],
  );
  // Build audio context menu items
  const getAudioContextMenuItems = useCallback(
    (item: AudioRecordHistoryView): CommonContextMenuItem[] => {
      const hasOutput = !!item.output_path && item.output_exists;
      const items: CommonContextMenuItem[] = [
        {
          id: "preview",
          label: t("videoEditor.preview") || (isZh ? "预览" : "Preview"),
          disabled: !hasOutput,
        },
        {
          id: "openDirectory",
          label: t("videoEditor.openDirectory") || (isZh ? "打开目录" : "Open Directory"),
        },
        {
          id: "divider1",
          label: "",
          divider: true,
        },
        {
          id: "delete",
          label: t("videoEditor.delete") || (isZh ? "删除" : "Delete"),
          danger: true,
        },
      ];
      return items;
    },
    [isZh, t],
  );
  if (!isOpen) return null;
  const isScreenTab = activeTab === "screen";
  return (
    <div
      style={{
        position: "absolute",
        top: 0,
        right: 0,
        bottom: 0,
        width: "360px",
        background: "var(--bg-primary)",
        borderLeft: "1px solid var(--border-color)",
        zIndex: 1000,
        display: "flex",
        flexDirection: "column",
        boxShadow: "-4px 0 16px rgba(0,0,0,0.15)",
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "10px 14px",
          borderBottom: "1px solid var(--border-color)",
          background: "var(--bg-secondary)",
          flexShrink: 0,
        }}
      >
        <h3 style={{ margin: 0, fontSize: "13px", fontWeight: 600, color: "var(--text-primary)" }}>{isZh ? "录制历史" : "Recording History"}</h3>
        <button
          onClick={onClose}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "3px",
            background: "transparent",
            border: "none",
            borderRadius: "4px",
            color: "var(--text-secondary)",
            cursor: "pointer",
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = "var(--hover-bg)";
            e.currentTarget.style.color = "var(--text-primary)";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = "transparent";
            e.currentTarget.style.color = "var(--text-secondary)";
          }}
        >
          <X size={14} />
        </button>
      </div>
      {/* Tabs */}
      <div
        style={{
          display: "flex",
          borderBottom: "1px solid var(--border-color)",
          background: "var(--bg-secondary)",
          flexShrink: 0,
        }}
      >
        {(["screen", "audio"] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => onTabChange(tab)}
            style={{
              flex: 1,
              padding: "8px 12px",
              background: "transparent",
              border: "none",
              borderBottom: activeTab === tab ? "2px solid var(--accent-color)" : "2px solid transparent",
              color: activeTab === tab ? "var(--accent-color)" : "var(--text-secondary)",
              fontSize: "12px",
              fontWeight: 500,
              cursor: "pointer",
              transition: "color 0.15s, border-color 0.15s",
            }}
          >
            {tab === "screen" ? (isZh ? "录屏历史" : "Screen Recordings") : isZh ? "录音历史" : "Audio Recordings"}
          </button>
        ))}
      </div>
      {/* Toolbar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "6px 12px",
          borderBottom: "1px solid var(--border-color)",
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "3px" }}>
          <button
            onClick={() => {
              if (isScreenTab) {
                setScreenBatchMode(!screenBatchMode);
                setScreenSelectedIds(new Set());
              } else {
                setAudioBatchMode(!audioBatchMode);
                setAudioSelectedIds(new Set());
              }
            }}
            title={isZh ? "批量操作" : "Batch operations"}
            style={{
              width: "24px",
              height: "24px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: (isScreenTab ? screenBatchMode : audioBatchMode) ? "var(--hover-bg)" : "transparent",
              border: "none",
              borderRadius: "4px",
              cursor: "pointer",
              color: (isScreenTab ? screenBatchMode : audioBatchMode) ? "var(--accent-color)" : "var(--text-secondary)",
            }}
          >
            <ClipboardList size={12} />
          </button>
          {(isScreenTab ? screenBatchMode : audioBatchMode) && (
            <>
              <button
                onClick={isScreenTab ? selectAllScreen : selectAllAudio}
                title={isZh ? "全选" : "Select all"}
                style={{
                  width: "24px",
                  height: "24px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  background: "transparent",
                  border: "none",
                  borderRadius: "4px",
                  cursor: "pointer",
                  color: "var(--text-secondary)",
                }}
              >
                {(isScreenTab ? screenSelectedIds.size === screenItems.length : audioSelectedIds.size === audioItems.length) && (isScreenTab ? screenItems.length : audioItems.length) > 0 ? <CheckSquareIcon size={12} /> : <SquareCheckIcon size={12} />}
              </button>
              <button
                onClick={isScreenTab ? handleBatchDeleteScreen : handleBatchDeleteAudio}
                disabled={(isScreenTab ? screenSelectedIds.size : audioSelectedIds.size) === 0}
                title={isZh ? "删除选中" : "Delete selected"}
                style={{
                  width: "24px",
                  height: "24px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  background: "transparent",
                  border: "none",
                  borderRadius: "4px",
                  cursor: (isScreenTab ? screenSelectedIds.size : audioSelectedIds.size) === 0 ? "not-allowed" : "pointer",
                  color: (isScreenTab ? screenSelectedIds.size : audioSelectedIds.size) === 0 ? "var(--text-tertiary)" : "#ef4444",
                  opacity: (isScreenTab ? screenSelectedIds.size : audioSelectedIds.size) === 0 ? 0.4 : 1,
                }}
              >
                <Trash2 size={12} />
              </button>
              <span
                style={{
                  fontSize: "11px",
                  color: "var(--text-secondary)",
                  marginLeft: "3px",
                }}
              >
                {isScreenTab ? screenSelectedIds.size : audioSelectedIds.size}
              </span>
            </>
          )}
        </div>
        <button
          onClick={isScreenTab ? loadScreenHistory : loadAudioHistory}
          disabled={isScreenTab ? screenLoading : audioLoading}
          title={isZh ? "刷新" : "Refresh"}
          style={{
            width: "24px",
            height: "24px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "transparent",
            border: "none",
            borderRadius: "4px",
            cursor: "pointer",
            color: "var(--text-secondary)",
          }}
        >
          <RefreshCw
            size={12}
            style={{
              animation: (isScreenTab ? screenLoading : audioLoading) ? "spin 1s linear infinite" : "none",
            }}
          />
        </button>
      </div>
      {/* Content */}
      <div
        style={{
          flex: 1,
          overflowY: "auto",
          padding: "10px",
        }}
      >
        {isScreenTab ? (
          /* ===== Screen history: 1:1 copy of HistoryStrip card ===== */
          screenLoading ? (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: "32px", color: "var(--text-tertiary)" }}>
              <Loader2 size={20} style={{ animation: "spin 1s linear infinite" }} />
            </div>
          ) : screenItems.length === 0 ? (
            <div style={{ textAlign: "center", padding: "32px", color: "var(--text-tertiary)", fontSize: "12px" }}>{isZh ? "暂无录屏记录" : "No screen recordings"}</div>
          ) : (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(2, 1fr)",
                gap: "8px",
              }}
            >
              {screenItems.map((item) => {
                const isSelected = screenSelectedIds.has(item.task_id);
                const isHovered = hoveredScreenId === item.task_id;
                const isVideoReady = !!item.output_path && item.output_exists;
                const previewVideoSrc = isVideoReady && item.output_path ? convertFileSrc(item.output_path) : "";
                return (
                  <div
                    key={item.task_id}
                    onClick={() => {
                      if (screenBatchMode) toggleScreenSelection(item.task_id);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (screenBatchMode) return;
                      setScreenContextMenu({ x: e.clientX, y: e.clientY, item });
                    }}
                    onMouseEnter={() => handleScreenCardEnter(item)}
                    onMouseLeave={() => handleScreenCardLeave(item)}
                    style={{
                      position: "relative",
                      width: "100%",
                      aspectRatio: "1 / 1",
                      borderRadius: "5px",
                      border: isSelected ? "1px solid var(--accent-color)" : "1px solid var(--border-color)",
                      background: "var(--bg-secondary)",
                      overflow: "hidden",
                      cursor: screenBatchMode ? "pointer" : "default",
                      touchAction: "manipulation",
                    }}
                  >
                    {/* Video element for hover preview */}
                    {previewVideoSrc && (
                      <video
                        ref={(el) => {
                          if (el) {
                            screenVideoRefs.current.set(item.task_id, el);
                          } else {
                            screenVideoRefs.current.delete(item.task_id);
                          }
                        }}
                        src={previewVideoSrc}
                        muted
                        playsInline
                        preload="metadata"
                        style={{
                          position: "absolute",
                          inset: 0,
                          width: "100%",
                          height: "100%",
                          objectFit: "cover",
                          background: "#000",
                          zIndex: 1,
                          pointerEvents: "none",
                        }}
                      />
                    )}
                    {/* Thumbnail fallback */}
                    {!previewVideoSrc && item.thumbnailUrl && (
                      <div
                        style={{
                          position: "absolute",
                          inset: 0,
                          backgroundImage: `url(${item.thumbnailUrl})`,
                          backgroundSize: "cover",
                          backgroundPosition: "center",
                          backgroundRepeat: "no-repeat",
                          zIndex: 1,
                          pointerEvents: "none",
                        }}
                      />
                    )}
                    {/* Batch checkbox */}
                    {screenBatchMode && (
                      <div
                        style={{
                          position: "absolute",
                          top: "3px",
                          left: "3px",
                          zIndex: 10,
                          pointerEvents: "auto",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          e.preventDefault();
                          toggleScreenSelection(item.task_id);
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => {}}
                          style={{
                            width: "14px",
                            height: "14px",
                            cursor: "pointer",
                            accentColor: "var(--accent-color)",
                            opacity: 0.9,
                            pointerEvents: "none",
                          }}
                        />
                      </div>
                    )}
                    {/* Hover overlay with action buttons */}
                    {isHovered && !screenBatchMode && (
                      <div
                        style={{
                          position: "absolute",
                          inset: 0,
                          zIndex: 4,
                          background: "linear-gradient(to top, rgba(0,0,0,0.75) 0%, rgba(0,0,0,0.15) 45%, rgba(0,0,0,0) 100%)",
                          display: "flex",
                          flexDirection: "column",
                          justifyContent: "flex-end",
                          pointerEvents: "none",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: "3px",
                            padding: "5px",
                            pointerEvents: "auto",
                          }}
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleScreenPreview(item);
                            }}
                            title={isZh ? "预览" : "Preview"}
                            style={{ ...overlayBtnStyle, width: "20px", height: "20px" }}
                          >
                            <Eye size={11} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleOpenDirectory(item.task_dir);
                            }}
                            title={isZh ? "打开目录" : "Open Directory"}
                            style={{ ...overlayBtnStyle, width: "20px", height: "20px" }}
                          >
                            <FolderOpen size={11} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteScreen(item);
                            }}
                            title={isZh ? "删除" : "Delete"}
                            style={{ ...overlayBtnStyle, width: "20px", height: "20px", color: "#ef4444" }}
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>
                      </div>
                    )}
                    {/* Duration badge */}
                    <div
                      style={{
                        position: "absolute",
                        bottom: "3px",
                        right: "3px",
                        background: "rgba(0,0,0,0.75)",
                        color: "#fff",
                        fontSize: "9px",
                        padding: "1px 5px",
                        borderRadius: "2px",
                        fontFamily: "monospace",
                        fontWeight: 500,
                        letterSpacing: "0.2px",
                        pointerEvents: "none",
                        zIndex: 5,
                      }}
                    >
                      {formatDurationMs(item.recorded_duration_ms)}
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : /* ===== Audio history: 1:1 copy of AudioHistoryStrip card ===== */
        audioLoading ? (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: "32px", color: "var(--text-tertiary)" }}>
            <Loader2 size={20} style={{ animation: "spin 1s linear infinite" }} />
          </div>
        ) : audioItems.length === 0 ? (
          <div style={{ textAlign: "center", padding: "32px", color: "var(--text-tertiary)", fontSize: "12px" }}>{isZh ? "暂无录音记录" : "No audio recordings"}</div>
        ) : (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "6px",
              maxHeight: `${AUDIO_LIST_MAX_HEIGHT + 200}px`,
              overflowY: "auto",
              overflowX: "hidden",
            }}
          >
            {audioItems.map((item) => {
              const isSelected = audioSelectedIds.has(item.task_id);
              const isAudioReady = !!item.output_path && item.output_exists;
              const previewAudioSrc = isAudioReady && item.output_path ? convertFileSrc(item.output_path) : "";
              const waveformSrc = item.waveform_path ? convertFileSrc(item.waveform_path) : "";
              return (
                <div
                  key={item.task_id}
                  onClick={() => {
                    if (audioBatchMode) toggleAudioSelection(item.task_id);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (audioBatchMode) return;
                    setAudioContextMenu({ x: e.clientX, y: e.clientY, item });
                  }}
                  style={{
                    position: "relative",
                    display: "flex",
                    flexDirection: "column",
                    flexShrink: 0,
                    borderRadius: "5px",
                    border: isSelected ? "1px solid var(--accent-color)" : "1px solid var(--border-color)",
                    background: "var(--bg-secondary)",
                    overflow: "hidden",
                    cursor: audioBatchMode ? "pointer" : "default",
                    touchAction: "manipulation",
                    transition: "border-color 0.12s ease",
                  }}
                >
                  {/* Hidden audio element for preview */}
                  {previewAudioSrc && (
                    <audio
                      ref={(el) => {
                        if (el) {
                          audioRefs.current.set(item.task_id, el);
                        } else {
                          audioRefs.current.delete(item.task_id);
                        }
                      }}
                      src={previewAudioSrc}
                      preload="metadata"
                      style={{ display: "none" }}
                    />
                  )}
                  {/* TOP: waveform thumbnail */}
                  <div
                    style={{
                      position: "relative",
                      width: "100%",
                      height: `${AUDIO_WAVEFORM_HEIGHT}px`,
                      background: "linear-gradient(135deg, #1e3a8a 0%, #0ea5e9 100%)",
                      overflow: "hidden",
                      flexShrink: 0,
                    }}
                  >
                    {waveformSrc ? (
                      <img
                        src={waveformSrc}
                        alt={isZh ? "录音波形" : "Audio waveform"}
                        draggable={false}
                        style={{
                          width: "100%",
                          height: "100%",
                          objectFit: "fill",
                          display: "block",
                          pointerEvents: "none",
                          userSelect: "none",
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          position: "absolute",
                          inset: 0,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: "2px",
                          padding: "5px",
                        }}
                      >
                        {item.waveformBars.map((h, index) => (
                          <div
                            key={index}
                            style={{
                              width: "2px",
                              height: `${h * 70}%`,
                              background: "rgba(255,255,255,0.85)",
                              borderRadius: "1px",
                              flexShrink: 0,
                            }}
                          />
                        ))}
                      </div>
                    )}
                    {/* Batch checkbox overlays the top-left of the thumbnail */}
                    {audioBatchMode && (
                      <div
                        style={{
                          position: "absolute",
                          top: "3px",
                          left: "3px",
                          zIndex: 10,
                          pointerEvents: "auto",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          e.preventDefault();
                          toggleAudioSelection(item.task_id);
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => {}}
                          style={{
                            width: "14px",
                            height: "14px",
                            cursor: "pointer",
                            accentColor: "var(--accent-color)",
                            opacity: 0.9,
                            pointerEvents: "none",
                          }}
                        />
                      </div>
                    )}
                  </div>
                  {/* BOTTOM: info + actions */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "8px",
                      padding: "6px 8px",
                      boxSizing: "border-box",
                    }}
                  >
                    <div style={{ display: "flex", flexDirection: "column", gap: "1px", minWidth: 0, flex: 1 }}>
                      <span
                        style={{
                          fontSize: "11px",
                          fontWeight: 500,
                          color: "var(--text-primary)",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                        title={item.task_id}
                      >
                        {item.task_id}
                      </span>
                      <span
                        style={{
                          fontSize: "10px",
                          color: "var(--text-tertiary)",
                          fontVariantNumeric: "tabular-nums",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {formatDurationMs(item.recorded_duration_ms)}
                        {" · "}
                        {item.record_audio ?? (isZh ? "未知" : "unknown")}
                      </span>
                    </div>
                    {!audioBatchMode && (
                      <div style={{ display: "flex", alignItems: "center", gap: "3px", flexShrink: 0 }}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleAudioPreview(item);
                          }}
                          title={isZh ? "预览" : "Preview"}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            width: "22px",
                            height: "22px",
                            borderRadius: "3px",
                            border: "1px solid var(--border-color)",
                            background: "var(--bg-tertiary)",
                            color: "var(--text-secondary)",
                            cursor: "pointer",
                            outline: "none",
                            flexShrink: 0,
                          }}
                        >
                          <Eye size={11} />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleOpenDirectory(item.task_dir);
                          }}
                          title={isZh ? "打开目录" : "Open Directory"}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            width: "22px",
                            height: "22px",
                            borderRadius: "3px",
                            border: "1px solid var(--border-color)",
                            background: "var(--bg-tertiary)",
                            color: "var(--text-secondary)",
                            cursor: "pointer",
                            outline: "none",
                            flexShrink: 0,
                          }}
                        >
                          <FolderOpen size={11} />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteAudio(item);
                          }}
                          title={isZh ? "删除" : "Delete"}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            width: "22px",
                            height: "22px",
                            borderRadius: "3px",
                            border: "1px solid var(--border-color)",
                            background: "var(--bg-tertiary)",
                            color: "#ef4444",
                            cursor: "pointer",
                            outline: "none",
                            flexShrink: 0,
                          }}
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      <style>{`
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>
      {/* Screen context menu */}
      {screenContextMenu && (
        <CommonContextMenu
          items={getScreenContextMenuItems(screenContextMenu.item)}
          position={{ top: screenContextMenu.y, left: screenContextMenu.x }}
          onItemClick={(menuItem) => {
            const item = screenContextMenu.item;
            if (menuItem.id === "preview") {
              void handleScreenPreview(item);
            } else if (menuItem.id === "openDirectory") {
              void handleOpenDirectory(item.task_dir);
            } else if (menuItem.id === "delete") {
              handleDeleteScreen(item);
            }
          }}
          onClose={() => setScreenContextMenu(null)}
        />
      )}
      {/* Audio context menu */}
      {audioContextMenu && (
        <CommonContextMenu
          items={getAudioContextMenuItems(audioContextMenu.item)}
          position={{ top: audioContextMenu.y, left: audioContextMenu.x }}
          onItemClick={(menuItem) => {
            const item = audioContextMenu.item;
            if (menuItem.id === "preview") {
              void handleAudioPreview(item);
            } else if (menuItem.id === "openDirectory") {
              void handleOpenDirectory(item.task_dir);
            } else if (menuItem.id === "delete") {
              handleDeleteAudio(item);
            }
          }}
          onClose={() => setAudioContextMenu(null)}
        />
      )}
    </div>
  );
};
export default RecHistoryPanel;
