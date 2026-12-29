import React from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { ChevronLeft, ChevronRight, ClipboardList, X, Trash2, Eye, Plus, FolderOpen, Loader2 } from "lucide-react";
import { HISTORY_CARD_SIZE, ScreenRecordHistoryView } from "../types";
import { formatDurationMs } from "../utils";
import { CheckSquareIcon, SquareCheckIcon, overlayBtnStyle } from "./widgets";
interface HistoryStripProps {
  historyItems: ScreenRecordHistoryView[];
  isHistoryBatchMode: boolean;
  selectedHistoryIds: Set<string>;
  hoveredHistoryId: string | null;
  showHistoryLeftArrow: boolean;
  showHistoryRightArrow: boolean;
  historyScrollRef: React.RefObject<HTMLDivElement | null>;
  historyVideoRefs: React.MutableRefObject<Map<string, HTMLVideoElement>>;
  sessionId?: string;
  isZh: boolean;
  t: (key: string, params?: any) => string;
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
  handleHistoryCardPreviewEnter: (item: ScreenRecordHistoryView) => void;
  handleHistoryCardPreviewLeave: (item: ScreenRecordHistoryView) => void;
  handleHistoryCardPointerDown: (e: React.PointerEvent, item: ScreenRecordHistoryView) => void;
  handleHistoryCardPointerUp: (e: React.PointerEvent, item: ScreenRecordHistoryView) => void;
  handleHistoryPreview: (item: ScreenRecordHistoryView) => Promise<void> | void;
  handleHistoryOpenDirectory: (item: ScreenRecordHistoryView) => Promise<void> | void;
  handleHistoryDelete: (item: ScreenRecordHistoryView) => Promise<void> | void;
  setHistoryContextMenu: React.Dispatch<React.SetStateAction<{ x: number; y: number; item: ScreenRecordHistoryView } | null>>;
}
export const HistoryStrip: React.FC<HistoryStripProps> = ({ historyItems, isHistoryBatchMode, selectedHistoryIds, hoveredHistoryId, showHistoryLeftArrow, showHistoryRightArrow, historyScrollRef, historyVideoRefs, sessionId, isZh, t, sessionMaterialMap, registeringIds, toggleHistoryBatchMode, handleHistorySelectAll, handleToggleHistorySelection, handleHistoryBatchDelete, scrollHistory, checkHistoryScrollButtons, handleHistoryCardPreviewEnter, handleHistoryCardPreviewLeave, handleHistoryCardPointerDown, handleHistoryCardPointerUp, handleHistoryPreview, handleHistoryOpenDirectory, handleHistoryDelete, setHistoryContextMenu }) => {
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
              onMouseEnter={(e) => {
                e.currentTarget.style.background = "var(--hover-bg)";
                e.currentTarget.style.color = selectedHistoryIds.size === visibleHistoryItems.length && visibleHistoryItems.length > 0 ? "var(--accent-color)" : "var(--text-primary)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = "transparent";
                e.currentTarget.style.color = selectedHistoryIds.size === visibleHistoryItems.length && visibleHistoryItems.length > 0 ? "var(--accent-color)" : "var(--text-secondary)";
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
              onMouseEnter={(e) => {
                e.currentTarget.style.background = "rgba(220, 38, 38, 0.08)";
                e.currentTarget.style.color = "var(--error-color)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = "transparent";
                e.currentTarget.style.color = "var(--text-secondary)";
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
        </div>
      </div>
      <div
        ref={historyScrollRef}
        onScroll={checkHistoryScrollButtons}
        className="screen-record-history-strip"
        style={{
          display: "flex",
          gap: "8px",
          overflowX: "auto",
          overflowY: "hidden",
        }}
      >
        {visibleHistoryItems.map((item) => {
          const isSelected = selectedHistoryIds.has(item.task_id);
          const isVideoReady = !!item.output_path && item.output_exists;
          const isHovered = hoveredHistoryId === item.task_id;
          // A task id present in the map is already registered for this session.
          const isRegistered = !!sessionMaterialMap[item.task_id];
          const isRegistering = registeringIds.has(item.task_id);
          const previewVideoSrc = isVideoReady && item.output_path ? convertFileSrc(item.output_path) : "";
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
                width: `${HISTORY_CARD_SIZE}px`,
                height: `${HISTORY_CARD_SIZE}px`,
                flexShrink: 0,
                borderRadius: "6px",
                border: isSelected ? "1px solid var(--accent-color)" : "1px solid var(--border-color)",
                background: "var(--bg-secondary)",
                overflow: "hidden",
                cursor: isHistoryBatchMode ? "pointer" : "default",
                touchAction: "manipulation",
              }}
            >
              {previewVideoSrc && (
                <video
                  ref={(el) => {
                    if (el) {
                      historyVideoRefs.current.set(item.task_id, el);
                    } else {
                      historyVideoRefs.current.delete(item.task_id);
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
              {isHovered && !isHistoryBatchMode && (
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
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "4px", padding: "6px", pointerEvents: "auto", transform: "translateX(20px)" }}>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleHistoryPreview(item);
                      }}
                      title={t("videoEditor.preview") || (isZh ? "预览" : "Preview")}
                      style={overlayBtnStyle}
                    >
                      <Eye size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleHistoryOpenDirectory(item);
                      }}
                      title={t("videoEditor.openDirectory") || (isZh ? "打开目录" : "Open Directory")}
                      style={overlayBtnStyle}
                    >
                      <FolderOpen size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleHistoryDelete(item);
                      }}
                      title={t("videoEditor.delete") || (isZh ? "删除" : "Delete")}
                      style={{ ...overlayBtnStyle, color: "#ef4444" }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              )}
              <div
                style={{
                  position: "absolute",
                  bottom: "4px",
                  right: "4px",
                  background: "rgba(0,0,0,0.75)",
                  color: "#fff",
                  fontSize: "10px",
                  padding: "1px 6px",
                  borderRadius: "3px",
                  fontFamily: "monospace",
                  fontWeight: 500,
                  letterSpacing: "0.3px",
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
    </div>
  );
};
export default HistoryStrip;
