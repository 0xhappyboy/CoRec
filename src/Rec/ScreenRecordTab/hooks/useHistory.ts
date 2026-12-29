import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { HISTORY_CARD_SIZE, ScreenRecordHistoryItem, ScreenRecordHistoryView } from "../types";
import { errorCapture, logCapture } from "../utils";
import { videoEditorStateManager } from "../../global";
import { onRefreshScreenRecordHistory } from "../../WindowEventManager";
import { ContextMenuItem } from "../../components/MediaContextMenu";
import { filesCommands } from "../../../command/files";
import { generalCommands } from "../../../command/General";
import screenRecordCommands from "../../../command/ScreenRecord";
import { showDialog, DialogType } from "../../../components/Dialog";
import { showToast, ToastType } from "../../../components/Toast";
import { materialsPreviewCommands } from "../../../command/MaterialsPreview";
export interface UseHistoryOptions {
  isZh: boolean;
  sessionId?: string;
  t: (key: string, params?: any) => string;
}
export const useHistory = ({ isZh, sessionId, t }: UseHistoryOptions) => {
  const [historyItems, setHistoryItems] = useState<ScreenRecordHistoryView[]>([]);
  /**
   * Whether the history strip is in batch-selection mode.
   */
  const [isHistoryBatchMode, setIsHistoryBatchMode] = useState<boolean>(false);
  /**
   * Currently selected history task ids while in batch mode.
   */
  const [selectedHistoryIds, setSelectedHistoryIds] = useState<Set<string>>(new Set());
  /**
   * Right-click context menu state for the history strip.
   */
  const [historyContextMenu, setHistoryContextMenu] = useState<{ x: number; y: number; item: ScreenRecordHistoryView } | null>(null);
  /**
   * Which history card is currently hovered / pressed for the touch preview.
   */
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
  const isMountedRef = useRef<boolean>(true);
  /**
   * Horizontal scroll ref for the screen-record history strip.
   */
  const historyScrollRef = useRef<HTMLDivElement>(null);
  /**
   * Refs used for the hover / touch inline preview inside history cards.
   */
  const historyVideoRefs = useRef<Map<string, HTMLVideoElement>>(new Map());
  const historyImgRefs = useRef<Map<string, HTMLImageElement>>(new Map());
  const historyHoverTimerRef = useRef<number | null>(null);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);
  /**
   * Reload the persisted screen-record history from disk and lazily hydrate
   * each card's thumbnail via `readImageBase64`.
   */
  const reloadHistory = useCallback(async () => {
    try {
      const list = await invoke<ScreenRecordHistoryItem[]>("cmd_list_screen_records");
      if (!isMountedRef.current) return;
      const viewItems: ScreenRecordHistoryView[] = list.map((item) => ({ ...item, thumbnailUrl: "" }));
      setHistoryItems(viewItems);
      // Asynchronously hydrate thumbnails from the first captured frame.
      for (const item of viewItems) {
        if (!item.thumbnail_path) continue;
        (async () => {
          try {
            const base64 = await filesCommands.readImageBase64(item.thumbnail_path as string);
            if (!isMountedRef.current) return;
            setHistoryItems((prev) => prev.map((it) => (it.task_id === item.task_id ? { ...it, thumbnailUrl: base64 } : it)));
          } catch (err) {
            // Ignore per-item thumbnail errors.
          }
        })();
      }
    } catch (err) {
      // Ignore list errors.
    }
  }, []);
  /**
   * Refresh the per-session material mapping for every history task.
   * A task id that resolves to a material id is considered "registered".
   */
  const reloadSessionMaterialMap = useCallback(async () => {
    if (!sessionId) {
      setSessionMaterialMap({});
      return;
    }
    try {
      const tasks = await invoke<ScreenRecordHistoryItem[]>("cmd_list_screen_records");
      if (!isMountedRef.current) return;
      const entries = await Promise.all(
        tasks.map(async (task) => {
          try {
            const materialId = await screenRecordCommands.getScreenRecordMaterialForSession(task.task_id, sessionId);
            return [task.task_id, materialId] as const;
          } catch {
            return [task.task_id, null] as const;
          }
        }),
      );
      if (!isMountedRef.current) return;
      const next: Record<string, string> = {};
      for (const [taskId, materialId] of entries) {
        if (materialId) next[taskId] = materialId;
      }
      setSessionMaterialMap(next);
    } catch (err) {
      errorCapture("reloadSessionMaterialMap failed:", err);
    }
  }, [sessionId]);
  // Load the persisted history once at mount.
  useEffect(() => {
    void reloadHistory();
  }, [reloadHistory]);
  // Reload the session material mapping whenever the session changes or the
  // history list is refreshed.
  useEffect(() => {
    void reloadSessionMaterialMap();
  }, [reloadSessionMaterialMap, historyItems.length]);
  useEffect(() => {
    const unsubscribeFrontend = onRefreshScreenRecordHistory(() => {
      logCapture("onRefreshScreenRecordHistory: reloading history");
      void reloadHistory();
    });
    // Listener for the backend-emitted refresh event.
    let unlistenBackend: (() => void) | undefined;
    (async () => {
      try {
        const { listen } = await import("@tauri-apps/api/event");
        unlistenBackend = await listen("screen-record:refresh-history", () => {
          logCapture("backend REFRESH_SCREEN_RECORD_HISTORY: reloading history");
          void reloadHistory();
        });
        logCapture("backend REFRESH_SCREEN_RECORD_HISTORY listener attached");
      } catch (err) {
        errorCapture("backend REFRESH_SCREEN_RECORD_HISTORY listener failed:", err);
      }
    })();
    return () => {
      unsubscribeFrontend();
      if (unlistenBackend) {
        unlistenBackend();
      }
    };
  }, [reloadHistory]);
  /**
   * Resolve the material id already registered for `item` in the current
   * session, using the cached map first and falling back to a backend probe.
   */
  const resolveSessionMaterialId = useCallback(
    async (item: ScreenRecordHistoryView): Promise<string | null> => {
      if (!sessionId) return null;
      const cached = sessionMaterialMap[item.task_id];
      if (cached) return cached;
      try {
        const materialId = await screenRecordCommands.getScreenRecordMaterialForSession(item.task_id, sessionId);
        if (materialId && isMountedRef.current) {
          setSessionMaterialMap((prev) => (prev[item.task_id] === materialId ? prev : { ...prev, [item.task_id]: materialId }));
        }
        return materialId ?? null;
      } catch {
        return null;
      }
    },
    [sessionId, sessionMaterialMap],
  );
  /**
   * Open the task directory of a history entry in the system file explorer.
   */
  const handleHistoryOpenDirectory = useCallback(
    async (item: ScreenRecordHistoryView) => {
      const target = item.task_dir || item.output_path || item.frames_dir;
      if (!target) return;
      try {
        const result = await generalCommands.openExplorer(target);
        if (!result.success) {
          showToast(ToastType.ERROR, result.message || (isZh ? "打开目录失败" : "Open directory failed"));
        }
      } catch (err) {
        showToast(ToastType.ERROR, isZh ? "打开目录失败" : "Open directory failed");
      }
    },
    [isZh],
  );
  /**
   * Open the material preview window for a history entry.
   */
  const handleHistoryPreview = useCallback(
    async (item: ScreenRecordHistoryView) => {
      const isVideoReady = !!item.output_path && item.output_exists;
      const previewPath = isVideoReady ? item.output_path : item.thumbnail_path;
      if (!previewPath) {
        showToast(ToastType.WARNING, isZh ? "没有可预览的产物" : "No previewable output");
        return;
      }
      try {
        await materialsPreviewCommands.openMaterialPreview({
          id: item.task_id,
          name: `screen-record-${item.task_id}`,
          file_path: previewPath,
          type: isVideoReady ? "video" : "image",
        });
      } catch (err) {
        console.log(err);
        showToast(ToastType.ERROR, t("videoEditor.previewFailed") || (isZh ? "预览失败" : "Preview failed"));
      }
    },
    [isZh, t],
  );
  /**
   * Delete a single history entry (and its task directory).
   */
  const handleHistoryDelete = useCallback(
    async (item: ScreenRecordHistoryView) => {
      const confirmMsg = isZh ? "确定要删除这条录制记录吗？" : "Delete this recording?";
      showDialog(
        DialogType.WARNING,
        isZh ? "删除" : "Delete",
        confirmMsg,
        async () => {
          try {
            await invoke("cmd_delete_screen_record", { taskId: item.task_id });
            setHistoryItems((prev) => prev.filter((it) => it.task_id !== item.task_id));
            setSelectedHistoryIds((prev) => {
              if (!prev.has(item.task_id)) return prev;
              const next = new Set(prev);
              next.delete(item.task_id);
              return next;
            });
            setSessionMaterialMap((prev) => {
              if (!(item.task_id in prev)) return prev;
              const next = { ...prev };
              delete next[item.task_id];
              return next;
            });
            showToast(ToastType.SUCCESS, isZh ? "删除成功" : "Deleted");
          } catch (err) {
            showToast(ToastType.ERROR, isZh ? "删除失败" : "Delete failed");
          }
        },
        () => {},
        isZh ? "删除" : "Delete",
        isZh ? "取消" : "Cancel",
      );
    },
    [isZh],
  );
  /**
   * Batch delete the selected history entries.
   */
  const handleHistoryBatchDelete = useCallback(async () => {
    if (selectedHistoryIds.size === 0) return;
    const count = selectedHistoryIds.size;
    const confirmMsg = isZh ? `确定要删除选中的 ${count} 个录制记录吗？` : `Delete ${count} selected recording(s)?`;
    showDialog(
      DialogType.WARNING,
      isZh ? "批量删除" : "Batch Delete",
      confirmMsg,
      async () => {
        const ids = Array.from(selectedHistoryIds);
        let successCount = 0;
        let failCount = 0;
        for (const id of ids) {
          try {
            await invoke("cmd_delete_screen_record", { taskId: id });
            successCount++;
          } catch (err) {
            failCount++;
          }
        }
        setHistoryItems((prev) => prev.filter((it) => !selectedHistoryIds.has(it.task_id)));
        setSelectedHistoryIds(new Set());
        setIsHistoryBatchMode(false);
        setSessionMaterialMap((prev) => {
          const next = { ...prev };
          for (const id of ids) delete next[id];
          return next;
        });
        if (successCount > 0 && failCount === 0) {
          showToast(ToastType.SUCCESS, isZh ? `成功删除 ${successCount} 个录制记录` : `Deleted ${successCount} recording(s)`);
        } else if (successCount > 0 && failCount > 0) {
          showToast(ToastType.WARNING, isZh ? `删除 ${successCount} 个，失败 ${failCount} 个` : `Deleted ${successCount}, failed ${failCount}`);
        } else {
          showToast(ToastType.ERROR, isZh ? "删除失败" : "Delete failed");
        }
      },
      () => {},
      isZh ? "删除" : "Delete",
      isZh ? "取消" : "Cancel",
    );
  }, [isZh, selectedHistoryIds]);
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
  /**
   * Select all / deselect all cards in the history strip.
   */
  const handleHistorySelectAll = useCallback(() => {
    if (selectedHistoryIds.size === historyItems.length && historyItems.length > 0) {
      setSelectedHistoryIds(new Set());
    } else {
      setSelectedHistoryIds(new Set(historyItems.map((it) => it.task_id)));
    }
  }, [historyItems, selectedHistoryIds]);
  /**
   * Recompute the scroll-arrow visibility for the history strip.
   */
  const checkHistoryScrollButtons = useCallback(() => {
    const el = historyScrollRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    setShowHistoryLeftArrow(scrollLeft > 0);
    setShowHistoryRightArrow(scrollWidth > clientWidth && scrollLeft + clientWidth < scrollWidth - 5);
  }, []);
  /**
   * Scroll the history strip by one card-width in the requested direction.
   */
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
  useEffect(() => {
    checkHistoryScrollButtons();
    window.addEventListener("resize", checkHistoryScrollButtons);
    return () => window.removeEventListener("resize", checkHistoryScrollButtons);
  }, [checkHistoryScrollButtons]);
  useEffect(() => {
    const timer = setTimeout(checkHistoryScrollButtons, 50);
    return () => clearTimeout(timer);
  }, [historyItems.length, checkHistoryScrollButtons]);
  /**
   * Build the context-menu items for a history entry.
   */
  const getHistoryContextMenuItems = useCallback(
    (item: ScreenRecordHistoryView): ContextMenuItem[] => {
      const hasOutput = !!item.output_path && item.output_exists;
      const hasPreview = hasOutput || !!item.thumbnail_path || !!item.thumbnailUrl;
      return [
        {
          id: "preview",
          label: t("videoEditor.preview") || (isZh ? "预览" : "Preview"),
          onClick: () => {
            void handleHistoryPreview(item);
          },
          disabled: !hasPreview,
        },
        {
          id: "openDirectory",
          label: t("videoEditor.openDirectory") || (isZh ? "打开目录" : "Open Directory"),
          onClick: () => {
            void handleHistoryOpenDirectory(item);
          },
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
          onClick: () => {
            void handleHistoryDelete(item);
          },
        },
      ];
    },
    [isZh, sessionId, sessionMaterialMap, registeringIds, t, handleHistoryPreview, handleHistoryOpenDirectory, handleHistoryDelete],
  );
  const handleHistoryCardPreviewEnter = useCallback((item: ScreenRecordHistoryView) => {
    if (historyHoverTimerRef.current !== null) {
      window.clearTimeout(historyHoverTimerRef.current);
      historyHoverTimerRef.current = null;
    }
    setHoveredHistoryId(item.task_id);
    const isVideoReady = !!item.output_path && item.output_exists;
    if (!isVideoReady) return;
    historyHoverTimerRef.current = window.setTimeout(() => {
      const video = historyVideoRefs.current.get(item.task_id);
      if (video) {
        try {
          video.currentTime = 0;
          video.muted = true;
          void video.play().catch(() => {});
        } catch {}
      }
      historyHoverTimerRef.current = null;
    }, 50);
  }, []);
  /**
   * Hover / touch end on a history card.
   */
  const handleHistoryCardPreviewLeave = useCallback((item: ScreenRecordHistoryView) => {
    if (historyHoverTimerRef.current !== null) {
      window.clearTimeout(historyHoverTimerRef.current);
      historyHoverTimerRef.current = null;
    }
    setHoveredHistoryId((prev) => (prev === item.task_id ? null : prev));
    const video = historyVideoRefs.current.get(item.task_id);
    if (video) {
      try {
        video.pause();
        video.currentTime = 0;
      } catch {}
    }
  }, []);
  /**
   * Touch devices: pressing a card should also trigger the inline preview.
   */
  const handleHistoryCardPointerDown = useCallback(
    (e: React.PointerEvent, item: ScreenRecordHistoryView) => {
      if (isHistoryBatchMode) return;
      // Only handle touch / pen pointers here; mouse is handled by hover.
      if (e.pointerType === "mouse") return;
      handleHistoryCardPreviewEnter(item);
    },
    [isHistoryBatchMode, handleHistoryCardPreviewEnter],
  );
  const handleHistoryCardPointerUp = useCallback(
    (e: React.PointerEvent, item: ScreenRecordHistoryView) => {
      if (e.pointerType === "mouse") return;
      handleHistoryCardPreviewLeave(item);
    },
    [handleHistoryCardPreviewLeave],
  );
  /**
   * Clean up inline preview videos and hover timers on unmount.
   */
  useEffect(() => {
    return () => {
      if (historyHoverTimerRef.current !== null) {
        window.clearTimeout(historyHoverTimerRef.current);
        historyHoverTimerRef.current = null;
      }
      // Pause and release any inline history preview videos.
      historyVideoRefs.current.forEach((video) => {
        try {
          video.pause();
          video.currentTime = 0;
        } catch {}
      });
      historyVideoRefs.current.clear();
      historyImgRefs.current.clear();
    };
  }, []);
  return {
    historyItems,
    isHistoryBatchMode,
    selectedHistoryIds,
    hoveredHistoryId,
    historyContextMenu,
    setHistoryContextMenu,
    showHistoryLeftArrow,
    showHistoryRightArrow,
    historyScrollRef,
    historyVideoRefs,
    historyImgRefs,
    sessionMaterialMap,
    registeringIds,
    reloadHistory,
    reloadSessionMaterialMap,
    toggleHistoryBatchMode,
    handleToggleHistorySelection,
    handleHistorySelectAll,
    handleHistoryOpenDirectory,
    handleHistoryPreview,
    handleHistoryDelete,
    handleHistoryBatchDelete,
    handleHistoryCardPreviewEnter,
    handleHistoryCardPreviewLeave,
    handleHistoryCardPointerDown,
    handleHistoryCardPointerUp,
    scrollHistory,
    checkHistoryScrollButtons,
    getHistoryContextMenuItems,
  };
};
