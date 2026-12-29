// Minimum width of the history chata and chat panel
export const HISTORY_AND_CHAT_PANEL_MIN_WIDTH = 250;
// max width of the history chat and chat panel
export const HISTORY_AND_CHAT_PANEL_MAX_WIDTH = 400;
// default width of the history chat panel
export const HISTORY_CHAT_PANEL_DEFAULT_WIDTH = 300;
// video edit min window width
export const VIDEO_EDIT_MIN_WINDOW_WIDTH = 720;
// play min width
export const PLAY_MIN_WIDTH = 300;
// video edit area panel min width
export const VIDEO_EDIT_PANEL_MIN_WIDTH = 380;
// video edit area panel max width
export const VIDEO_EDIT_PANEL_MAX_WIDTH = 450;
// audio edit area panel min width
export const AUDIO_EDIT_PANEL_MIN_WIDTH = 300;
// audio edit area panel max width
export const AUDIO_EDIT_PANEL_MAX_WIDTH = 350;
// player prefetch duration
export const PLAYER_PREFETCH_DURATION = 20;
// time line default duration
export const TIME_LINE_DEFAULT_DURATION = 60;
// default current time
export const DEFAULT_CURRENT_TIME = 0.0;
// default playback rate
export const DEFAULT_PLAYBACK_RATE = 1.0;
// Base seek step in seconds for <-- / --> buttons
export const BASE_SEEK_STEP = 5;
// Base frame step in seconds for frame-by-frame stepping
export const BASE_FRAME_STEP = 1 / 30;
/**
 * Playback cursor speed boost multiplier.
 */
export const PLAYBACK_CURSOR_BOOST = 2.0;
/**
 * Seek step boost multiplier.
 */
export const SEEK_STEP_BOOST = 2.0;
/**
 * Frame step boost multiplier.
 */
export const FRAME_STEP_BOOST = 2.0;
// max audio volume
export const MAX_AUDIO_VOLUME = 200;
// Maximum session-level volume multiplier, aligned with the backend constant.
export const MAX_SESSION_VOLUME = MAX_AUDIO_VOLUME / 100;
// default overlay duration
const DEFAULT_OVERLAY_DURATION = 5;
/**
 * Tool type union used by the draw settings.
 */
export type DrawToolType =
    | "pencil"
    | "pen"
    | "brush"
    | "marker"
    | "eraser"
    | "highlighter"
    | "sparkle"
    | "mosaic"
    | "emoji"
    | "heart"
    | "bubble"
    | "confetti";
/**
 * Brush shape union.
 */
export type DrawBrushShape = "square" | "circle";
/**
 * Snapshot of every DrawTab parameter.
 */
export interface DrawSettings {
    /** Currently selected drawing tool. */
    activeTool: DrawToolType;
    /** Brush size in pixels. */
    brushSize: number;
    /** Brush shape (square / circle). */
    brushShape: DrawBrushShape;
    /** Current color as an "#rrggbb" string. */
    color: string;
    /** Current alpha (0-255). */
    alpha: number;
    /**
     * Currently selected emoji, used only when `activeTool === "emoji"`.
     */
    emoji: string;
}
/**
 * Default draw settings.
 */
export const DEFAULT_DRAW_SETTINGS: DrawSettings = {
    activeTool: "pencil",
    brushSize: 4,
    brushShape: "square",
    color: "#000000",
    alpha: 255,
    emoji: "⭐",
};
/**
 * A single point in canvas coordinates.
 */
export interface DrawPoint {
    /** X coordinate in canvas space. */
    x: number;
    /** Y coordinate in canvas space. */
    y: number;
}
/**
 * A single stroke recorded by the drawing canvas.
 */
export interface DrawStroke {
    /** Stable identifier for this stroke. */
    id: string;
    /** Tool used for this stroke. */
    tool: string;
    /** Brush size in pixels. */
    brushSize: number;
    /** Brush shape, "square" or "circle". */
    brushShape: string;
    /** Stroke colour as an "#rrggbb" string. */
    color: string;
    /** Stroke alpha, 0-255. */
    alpha: number;
    /** Ordered list of points in canvas coordinates. */
    points: DrawPoint[];
    /** Creation timestamp in milliseconds since the UNIX epoch. */
    createdAt: number;
}
/**
 * Global state for the video editing subsystem.
 */
interface VideoEditorState {
    /** Current seek time in seconds */
    currentSeekTime: number;
    /** Session-level playback rate */
    playbackRate: number;
    /** Currently single-selected track block / overlay block ID */
    selectedTrackBlockId: string | null;
    /** Currently multi-selected track block / overlay block IDs */
    multiSelectedTrackBlockIds: string[];
    /**
     * Currently active audio mixer ID for the selected track block.
     */
    trackBlockAudioMixerId: string | null;
    /**
     * Currently active color grading ID for the selected track block.
     */
    trackBlockColorGradingId: string | null;
    /**
     * Whether the drawing mode is currently active.
     */
    isDrawMode: boolean;
    /**
     * Whether the cutout image panel is currently open.
     */
    isOpenCutoutImage: boolean;
    /**
     * Persisted DrawTab parameters (tool / size / shape / color / alpha).
     */
    drawSettings: DrawSettings;
    /**
     * All strokes recorded during the current drawing session.
     */
    drawStrokes: DrawStroke[];
    /**
     * X position of the capture region in
     * physical monitor coordinates.
     */
    screenRecordX: number;
    /**
     * Y position of the capture region in
     * physical monitor coordinates.
     */
    screenRecordY: number;
    /**
     * width of the capture region in pixels.
     */
    screenRecordWidth: number;
    /**
     * height of the capture region in pixels.
     */
    screenRecordHeight: number;
}
const state: VideoEditorState = {
    currentSeekTime: DEFAULT_CURRENT_TIME,
    playbackRate: DEFAULT_PLAYBACK_RATE,
    selectedTrackBlockId: null,
    multiSelectedTrackBlockIds: [],
    trackBlockAudioMixerId: null,
    trackBlockColorGradingId: null,
    isDrawMode: false,
    isOpenCutoutImage: false,
    drawSettings: { ...DEFAULT_DRAW_SETTINGS },
    drawStrokes: [],
    screenRecordX: 0,
    screenRecordY: 0,
    screenRecordWidth: 0,
    screenRecordHeight: 0,
};
export const videoEditorStateManager = {
    /**
     * Get the current seek time
     * @returns Current time in seconds
     */
    getCurrentSeekTime(): number {
        return state.currentSeekTime;
    },
    /**
     * Set the current seek time
     * @param time - Time in seconds
     */
    setCurrentSeekTime(time: number): void {
        state.currentSeekTime = time;
    },
    /**
     * Reset seek time to DEFAULT_CURRENT_TIME
     */
    reset(): void {
        state.currentSeekTime = DEFAULT_CURRENT_TIME;
    },
    /**
     * Get the current session playback rate
     * @returns Current playback rate (e.g., 1.0, 1.5, 2.0)
     */
    getPlaybackRate(): number {
        return state.playbackRate;
    },
    /**
     * Set the session playback rate
     * @param rate - Playback rate (e.g., 1.0, 1.5, 2.0)
     */
    setPlaybackRate(rate: number): void {
        state.playbackRate = Math.max(0.1, Math.min(16, rate));
    },
    /**
     * Reset playback rate to DEFAULT_PLAYBACK_RATE
     */
    resetPlaybackRate(): void {
        state.playbackRate = DEFAULT_PLAYBACK_RATE;
    },
    /**
     * Get the playback cursor rate (playbackRate * cursor boost)
     * Used for cursor movement during playback.
     *
     * @returns Effective cursor rate
     */
    getPlaybackCursorRate(): number {
        return state.playbackRate * PLAYBACK_CURSOR_BOOST;
    },
    /**
     * Get the effective seek step time adjusted by playback rate and boost.
     *
     * @param baseStep - Base step time in seconds (default: BASE_SEEK_STEP)
     * @returns Effective step time = baseStep * playbackRate * SEEK_STEP_BOOST
     */
    getEffectiveSeekStep(baseStep: number = BASE_SEEK_STEP): number {
        return baseStep * state.playbackRate * SEEK_STEP_BOOST;
    },
    /**
     * Get the effective frame step time adjusted by playback rate and boost.
     * Used for frame-by-frame stepping.
     *
     * @param baseStep - Base frame step in seconds (default: BASE_FRAME_STEP)
     * @returns Effective frame step = baseStep * playbackRate * FRAME_STEP_BOOST
     */
    getEffectiveFrameStep(baseStep: number = BASE_FRAME_STEP): number {
        return baseStep * state.playbackRate * FRAME_STEP_BOOST;
    },
    /**
     * Get the current single-selected block ID
     * @returns Selected block ID, or null if nothing is selected
     */
    getSelectedTrackBlockId(): string | null {
        return state.selectedTrackBlockId;
    },
    /**
     * Set the current single-selected block ID
     * @param id - Selected block ID, or null to clear
     */
    setSelectedTrackBlockId(id: string | null): void {
        state.selectedTrackBlockId = id;
    },
    /**
     * Get the current multi-selected block IDs
     * @returns Array of selected block IDs
     */
    getMultiSelectedTrackBlockIds(): string[] {
        return state.multiSelectedTrackBlockIds;
    },
    /**
     * Set the current multi-selected block IDs
     * @param ids - Array of selected block IDs
     */
    setMultiSelectedTrackBlockIds(ids: string[]): void {
        state.multiSelectedTrackBlockIds = ids;
    },
    /**
     * Get the current track block audio mixer ID
     * @returns Mixer ID, or null when nothing is selected
     */
    getTrackBlockAudioMixerId(): string | null {
        return state.trackBlockAudioMixerId;
    },
    /**
     * Set the current track block audio mixer ID
     * @param id - Mixer ID, or null to clear
     */
    setTrackBlockAudioMixerId(id: string | null): void {
        state.trackBlockAudioMixerId = id;
    },
    /**
     * Reset the track block audio mixer ID to null
     */
    resetTrackBlockAudioMixerId(): void {
        state.trackBlockAudioMixerId = null;
    },
    /**
     * Get the current track block color grading ID
     * @returns Color grading ID, or null when nothing is selected
     */
    getTrackBlockColorGradingId(): string | null {
        return state.trackBlockColorGradingId;
    },
    /**
     * Set the current track block color grading ID
     * @param id - Color grading ID, or null to clear
     */
    setTrackBlockColorGradingId(id: string | null): void {
        state.trackBlockColorGradingId = id;
    },
    /**
     * Reset the track block color grading ID to null
     */
    resetTrackBlockColorGradingId(): void {
        state.trackBlockColorGradingId = null;
    },
    /**
     * Get whether the drawing mode is currently active.
     * @returns True if draw mode is on
     */
    getIsDrawMode(): boolean {
        return state.isDrawMode;
    },
    /**
     * Set the drawing mode state.
     * @param active - True to enable draw mode, false to disable
     */
    setIsDrawMode(active: boolean): void {
        state.isDrawMode = active;
    },
    /**
     * Get whether the cutout image panel is currently open.
     */
    getIsOpenCutoutImage(): boolean {
        return state.isOpenCutoutImage;
    },
    /**
     * Set whether the cutout image panel is currently open.
     */
    setIsOpenCutoutImage(open: boolean): void {
        state.isOpenCutoutImage = open;
    },
    /**
     * Get the persisted DrawTab parameters.
     */
    getDrawSettings(): DrawSettings {
        return { ...state.drawSettings };
    },
    /**
     * Replace the persisted DrawTab parameters.
     */
    setDrawSettings(settings: DrawSettings): void {
        state.drawSettings = { ...settings };
    },
    /**
     * Partially update the persisted DrawTab parameters. Missing keys
     * are left untouched.
     */
    updateDrawSettings(partial: Partial<DrawSettings>): void {
        state.drawSettings = { ...state.drawSettings, ...partial };
    },
    /**
     * Reset the persisted DrawTab parameters to their defaults.
     */
    resetDrawSettings(): void {
        state.drawSettings = { ...DEFAULT_DRAW_SETTINGS };
    },
    /**
     * Get the current drawing strokes.
     */
    getDrawStrokes(): DrawStroke[] {
        return state.drawStrokes.map((s) => ({
            ...s,
            points: s.points.map((p) => ({ x: p.x, y: p.y })),
        }));
    },
    /**
     * Replace the entire stroke list.
     */
    setDrawStrokes(strokes: DrawStroke[]): void {
        state.drawStrokes = strokes.map((s) => ({
            ...s,
            points: s.points.map((p) => ({ x: p.x, y: p.y })),
        }));
    },
    /**
     * Append one completed stroke.
     */
    addDrawStroke(stroke: DrawStroke): void {
        state.drawStrokes.push({
            ...stroke,
            points: stroke.points.map((p) => ({ x: p.x, y: p.y })),
        });
    },
    /**
     * Clear all recorded strokes.
     */
    clearDrawStrokes(): void {
        state.drawStrokes = [];
    },
    /**
     * Get the current screen-record selection rectangle.
     */
    getScreenRecordRect(): { x: number; y: number; width: number; height: number } {
        return {
            x: state.screenRecordX,
            y: state.screenRecordY,
            width: state.screenRecordWidth,
            height: state.screenRecordHeight,
        };
    },
    /**
     * Set the current screen-record selection rectangle.
     *
     * @param x      - X position in physical monitor coordinates.
     * @param y      - Y position in physical monitor coordinates.
     * @param width  - Width of the capture region in pixels.
     * @param height - Height of the capture region in pixels.
     */
    setScreenRecordRect(x: number, y: number, width: number, height: number): void {
        state.screenRecordX = x;
        state.screenRecordY = y;
        state.screenRecordWidth = width;
        state.screenRecordHeight = height;
    },
    /**
     * Reset the screen-record selection rectangle to (0, 0, 0, 0).
     */
    resetScreenRecordRect(): void {
        state.screenRecordX = 0;
        state.screenRecordY = 0;
        state.screenRecordWidth = 0;
        state.screenRecordHeight = 0;
    },
    clear(): void {
        state.currentSeekTime = DEFAULT_CURRENT_TIME;
        state.playbackRate = DEFAULT_PLAYBACK_RATE;
        state.selectedTrackBlockId = null;
        state.multiSelectedTrackBlockIds = [];
        // Reset the track block audio mixer ID when the editor state is cleared.
        state.trackBlockAudioMixerId = null;
        // Reset the track block color grading ID when the editor state is cleared.
        state.trackBlockColorGradingId = null;
        // Reset draw mode when the editor state is cleared.
        state.isDrawMode = false;
        // Reset the cutout image open flag when the editor state is cleared.
        state.isOpenCutoutImage = false;
        // Reset draw settings when the editor state is cleared.
        state.drawSettings = { ...DEFAULT_DRAW_SETTINGS };
        // Reset recorded strokes when the editor state is cleared.
        state.drawStrokes = [];
        // Reset the screen-record selection rectangle as well.
        state.screenRecordX = 0;
        state.screenRecordY = 0;
        state.screenRecordWidth = 0;
        state.screenRecordHeight = 0;
    }
};