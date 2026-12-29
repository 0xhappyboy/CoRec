use crate::subsystem::{MouseMovedPayload, APP_HANDLE};
use tauri::Emitter;
/// Event name broadcast to the frontend whenever the global cursor moves.
pub const MOUSE_MOVED_EVENT: &str = "screen-record://mouse-moved";
/// Event name broadcast to the frontend whenever the camera list is ready.
pub const CAMERAS_READY_EVENT: &str = "screen-record://cameras-ready";
use serde::{Deserialize, Serialize};
/// Event name for notifying the frontend to refresh the persisted
/// screen-record history list.
pub const REFRESH_SCREEN_RECORD_HISTORY: &str = "screen-record:refresh-history";
/// Payload for the screen-record history refresh event.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RefreshScreenRecordHistoryPayload {
    /// Optional session ID that triggered the refresh. May be `None` when the refresh was triggered by a global action.
    pub session_id: Option<String>,
    /// Timestamp of the refresh event.
    pub timestamp: String,
}
/// Emit a refresh event to notify the frontend to reload the persisted
/// screen-record history list.
pub fn emit_refresh_screen_record_history(app_handle: &tauri::AppHandle, session_id: Option<&str>) {
    let payload = RefreshScreenRecordHistoryPayload { session_id: session_id.map(|s| s.to_string()), timestamp: chrono::Local::now().to_rfc3339() };
    let _ = app_handle.emit(REFRESH_SCREEN_RECORD_HISTORY, payload);
}
pub fn emit_mouse_moved(x: i32, y: i32) {
    let Some(app) = APP_HANDLE.get() else {
        return;
    };
    let _ = app.emit(MOUSE_MOVED_EVENT, MouseMovedPayload { x, y });
}
pub fn emit_cameras_ready() {
    let Some(app) = APP_HANDLE.get() else {
        return;
    };
    let _ = app.emit(CAMERAS_READY_EVENT, ());
}
