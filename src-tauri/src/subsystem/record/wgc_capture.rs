#![cfg(target_os = "windows")]
use crate::subsystem::{FrameQueue, QueuedFrame, RecordStatus};
use std::collections::HashMap;
use std::ffi::c_void;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};
use windows_capture::capture::{Context, GraphicsCaptureApiHandler};
use windows_capture::frame::Frame;
use windows_capture::graphics_capture_api::InternalCaptureControl;
use windows_capture::monitor::Monitor;
use windows_capture::settings::{ColorFormat, CursorCaptureSettings, DirtyRegionSettings, DrawBorderSettings, MinimumUpdateIntervalSettings, SecondaryWindowSettings, Settings};
use windows_capture::window::Window;
/// Description of a single capture-capable window, matching the shape of
/// the existing `WindowInfo` so the frontend can consume it unchanged.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct WgcWindowInfo {
    /// Opaque identifier: we use the window's HWND as a decimal string.
    pub id: String,
    /// Window title as reported by the OS.
    pub title: String,
    /// Owning process name, when available.
    pub app_name: Option<String>,
    /// Window width in physical pixels.
    pub width: u32,
    /// Window height in physical pixels.
    pub height: u32,
    /// X position on the virtual desktop.
    pub x: i32,
    /// Y position on the virtual desktop.
    pub y: i32,
    /// Whether the window is currently minimized.
    pub is_minimized: bool,
}
/// Shared cache holding the most recent frame produced by the WGC handler.
type LatestFrameSlot = Arc<Mutex<Option<(Vec<u8>, u32, u32)>>>;
/// Flags passed into `WgcPump`: the destination queue, the shared
/// lifecycle status, the output format, the target fps and the shared
/// "latest frame" slot.
type WgcFlags = (Arc<FrameQueue>, Arc<Mutex<RecordStatus>>, String, u32, LatestFrameSlot);
/// Flags passed into `PreviewPump`: the shared "latest frame" slot and
/// a stop flag.
type PreviewFlags = (LatestFrameSlot, Arc<AtomicBool>);
/// The preview canvas used to call `capture_single_raw` once per frame,
/// which internally created a brand-new WGC session per call.
struct PreviewSession {
    /// The most recent RGBA frame plus its dimensions.
    latest: LatestFrameSlot,
    /// Set to true to ask the handler to stop and exit the loop.
    stop: Arc<AtomicBool>,
    /// Join handle of the thread that owns the WGC session.
    handle: Mutex<Option<std::thread::JoinHandle<()>>>,
}
impl PreviewSession {
    /// Signal the session to stop and wait for its thread to finish.
    fn shutdown(&self) {
        self.stop.store(true, Ordering::Relaxed);
        if let Ok(mut guard) = self.handle.lock() {
            if let Some(handle) = guard.take() {
                let _ = handle.join();
            }
        }
    }
}
/// A `PreviewSession` keyed by the preview target ("win:<hwnd>" or "mon:<index>").
static PREVIEW_SESSIONS: OnceLock<Mutex<HashMap<String, Arc<PreviewSession>>>> = OnceLock::new();
fn preview_sessions() -> &'static Mutex<HashMap<String, Arc<PreviewSession>>> {
    PREVIEW_SESSIONS.get_or_init(|| Mutex::new(HashMap::new()))
}
/// Handler that continuously pushes frames into a shared slot for the preview canvas.
struct PreviewPump {
    latest: LatestFrameSlot,
    stop: Arc<AtomicBool>,
}
impl GraphicsCaptureApiHandler for PreviewPump {
    type Flags = PreviewFlags;
    type Error = Box<dyn std::error::Error + Send + Sync>;
    fn new(ctx: Context<Self::Flags>) -> Result<Self, Self::Error> {
        let (latest, stop) = ctx.flags;
        Ok(Self { latest, stop })
    }
    fn on_frame_arrived(&mut self, frame: &mut Frame, capture_control: InternalCaptureControl) -> Result<(), Self::Error> {
        if self.stop.load(Ordering::Relaxed) {
            capture_control.stop();
            return Ok(());
        }
        let w = frame.width();
        let h = frame.height();
        if w == 0 || h == 0 {
            return Ok(());
        }
        let mut frame_buf = frame.buffer()?;
        let raw: &[u8] = frame_buf.as_raw_buffer();
        let rgba = pack_wgc_rgba(raw, w, h);
        if let Ok(mut slot) = self.latest.lock() {
            *slot = Some((rgba, w, h));
        }
        Ok(())
    }
}
/// Start (or return an existing) preview session for the given key.
fn get_or_start_preview_session(key: &str, window_id: Option<&str>, monitor_index: Option<u32>) -> Result<Arc<PreviewSession>, String> {
    let map = preview_sessions();
    {
        let guard = map.lock().unwrap();
        if let Some(existing) = guard.get(key) {
            return Ok(existing.clone());
        }
    }
    // Build the capture source outside the lock.
    let latest: LatestFrameSlot = Arc::new(Mutex::new(None));
    let stop = Arc::new(AtomicBool::new(false));
    let flags: PreviewFlags = (latest.clone(), stop.clone());
    let control = if let Some(id) = window_id {
        let window = window_from_id(id)?;
        let settings = Settings::new(window, CursorCaptureSettings::Default, DrawBorderSettings::Default, SecondaryWindowSettings::Default, MinimumUpdateIntervalSettings::Default, DirtyRegionSettings::Default, ColorFormat::Rgba8, flags);
        match PreviewPump::start_free_threaded(settings) {
            Ok(c) => c,
            Err(e) => return Err(format!("WGC preview start failed: {:?}", e)),
        }
    } else {
        let idx = monitor_index.unwrap_or(0) as usize;
        let monitor = Monitor::from_index(idx).map_err(|e| format!("Monitor::from_index failed: {:?}", e))?;
        let settings = Settings::new(monitor, CursorCaptureSettings::Default, DrawBorderSettings::Default, SecondaryWindowSettings::Default, MinimumUpdateIntervalSettings::Default, DirtyRegionSettings::Default, ColorFormat::Rgba8, flags);
        match PreviewPump::start_free_threaded(settings) {
            Ok(c) => c,
            Err(e) => return Err(format!("WGC preview start failed: {:?}", e)),
        }
    };
    // A small waiter thread that periodically polls `stop` and calls `control.stop()` so the WGC session can be torn down cleanly.
    let stop_thread = stop.clone();
    let handle = std::thread::Builder::new()
        .name(format!("wgc-preview-{}", key))
        .spawn(move || {
            while !stop_thread.load(Ordering::Relaxed) {
                std::thread::sleep(Duration::from_millis(50));
            }
            let _ = control.stop();
        })
        .map_err(|e| format!("failed to spawn preview thread: {e}"))?;
    let session = Arc::new(PreviewSession { latest, stop, handle: Mutex::new(Some(handle)) });
    let mut guard = map.lock().unwrap();
    if let Some(existing) = guard.get(key) {
        let existing = existing.clone();
        drop(guard);
        session.shutdown();
        return Ok(existing);
    }
    guard.insert(key.to_string(), session.clone());
    Ok(session)
}
/// Whether the WGC capture path can be used on this machine.
pub fn is_available() -> bool {
    Monitor::primary().is_ok()
}
/// Enumerate every top-level window that WGC can capture.
pub fn enumerate_windows() -> Result<Vec<WgcWindowInfo>, String> {
    let windows_raw = xcap::Window::all().map_err(|e| format!("failed to enumerate windows: {}", e))?;
    let mut out = Vec::with_capacity(windows_raw.len());
    for window in windows_raw {
        let id = match window.id() {
            Ok(id) => id,
            Err(_) => continue,
        };
        let width = window.width().unwrap_or(0);
        let height = window.height().unwrap_or(0);
        if width == 0 || height == 0 {
            continue;
        }
        out.push(WgcWindowInfo { id: id.to_string(), title: window.title().unwrap_or_default(), app_name: window.app_name().ok(), width, height, x: window.x().unwrap_or(0), y: window.y().unwrap_or(0), is_minimized: window.is_minimized().unwrap_or(false) });
    }
    Ok(out)
}
/// Build a `windows_capture::window::Window` from the decimal HWND string the frontend received during enumeration.
fn window_from_id(window_id: &str) -> Result<Window, String> {
    let hwnd_val: isize = window_id.parse().map_err(|_| format!("invalid WGC window id: {}", window_id))?;
    let window = Window::from_raw_hwnd(hwnd_val as *mut c_void);
    if !window.is_valid() {
        return Err(format!("window is not valid for WGC capture: {}", window_id));
    }
    Ok(window)
}
/// Strip the GPU row padding from a WGC frame buffer so the result is a
/// tightly-packed RGBA8 buffer of size `width * height * 4`.
fn pack_wgc_rgba(raw: &[u8], width: u32, height: u32) -> Vec<u8> {
    let w = width as usize;
    let h = height as usize;
    if w == 0 || h == 0 {
        return Vec::new();
    }
    let tight_row_bytes = w * 4;
    let row_stride = if h > 0 && raw.len() >= tight_row_bytes * h && raw.len() % h == 0 { raw.len() / h } else { tight_row_bytes };
    let mut packed: Vec<u8> = Vec::with_capacity(tight_row_bytes * h);
    for row in 0..h {
        let start = row * row_stride;
        let end = start + tight_row_bytes;
        if end > raw.len() {
            break;
        }
        // `ColorFormat::Rgba8` already delivers tightly-packed RGBA, so
        // just copy the row without any channel swap.
        packed.extend_from_slice(&raw[start..end]);
    }
    packed
}
/// Grab one raw RGBA frame from a window via WGC, for the preview canvas.
pub fn capture_single_raw(window_id: &str) -> Result<(Vec<u8>, u32, u32), String> {
    let key = format!("win:{}", window_id);
    let session = get_or_start_preview_session(&key, Some(window_id), None)?;
    // Wait briefly for the first frame if the session just started.
    let deadline = Instant::now() + Duration::from_millis(1500);
    loop {
        {
            let guard = session.latest.lock().unwrap();
            if let Some((raw, w, h)) = guard.as_ref() {
                return Ok((raw.clone(), *w, *h));
            }
        }
        if Instant::now() >= deadline {
            return Err("WGC preview timed out waiting for first frame".to_string());
        }
        std::thread::sleep(Duration::from_millis(10));
    }
}
/// Grab one raw RGBA frame from a monitor via WGC, for the preview canvas.
pub fn capture_single_raw_monitor(monitor_index: u32) -> Result<(Vec<u8>, u32, u32), String> {
    let key = format!("mon:{}", monitor_index);
    let session = get_or_start_preview_session(&key, None, Some(monitor_index))?;
    let deadline = Instant::now() + Duration::from_millis(1500);
    loop {
        {
            let guard = session.latest.lock().unwrap();
            if let Some((raw, w, h)) = guard.as_ref() {
                return Ok((raw.clone(), *w, *h));
            }
        }
        if Instant::now() >= deadline {
            return Err("WGC preview timed out waiting for first frame".to_string());
        }
        std::thread::sleep(Duration::from_millis(10));
    }
}
/// Stop and drop a preview session for the given window id.
pub fn release_preview_session(window_id: &str) {
    let key = format!("win:{}", window_id);
    let removed = {
        let map = preview_sessions();
        let mut guard = map.lock().unwrap();
        guard.remove(&key)
    };
    if let Some(session) = removed {
        // `shutdown` takes `&self`, so this works regardless of how
        // many `Arc` clones are still alive.
        session.shutdown();
    }
}
/// The WGC handler that receives real frames from the OS.
struct WgcPump {
    queue: Arc<FrameQueue>,
    status: Arc<Mutex<RecordStatus>>,
    format: String,
    min_interval: Duration,
    last_emit: Instant,
    second_start: Instant,
    frames_this_second: u64,
    total_frames: u64,
    /// Shared cache of the most recent frame for the ticker thread.
    latest: LatestFrameSlot,
}
impl GraphicsCaptureApiHandler for WgcPump {
    type Flags = WgcFlags;
    type Error = Box<dyn std::error::Error + Send + Sync>;
    fn new(ctx: Context<Self::Flags>) -> Result<Self, Self::Error> {
        let (queue, status, format, target_fps, latest) = ctx.flags;
        let min_interval = if target_fps == 0 { Duration::from_millis(33) } else { Duration::from_millis((1000u64 / target_fps as u64).max(1)) };
        let now = Instant::now();
        Ok(Self { queue, status, format, min_interval, last_emit: now - min_interval, second_start: now, frames_this_second: 0, total_frames: 0, latest })
    }
    fn on_frame_arrived(&mut self, frame: &mut Frame, capture_control: InternalCaptureControl) -> Result<(), Self::Error> {
        // Termination checks: queue shutdown or recorder status leaving
        // the Recording state.
        if self.queue.is_shutdown() {
            capture_control.stop();
            return Ok(());
        }
        let current = match self.status.lock() {
            Ok(g) => *g,
            Err(p) => *p.into_inner(),
        };
        if current == RecordStatus::Stopping || current == RecordStatus::Draining {
            capture_control.stop();
            return Ok(());
        }
        if current != RecordStatus::Recording {
            return Ok(());
        }
        let w = frame.width();
        let h = frame.height();
        if w == 0 || h == 0 {
            return Ok(());
        }
        let mut frame_buf = frame.buffer()?;
        let raw: &[u8] = frame_buf.as_raw_buffer();
        let rgba = pack_wgc_rgba(raw, w, h);
        if let Ok(mut slot) = self.latest.lock() {
            *slot = Some((rgba.clone(), w, h));
        }
        let now = Instant::now();
        if now.duration_since(self.last_emit) < self.min_interval {
            return Ok(());
        }
        let queued = QueuedFrame { raw: rgba, width: w, height: h, format: self.format.clone() };
        let (pushed, _waited_ms) = self.queue.push_blocking(queued);
        if !pushed {
            capture_control.stop();
            return Ok(());
        }
        self.last_emit = Instant::now();
        self.frames_this_second += 1;
        self.total_frames += 1;
        if self.second_start.elapsed() >= Duration::from_secs(1) {
            let secs = self.second_start.elapsed().as_secs_f64();
            self.second_start = Instant::now();
            self.frames_this_second = 0;
        }
        Ok(())
    }
}
/// Blocking WGC capture loop that feeds raw frames into the shared queue.
pub fn pump_loop(window_id: Option<String>, display_index: Option<u32>, target_fps: u32, queue: Arc<FrameQueue>, status: Arc<Mutex<RecordStatus>>, format: String) {
    // Shared slot for the most recent frame, used by the ticker thread.
    let latest: LatestFrameSlot = Arc::new(Mutex::new(None));
    let flags: WgcFlags = (queue.clone(), status.clone(), format.clone(), target_fps, latest.clone());
    let control = match window_id.as_deref() {
        Some(id) => {
            let window = match window_from_id(id) {
                Ok(w) => w,
                Err(e) => {
                    return;
                }
            };
            let settings = Settings::new(window, CursorCaptureSettings::Default, DrawBorderSettings::Default, SecondaryWindowSettings::Default, MinimumUpdateIntervalSettings::Default, DirtyRegionSettings::Default, ColorFormat::Rgba8, flags);
            match WgcPump::start_free_threaded(settings) {
                Ok(c) => c,
                Err(e) => {
                    return;
                }
            }
        }
        None => {
            let idx = display_index.unwrap_or(0) as usize;
            let monitor = match Monitor::from_index(idx) {
                Ok(m) => m,
                Err(e) => {
                    return;
                }
            };
            let settings = Settings::new(monitor, CursorCaptureSettings::Default, DrawBorderSettings::Default, SecondaryWindowSettings::Default, MinimumUpdateIntervalSettings::Default, DirtyRegionSettings::Default, ColorFormat::Rgba8, flags);
            match WgcPump::start_free_threaded(settings) {
                Ok(c) => c,
                Err(e) => {
                    return;
                }
            }
        }
    };
    let ticker_queue = queue.clone();
    let ticker_status = status.clone();
    let ticker_format = format.clone();
    let ticker_latest = latest.clone();
    let ticker_stop = Arc::new(AtomicBool::new(false));
    let ticker_stop_thread = ticker_stop.clone();
    let ticker_interval = if target_fps == 0 { Duration::from_millis(33) } else { Duration::from_millis((1000u64 / target_fps as u64).max(1)) };
    let ticker_handle = std::thread::Builder::new()
        .name("wgc-ticker".into())
        .spawn(move || {
            std::thread::sleep(Duration::from_millis(80));
            let mut last_emit = Instant::now() - ticker_interval;
            loop {
                if ticker_stop_thread.load(Ordering::Relaxed) {
                    break;
                }
                if ticker_queue.is_shutdown() {
                    break;
                }
                let current = match ticker_status.lock() {
                    Ok(g) => *g,
                    Err(p) => *p.into_inner(),
                };
                if current == RecordStatus::Stopping || current == RecordStatus::Draining {
                    break;
                }
                if current != RecordStatus::Recording {
                    std::thread::sleep(Duration::from_millis(10));
                    continue;
                }
                let now = Instant::now();
                if now.duration_since(last_emit) >= ticker_interval {
                    let cached = match ticker_latest.lock() {
                        Ok(g) => g.clone(),
                        Err(p) => p.into_inner().clone(),
                    };
                    if let Some((raw, w, h)) = cached {
                        let queued = QueuedFrame { raw, width: w, height: h, format: ticker_format.clone() };
                        let (pushed, _) = ticker_queue.push_blocking(queued);
                        if !pushed {
                            break;
                        }
                    }
                    last_emit = Instant::now();
                }
                // Poll frequently enough to keep the cadence tight.
                std::thread::sleep(Duration::from_millis(2));
            }
        })
        .map_err(|e| format!("failed to spawn wgc ticker: {e}"))
        .ok();
    loop {
        if queue.is_shutdown() {
            break;
        }
        let current = match status.lock() {
            Ok(g) => *g,
            Err(p) => *p.into_inner(),
        };
        if current == RecordStatus::Stopping || current == RecordStatus::Draining {
            break;
        }
        std::thread::sleep(Duration::from_millis(50));
    }
    let _ = control.stop();
    ticker_stop.store(true, Ordering::Relaxed);
    if let Some(handle) = ticker_handle {
        let _ = handle.join();
    }
}
