import { videoEditorStateManager } from "./global";
export const WINDOW_EVENTS = {
  RESET_ALL_SELECTIONS: "videoeditor:reset-all-selections",
  MAIN_FRAME_SELECTED: "videoeditor:main-frame-selected",
  MAIN_FRAME_DESELECTED: "videoeditor:main-frame-deselected",
  OVERLAY_TEXT_SELECTED: "videoeditor:overlay-text-selected",
  OVERLAY_TEXT_DESELECTED: "videoeditor:overlay-text-deselected",
  OVERLAY_TEXT_CANVAS_SETTINGS: "videoeditor:overlay-text-canvas-settings",
  OVERLAY_TEXT_PANEL_SETTINGS: "videoeditor:overlay-text-panel-settings",
  OVERLAY_IMAGE_SELECTED: "videoeditor:overlay-image-selected",
  OVERLAY_IMAGE_DESELECTED: "videoeditor:overlay-image-deselected",
  OVERLAY_IMAGE_CANVAS_SETTINGS: "videoeditor:overlay-image-canvas-settings",
  OVERLAY_IMAGE_PANEL_SETTINGS: "videoeditor:overlay-image-panel-settings",
  TEXT_UPDATED: "videoeditor:text-updated",
  TEXT_DELETED: "videoeditor:text-deleted",
  TEXT_ADDED: "videoeditor:text-added",
  TEXT_OVERLAY_DRAW: "videoeditor:text-overlay-draw",
  ADD_TEXT_OVERLAY: "videoeditor:add-text-overlay",
  SELECT_OVERLAY: "videoeditor:select-overlay",
  TRACK_BLOCK_SELECTED: "videoeditor:track-block-selected",
  TRACK_BLOCK_DESELECTED: "videoeditor:track-block-deselected",
  REFRESH_OVERLAYS: "videoeditor:refresh-overlays",
  REFRESH_TIMELINE: "videoeditor:refresh-timeline",
  REFRESH_PLAYER: "videoeditor:refresh-player",
  CLEAR_TIMELINE: "videoeditor:clear-timeline",
  CLEAR_PLAYER: "videoeditor:cleart-player",
  ADD_IMAGE_OVERLAY: "videoeditor:add-image-overlay",
  SWITCH_TOOL_PANEL: "videoeditor:switch-tool-panel",
  PLAYER_TIME_UPDATE: "videoeditor:player-time-update",
  PANEL_SWITCH: "videoeditor:panel-switch",
  TRACK_BLOCK_DRAGGING: "videoeditor:trackblock-dragging",
  TRACK_BLOCK_DRAG_END: "videoeditor:trackblock-drag-end",
  TOGGLE_AUDIO_WAVEFORM: "videoeditor:toggle-audio-waveform",
  PLAYER_RESET: "videoeditor:player-reset",
  CLOSE_TRACK_BLOCK_CONTEXT_MENU: "videoeditor:close-track-block-context-menu",
  TOOL_PANEL_SWITCH: "videoeditor:tool-panel-switch",
  PLAYER_PLAY_START_OR_PAUSE: "videoeditor:player-play-start-or-pause",
  PLAYER_SEEK_FORWARD: "videoeditor:player-seek-forward",
  PLAYER_SEEK_BACK: "videoeditor:player-seek-back",
  REFRESH_TEXT_OVERLAY_TOOL_PANEL: "videoeditor:refresh-text-overlay-tool-panel",
  REFRESH_IMAGE_OVERLAY_TOOL_PANEL: "videoeditor:refresh-image-overlay-tool-panel",
  /**
   * Fired when the user enters drawing mode from the DrawTab switch.
   */
  DRAW_MODE_ENTER: "videoeditor:draw-mode-enter",
  /**
   * Fired when the user exits drawing mode from the DrawTab switch.
   */
  DRAW_MODE_EXIT: "videoeditor:draw-mode-exit",
  /**
   * Fired when a component needs the player to stop playing without
   * resetting its position or clearing its state.
   */
  PLAYER_PAUSE: "videoeditor:player-pause",
  /**
   * Fired by the region-select window when the user clicks the Start
   * button inside the confirmed selection overlay.
   */
  REGION_START_RECORDING: "region-start-recording",
  /**
   * Fired by the region-select window when the user clicks the Pause
   * button inside the confirmed selection overlay.
   */
  REGION_PAUSE_RECORDING: "region-pause-recording",
  /**
   * Fired by the region-select window when the user clicks the Stop
   * button inside the confirmed selection overlay.
   */
  REGION_STOP_RECORDING: "region-stop-recording",
  /**
   * Fired by the region-select window whenever the selection rectangle
   * changes (drag / resize / preset / input). The payload carries the
   * latest { x, y, width, height } in logical monitor coordinates.
   */
  REGION_RECT_CHANGED: "region-rect-changed",
  /**
   * Fired by the main window when the user presses Stop, so the
   * region-select overlay closes immediately and does not leave a
   * lingering dashed selection border on screen.
   */
  REGION_SELECT_CLOSE: "region-select-close",
  /**
   * Fired when the screen-record history list needs to be reloaded
   * from the backend (e.g. a new recording has finished exporting, or
   * another window modified the persisted task directories).
   *
   * Only ONE event is used for the screen-record history refresh.
   */
  REFRESH_SCREEN_RECORD_HISTORY: "videoeditor:refresh-screen-record-history",
  /**
   * Fired when the user opens the color grading panel
   * (e.g. enters the Color Grading tab / starts a grading session).
   */
  OPEN_COLOR_GRADING: "videoeditor:open-color-grading",
  /**
   * Fired when the user closes the color grading panel
   * (e.g. leaves the Color Grading tab / ends a grading session).
   */
  CLOSE_COLOR_GRADING: "videoeditor:close-color-grading",
  /**
   * Fired when the user selects a node inside the color grading panel.
   * Payload: { sessionId, trackBlockId, nodeId }.
   */
  SELECTED_COLOR_GRADING_NODE: "videoeditor:selected-color-grading-node",
  /**
   * Fired when the color grading panel needs to refresh the preview frame
   * for a single grading node.
   * Payload: { nodeId }.
   */
  REFRESH_COLOR_GRADING_NODE_FRAME: "videoeditor:refresh-color-grading-node-frame",
  /**
   * Fired when a caller wants to programmatically set the color grading
   * node canvas (e.g. applying a preset from an external panel).
   * Payload: { sessionId?, trackBlockId?, nodes } where `nodes` matches the
   * `COLOR_GRADING_GRAPH_PRESETS.nodes` shape (title + grading + from).
   */
  SET_COLOR_GRADING_NODE_CANVAS: "videoeditor:set-color-grading-node-canvas",
  /**
   * Fired when the audio mixer panel should open
   * (e.g. the user clicks the Audio Mixer entry).
   */
  OPEN_AUDIO_MIXER: "videoeditor:open-audio-mixer",
  /**
   * Fired when the audio mixer panel should close
   * (e.g. the user leaves the Audio Mixer entry).
   */
  CLOSE_AUDIO_MIXER: "videoeditor:close-audio-mixer",
  REFRESH_AUDIO_MIXER: "videoeditor:refresh-audio-mixer",
  /**
   * Fired by the audio mixer panel when its local preview playback
   * starts or resumes. Payload: { sessionId?, trackBlockId?, isPlaying: true }.
   */
  AUDIO_MIXER_PLAY: "videoeditor:audio-mixer-play",
  /**
   * Fired by the audio mixer panel when its local preview playback is
   * paused or stopped. Payload: { sessionId?, trackBlockId?, isPlaying: false }.
   */
  AUDIO_MIXER_PAUSE: "videoeditor:audio-mixer-pause",
  /**
   * Fired when the cutout image panel should open
   * (e.g. the user clicks the Cutout Image entry).
   */
  OPEN_CUTOUT_IMAGE: "videoeditor:open-cutout-image",
  /**
   * Fired when the cutout image panel should close
   * (e.g. the user leaves the Cutout Image entry).
   */
  CLOSE_CUTOUT_IMAGE: "videoeditor:close-cutout-image",
  /**
   * Fired when the cutout image panel updates its persisted operations
   * state (ops list, picked colors, edge feather, active tool, brush size).
   * The canonical state lives in videoEditorStateManager.getCutoutOpsState();
   * the payload only carries the session / block context.
   */
  CUTOUT_OPS_UPDATED: "videoeditor:cutout-ops-updated",
  /**
   * Fired when the cutout canvas needs to redraw from the canonical ops
   * state (e.g. after undo / redo changes the cursor).
   */
  CUTOUT_REDRAW: "videoeditor:cutout-redraw",
  /**
   * refresh session export cover
   */
  REFRESH_SESSION_EXPORT_COVER: "videoeditor:refresh-session-export-cover",
} as const;
export type PanelType = "timeline" | "text-overlay" | "transition" | "basic" | "none";
export const PANEL_TYPES = {
  TIMELINE: "timeline" as PanelType,
  TEXT_OVERLAY: "text-overlay" as PanelType,
  IMAGE_OVERLAY: "image-overlay" as PanelType,
  TRANSITION: "transition" as PanelType,
  BASIC: "basic" as PanelType,
  NONE: "none" as PanelType,
} as const;
/** Payload carried by the refresh-session-export-cover event. */
export interface RefreshSessionExportCoverPayload {
  sessionId?: string;
}
/**
 * Payload carried by color grading open/close events.
 */
export interface ColorGradingEventPayload {
  sessionId?: string;
  trackBlockId?: string;
  trackId?: string;
}
/**
 * Payload carried by audio mixer open/close events.
 */
export interface AudioMixerEventPayload {
  sessionId?: string;
}
/**
 * Payload carried by cutout image open/close events.
 */
export interface CutoutImageEventPayload {
  sessionId?: string;
  trackBlockId?: string;
}
export interface ToolPanelSwitchEvent {
  panelType: PanelType;
  expand?: boolean;
}
export interface PanelSwitchEvent {
  panelType: PanelType;
  data?: any;
}
export interface TextSelectedEvent {
  blockId: string;
  sessionId: string;
  overlay: any;
}
export interface TextDeselectedEvent {
  sessionId: string;
}
export interface TextUpdatedEvent {
  blockId: string;
  updates: any;
  sessionId: string;
}
export interface TextDeletedEvent {
  blockId: string;
  sessionId: string;
}
export interface ClipSelectedEvent {
  trackBlockId: string;
  trackId: string | null;
  trackBlockData: any;
}
export interface ClipDeselectedEvent {
  trackBlockId: string;
}
export interface PlayerResetEvent {
  sessionId: string;
}
/**
 * Payload carried by the overlay tool-panel refresh events.
 */
export interface OverlayToolPanelRefreshPayload {
  blockId?: string;
  percent_x?: number;
  percent_y?: number;
  percent_width?: number;
  percent_height?: number;
  scale?: number;
  opacity?: number;
  rotation?: number;
  z_index?: number;
}
/**
 * Payload carried by draw mode events.
 */
export interface DrawModeEventPayload {
  sessionId?: string;
}
/**
 * Payload carried by the player pause event.
 */
export interface PlayerPauseEventPayload {
  sessionId?: string;
}
/**
 * Payload carried by the screen-record history refresh event.
 */
export interface RefreshScreenRecordHistoryPayload {
  sessionId?: string;
}
/**
 * Payload carried by the selected-color-grading-node event.
 */
export interface SelectedColorGradingNodeEventPayload {
  sessionId?: string;
  trackBlockId?: string;
  nodeId?: string;
}
/**
 * Payload carried by the refresh-color-grading-node-frame event.
 */
export interface RefreshColorGradingNodeFrameEventPayload {
  nodeId: string;
}
export interface CutoutRedrawEventPayload {
  sessionId?: string;
  trackBlockId?: string | null;
}
/**
 * A single node entry inside the SET_COLOR_GRADING_NODE_CANVAS payload.
 */
export interface ColorGradingNodeCanvasNodePayload {
  titleZh: string;
  titleEn: string;
  /** Offset from the canvas anchor point, in canvas units. */
  dx: number;
  dy: number;
  grading: any;
  /** Indices of upstream nodes inside this payload. */
  from: number[];
}
/**
 * Payload carried by the set-color-grading-node-canvas event.
 */
export interface SetColorGradingNodeCanvasEventPayload {
  sessionId?: string;
  trackBlockId?: string;
  nodes: ColorGradingNodeCanvasNodePayload[];
}
/**
 * Payload carried by the audio mixer play / pause events.
 */
export interface AudioMixerPlaybackEventPayload {
  sessionId?: string;
  trackBlockId?: string;
  isPlaying: boolean;
}
/**
 * Dispatches a panel switch event to switch the active panel.
 * @param panelType - The type of panel to switch to.
 * @param data - Optional additional data to pass with the event.
 */
export const dispatchPanelSwitch = (panelType: PanelType, data?: any) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.PANEL_SWITCH, {
      detail: { panelType, data },
    }),
  );
};
/**
 * Dispatches an event indicating that a text overlay has been selected.
 * @param blockId - The ID of the text block.
 * @param sessionId - The session ID.
 * @param overlay - The overlay data.
 */
export const dispatchOverlayTextSelected = (blockId: string, sessionId: string, overlay: any) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.OVERLAY_TEXT_SELECTED, {
      detail: { blockId, sessionId, overlay },
    }),
  );
};
/**
 * Dispatches an event indicating that a text overlay has been deselected.
 * @param sessionId - The session ID.
 */
export const dispatchOverlayTextDeselected = (sessionId: string) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.OVERLAY_TEXT_DESELECTED, {
      detail: { sessionId },
    }),
  );
};
/**
 * Dispatches an event indicating that a clip (track block) has been selected.
 * @param trackBlockId - The ID of the track block.
 * @param trackId - The ID of the track, or null.
 * @param trackBlockData - The track block data.
 */
export const dispatchClipSelected = (trackBlockId: string, trackId: string | null, trackBlockData: any) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.TRACK_BLOCK_SELECTED, {
      detail: { trackBlockId, trackId, trackBlockData },
    }),
  );
};
/**
 * Dispatches an event indicating that a clip (track block) has been deselected.
 * @param trackBlockId - The ID of the track block.
 */
export const dispatchClipDeselected = (trackBlockId: string) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.TRACK_BLOCK_DESELECTED, {
      detail: { trackBlockId },
    }),
  );
};
/**
 * Registers a listener for panel switch events.
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listener.
 */
export const onPanelSwitch = (callback: (event: CustomEvent<PanelSwitchEvent>) => void) => {
  window.addEventListener(WINDOW_EVENTS.PANEL_SWITCH, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.PANEL_SWITCH, callback as EventListener);
};
/**
 * Registers a listener for text overlay selection events.
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listener.
 */
export const onOverlayTextSelected = (callback: (event: CustomEvent<TextSelectedEvent>) => void) => {
  window.addEventListener(WINDOW_EVENTS.OVERLAY_TEXT_SELECTED, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.OVERLAY_TEXT_SELECTED, callback as EventListener);
};
/**
 * Registers a listener for text overlay deselection events.
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listener.
 */
export const onOverlayTextDeselected = (callback: (event: CustomEvent<TextDeselectedEvent>) => void) => {
  window.addEventListener(WINDOW_EVENTS.OVERLAY_TEXT_DESELECTED, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.OVERLAY_TEXT_DESELECTED, callback as EventListener);
};
/**
 * Registers a listener for image overlay selection events.
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listener.
 */
export const onOverlayImageSelected = (callback: (event: CustomEvent<TextSelectedEvent>) => void) => {
  window.addEventListener(WINDOW_EVENTS.OVERLAY_IMAGE_SELECTED, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.OVERLAY_IMAGE_SELECTED, callback as EventListener);
};
/**
 * Registers a listener for image overlay deselection events.
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listener.
 */
export const onOverlayImageDeselected = (callback: (event: CustomEvent<TextDeselectedEvent>) => void) => {
  window.addEventListener(WINDOW_EVENTS.OVERLAY_IMAGE_DESELECTED, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.OVERLAY_IMAGE_DESELECTED, callback as EventListener);
};
/**
 * Registers a listener for clip (track block) selection events.
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listener.
 */
export const onClipSelected = (callback: (event: CustomEvent<ClipSelectedEvent>) => void) => {
  window.addEventListener(WINDOW_EVENTS.TRACK_BLOCK_SELECTED, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.TRACK_BLOCK_SELECTED, callback as EventListener);
};
/**
 * Registers a listener for clip (track block) deselection events.
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listener.
 */
export const onClipDeselected = (callback: (event: CustomEvent<ClipDeselectedEvent>) => void) => {
  window.addEventListener(WINDOW_EVENTS.TRACK_BLOCK_DESELECTED, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.TRACK_BLOCK_DESELECTED, callback as EventListener);
};
/**
 * Dispatches an event to add a new text overlay.
 * @param content - The text content.
 * @param sessionId - The session ID.
 * @param currentTime - The current time position for the overlay.
 * @param category - The category of the text overlay.
 */
export const dispatchAddTextOverlay = (content: string, sessionId: string, currentTime: number, category: string) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.ADD_TEXT_OVERLAY, {
      detail: { content, sessionId, currentTime, category },
    }),
  );
};
/**
 * Dispatches an event to select a specific overlay.
 * @param blockId - The ID of the overlay block.
 * @param sessionId - The session ID.
 */
export const dispatchSelectOverlay = (blockId: string, sessionId: string) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.SELECT_OVERLAY, {
      detail: { blockId, sessionId },
    }),
  );
};
/**
 * Dispatches an event to add a new image overlay.
 * @param imagePath - The file path of the image.
 * @param sessionId - The session ID.
 */
export const dispatchAddImageOverlay = (imagePath: string, sessionId: string) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.ADD_IMAGE_OVERLAY, {
      detail: { imagePath, sessionId },
    }),
  );
};
/**
 * Dispatches an event indicating that an image overlay has been selected.
 * @param blockId - The ID of the image block.
 * @param sessionId - The session ID.
 * @param overlay - The overlay data.
 */
export const dispatchOverlayImageSelected = (blockId: string, sessionId: string, overlay: any) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.OVERLAY_IMAGE_SELECTED, {
      detail: { blockId, sessionId, overlay },
    }),
  );
};
/**
 * Dispatches an event indicating that an image overlay has been deselected.
 * @param sessionId - The session ID.
 */
export const dispatchOverlayImageDeselected = (sessionId: string) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.OVERLAY_IMAGE_DESELECTED, {
      detail: { sessionId },
    }),
  );
};
export interface MainFrameSelectedEvent {
  sessionId: string;
  trackBlockId: string;
  trackId: string;
  mainFrame: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
}
export interface SwitchToolPanelEvent {
  panelType: "transform" | "crop" | "none";
  trackBlockId?: string;
  trackId?: string;
  data?: any;
}
/**
 * Dispatches an event indicating that a main frame has been selected.
 * @param sessionId - The session ID.
 * @param trackBlockId - The ID of the track block.
 * @param trackId - The ID of the track.
 * @param mainFrame - The main frame coordinates and dimensions.
 */
export const dispatchMainFrameSelected = (sessionId: string, trackBlockId: string, trackId: string) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.MAIN_FRAME_SELECTED, {
      detail: { sessionId, trackBlockId, trackId },
    }),
  );
};
/**
 * Dispatches an event indicating that a main frame has been deselected.
 * @param sessionId - The session ID.
 */
export const dispatchMainFrameDeselected = (sessionId: string) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.MAIN_FRAME_DESELECTED, {
      detail: { sessionId },
    }),
  );
};
/**
 * Dispatches an event to switch the tool panel.
 * @param panelType - The type of tool panel to switch to.
 * @param trackBlockId - Optional track block ID.
 * @param trackId - Optional track ID.
 * @param data - Optional additional data.
 */
export const dispatchSwitchToolPanel = (panelType: "transform" | "crop" | "none", trackBlockId?: string, trackId?: string, data?: any) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.SWITCH_TOOL_PANEL, {
      detail: { panelType, trackBlockId, trackId, data },
    }),
  );
};
/**
 * Registers a listener for main frame selection events.
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listener.
 */
export const onMainFrameSelected = (callback: (event: CustomEvent<MainFrameSelectedEvent>) => void) => {
  window.addEventListener(WINDOW_EVENTS.MAIN_FRAME_SELECTED, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.MAIN_FRAME_SELECTED, callback as EventListener);
};
/**
 * Registers a listener for main frame deselection events.
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listener.
 */
export const onMainFrameDeselected = (callback: (event: CustomEvent<{ sessionId: string }>) => void) => {
  window.addEventListener(WINDOW_EVENTS.MAIN_FRAME_DESELECTED, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.MAIN_FRAME_DESELECTED, callback as EventListener);
};
/**
 * Registers a listener for tool panel switch events.
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listener.
 */
export const onSwitchToolPanel = (callback: (event: CustomEvent<SwitchToolPanelEvent>) => void) => {
  window.addEventListener(WINDOW_EVENTS.SWITCH_TOOL_PANEL, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.SWITCH_TOOL_PANEL, callback as EventListener);
};
export interface PlayerTimeUpdateEvent {
  sessionId: string;
  time: number;
  isPlaying: boolean;
}
/**
 * Dispatches a player time update event.
 * @param sessionId - The session ID.
 * @param time - The current player time.
 * @param isPlaying - Whether the player is currently playing.
 */
export const dispatchPlayerTimeUpdate = (sessionId: string, time: number, isPlaying: boolean) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.PLAYER_TIME_UPDATE, {
      detail: { sessionId, time, isPlaying },
    }),
  );
};
/**
 * Registers a listener for player time update events.
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listener.
 */
export const onPlayerTimeUpdate = (callback: (event: CustomEvent<PlayerTimeUpdateEvent>) => void) => {
  window.addEventListener(WINDOW_EVENTS.PLAYER_TIME_UPDATE, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.PLAYER_TIME_UPDATE, callback as EventListener);
};
export interface TrackBlockDraggingEvent {
  sessionId: string;
  trackBlockId: string;
  trackId: string;
  newOffset: number;
  newStart: number;
  newEnd: number;
  deltaTime: number;
  isMultiSelect: boolean;
  selectedIds?: string[];
}
export interface TrackBlockDragEndEvent {
  sessionId: string;
  trackBlockId: string;
  trackId: string;
  finalOffset: number;
  finalStart: number;
  finalEnd: number;
  isMultiSelect: boolean;
  selectedIds?: string[];
}
/**
 * Dispatches a track block dragging event during a drag operation.
 */
export const dispatchTrackBlockDragging = (sessionId: string, trackBlockId: string, trackId: string, newOffset: number, newStart: number, newEnd: number, deltaTime: number, isMultiSelect: boolean = false, selectedIds?: string[]) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.TRACK_BLOCK_DRAGGING, {
      detail: {
        sessionId,
        trackBlockId,
        trackId,
        newOffset,
        newStart,
        newEnd,
        deltaTime,
        isMultiSelect,
        selectedIds,
      },
    }),
  );
};
/**
 * Dispatches a track block drag end event when a drag operation completes.
 */
export const dispatchTrackBlockDragEnd = (sessionId: string, trackBlockId: string, trackId: string, finalOffset: number, finalStart: number, finalEnd: number, isMultiSelect: boolean = false, selectedIds?: string[]) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.TRACK_BLOCK_DRAG_END, {
      detail: {
        sessionId,
        trackBlockId,
        trackId,
        finalOffset,
        finalStart,
        finalEnd,
        isMultiSelect,
        selectedIds,
      },
    }),
  );
};
/**
 * Registers a listener for track block dragging events.
 */
export const onTrackBlockDragging = (callback: (event: CustomEvent<TrackBlockDraggingEvent>) => void) => {
  window.addEventListener(WINDOW_EVENTS.TRACK_BLOCK_DRAGGING, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.TRACK_BLOCK_DRAGGING, callback as EventListener);
};
/**
 * Registers a listener for track block drag end events.
 */
export const onTrackBlockDragEnd = (callback: (event: CustomEvent<TrackBlockDragEndEvent>) => void) => {
  window.addEventListener(WINDOW_EVENTS.TRACK_BLOCK_DRAG_END, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.TRACK_BLOCK_DRAG_END, callback as EventListener);
};
/**
 * Generates the event key for track block thumbnail refresh
 */
export const getTrackBlockRefreshKey = (sessionId: string, trackBlockId: string): string => {
  return `track-block-refresh-${sessionId}-${trackBlockId}`;
};
/**
 * Triggers a thumbnail refresh for a single track block
 */
export const dispatchTrackBlockRefresh = (sessionId: string, trackBlockId: string) => {
  const eventKey = getTrackBlockRefreshKey(sessionId, trackBlockId);
  window.dispatchEvent(
    new CustomEvent(eventKey, {
      detail: { sessionId, trackBlockId },
    }),
  );
};
/**
 * Triggers thumbnail refresh for multiple track blocks in batch
 */
export const dispatchTrackBlockRefreshBatch = (sessionId: string, blocks: Array<{ trackId: string; trackBlockId: string }>) => {
  blocks.forEach(({ trackId, trackBlockId }) => {
    dispatchTrackBlockRefresh(sessionId, trackBlockId);
  });
};
/**
 * Listens for track block thumbnail refresh events
 */
export const onTrackBlockRefresh = (sessionId: string, trackBlockId: string, callback: (event: CustomEvent) => void) => {
  const eventKey = getTrackBlockRefreshKey(sessionId, trackBlockId);
  window.addEventListener(eventKey, callback as EventListener);
  return () => window.removeEventListener(eventKey, callback as EventListener);
};
/**
 * Dispatches player refresh events for a given session.
 * @param sessionId - The session ID.
 */
export const dispatchRefreshPlayer = (sessionId: string) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.REFRESH_PLAYER, {
      detail: { sessionId },
    }),
  );
};
/**
 * Dispatches both timeline events for a given session.
 * @param sessionId - The session ID.
 */
export const dispatchRefreshTimeline = (sessionId: string) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.REFRESH_TIMELINE, {
      detail: { sessionId },
    }),
  );
};
/**
 * Dispatches both timeline and player refresh events for a given session.
 * @param sessionId - The session ID.
 */
export const dispatchRefreshTimelineAndPlayer = (sessionId: string) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.REFRESH_TIMELINE, {
      detail: { sessionId },
    }),
  );
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.REFRESH_PLAYER, {
      detail: { sessionId },
    }),
  );
};
export const dispatchClearTimelineAndPlayer = (sessionId: string) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.CLEAR_TIMELINE, {
      detail: { sessionId },
    }),
  );
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.CLEAR_PLAYER, {
      detail: { sessionId },
    }),
  );
};
/**
 * Dispatches a player reset event
 */
export const dispatchPlayerReset = (sessionId: string) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.PLAYER_RESET, {
      detail: { sessionId },
    }),
  );
};
/**
 * Listens for player reset events
 */
export const onPlayerReset = (callback: (event: CustomEvent<PlayerResetEvent>) => void) => {
  window.addEventListener(WINDOW_EVENTS.PLAYER_RESET, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.PLAYER_RESET, callback as EventListener);
};
/**
 * Dispatches an event to close all track block context menus
 */
export const dispatchCloseTrackBlockContextMenu = () => {
  window.dispatchEvent(new CustomEvent(WINDOW_EVENTS.CLOSE_TRACK_BLOCK_CONTEXT_MENU));
};
/**
 * Listens for close track block context menu events
 */
export const onCloseTrackBlockContextMenu = (callback: () => void) => {
  const handler = () => callback();
  window.addEventListener(WINDOW_EVENTS.CLOSE_TRACK_BLOCK_CONTEXT_MENU, handler);
  return () => window.removeEventListener(WINDOW_EVENTS.CLOSE_TRACK_BLOCK_CONTEXT_MENU, handler);
};
export const dispatchToolPanelSwitch = (panelType: PanelType, expand: boolean = true) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.TOOL_PANEL_SWITCH, {
      detail: { panelType, expand },
    }),
  );
};
export const onToolPanelSwitch = (callback: (event: CustomEvent<ToolPanelSwitchEvent>) => void) => {
  window.addEventListener(WINDOW_EVENTS.TOOL_PANEL_SWITCH, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.TOOL_PANEL_SWITCH, callback as EventListener);
};
/**
 * Dispatches a player play or pause event.
 * @param sessionId - The session ID.
 * @param time - The current player time when play started.
 */
export const dispatchPlayerPlayOrPauseStart = () => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.PLAYER_PLAY_START_OR_PAUSE, {
      detail: {},
    }),
  );
};
/**
 * Registers a listener for player play or pause events.
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listener.
 */
export const onPlayerPlayOrPause = (callback: (event: CustomEvent) => void) => {
  window.addEventListener(WINDOW_EVENTS.PLAYER_PLAY_START_OR_PAUSE, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.PLAYER_PLAY_START_OR_PAUSE, callback as EventListener);
};
/**
 * Dispatches a player seek forward event.
 */
export const dispatchPlayerSeekForward = () => {
  window.dispatchEvent(new CustomEvent(WINDOW_EVENTS.PLAYER_SEEK_FORWARD));
};
/**
 * Dispatches a player seek back event.
 */
export const dispatchPlayerSeekBack = () => {
  window.dispatchEvent(new CustomEvent(WINDOW_EVENTS.PLAYER_SEEK_BACK));
};
/**
 * Registers a listener for player seek forward events.
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listener.
 */
export const onPlayerSeekForward = (callback: () => void) => {
  const handler = () => callback();
  window.addEventListener(WINDOW_EVENTS.PLAYER_SEEK_FORWARD, handler);
  return () => window.removeEventListener(WINDOW_EVENTS.PLAYER_SEEK_FORWARD, handler);
};
/**
 * Registers a listener for player seek back events.
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listener.
 */
export const onPlayerSeekBack = (callback: () => void) => {
  const handler = () => callback();
  window.addEventListener(WINDOW_EVENTS.PLAYER_SEEK_BACK, handler);
  return () => window.removeEventListener(WINDOW_EVENTS.PLAYER_SEEK_BACK, handler);
};
/**
 * Dispatches a refresh event to update the overlay tool panel.
 */
export const dispatchRefreshTextOverlayToolPanel = (payload?: OverlayToolPanelRefreshPayload) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.REFRESH_TEXT_OVERLAY_TOOL_PANEL, {
      detail: payload ?? {},
    }),
  );
};
export const dispatchRefreshImageOverlayToolPanel = (payload?: OverlayToolPanelRefreshPayload) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.REFRESH_IMAGE_OVERLAY_TOOL_PANEL, {
      detail: payload ?? {},
    }),
  );
};
/**
 * Registers a listener for the overlay tool panel refresh event.
 *
 * @param callback - The callback function to execute when the refresh event occurs.
 *                   Receives the CustomEvent as its only argument. The event
 *                   detail may contain a live geometry payload when the
 *                   refresh was triggered by a canvas drag / resize.
 * @returns A cleanup function that removes the event listener when called.
 *          Use this to prevent memory leaks when the component unmounts.
 *
 * @example
 * useEffect(() => {
 *   const unsubscribe = onRefreshTextOverlayToolPanel(() => {
 *     // Refresh panel data from backend
 *     syncFromProps();
 *   });
 *   return unsubscribe;
 * }, []);
 *
 * useEffect(() => {
 *   const unsubscribe = onRefreshImageOverlayToolPanel(() => {
 *     // Refresh panel data from backend
 *     syncFromProps();
 *   });
 *   return unsubscribe;
 * }, []);
 */
export const onRefreshTextOverlayToolPanel = (callback: (event: CustomEvent<OverlayToolPanelRefreshPayload>) => void) => {
  window.addEventListener(WINDOW_EVENTS.REFRESH_TEXT_OVERLAY_TOOL_PANEL, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.REFRESH_TEXT_OVERLAY_TOOL_PANEL, callback as EventListener);
};
export const onRefreshImageOverlayToolPanel = (callback: (event: CustomEvent<OverlayToolPanelRefreshPayload>) => void) => {
  window.addEventListener(WINDOW_EVENTS.REFRESH_IMAGE_OVERLAY_TOOL_PANEL, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.REFRESH_IMAGE_OVERLAY_TOOL_PANEL, callback as EventListener);
};
/**
 * Dispatches an event to reset all selection state (single-select, multi-select, main frame, overlay text/image). Equivalent to clicking an empty timeline area.
 */
export const dispatchResetAllSelections = (sessionId: string) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.RESET_ALL_SELECTIONS, {
      detail: { sessionId },
    }),
  );
};
/**
 * Listens for reset-all-selections events.
 */
export const onResetAllSelections = (callback: (event: CustomEvent<{ sessionId: string }>) => void) => {
  window.addEventListener(WINDOW_EVENTS.RESET_ALL_SELECTIONS, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.RESET_ALL_SELECTIONS, callback as EventListener);
};
/**
 * Dispatches a draw-mode-enter event.
 */
export const dispatchDrawModeEnter = (sessionId?: string) => {
  videoEditorStateManager.setIsDrawMode(true);
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.DRAW_MODE_ENTER, {
      detail: { sessionId },
    }),
  );
};
/**
 * Dispatches a draw-mode-exit event.
 */
export const dispatchDrawModeExit = (sessionId?: string) => {
  videoEditorStateManager.setIsDrawMode(false);
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.DRAW_MODE_EXIT, {
      detail: { sessionId },
    }),
  );
};
/**
 * Registers a listener for draw-mode-enter events.
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listener.
 */
export const onDrawModeEnter = (callback: (event: CustomEvent<DrawModeEventPayload>) => void) => {
  window.addEventListener(WINDOW_EVENTS.DRAW_MODE_ENTER, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.DRAW_MODE_ENTER, callback as EventListener);
};
/**
 * Registers a listener for draw-mode-exit events.
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listener.
 */
export const onDrawModeExit = (callback: (event: CustomEvent<DrawModeEventPayload>) => void) => {
  window.addEventListener(WINDOW_EVENTS.DRAW_MODE_EXIT, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.DRAW_MODE_EXIT, callback as EventListener);
};
/**
 * Dispatches a player pause request.
 *
 * @param sessionId - Optional session ID whose player should be paused.
 *                    If omitted, the player may decide to ignore the
 *                    request or pause unconditionally.
 */
export const dispatchPlayerPause = (sessionId?: string) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.PLAYER_PAUSE, {
      detail: { sessionId },
    }),
  );
};
/**
 * Registers a listener for player pause requests.
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listener.
 */
export const onPlayerPause = (callback: (event: CustomEvent<PlayerPauseEventPayload>) => void) => {
  window.addEventListener(WINDOW_EVENTS.PLAYER_PAUSE, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.PLAYER_PAUSE, callback as EventListener);
};
/**
 * Dispatches an event requesting a reload of the persisted screen-record
 * history list from the backend.
 *
 * @param sessionId - Optional session ID for scoping the refresh.
 */
export const dispatchRefreshScreenRecordHistory = (sessionId?: string) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.REFRESH_SCREEN_RECORD_HISTORY, {
      detail: { sessionId },
    }),
  );
};
/**
 * Registers a listener for the screen-record history refresh event.
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listener.
 */
export const onRefreshScreenRecordHistory = (callback: (event: CustomEvent<RefreshScreenRecordHistoryPayload>) => void) => {
  window.addEventListener(WINDOW_EVENTS.REFRESH_SCREEN_RECORD_HISTORY, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.REFRESH_SCREEN_RECORD_HISTORY, callback as EventListener);
};
/**
 * Dispatches an event indicating that the color grading panel should open.
 *
 * @param payload - Optional session / track block context for the grading panel.
 */
export const dispatchOpenColorGrading = (payload?: ColorGradingEventPayload) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.OPEN_COLOR_GRADING, {
      detail: payload ?? {},
    }),
  );
};
/**
 * Dispatches an event indicating that the color grading panel should close.
 *
 * @param payload - Optional session / track block context for the grading panel.
 */
export const dispatchCloseColorGrading = (payload?: ColorGradingEventPayload) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.CLOSE_COLOR_GRADING, {
      detail: payload ?? {},
    }),
  );
};
/**
 * Registers a listener for color grading open events.
 *
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listener.
 */
export const onOpenColorGrading = (callback: (event: CustomEvent<ColorGradingEventPayload>) => void) => {
  window.addEventListener(WINDOW_EVENTS.OPEN_COLOR_GRADING, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.OPEN_COLOR_GRADING, callback as EventListener);
};
/**
 * Registers a listener for color grading close events.
 *
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listener.
 */
export const onCloseColorGrading = (callback: (event: CustomEvent<ColorGradingEventPayload>) => void) => {
  window.addEventListener(WINDOW_EVENTS.CLOSE_COLOR_GRADING, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.CLOSE_COLOR_GRADING, callback as EventListener);
};
/**
 * Dispatches an event indicating that a color grading node has been selected.
 *
 * @param sessionId    - The session ID.
 * @param trackBlockId - The track block ID that owns the grading graph.
 * @param nodeId       - The selected grading node ID.
 */
export const dispatchSelectedColorGradingNode = (sessionId: string, trackBlockId: string, nodeId: string) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.SELECTED_COLOR_GRADING_NODE, {
      detail: { sessionId, trackBlockId, nodeId },
    }),
  );
};
/**
 * Registers a listener for selected-color-grading-node events.
 *
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listener.
 */
export const onSelectedColorGradingNode = (callback: (event: CustomEvent<SelectedColorGradingNodeEventPayload>) => void) => {
  window.addEventListener(WINDOW_EVENTS.SELECTED_COLOR_GRADING_NODE, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.SELECTED_COLOR_GRADING_NODE, callback as EventListener);
};
/**
 * Dispatches an event requesting a refresh of the preview frame for a
 * single color grading node.
 *
 * @param nodeId - The grading node whose preview frame should be refreshed.
 */
export const dispatchRefreshColorGradingNodeFrame = (nodeId: string) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.REFRESH_COLOR_GRADING_NODE_FRAME, {
      detail: { nodeId },
    }),
  );
};
/**
 * Registers a listener for refresh-color-grading-node-frame events.
 *
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listener.
 */
export const onRefreshColorGradingNodeFrame = (callback: (event: CustomEvent<RefreshColorGradingNodeFrameEventPayload>) => void) => {
  window.addEventListener(WINDOW_EVENTS.REFRESH_COLOR_GRADING_NODE_FRAME, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.REFRESH_COLOR_GRADING_NODE_FRAME, callback as EventListener);
};
/**
 * Dispatches an event asking the color grading node canvas to replace its
 * current contents with the supplied node + grading payload.
 *
 * The payload mirrors a graph preset (`ColorGradingGraphPresetDef.nodes`),
 * so callers can forward preset definitions directly.
 *
 * @param payload - Session / track block context plus the node list to render.
 */
export const dispatchSetColorGradingNodeCanvas = (payload: SetColorGradingNodeCanvasEventPayload) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.SET_COLOR_GRADING_NODE_CANVAS, {
      detail: payload,
    }),
  );
};
/**
 * Registers a listener for set-color-grading-node-canvas events.
 *
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listener.
 */
export const onSetColorGradingNodeCanvas = (callback: (event: CustomEvent<SetColorGradingNodeCanvasEventPayload>) => void) => {
  window.addEventListener(WINDOW_EVENTS.SET_COLOR_GRADING_NODE_CANVAS, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.SET_COLOR_GRADING_NODE_CANVAS, callback as EventListener);
};
/**
 * Dispatches an event indicating that the audio mixer panel should open.
 *
 * @param payload - Optional session context for the audio mixer.
 */
export const dispatchOpenAudioMixer = (payload?: AudioMixerEventPayload) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.OPEN_AUDIO_MIXER, {
      detail: payload ?? {},
    }),
  );
};
/**
 * Dispatches an event indicating that the audio mixer panel should close.
 *
 * @param payload - Optional session context for the audio mixer.
 */
export const dispatchCloseAudioMixer = (payload?: AudioMixerEventPayload) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.CLOSE_AUDIO_MIXER, {
      detail: payload ?? {},
    }),
  );
};
/**
 * Registers a listener for audio mixer open events.
 *
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listener.
 */
export const onOpenAudioMixer = (callback: (event: CustomEvent<AudioMixerEventPayload>) => void) => {
  window.addEventListener(WINDOW_EVENTS.OPEN_AUDIO_MIXER, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.OPEN_AUDIO_MIXER, callback as EventListener);
};
/**
 * Registers a listener for audio mixer close events.
 *
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listener.
 */
export const onCloseAudioMixer = (callback: (event: CustomEvent<AudioMixerEventPayload>) => void) => {
  window.addEventListener(WINDOW_EVENTS.CLOSE_AUDIO_MIXER, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.CLOSE_AUDIO_MIXER, callback as EventListener);
};
/**
 * Dispatches an event requesting the audio mixer panel to refresh its data.
 *
 * @param payload - Optional session context for the audio mixer refresh.
 */
export const dispatchRefreshAudioMixer = (payload?: AudioMixerEventPayload) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.REFRESH_AUDIO_MIXER, {
      detail: payload ?? {},
    }),
  );
};
/**
 * Registers a listener for audio mixer refresh events.
 *
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listener.
 */
export const onRefreshAudioMixer = (callback: (event: CustomEvent<AudioMixerEventPayload>) => void) => {
  window.addEventListener(WINDOW_EVENTS.REFRESH_AUDIO_MIXER, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.REFRESH_AUDIO_MIXER, callback as EventListener);
};
/**
 * Dispatches an event indicating that the audio mixer preview playback
 * has started or resumed.
 *
 * @param payload - Optional session / block context for the mixer playback.
 */
export const dispatchAudioMixerPlay = (payload?: Omit<AudioMixerPlaybackEventPayload, "isPlaying">) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.AUDIO_MIXER_PLAY, {
      detail: { ...(payload ?? {}), isPlaying: true },
    }),
  );
};
/**
 * Dispatches an event indicating that the audio mixer preview playback
 * has been paused or stopped.
 *
 * @param payload - Optional session / block context for the mixer playback.
 */
export const dispatchAudioMixerPause = (payload?: Omit<AudioMixerPlaybackEventPayload, "isPlaying">) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.AUDIO_MIXER_PAUSE, {
      detail: { ...(payload ?? {}), isPlaying: false },
    }),
  );
};
/**
 * Registers a listener that fires whenever the audio mixer preview
 * playback starts or pauses.
 *
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listeners.
 */
export const onAudioMixerPlayback = (callback: (event: CustomEvent<AudioMixerPlaybackEventPayload>) => void) => {
  const playHandler = (event: Event) => callback(event as CustomEvent<AudioMixerPlaybackEventPayload>);
  const pauseHandler = (event: Event) => callback(event as CustomEvent<AudioMixerPlaybackEventPayload>);
  window.addEventListener(WINDOW_EVENTS.AUDIO_MIXER_PLAY, playHandler);
  window.addEventListener(WINDOW_EVENTS.AUDIO_MIXER_PAUSE, pauseHandler);
  return () => {
    window.removeEventListener(WINDOW_EVENTS.AUDIO_MIXER_PLAY, playHandler);
    window.removeEventListener(WINDOW_EVENTS.AUDIO_MIXER_PAUSE, pauseHandler);
  };
};
/**
 * Dispatches an event indicating that the cutout image panel should open.
 *
 * @param payload - Session / track block context for the cutout image panel.
 */
export const dispatchOpenCutoutImage = (payload?: CutoutImageEventPayload) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.OPEN_CUTOUT_IMAGE, {
      detail: payload ?? {},
    }),
  );
};
/**
 * Dispatches an event indicating that the cutout image panel should close.
 *
 * @param payload - Session / track block context for the cutout image panel.
 */
export const dispatchCloseCutoutImage = (payload?: CutoutImageEventPayload) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.CLOSE_CUTOUT_IMAGE, {
      detail: payload ?? {},
    }),
  );
};
/**
 * Registers a listener for cutout image open events.
 *
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listener.
 */
export const onOpenCutoutImage = (callback: (event: CustomEvent<CutoutImageEventPayload>) => void) => {
  window.addEventListener(WINDOW_EVENTS.OPEN_CUTOUT_IMAGE, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.OPEN_CUTOUT_IMAGE, callback as EventListener);
};
/**
 * Registers a listener for cutout image close events.
 *
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listener.
 */
export const onCloseCutoutImage = (callback: (event: CustomEvent<CutoutImageEventPayload>) => void) => {
  window.addEventListener(WINDOW_EVENTS.CLOSE_CUTOUT_IMAGE, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.CLOSE_CUTOUT_IMAGE, callback as EventListener);
};
/**
 * Dispatches a redraw request for the cutout canvas.
 */
export const dispatchCutoutRedraw = (payload?: CutoutRedrawEventPayload) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.CUTOUT_REDRAW, {
      detail: payload ?? {},
    }),
  );
};
/**
 * Registers a listener for cutout redraw requests.
 */
export const onCutoutRedraw = (callback: (event: CustomEvent<CutoutRedrawEventPayload>) => void) => {
  window.addEventListener(WINDOW_EVENTS.CUTOUT_REDRAW, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.CUTOUT_REDRAW, callback as EventListener);
};
/**
 * Dispatches an event requesting a refresh of the session export cover
 * (e.g. after the cover was uploaded / cropped / replaced).
 *
 * @param payload - Optional session context for the refresh.
 */
export const dispatchRefreshSessionExportCover = (payload?: RefreshSessionExportCoverPayload) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.REFRESH_SESSION_EXPORT_COVER, {
      detail: payload ?? {},
    }),
  );
};
/**
 * Registers a listener for the refresh-session-export-cover event.
 *
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listener.
 */
export const onRefreshSessionExportCover = (callback: (event: CustomEvent<RefreshSessionExportCoverPayload>) => void) => {
  window.addEventListener(WINDOW_EVENTS.REFRESH_SESSION_EXPORT_COVER, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.REFRESH_SESSION_EXPORT_COVER, callback as EventListener);
};
/**
 * Payload carried by the overlay-image-settings event.
 */
export interface OverlayImageSettingsEventPayload {
  sessionId?: string;
  blockId?: string;
  // Geometry
  percent_x?: number;
  percent_y?: number;
  percent_width?: number;
  percent_height?: number;
  pixel_x?: number;
  pixel_y?: number;
  pixel_width?: number;
  pixel_height?: number;
  // Transform
  scale?: number;
  rotation?: number;
  opacity?: number;
  z_index?: number;
  reversed?: boolean;
  // Corner radius
  percent_radius?: number;
  pixel_radius?: number;
  // Resource / fit
  resource_path?: string;
  fit_mode?: string;
  visible?: boolean;
  locked?: boolean;
  anchor?: string;
}
/**
 * Dispatches an overlay-image-settings event.
 *
 * @param payload - Session / block context plus the settings to apply.
 */
export const dispatchOverlayImageCanvasSettings = (payload: OverlayImageSettingsEventPayload) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.OVERLAY_IMAGE_CANVAS_SETTINGS, {
      detail: payload,
    }),
  );
};
/**
 * Registers a listener for overlay-image-settings events.
 *
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listener.
 */
export const onOverlayImageCanvasSettings = (callback: (event: CustomEvent<OverlayImageSettingsEventPayload>) => void) => {
  window.addEventListener(WINDOW_EVENTS.OVERLAY_IMAGE_CANVAS_SETTINGS, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.OVERLAY_IMAGE_CANVAS_SETTINGS, callback as EventListener);
};
/**
 * Dispatches an overlay-image-settings event.
 *
 * @param payload - Session / block context plus the settings to apply.
 */
export const dispatchOverlayImagePanelSettings = (payload: OverlayImageSettingsEventPayload) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.OVERLAY_IMAGE_PANEL_SETTINGS, {
      detail: payload,
    }),
  );
};
/**
 * Registers a listener for overlay-image-settings events.
 *
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listener.
 */
export const onOverlayImagePanelSettings = (callback: (event: CustomEvent<OverlayImageSettingsEventPayload>) => void) => {
  window.addEventListener(WINDOW_EVENTS.OVERLAY_IMAGE_PANEL_SETTINGS, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.OVERLAY_IMAGE_PANEL_SETTINGS, callback as EventListener);
};
/**
 * Payload carried by the overlay-text-settings events.
 * Covers transform fields only (position / size / rotation / scale / opacity).
 */
export interface OverlayTextSettingsEventPayload {
  sessionId?: string;
  blockId?: string;
  percent_x?: number;
  percent_y?: number;
  percent_width?: number;
  percent_height?: number;
  rotation?: number;
  scale?: number;
  opacity?: number;
  font_size?: number;
}
/**
 * Dispatches an overlay-text-settings event from the canvas to the panel.
 *
 * @param payload - Session / block context plus the transform values.
 */
export const dispatchOverlayTextCanvasSettings = (payload: OverlayTextSettingsEventPayload) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.OVERLAY_TEXT_CANVAS_SETTINGS, {
      detail: payload,
    }),
  );
};
/**
 * Registers a listener for overlay-text-canvas-settings events.
 *
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listener.
 */
export const onOverlayTextCanvasSettings = (callback: (event: CustomEvent<OverlayTextSettingsEventPayload>) => void) => {
  window.addEventListener(WINDOW_EVENTS.OVERLAY_TEXT_CANVAS_SETTINGS, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.OVERLAY_TEXT_CANVAS_SETTINGS, callback as EventListener);
};
/**
 * Dispatches an overlay-text-settings event from the panel to the canvas.
 *
 * @param payload - Session / block context plus the transform values.
 */
export const dispatchOverlayTextPanelSettings = (payload: OverlayTextSettingsEventPayload) => {
  window.dispatchEvent(
    new CustomEvent(WINDOW_EVENTS.OVERLAY_TEXT_PANEL_SETTINGS, {
      detail: payload,
    }),
  );
};
/**
 * Registers a listener for overlay-text-panel-settings events.
 *
 * @param callback - The callback function to invoke when the event occurs.
 * @returns A cleanup function to remove the event listener.
 */
export const onOverlayTextPanelSettings = (callback: (event: CustomEvent<OverlayTextSettingsEventPayload>) => void) => {
  window.addEventListener(WINDOW_EVENTS.OVERLAY_TEXT_PANEL_SETTINGS, callback as EventListener);
  return () => window.removeEventListener(WINDOW_EVENTS.OVERLAY_TEXT_PANEL_SETTINGS, callback as EventListener);
};
