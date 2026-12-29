import React from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { ChevronLeft, ChevronRight, ClipboardList, X, Trash2, Eye, Plus, FolderOpen, RefreshCw, Loader2 } from "lucide-react";
import { AudioRecordHistoryView } from "../types";
import { formatDurationMs } from "../utils";
import { CheckSquareIcon, SquareCheckIcon } from "./widgets";
interface AudioHistoryStripProps {
  historyItems: AudioRecordHistoryView[];
  isHistoryBatchMode: boolean;
  selectedHistoryIds: Set<string>;
  hoveredHistoryId: string | null;
  showHistoryLeftArrow: boolean;
  showHistoryRightArrow: boolean;
  historyScrollRef: React.RefObject<HTMLDivElement | null>;
  audioRefs: React.MutableRefObject<Map<string, HTMLAudioElement>>;
  sessionId?: string;
  isZh: boolean;
  isRefreshing: boolean;
  t: (key: string, params?: any) => string;
  onRefresh: () => void;
  /** Per-session material mapping: task_id -> material_id. */
  sessionMaterialMap: Record<string, string>;
  /** Task ids whose material registration is currently in flight. */
  registeringIds: Set<string>;
  toggleHistoryBatchMode: () => void;
  handleHistorySelectAll: () => void;
  handleToggleHistorySelection: (id: string) => void;
  handleHistoryBatchDelete: () => void;
  scrollHistory: (direction: "left" | "right") => void;
  checkHistoryScrollButtons: () => void;
  handleHistoryCardPreviewEnter: (item: AudioRecordHistoryView) => void;
  handleHistoryCardPreviewLeave: (item: AudioRecordHistoryView) => void;
  handleHistoryCardPointerDown: (e: React.PointerEvent, item: AudioRecordHistoryView) => void;
  handleHistoryCardPointerUp: (e: React.PointerEvent, item: AudioRecordHistoryView) => void;
  handleHistoryPreview: (item: AudioRecordHistoryView) => Promise<void> | void;
  handleHistoryOpenDirectory: (item: AudioRecordHistoryView) => Promise<void> | void;
  handleHistoryDelete: (item: AudioRecordHistoryView) => Promise<void> | void;
  setHistoryContextMenu: React.Dispatch<React.SetStateAction<{ x: number; y: number; item: AudioRecordHistoryView } | null>>;
}
/** Height of the waveform thumbnail on the top of each card, in pixels. */
const WAVEFORM_HEIGHT = 56;
/** Maximum height of the scrollable list area, in pixels. */
const LIST_MAX_HEIGHT = 300;
/**
 * Row action button that is always visible (not gated on hover).
 */
const RowActionButton: React.FC<{
  title: string;
  onClick: (e: React.MouseEvent) => void;
  disabled?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}> = ({ title, onClick, disabled, danger, children }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    title={title}
    style={{
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      width: "26px",
      height: "26px",
      borderRadius: "4px",
      border: "1px solid var(--border-color)",
      background: "var(--bg-tertiary)",
      color: danger ? "#ef4444" : "var(--text-secondary)",
      cursor: disabled ? "not-allowed" : "pointer",
      opacity: disabled ? 0.4 : 1,
      outline: "none",
      flexShrink: 0,
    }}
  >
    {children}
  </button>
);
export const AudioHistoryStrip: React.FC<AudioHistoryStripProps> = ({ historyItems, isHistoryBatchMode, selectedHistoryIds, hoveredHistoryId, showHistoryLeftArrow, showHistoryRightArrow, historyScrollRef, audioRefs, sessionId, isZh, isRefreshing, t, onRefresh, sessionMaterialMap, registeringIds, toggleHistoryBatchMode, handleHistorySelectAll, handleToggleHistorySelection, handleHistoryBatchDelete, scrollHistory, checkHistoryScrollButtons, handleHistoryCardPreviewEnter, handleHistoryCardPreviewLeave, handleHistoryCardPointerDown, handleHistoryCardPointerUp, handleHistoryPreview, handleHistoryOpenDirectory, handleHistoryDelete, setHistoryContextMenu }) => {
  // Only show entries that have a finished `record.*` artifact.
  const visibleHistoryItems = historyItems.filter((it) => it.output_exists);
  if (visibleHistoryItems.length === 0) return null;
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "6px",
        padding: "10px 10px 12px 10px",
        borderTop: "1px solid var(--border-color)",
        marginTop: "10px",
        flexShrink: 0,
      }}
    >
      {/* Header row */}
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
        <span style={{ fontSize: "12px", fontWeight: 600, color: "var(--text-secondary)", letterSpacing: "0.5px", flexShrink: 0 }}>{isZh ? "录制历史" : "Recording History"}</span>
        <div style={{ display: "flex", alignItems: "center", gap: "4px", flexShrink: 0 }}>
          <button
            onClick={toggleHistoryBatchMode}
            title={isHistoryBatchMode ? (isZh ? "退出批量" : "Exit Batch") : isZh ? "批量" : "Batch"}
            style={{
              width: "24px",
              height: "24px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "transparent",
              border: "none",
              borderRadius: "5px",
              cursor: "pointer",
              color: isHistoryBatchMode ? "var(--accent-color)" : "var(--text-secondary)",
              flexShrink: 0,
              userSelect: "none",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = "var(--hover-bg)";
              e.currentTarget.style.color = isHistoryBatchMode ? "var(--accent-color)" : "var(--text-primary)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = "transparent";
              e.currentTarget.style.color = isHistoryBatchMode ? "var(--accent-color)" : "var(--text-secondary)";
            }}
          >
            {isHistoryBatchMode ? <X size={13} /> : <ClipboardList size={13} />}
          </button>
          {isHistoryBatchMode && visibleHistoryItems.length > 0 && (
            <button
              onClick={handleHistorySelectAll}
              title={selectedHistoryIds.size === visibleHistoryItems.length && visibleHistoryItems.length > 0 ? (isZh ? "取消全选" : "Deselect All") : isZh ? "全选" : "Select All"}
              style={{
                width: "24px",
                height: "24px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: "transparent",
                border: "none",
                borderRadius: "5px",
                cursor: "pointer",
                color: selectedHistoryIds.size === visibleHistoryItems.length && visibleHistoryItems.length > 0 ? "var(--accent-color)" : "var(--text-secondary)",
                flexShrink: 0,
                userSelect: "none",
              }}
            >
              {selectedHistoryIds.size === visibleHistoryItems.length && visibleHistoryItems.length > 0 ? <CheckSquareIcon size={13} /> : <SquareCheckIcon size={13} />}
            </button>
          )}
          {isHistoryBatchMode && selectedHistoryIds.size > 0 && (
            <span
              style={{
                fontSize: "11px",
                color: "var(--text-secondary)",
                fontVariantNumeric: "tabular-nums",
                minWidth: "16px",
                textAlign: "center",
                userSelect: "none",
              }}
            >
              {selectedHistoryIds.size}
            </span>
          )}
          {isHistoryBatchMode && selectedHistoryIds.size > 0 && (
            <button
              onClick={() => {
                void handleHistoryBatchDelete();
              }}
              title={isZh ? "删除选中" : "Delete Selected"}
              style={{
                width: "24px",
                height: "24px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: "transparent",
                border: "none",
                borderRadius: "5px",
                cursor: "pointer",
                color: "var(--text-secondary)",
                flexShrink: 0,
                userSelect: "none",
              }}
            >
              <Trash2 size={13} />
            </button>
          )}
          {!isHistoryBatchMode && showHistoryLeftArrow && (
            <button
              onClick={() => scrollHistory("left")}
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
          {!isHistoryBatchMode && (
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
              {visibleHistoryItems.length}
            </span>
          )}
          {!isHistoryBatchMode && showHistoryRightArrow && (
            <button
              onClick={() => scrollHistory("right")}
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
          <button
            onClick={onRefresh}
            disabled={isRefreshing}
            title={isZh ? "刷新列表" : "Refresh List"}
            style={{
              width: "24px",
              height: "24px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "var(--bg-secondary)",
              border: "1px solid var(--border-color)",
              borderRadius: "5px",
              cursor: isRefreshing ? "not-allowed" : "pointer",
              color: "var(--text-secondary)",
              flexShrink: 0,
              opacity: isRefreshing ? 0.5 : 1,
            }}
          >
            <RefreshCw size={13} style={isRefreshing ? { animation: "audio-record-spin 1s linear infinite" } : undefined} />
          </button>
        </div>
      </div>
      {/* Scrollable vertical list of cards. */}
      <div
        ref={historyScrollRef}
        onScroll={checkHistoryScrollButtons}
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "8px",
          overflowY: "auto",
          overflowX: "hidden",
          maxHeight: `${LIST_MAX_HEIGHT}px`,
          // Native Firefox / Chromium scrollbar styling.
          scrollbarWidth: "thin",
          scrollbarColor: "var(--border-color) transparent",
        }}
      >
        {visibleHistoryItems.map((item) => {
          const isSelected = selectedHistoryIds.has(item.task_id);
          const isAudioReady = !!item.output_path && item.output_exists;
          const isHovered = hoveredHistoryId === item.task_id;
          // A task id present in the map is already registered for this session.
          const isRegistered = !!sessionMaterialMap[item.task_id];
          const isRegistering = registeringIds.has(item.task_id);
          const previewAudioSrc = isAudioReady && item.output_path ? convertFileSrc(item.output_path) : "";
          const waveformSrc = item.waveform_path ? convertFileSrc(item.waveform_path) : "";
          return (
            <div
              key={item.task_id}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (isHistoryBatchMode) return;
                setHistoryContextMenu({ x: e.clientX, y: e.clientY, item });
              }}
              onClick={() => {
                if (isHistoryBatchMode) {
                  handleToggleHistorySelection(item.task_id);
                }
              }}
              onMouseEnter={() => handleHistoryCardPreviewEnter(item)}
              onMouseLeave={() => handleHistoryCardPreviewLeave(item)}
              onPointerDown={(e) => handleHistoryCardPointerDown(e, item)}
              onPointerUp={(e) => handleHistoryCardPointerUp(e, item)}
              onPointerCancel={(e) => handleHistoryCardPointerUp(e, item)}
              style={{
                position: "relative",
                display: "flex",
                flexDirection: "column",
                flexShrink: 0,
                borderRadius: "6px",
                border: isSelected ? "1px solid var(--accent-color)" : "1px solid var(--border-color)",
                background: "var(--bg-secondary)",
                overflow: "hidden",
                cursor: isHistoryBatchMode ? "pointer" : "default",
                touchAction: "manipulation",
                transition: "border-color 0.12s ease",
              }}
            >
              {/* Hidden <audio> element that backs the preview / playback. */}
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
              {/* TOP: waveform thumbnail, full card width */}
              <div
                style={{
                  position: "relative",
                  width: "100%",
                  height: `${WAVEFORM_HEIGHT}px`,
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
                      padding: "6px",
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
                {isHistoryBatchMode && (
                  <div
                    style={{
                      position: "absolute",
                      top: "4px",
                      left: "4px",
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
                      handleToggleHistorySelection(item.task_id);
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => {}}
                      style={{
                        width: "16px",
                        height: "16px",
                        cursor: "pointer",
                        accentColor: "var(--accent-color)",
                        opacity: 0.9,
                        pointerEvents: "none",
                      }}
                    />
                  </div>
                )}
              </div>
              {/* BOTTOM: info on the left, action buttons on the right */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "10px",
                  padding: "8px 10px",
                  boxSizing: "border-box",
                }}
              >
                {/* LEFT: name + duration + audio mode */}
                <div style={{ display: "flex", flexDirection: "column", gap: "2px", minWidth: 0, flex: 1 }}>
                  <span
                    style={{
                      fontSize: "12px",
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
                      fontSize: "11px",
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
                {/* RIGHT: action buttons (always visible) */}
                <div style={{ display: "flex", alignItems: "center", gap: "4px", flexShrink: 0 }}>
                  <RowActionButton
                    title={t("videoEditor.preview") || (isZh ? "预览" : "Preview")}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleHistoryPreview(item);
                    }}
                  >
                    <Eye size={13} />
                  </RowActionButton>
                  <RowActionButton
                    title={t("videoEditor.openDirectory") || (isZh ? "打开目录" : "Open Directory")}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleHistoryOpenDirectory(item);
                    }}
                  >
                    <FolderOpen size={13} />
                  </RowActionButton>
                  <RowActionButton
                    danger
                    title={t("videoEditor.delete") || (isZh ? "删除" : "Delete")}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleHistoryDelete(item);
                    }}
                  >
                    <Trash2 size={13} />
                  </RowActionButton>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
export default AudioHistoryStrip;
