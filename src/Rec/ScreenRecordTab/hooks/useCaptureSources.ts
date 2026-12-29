import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_REGION_FALLBACK, MOUSE_FOLLOW_DEFAULT_SIZE, MOUSE_FOLLOW_SIZES, MOUSE_MOVED_EVENT, MouseFollowSize, CaptureBackend, SelectedRegion } from "../types";
import { errorCapture, logCapture } from "../utils";
import { videoEditorStateManager } from "../../global";
import { WINDOW_EVENTS } from "../../WindowEventManager";
import screenRecordCommands, { RecordSource, ScreenInfo, WindowInfo, CameraInfo } from "../../../command/ScreenRecord";
import { osCommands } from "../../../command/os";
/**
 * Event name emitted by the backend when the camera permission callback fires
 * and the camera list can be enumerated reliably. Must match the backend
 * `CAMERAS_READY_EVENT` constant.
 */
const CAMERAS_READY_EVENT = "screen-record://cameras-ready";
export const useCaptureSources = (source: RecordSource) => {
  const [screens, setScreens] = useState<ScreenInfo[]>([]);
  const [windows, setWindows] = useState<WindowInfo[]>([]);
  const [cameras, setCameras] = useState<CameraInfo[]>([]);
  const [selectedScreenId, setSelectedScreenId] = useState<string | null>(null);
  const [selectedWindowId, setSelectedWindowId] = useState<string | null>(null);
  /**
   * Currently selected webcam id. Used when `source === "webcam"`.
   */
  const [selectedCameraId, setSelectedCameraId] = useState<string | null>(null);
  /**
   * Region chosen through the region‑selection overlay.
   */
  const [selectedRegion, setSelectedRegion] = useState<SelectedRegion | null>(null);
  const [backend, setBackend] = useState<CaptureBackend>("gdi");
  const [wgcAvailable, setWgcAvailable] = useState<boolean>(false);
  const [currentOs, setCurrentOs] = useState<string>("unknown");
  const [mouseFollowSizeKey, setMouseFollowSizeKey] = useState<string>(MOUSE_FOLLOW_DEFAULT_SIZE);
  const [sourceRefreshToken, setSourceRefreshToken] = useState<number>(0);
  const globalCursorRef = useRef<{ x: number; y: number } | null>(null);
  const regionOverlayOpenRef = useRef<boolean>(false);
  const isMountedRef = useRef<boolean>(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);
  /**
   * Listen to the global cursor-moved event broadcast by the backend.
   */
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    (async () => {
      try {
        const { listen } = await import("@tauri-apps/api/event");
        unlisten = await listen<{ x: number; y: number }>(MOUSE_MOVED_EVENT, (event) => {
          const payload = event.payload;
          if (!payload) return;
          globalCursorRef.current = { x: payload.x, y: payload.y };
          logCapture("mouse-moved:", payload.x, payload.y);
        });
        logCapture("mouse-moved listener attached");
      } catch (err) {
        errorCapture("mouse-moved listener failed:", err);
      }
    })();
    return () => {
      if (unlisten) unlisten();
    };
  }, []);
  /**
   * Resolve the current OS and WGC availability once at mount.
   */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const os = await osCommands.getOs();
        if (cancelled) return;
        setCurrentOs(os);
        if (os === "windows") {
          try {
            const available = await screenRecordCommands.wgcIsAvailable();
            if (cancelled) return;
            setWgcAvailable(!!available);
          } catch (err) {
            errorCapture("wgcIsAvailable probe failed:", err);
            if (!cancelled) setWgcAvailable(false);
          }
        } else {
          setWgcAvailable(false);
        }
      } catch (err) {
        errorCapture("getOs failed:", err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  /**
   * Reload the capture-source list.
   */
  const reloadCaptureSources = useCallback(async () => {
    logCapture("reloadCaptureSources: start (backend=", backend, ")");
    try {
      const useWgcForWindows = backend === "wgc" && wgcAvailable && currentOs === "windows";
      const [nextScreens, nextWindows, nextCameras] = await Promise.all([
        screenRecordCommands.getScreens().catch((e) => {
          errorCapture("getScreens failed", e);
          return [] as ScreenInfo[];
        }),
        (useWgcForWindows ? screenRecordCommands.wgcGetWindows() : screenRecordCommands.getWindows()).catch((e) => {
          errorCapture(useWgcForWindows ? "wgcGetWindows failed" : "getWindows failed", e);
          return [] as WindowInfo[];
        }),
        screenRecordCommands.getCameras().catch((e) => {
          errorCapture("getCameras failed", e);
          return [] as CameraInfo[];
        }),
      ]);
      logCapture("reloadCaptureSources: got screens=", nextScreens.length, "windows=", nextWindows.length, "cameras=", nextCameras.length);
      if (!isMountedRef.current) return;
      setScreens(nextScreens);
      setWindows(nextWindows);
      setCameras(nextCameras);
      setSelectedScreenId((prev) => {
        if (prev && nextScreens.some((s) => s.id === prev)) return prev;
        const first = nextScreens[0]?.id ?? null;
        logCapture("reloadCaptureSources: selectedScreenId ->", first);
        return first;
      });
      setSelectedWindowId((prev) => {
        if (prev && nextWindows.some((w) => w.id === prev)) return prev;
        const first = nextWindows[0]?.id ?? null;
        logCapture("reloadCaptureSources: selectedWindowId ->", first);
        return first;
      });
      setSelectedCameraId((prev) => {
        if (prev && nextCameras.some((c) => c.id === prev)) return prev;
        const first = nextCameras[0]?.id ?? null;
        logCapture("reloadCaptureSources: selectedCameraId ->", first);
        return first;
      });
      // Ask the source cards to perform one one-shot capture each.
      setSourceRefreshToken((prev) => prev + 1);
    } catch (e) {
      errorCapture("reloadCaptureSources: unexpected error", e);
    }
  }, [backend, wgcAvailable, currentOs]);
  /**
   * Re-enumerate when the user switches into the webcam source. 
   */
  useEffect(() => {
    if (source === "webcam") {
      void reloadCaptureSources();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);
  /**
   * Re-enumerate when the backend signals that the camera permission
   * callback has fired and the camera list is now reliable.
   */
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    (async () => {
      try {
        const { listen } = await import("@tauri-apps/api/event");
        unlisten = await listen(CAMERAS_READY_EVENT, () => {
          logCapture("cameras-ready received, reloading capture sources");
          void reloadCaptureSources();
        });
        logCapture("cameras-ready listener attached");
      } catch (err) {
        errorCapture("cameras-ready listener failed:", err);
      }
    })();
    return () => {
      if (unlisten) unlisten();
    };
  }, [reloadCaptureSources]);
  useEffect(() => {
    reloadCaptureSources();
  }, [reloadCaptureSources]);
  /**
   * Release the persistent webcam preview session when the user switches
   * away from the webcam source so the device is freed for other apps.
   */
  useEffect(() => {
    if (source !== "webcam" && selectedCameraId) {
      void screenRecordCommands.releaseWebcamPreview(selectedCameraId).catch(() => {});
    }
  }, [source, selectedCameraId]);
  /**
   * Effective screen-record region for the current frame.
   */
  const effectiveRegion = useMemo<SelectedRegion>(() => {
    if (selectedRegion && selectedRegion.width > 0 && selectedRegion.height > 0) {
      return selectedRegion;
    }
    const shared = videoEditorStateManager.getScreenRecordRect();
    if (shared.width > 0 && shared.height > 0) {
      return shared;
    }
    return DEFAULT_REGION_FALLBACK;
  }, [selectedRegion]);
  /**
   * The mouse-follow region size resolved from the dropdown selection.
   */
  const mouseFollowSize = useMemo<MouseFollowSize>(() => {
    return MOUSE_FOLLOW_SIZES.find((s) => s.value === mouseFollowSizeKey) ?? MOUSE_FOLLOW_SIZES[0];
  }, [mouseFollowSizeKey]);
  /**
   * Listen for region selection events emitted by the overlay window.
   */
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    (async () => {
      try {
        const { listen } = await import("@tauri-apps/api/event");
        unlisten = await listen<{ x: number; y: number; width: number; height: number }>("region-selected", (event) => {
          const region = event.payload;
          if (!region || region.width <= 0 || region.height <= 0) return;
          logCapture("region-selected:", region);
          setSelectedRegion(region);
        });
      } catch (err) {
        errorCapture("region-selected listener failed:", err);
      }
    })();
    return () => {
      if (unlisten) unlisten();
    };
  }, []);
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    (async () => {
      try {
        const { listen } = await import("@tauri-apps/api/event");
        unlisten = await listen<{ x: number; y: number; width: number; height: number }>(WINDOW_EVENTS.REGION_RECT_CHANGED, (event) => {
          const region = event.payload;
          if (!region) return;
          if (region.width <= 0 || region.height <= 0) return;
          logCapture("region-rect-changed:", region);
          setSelectedRegion(region);
          videoEditorStateManager.setScreenRecordRect(region.x, region.y, region.width, region.height);
        });
      } catch (err) {
        errorCapture("region-rect-changed listener failed:", err);
      }
    })();
    return () => {
      if (unlisten) unlisten();
    };
  }, []);
  return {
    screens,
    windows,
    cameras,
    selectedScreenId,
    selectedWindowId,
    selectedCameraId,
    setSelectedScreenId,
    setSelectedWindowId,
    setSelectedCameraId,
    selectedRegion,
    setSelectedRegion,
    backend,
    setBackend,
    wgcAvailable,
    currentOs,
    mouseFollowSizeKey,
    setMouseFollowSizeKey,
    mouseFollowSize,
    sourceRefreshToken,
    reloadCaptureSources,
    globalCursorRef,
    effectiveRegion,
    regionOverlayOpenRef,
    // Provided here so callers do not need to re-derive.
    source,
  };
};
