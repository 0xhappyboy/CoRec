use crate::commons::FileUtils;
use crate::subsystem::{AudioRecordMetadata, emit_mouse_moved};
use rodio::cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicI64, AtomicU32, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;
use tauri::command;
use tauri::{AppHandle, Emitter, Manager};
use xcap::{Monitor, Window};
/// Poll interval for the global cursor tracker, in milliseconds.
const CURSOR_POLL_INTERVAL_MS: u64 = 4;
/// Cached cursor X coordinate in physical pixels.
static CURSOR_X: AtomicI64 = AtomicI64::new(0);
/// Cached cursor Y coordinate in physical pixels.
static CURSOR_Y: AtomicI64 = AtomicI64::new(0);
/// Whether the tracker has produced at least one valid sample.
static CURSOR_VALID: AtomicBool = AtomicBool::new(false);
/// Whether the tracker thread has been started.
static CURSOR_TRACKER_STARTED: AtomicBool = AtomicBool::new(false);
/// Global handle to the running Tauri app.
pub static APP_HANDLE: OnceLock<AppHandle> = OnceLock::new();
/// Payload broadcast on `MOUSE_MOVED_EVENT`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MouseMovedPayload {
    pub x: i32,
    pub y: i32,
}
/// Install the global app handle so the cursor tracker can broadcast events.
pub fn init_mouse_tracker(app: AppHandle) {
    let _ = APP_HANDLE.set(app);
    ensure_cursor_tracker();
}
/// Read the cached cursor position, starting the tracker on first use.
fn get_cached_cursor_position() -> (i32, i32) {
    ensure_cursor_tracker();
    if !CURSOR_VALID.load(Ordering::Relaxed) {
        let deadline = std::time::Instant::now() + Duration::from_millis(200);
        while !CURSOR_VALID.load(Ordering::Relaxed) && std::time::Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(2));
        }
    }
    let x = CURSOR_X.load(Ordering::Relaxed);
    let y = CURSOR_Y.load(Ordering::Relaxed);
    (x as i32, y as i32)
}
/// Start the global cursor tracker thread if it is not already running.
fn ensure_cursor_tracker() {
    if CURSOR_TRACKER_STARTED.swap(true, Ordering::SeqCst) {
        return;
    }
    std::thread::Builder::new()
        .name("global-cursor-tracker".into())
        .spawn(|| {
            let mut tick: u64 = 0;
            let mut last_emitted: Option<(i32, i32)> = None;
            loop {
                match query_os_cursor_position() {
                    Some((x, y)) => {
                        CURSOR_X.store(x as i64, Ordering::Relaxed);
                        CURSOR_Y.store(y as i64, Ordering::Relaxed);
                        CURSOR_VALID.store(true, Ordering::Relaxed);
                        if last_emitted != Some((x, y)) {
                            last_emitted = Some((x, y));
                            emit_mouse_moved(x, y);
                        }
                        tick += 1;
                        if tick % 250 == 0 {}
                    }
                    None => {
                        tick += 1;
                        if tick % 250 == 0 {}
                    }
                }
                std::thread::sleep(Duration::from_millis(CURSOR_POLL_INTERVAL_MS));
            }
        })
        .ok();
}
#[cfg(target_os = "windows")]
fn query_os_cursor_position() -> Option<(i32, i32)> {
    use windows::Win32::Foundation::POINT;
    use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;
    unsafe {
        let mut pt = POINT { x: 0, y: 0 };
        if GetCursorPos(&mut pt).is_ok() {
            Some((pt.x, pt.y))
        } else {
            None
        }
    }
}
#[cfg(target_os = "macos")]
fn query_os_cursor_position() -> Option<(i32, i32)> {
    #[repr(C)]
    #[derive(Copy, Clone)]
    struct CGPoint {
        x: f64,
        y: f64,
    }
    #[repr(C)]
    #[derive(Copy, Clone)]
    struct CGSize {
        width: f64,
        height: f64,
    }
    #[repr(C)]
    #[derive(Copy, Clone)]
    struct CGRect {
        origin: CGPoint,
        size: CGSize,
    }
    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGEventCreate(source: *const std::ffi::c_void) -> *mut std::ffi::c_void;
        fn CGEventGetLocation(event: *mut std::ffi::c_void) -> CGPoint;
        fn CFRelease(cf: *const std::ffi::c_void);
        fn CGGetDisplaysWithPoint(point: CGPoint, max_displays: u32, displays: *mut u32, display_count: *mut u32) -> i32;
        fn CGDisplayPixelsWide(display: u32) -> usize;
        fn CGDisplayBounds(display: u32) -> CGRect;
    }
    unsafe {
        let event = CGEventCreate(std::ptr::null());
        if event.is_null() {
            return None;
        }
        let p = CGEventGetLocation(event);
        CFRelease(event as *const _);
        if !p.x.is_finite() || !p.y.is_finite() {
            return None;
        }
        let mut display: u32 = 0;
        let mut count: u32 = 0;
        let ok = CGGetDisplaysWithPoint(p, 1, &mut display, &mut count);
        let mut scale = 1.0_f64;
        if ok == 0 && count > 0 {
            let pixels_wide = CGDisplayPixelsWide(display) as f64;
            let bounds = CGDisplayBounds(display);
            let points_wide = bounds.size.width.max(1.0);
            if pixels_wide > 0.0 {
                scale = (pixels_wide / points_wide).max(1.0);
            }
        }
        let px = (p.x * scale).round();
        let py = (p.y * scale).round();
        if !px.is_finite() || !py.is_finite() {
            return None;
        }
        Some((px as i32, py as i32))
    }
}
#[cfg(not(any(target_os = "windows", target_os = "macos")))]
fn query_os_cursor_position() -> Option<(i32, i32)> {
    None
}
#[derive(Debug, Clone, Copy)]
struct VirtualDesktopBounds {
    left: i64,
    top: i64,
    right: i64,
    bottom: i64,
}
static VIRTUAL_DESKTOP_BOUNDS: OnceLock<VirtualDesktopBounds> = OnceLock::new();
fn virtual_desktop_bounds() -> Result<VirtualDesktopBounds, String> {
    if let Some(bounds) = VIRTUAL_DESKTOP_BOUNDS.get() {
        return Ok(*bounds);
    }
    #[cfg(target_os = "macos")]
    {
        let bounds = macos_virtual_desktop_bounds()?;
        let _ = VIRTUAL_DESKTOP_BOUNDS.set(bounds);
        return Ok(*VIRTUAL_DESKTOP_BOUNDS.get().unwrap_or(&bounds));
    }
    #[cfg(not(target_os = "macos"))]
    {
        let monitors = Monitor::all().map_err(|e| format!("failed to enumerate monitors: {}", e))?;
        if monitors.is_empty() {
            return Err("virtual_desktop_bounds: no monitors found".into());
        }
        let mut left: i64 = i64::MAX;
        let mut top: i64 = i64::MAX;
        let mut right: i64 = i64::MIN;
        let mut bottom: i64 = i64::MIN;
        for monitor in monitors.iter() {
            let m_x = monitor.x().unwrap_or(0) as i64;
            let m_y = monitor.y().unwrap_or(0) as i64;
            let m_w = monitor.width().unwrap_or(0) as i64;
            let m_h = monitor.height().unwrap_or(0) as i64;
            if m_x < left {
                left = m_x;
            }
            if m_y < top {
                top = m_y;
            }
            if m_x + m_w > right {
                right = m_x + m_w;
            }
            if m_y + m_h > bottom {
                bottom = m_y + m_h;
            }
        }
        let bounds = VirtualDesktopBounds { left, top, right, bottom };
        let _ = VIRTUAL_DESKTOP_BOUNDS.set(bounds);
        Ok(*VIRTUAL_DESKTOP_BOUNDS.get().unwrap_or(&bounds))
    }
}
#[cfg(target_os = "macos")]
fn macos_virtual_desktop_bounds() -> Result<VirtualDesktopBounds, String> {
    #[repr(C)]
    #[derive(Copy, Clone)]
    struct CGPoint {
        x: f64,
        y: f64,
    }
    #[repr(C)]
    #[derive(Copy, Clone)]
    struct CGSize {
        width: f64,
        height: f64,
    }
    #[repr(C)]
    #[derive(Copy, Clone)]
    struct CGRect {
        origin: CGPoint,
        size: CGSize,
    }
    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGGetActiveDisplayList(max_displays: u32, displays: *mut u32, display_count: *mut u32) -> i32;
        fn CGDisplayPixelsWide(display: u32) -> usize;
        fn CGDisplayPixelsHigh(display: u32) -> usize;
        fn CGDisplayBounds(display: u32) -> CGRect;
    }
    unsafe {
        let mut displays: [u32; 32] = [0; 32];
        let mut count: u32 = 0;
        let ok = CGGetActiveDisplayList(32, displays.as_mut_ptr(), &mut count);
        if ok != 0 || count == 0 {
            return Err("macos_virtual_desktop_bounds: no displays".into());
        }
        let mut left: i64 = i64::MAX;
        let mut top: i64 = i64::MAX;
        let mut right: i64 = i64::MIN;
        let mut bottom: i64 = i64::MIN;
        for i in 0..count as usize {
            let d = displays[i];
            let pixels_wide = CGDisplayPixelsWide(d) as f64;
            let pixels_high = CGDisplayPixelsHigh(d) as f64;
            let bounds = CGDisplayBounds(d);
            let points_wide = bounds.size.width.max(1.0);
            let scale = (pixels_wide / points_wide).max(1.0);
            let x = (bounds.origin.x * scale).round() as i64;
            let y = (bounds.origin.y * scale).round() as i64;
            let w = pixels_wide.round() as i64;
            let h = pixels_high.round() as i64;
            if x < left {
                left = x;
            }
            if y < top {
                top = y;
            }
            if x + w > right {
                right = x + w;
            }
            if y + h > bottom {
                bottom = y + h;
            }
        }
        Ok(VirtualDesktopBounds { left, top, right, bottom })
    }
}
#[allow(dead_code)]
fn run_on_big_stack<F, T>(f: F) -> Result<T, String>
where
    F: FnOnce() -> Result<T, String> + Send + 'static,
    T: Send + 'static,
{
    std::thread::Builder::new().stack_size(16 * 1024 * 1024).spawn(f).map_err(|e| format!("failed to spawn worker thread: {}", e))?.join().map_err(|_| "worker thread panicked".to_string())?
}
pub fn pack_captured_frame(width: u32, height: u32, format: String, data: Vec<u8>) -> Result<tauri::ipc::Response, String> {
    let placeholder = crate::subsystem::CapturedFrameMeta { width, height, format: format.clone(), header_len: 0, data_len: data.len() as u32 };
    let header_bytes = rmp_serde::to_vec_named(&placeholder).map_err(|e| format!("failed to serialize frame header: {}", e))?;
    let header = crate::subsystem::CapturedFrameMeta { width, height, format, header_len: header_bytes.len() as u32, data_len: data.len() as u32 };
    let header_bytes = rmp_serde::to_vec_named(&header).map_err(|e| format!("failed to serialize frame header: {}", e))?;
    let prefix = (header_bytes.len() as u32).to_le_bytes();
    let mut out = Vec::with_capacity(4 + header_bytes.len() + data.len());
    out.extend_from_slice(&prefix);
    out.extend_from_slice(&header_bytes);
    out.extend_from_slice(&data);
    Ok(tauri::ipc::Response::new(out))
}
pub fn pack_raw_frame(width: u32, height: u32, data: Vec<u8>) -> Result<tauri::ipc::Response, String> {
    let placeholder = crate::subsystem::RawFrameMeta { width, height, pixel_format: "rgba8".into(), header_len: 0, data_len: data.len() as u32 };
    let header_bytes = rmp_serde::to_vec_named(&placeholder).map_err(|e| format!("failed to serialize raw frame header: {}", e))?;
    let header = crate::subsystem::RawFrameMeta { width, height, pixel_format: "rgba8".into(), header_len: header_bytes.len() as u32, data_len: data.len() as u32 };
    let header_bytes = rmp_serde::to_vec_named(&header).map_err(|e| format!("failed to serialize raw frame header: {}", e))?;
    let prefix = (header_bytes.len() as u32).to_le_bytes();
    let mut out = Vec::with_capacity(4 + header_bytes.len() + data.len());
    out.extend_from_slice(&prefix);
    out.extend_from_slice(&header_bytes);
    out.extend_from_slice(&data);
    Ok(tauri::ipc::Response::new(out))
}
pub fn enumerate_screens_impl() -> Result<Vec<crate::subsystem::ScreenInfo>, String> {
    let monitors = Monitor::all().map_err(|e| format!("failed to enumerate monitors: {}", e))?;
    let mut screens = Vec::new();
    for (index, monitor) in monitors.iter().enumerate() {
        let id = monitor.id().map_err(|e| format!("monitor id error: {}", e))?;
        let name = monitor.name().unwrap_or_else(|_| format!("Display {}", index + 1));
        screens.push(crate::subsystem::ScreenInfo { id: id.to_string(), name, width: monitor.width().unwrap_or(0), height: monitor.height().unwrap_or(0), x: monitor.x().unwrap_or(0), y: monitor.y().unwrap_or(0), is_primary: monitor.is_primary().unwrap_or(false), scale_factor: 1.0 });
    }
    if screens.is_empty() {
        return Err("no screens found".into());
    }
    Ok(screens)
}
pub fn capture_screen_frame_impl(screen_id: &str, format: &str, _max_width: u32) -> Result<(Vec<u8>, u32, u32, String), String> {
    let target_id: u32 = screen_id.parse().map_err(|_| format!("invalid screen id: {}", screen_id))?;
    let monitors = Monitor::all().map_err(|e| format!("failed to enumerate monitors: {}", e))?;
    let monitor = monitors.into_iter().find(|m| m.id().map(|id| id == target_id).unwrap_or(false)).ok_or_else(|| format!("screen not found: {}", screen_id))?;
    let image = monitor.capture_image().map_err(|e| format!("failed to capture screen frame: {}", e))?;
    crate::subsystem::encode_captured_frame(image, format)
}
pub fn capture_screen_frame_raw_impl(screen_id: &str) -> Result<(Vec<u8>, u32, u32), String> {
    let target_id: u32 = screen_id.parse().map_err(|_| format!("invalid screen id: {}", screen_id))?;
    let monitors = Monitor::all().map_err(|e| format!("failed to enumerate monitors: {}", e))?;
    let monitor = monitors.into_iter().find(|m| m.id().map(|id| id == target_id).unwrap_or(false)).ok_or_else(|| format!("screen not found: {}", screen_id))?;
    let image = monitor.capture_image().map_err(|e| format!("failed to capture screen frame: {}", e))?;
    let (w, h) = (image.width(), image.height());
    Ok((image.into_raw(), w, h))
}
pub fn capture_screen_rect_raw_impl(x: i32, y: i32, width: u32, height: u32) -> Result<(Vec<u8>, u32, u32), String> {
    if width == 0 || height == 0 {
        return Err("capture_screen_rect_raw: zero-size rectangle".into());
    }
    #[cfg(target_os = "macos")]
    {
        return capture_screen_rect_raw_macos(x, y, width, height);
    }
    #[cfg(not(target_os = "macos"))]
    {
        let dst_stride = (width as usize) * 4;
        let mut dst: Vec<u8> = vec![0u8; dst_stride * (height as usize)];
        let req_left = x as i64;
        let req_top = y as i64;
        let req_right = req_left + width as i64;
        let req_bottom = req_top + height as i64;
        let monitors = Monitor::all().map_err(|e| format!("failed to enumerate monitors: {}", e))?;
        for monitor in monitors.iter() {
            let m_x = monitor.x().unwrap_or(0) as i64;
            let m_y = monitor.y().unwrap_or(0) as i64;
            let m_w = monitor.width().unwrap_or(0) as i64;
            let m_h = monitor.height().unwrap_or(0) as i64;
            let m_right = m_x + m_w;
            let m_bottom = m_y + m_h;
            let ix_left = req_left.max(m_x);
            let iy_top = req_top.max(m_y);
            let ix_right = req_right.min(m_right);
            let iy_bottom = req_bottom.min(m_bottom);
            if ix_left >= ix_right || iy_top >= iy_bottom {
                continue;
            }
            let image = match monitor.capture_image() {
                Ok(img) => img,
                Err(_) => continue,
            };
            let src_w = image.width() as i64;
            let src_h = image.height() as i64;
            let src_stride = (src_w as usize) * 4;
            let src = image.as_raw();
            let src_off_x = (ix_left - m_x) as usize;
            let src_off_y = (iy_top - m_y) as usize;
            let copy_w = (ix_right - ix_left) as usize;
            let copy_h = (iy_bottom - iy_top) as usize;
            let dst_off_x = (ix_left - req_left) as usize;
            let dst_off_y = (iy_top - req_top) as usize;
            if src_off_x + copy_w > src_w as usize || src_off_y + copy_h > src_h as usize || dst_off_x + copy_w > width as usize || dst_off_y + copy_h > height as usize {
                continue;
            }
            for row in 0..copy_h {
                let src_row = (src_off_y + row) * src_stride + src_off_x * 4;
                let dst_row = (dst_off_y + row) * dst_stride + dst_off_x * 4;
                dst[dst_row..dst_row + copy_w * 4].copy_from_slice(&src[src_row..src_row + copy_w * 4]);
            }
        }
        Ok((dst, width, height))
    }
}
#[cfg(target_os = "macos")]
fn capture_screen_rect_raw_macos(x: i32, y: i32, width: u32, height: u32) -> Result<(Vec<u8>, u32, u32), String> {
    #[repr(C)]
    #[derive(Copy, Clone)]
    struct CGPoint {
        x: f64,
        y: f64,
    }
    #[repr(C)]
    #[derive(Copy, Clone)]
    struct CGSize {
        width: f64,
        height: f64,
    }
    #[repr(C)]
    #[derive(Copy, Clone)]
    struct CGRect {
        origin: CGPoint,
        size: CGSize,
    }
    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGWindowListCreateImage(screen_bounds: CGRect, list_option: u32, window_id: u32, image_option: u32) -> *mut std::ffi::c_void;
        fn CGImageGetWidth(image: *mut std::ffi::c_void) -> usize;
        fn CGImageGetHeight(image: *mut std::ffi::c_void) -> usize;
        fn CGImageGetDataProvider(image: *mut std::ffi::c_void) -> *mut std::ffi::c_void;
        fn CGDataProviderCopyData(provider: *mut std::ffi::c_void) -> *mut std::ffi::c_void;
        fn CFDataGetBytePtr(data: *mut std::ffi::c_void) -> *const u8;
        fn CFDataGetLength(data: *mut std::ffi::c_void) -> isize;
        fn CFRelease(cf: *const std::ffi::c_void);
    }
    const LIST_ON_SCREEN_ONLY: u32 = 1;
    const IMAGE_BOUNDS_IGNORE_FRAMING: u32 = 1;
    const IMAGE_SHOULD_BE_OPAQUE: u32 = 2;
    let rect = CGRect { origin: CGPoint { x: x as f64, y: y as f64 }, size: CGSize { width: width as f64, height: height as f64 } };
    unsafe {
        let image = CGWindowListCreateImage(rect, LIST_ON_SCREEN_ONLY, 0, IMAGE_BOUNDS_IGNORE_FRAMING | IMAGE_SHOULD_BE_OPAQUE);
        if image.is_null() {
            return Err("CGWindowListCreateImage returned null (screen recording permission?)".into());
        }
        let img_w = CGImageGetWidth(image) as u32;
        let img_h = CGImageGetHeight(image) as u32;
        let provider = CGImageGetDataProvider(image);
        if provider.is_null() {
            CFRelease(image as *const _);
            return Err("CGImageGetDataProvider returned null".into());
        }
        let data = CGDataProviderCopyData(provider);
        if data.is_null() {
            CFRelease(image as *const _);
            return Err("CGDataProviderCopyData returned null".into());
        }
        let ptr = CFDataGetBytePtr(data);
        let len = CFDataGetLength(data);
        if ptr.is_null() || len <= 0 {
            CFRelease(data as *const _);
            CFRelease(image as *const _);
            return Err("CGImage data is empty".into());
        }
        let byte_len = len as usize;
        let pixel_count = img_w as usize * img_h as usize;
        if byte_len < pixel_count * 4 {
            CFRelease(data as *const _);
            CFRelease(image as *const _);
            return Err(format!("CGImage buffer too small: {} < {}", byte_len, pixel_count * 4));
        }
        let mut rgba: Vec<u8> = Vec::with_capacity(pixel_count * 4);
        let src = std::slice::from_raw_parts(ptr, pixel_count * 4);
        for chunk in src.chunks_exact(4) {
            let b = chunk[0];
            let g = chunk[1];
            let r = chunk[2];
            let a = chunk[3];
            rgba.push(r);
            rgba.push(g);
            rgba.push(b);
            rgba.push(a);
        }
        CFRelease(data as *const _);
        CFRelease(image as *const _);
        Ok((rgba, img_w, img_h))
    }
}
pub fn capture_mouse_centered_rect_raw_impl(width: u32, height: u32) -> Result<(Vec<u8>, u32, u32), String> {
    if width == 0 || height == 0 {
        return Err("capture_mouse_centered_rect_raw: zero-size rectangle".into());
    }
    let (cursor_x, cursor_y) = get_cached_cursor_position();
    let half_w = (width as i64) / 2;
    let half_h = (height as i64) / 2;
    let mut x = cursor_x as i64 - half_w;
    let mut y = cursor_y as i64 - half_h;
    let bounds = virtual_desktop_bounds()?;
    let max_x = (bounds.right - width as i64).max(bounds.left);
    let max_y = (bounds.bottom - height as i64).max(bounds.top);
    if x < bounds.left {
        x = bounds.left;
    }
    if y < bounds.top {
        y = bounds.top;
    }
    if x > max_x {
        x = max_x;
    }
    if y > max_y {
        y = max_y;
    }
    capture_screen_rect_raw_impl(x as i32, y as i32, width, height)
}
pub fn get_cursor_position() -> Result<(i32, i32), String> {
    Ok(get_cached_cursor_position())
}
pub fn enumerate_windows_impl() -> Result<Vec<crate::subsystem::WindowInfo>, String> {
    let windows_raw = Window::all().map_err(|e| format!("failed to enumerate windows: {}", e))?;
    let mut windows = Vec::new();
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
        windows.push(crate::subsystem::WindowInfo { id: id.to_string(), title: window.title().unwrap_or_default(), app_name: window.app_name().ok(), width, height, x: window.x().unwrap_or(0), y: window.y().unwrap_or(0), is_minimized: window.is_minimized().unwrap_or(false) });
    }
    Ok(windows)
}
pub fn capture_window_frame_impl(window_id: &str, format: &str, _max_width: u32) -> Result<(Vec<u8>, u32, u32, String), String> {
    let target_id: u32 = window_id.parse().map_err(|_| format!("invalid window id: {}", window_id))?;
    let windows_raw = Window::all().map_err(|e| format!("failed to enumerate windows: {}", e))?;
    let window = windows_raw.into_iter().find(|w| w.id().map(|id| id == target_id).unwrap_or(false)).ok_or_else(|| format!("window not found: {}", window_id))?;
    let image = window.capture_image().map_err(|e| format!("failed to capture window frame: {}", e))?;
    crate::subsystem::encode_captured_frame(image, format)
}
pub fn capture_window_frame_raw_impl(window_id: &str) -> Result<(Vec<u8>, u32, u32), String> {
    let target_id: u32 = window_id.parse().map_err(|_| format!("invalid window id: {}", window_id))?;
    let windows_raw = Window::all().map_err(|e| format!("failed to enumerate windows: {}", e))?;
    let window = windows_raw.into_iter().find(|w| w.id().map(|id| id == target_id).unwrap_or(false)).ok_or_else(|| format!("window not found: {}", window_id))?;
    let image = window.capture_image().map_err(|e| format!("failed to capture window frame: {}", e))?;
    let (w, h) = (image.width(), image.height());
    Ok((image.into_raw(), w, h))
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScreenRecordHistoryItem {
    pub task_id: String,
    pub task_dir: String,
    pub output_path: Option<String>,
    pub thumbnail_path: Option<String>,
    pub metadata_path: Option<String>,
    pub frames_dir: Option<String>,
    pub pcm_path: Option<String>,
    pub source: Option<crate::subsystem::RecordSource>,
    pub fps: u32,
    pub format: String,
    pub resolution_width: u32,
    pub resolution_height: u32,
    pub resolution_label: String,
    pub record_audio: Option<crate::subsystem::RecordAudio>,
    pub microphone_volume: u32,
    pub system_volume: u32,
    pub started_at_unix: u64,
    pub recorded_duration_ms: u64,
    pub status: crate::subsystem::RecordStatus,
    pub output_exists: bool,
    pub output_size: u64,
}
pub fn find_screen_record_output(task_dir: &std::path::Path) -> Option<PathBuf> {
    for ext in ["mp4", "webm", "mov", "mxf"] {
        let candidate = task_dir.join(format!("record.{}", ext));
        if FileUtils::path_exists(&candidate) {
            return Some(candidate);
        }
    }
    None
}
pub fn find_screen_record_first_frame(frames_dir: &std::path::Path) -> Option<PathBuf> {
    let entries = FileUtils::read_dir_entries(frames_dir).ok()?;
    let mut frames: Vec<PathBuf> = entries
        .into_iter()
        .map(|e| e.path())
        .filter(|p| {
            FileUtils::file_exists(p)
                && p.extension()
                    .and_then(|ext| ext.to_str())
                    .map(|ext| {
                        let lower = ext.to_lowercase();
                        lower == "jpg" || lower == "jpeg" || lower == "png"
                    })
                    .unwrap_or(false)
        })
        .collect();
    if frames.is_empty() {
        return None;
    }
    frames.sort();
    frames.into_iter().next()
}
pub fn build_history_item(task_dir: &std::path::Path) -> Option<ScreenRecordHistoryItem> {
    let task_id = task_dir.file_name()?.to_str()?.to_string();
    let metadata_path = task_dir.join("metadata.json");
    let metadata: Option<crate::subsystem::ScreenRecordMetadata> = if FileUtils::path_exists(&metadata_path) { FileUtils::read_file_to_string(&metadata_path).ok().and_then(|content| serde_json::from_str::<crate::subsystem::ScreenRecordMetadata>(&content).ok()) } else { None };
    let frames_dir = task_dir.join("frame");
    let pcm_path = task_dir.join("audio.pcm");
    let output_path = find_screen_record_output(task_dir)?;
    let thumbnail_path = if FileUtils::path_exists(&frames_dir) { find_screen_record_first_frame(&frames_dir) } else { None };
    let output_size = FileUtils::get_file_size(&output_path).ok().unwrap_or(0);
    let source = metadata.as_ref().map(|m| m.source);
    let fps = metadata.as_ref().map(|m| m.fps).unwrap_or(0);
    let format = metadata.as_ref().map(|m| m.format.clone()).unwrap_or_default();
    let resolution_width = metadata.as_ref().map(|m| m.resolution_width).unwrap_or(0);
    let resolution_height = metadata.as_ref().map(|m| m.resolution_height).unwrap_or(0);
    let resolution_label = metadata.as_ref().map(|m| m.resolution_label.clone()).unwrap_or_default();
    let record_audio = metadata.as_ref().map(|m| m.record_audio);
    let microphone_volume = metadata.as_ref().map(|m| m.microphone_volume).unwrap_or(0);
    let system_volume = metadata.as_ref().map(|m| m.system_volume).unwrap_or(0);
    let started_at_unix = metadata.as_ref().map(|m| m.started_at_unix).unwrap_or_else(|| FileUtils::get_modified_time(task_dir).ok().map(|secs| secs as u64).unwrap_or(0));
    let recorded_duration_ms = metadata.as_ref().map(|m| m.recorded_duration_ms).unwrap_or(0);
    let status = metadata.as_ref().map(|m| m.status).unwrap_or(crate::subsystem::RecordStatus::Idle);
    Some(ScreenRecordHistoryItem { task_id, task_dir: task_dir.to_string_lossy().to_string(), output_path: Some(output_path.to_string_lossy().to_string()), thumbnail_path: thumbnail_path.as_ref().map(|p| p.to_string_lossy().to_string()), metadata_path: if FileUtils::path_exists(&metadata_path) { Some(metadata_path.to_string_lossy().to_string()) } else { None }, frames_dir: if FileUtils::path_exists(&frames_dir) { Some(frames_dir.to_string_lossy().to_string()) } else { None }, pcm_path: if FileUtils::path_exists(&pcm_path) { Some(pcm_path.to_string_lossy().to_string()) } else { None }, source, fps, format, resolution_width, resolution_height, resolution_label, record_audio, microphone_volume, system_volume, started_at_unix, recorded_duration_ms, status, output_exists: true, output_size })
}
fn encode_camera_index(index: &nokhwa::utils::CameraIndex) -> String {
    use nokhwa::utils::CameraIndex;
    match index {
        CameraIndex::Index(n) => format!("index:{}", n),
        CameraIndex::String(s) => format!("string:{}", s),
    }
}
fn decode_camera_index(camera_id: &str) -> Result<nokhwa::utils::CameraIndex, String> {
    use nokhwa::utils::CameraIndex;
    if let Some(rest) = camera_id.strip_prefix("index:") {
        let n: u32 = rest.parse().map_err(|_| format!("invalid camera id: {}", camera_id))?;
        return Ok(CameraIndex::Index(n));
    }
    if let Some(rest) = camera_id.strip_prefix("string:") {
        return Ok(CameraIndex::String(rest.to_string()));
    }
    if let Ok(n) = camera_id.parse::<u32>() {
        return Ok(CameraIndex::Index(n));
    }
    Ok(CameraIndex::String(camera_id.to_string()))
}
pub fn enumerate_cameras_impl() -> Result<Vec<crate::subsystem::CameraInfo>, String> {
    use nokhwa::query;
    use nokhwa::utils::ApiBackend;
    let cameras = query(ApiBackend::Auto).map_err(|e| format!("failed to enumerate cameras: {:?}", e))?;
    let mut out: Vec<crate::subsystem::CameraInfo> = Vec::with_capacity(cameras.len());
    for cam in cameras.iter() {
        let id = encode_camera_index(cam.index());
        out.push(crate::subsystem::CameraInfo { id, name: cam.human_name(), width: 0, height: 0 });
    }
    Ok(out)
}
#[cfg(target_os = "macos")]
fn open_camera_macos(index: nokhwa::utils::CameraIndex, camera_id: &str) -> Result<nokhwa::Camera, String> {
    use nokhwa::pixel_format::RgbAFormat;
    use nokhwa::utils::{CameraFormat, FrameFormat, RequestedFormat, RequestedFormatType, Resolution};
    let candidates: &[CameraFormat] = &[CameraFormat::new(Resolution::new(640, 480), FrameFormat::MJPEG, 30), CameraFormat::new(Resolution::new(640, 480), FrameFormat::MJPEG, 15), CameraFormat::new(Resolution::new(320, 240), FrameFormat::MJPEG, 15)];
    let mut last_err = String::new();
    for candidate in candidates {
        let requested = RequestedFormat::new::<RgbAFormat>(RequestedFormatType::Exact(*candidate));
        match nokhwa::Camera::new(index.clone(), requested) {
            Ok(mut cam) => match cam.open_stream() {
                Ok(()) => return Ok(cam),
                Err(e) => last_err = format!("open_stream failed for {:?}: {:?}", candidate, e),
            },
            Err(e) => last_err = format!("Camera::new failed for {:?}: {:?}", candidate, e),
        }
    }
    Err(format!("failed to open camera {}: {}", camera_id, last_err))
}
#[cfg(not(target_os = "macos"))]
fn open_camera_other(index: nokhwa::utils::CameraIndex, camera_id: &str) -> Result<nokhwa::Camera, String> {
    use nokhwa::pixel_format::RgbAFormat;
    use nokhwa::utils::{CameraFormat, FrameFormat, RequestedFormat, RequestedFormatType};
    let mut probe = nokhwa::Camera::new(index.clone(), RequestedFormat::new::<RgbAFormat>(RequestedFormatType::None)).map_err(|e| format!("probe camera {} failed: {:?}", camera_id, e))?;
    let supported = probe.compatible_camera_formats().map_err(|e| format!("compatible_camera_formats failed: {:?}", e))?;
    let rank = |f: &CameraFormat| -> u32 {
        let fmt_rank = match f.format() {
            FrameFormat::MJPEG => 0,
            FrameFormat::NV12 => 1,
            FrameFormat::YUYV => 2,
            FrameFormat::RAWRGB => 3,
            FrameFormat::RAWBGR => 4,
            _ => 5,
        };
        let res_score = (f.resolution().width_x as u64) * (f.resolution().height_y as u64);
        let res_rank = if res_score <= 640 * 480 {
            0
        } else if res_score <= 1280 * 720 {
            1
        } else {
            2
        };
        let fps_rank = if f.frame_rate() >= 30 {
            0
        } else if f.frame_rate() >= 15 {
            1
        } else {
            2
        };
        fmt_rank * 100 + res_rank * 10 + fps_rank
    };
    let mut chosen_list: Vec<CameraFormat> = supported.clone();
    chosen_list.sort_by_key(rank);
    let mut last_err = String::new();
    for candidate in chosen_list {
        let requested = RequestedFormat::new::<RgbAFormat>(RequestedFormatType::Exact(candidate));
        match nokhwa::Camera::new(index.clone(), requested) {
            Ok(mut cam) => match cam.open_stream() {
                Ok(()) => return Ok(cam),
                Err(e) => last_err = format!("open_stream failed for {:?}: {:?}", candidate, e),
            },
            Err(e) => last_err = format!("Camera::new failed for {:?}: {:?}", candidate, e),
        }
    }
    Err(format!("failed to open camera {}: {}", camera_id, last_err))
}
fn open_camera(camera_id: &str) -> Result<nokhwa::Camera, String> {
    let index = decode_camera_index(camera_id)?;
    #[cfg(target_os = "macos")]
    {
        return open_camera_macos(index, camera_id);
    }
    #[cfg(not(target_os = "macos"))]
    {
        return open_camera_other(index, camera_id);
    }
}
struct WebcamPreviewSession {
    camera: Mutex<nokhwa::Camera>,
}
unsafe impl Send for WebcamPreviewSession {}
unsafe impl Sync for WebcamPreviewSession {}
static WEBCAM_PREVIEW_SESSIONS: OnceLock<Mutex<HashMap<String, Arc<WebcamPreviewSession>>>> = OnceLock::new();
fn webcam_preview_sessions() -> &'static Mutex<HashMap<String, Arc<WebcamPreviewSession>>> {
    WEBCAM_PREVIEW_SESSIONS.get_or_init(|| Mutex::new(HashMap::new()))
}
pub fn capture_webcam_frame_raw_impl(camera_id: &str) -> Result<(Vec<u8>, u32, u32), String> {
    use nokhwa::pixel_format::RgbAFormat;
    let session = {
        let map = webcam_preview_sessions();
        let mut guard = map.lock().map_err(|_| "webcam preview session mutex poisoned".to_string())?;
        if let Some(existing) = guard.get(camera_id) {
            existing.clone()
        } else {
            let camera = open_camera(camera_id)?;
            let session = Arc::new(WebcamPreviewSession { camera: Mutex::new(camera) });
            guard.insert(camera_id.to_string(), session.clone());
            session
        }
    };
    let mut camera = session.camera.lock().map_err(|_| "webcam camera mutex poisoned".to_string())?;
    let deadline = std::time::Instant::now() + Duration::from_millis(2000);
    let frame = loop {
        match camera.frame() {
            Ok(f) => break f,
            Err(e) => {
                if std::time::Instant::now() >= deadline {
                    return Err(format!("failed to grab webcam frame: {:?}", e));
                }
                std::thread::sleep(Duration::from_millis(10));
            }
        }
    };
    let rgba = frame.decode_image::<RgbAFormat>().map_err(|e| format!("failed to decode webcam frame: {:?}", e))?;
    let (w, h) = (rgba.width(), rgba.height());
    Ok((rgba.into_raw(), w, h))
}
pub fn release_webcam_preview_session(camera_id: &str) {
    let removed = {
        let map = webcam_preview_sessions();
        let mut guard = match map.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        guard.remove(camera_id)
    };
    if let Some(session) = removed {
        if let Ok(mut camera) = session.camera.lock() {
            let _ = camera.stop_stream();
        }
    }
}
pub fn get_screen_record_material_for_session(task_id: &str, session_id: &str) -> Result<Option<String>, String> {
    let path = crate::subsystem::get_screen_record_metadata_path(task_id);
    if !FileUtils::path_exists(&path) {
        return Ok(None);
    }
    let content = FileUtils::read_file_to_string(&path).map_err(|e| format!("failed to read screen-record metadata: {:?}", e))?;
    let metadata: crate::subsystem::ScreenRecordMetadata = serde_json::from_str(&content).map_err(|e| format!("failed to parse screen-record metadata: {}", e))?;
    Ok(metadata.session_material_map.get(session_id).cloned())
}
pub fn record_screen_record_material_for_session(task_id: &str, session_id: &str, material_id: &str) -> Result<(), String> {
    let path = crate::subsystem::get_screen_record_metadata_path(task_id);
    if !FileUtils::path_exists(&path) {
        return Ok(());
    }
    let content = FileUtils::read_file_to_string(&path).map_err(|e| format!("failed to read screen-record metadata: {:?}", e))?;
    let mut metadata: crate::subsystem::ScreenRecordMetadata = serde_json::from_str(&content).map_err(|e| format!("failed to parse screen-record metadata: {}", e))?;
    metadata.session_material_map.insert(session_id.to_string(), material_id.to_string());
    let bytes = serde_json::to_vec_pretty(&metadata).map_err(|e| format!("failed to serialize screen-record metadata: {}", e))?;
    FileUtils::write_file(&path, &bytes).map_err(|e| format!("failed to write screen-record metadata: {:?}", e))?;
    Ok(())
}
pub fn clear_screen_record_material_for_session(task_id: &str, session_id: &str) -> Result<(), String> {
    let path = crate::subsystem::get_screen_record_metadata_path(task_id);
    if !FileUtils::path_exists(&path) {
        return Ok(());
    }
    let content = FileUtils::read_file_to_string(&path).map_err(|e| format!("failed to read screen-record metadata: {:?}", e))?;
    let mut metadata: crate::subsystem::ScreenRecordMetadata = serde_json::from_str(&content).map_err(|e| format!("failed to parse screen-record metadata: {}", e))?;
    if metadata.session_material_map.remove(session_id).is_some() {
        let bytes = serde_json::to_vec_pretty(&metadata).map_err(|e| format!("failed to serialize screen-record metadata: {}", e))?;
        FileUtils::write_file(&path, &bytes).map_err(|e| format!("failed to write screen-record metadata: {:?}", e))?;
    }
    Ok(())
}
pub fn clear_screen_record_material_by_material_id(session_id: &str, material_id: &str) -> Result<(), String> {
    let root = crate::subsystem::get_screen_record_root_dir();
    if !FileUtils::path_exists(&root) {
        return Ok(());
    }
    let entries = match FileUtils::read_dir_entries(&root) {
        Ok(e) => e,
        Err(_) => return Ok(()),
    };
    for entry in entries {
        let task_dir = entry.path();
        if !task_dir.is_dir() {
            continue;
        }
        let task_id = match task_dir.file_name().and_then(|n| n.to_str()) {
            Some(s) => s.to_string(),
            None => continue,
        };
        let path = crate::subsystem::get_screen_record_metadata_path(&task_id);
        if !FileUtils::path_exists(&path) {
            continue;
        }
        let content = match FileUtils::read_file_to_string(&path) {
            Ok(c) => c,
            Err(_) => continue,
        };
        let mut metadata: crate::subsystem::ScreenRecordMetadata = match serde_json::from_str(&content) {
            Ok(m) => m,
            Err(_) => continue,
        };
        let is_match = metadata.session_material_map.get(session_id).map(|m| m == material_id).unwrap_or(false);
        if !is_match {
            continue;
        }
        metadata.session_material_map.remove(session_id);
        if let Ok(bytes) = serde_json::to_vec_pretty(&metadata) {
            let _ = FileUtils::write_file(&path, &bytes);
        }
    }
    Ok(())
}
// ======================= Audio-record history =======================
pub const AUDIO_RECORD_HISTORY_REFRESH_EVENT: &str = "audio-record://history-refresh";
pub fn find_audio_record_output(task_dir: &std::path::Path) -> Option<PathBuf> {
    for ext in ["mp3", "m4a", "wav", "aac", "flac"] {
        let candidate = task_dir.join(format!("record.{}", ext));
        if FileUtils::path_exists(&candidate) {
            return Some(candidate);
        }
    }
    None
}
/// Build an `AudioRecordHistoryItem` from an audio-record task directory.
pub fn build_audio_record_history_item(task_dir: &std::path::Path) -> Option<crate::subsystem::record::types::AudioRecordHistoryItem> {
    let task_id = task_dir.file_name()?.to_str()?.to_string();
    let metadata_path = task_dir.join("metadata.json");
    let metadata: Option<AudioRecordMetadata> = if FileUtils::path_exists(&metadata_path) { FileUtils::read_file_to_string(&metadata_path).ok().and_then(|content| serde_json::from_str::<AudioRecordMetadata>(&content).ok()) } else { None };
    let pcm_path = task_dir.join("audio.pcm");
    let output_path = find_audio_record_output(task_dir);
    let waveform_path = task_dir.join("waveform.png");
    let output_size = output_path.as_ref().and_then(|p| FileUtils::get_file_size(p).ok()).unwrap_or(0);
    let record_audio = metadata.as_ref().map(|m| m.record_audio);
    let microphone_volume = metadata.as_ref().map(|m| m.microphone_volume).unwrap_or(0);
    let system_volume = metadata.as_ref().map(|m| m.system_volume).unwrap_or(0);
    let started_at_unix = metadata.as_ref().map(|m| m.started_at_unix).unwrap_or_else(|| FileUtils::get_modified_time(task_dir).ok().map(|secs| secs as u64).unwrap_or(0));
    let recorded_duration_ms = metadata.as_ref().map(|m| m.recorded_duration_ms).unwrap_or(0);
    let status = metadata.as_ref().map(|m| m.status).unwrap_or(crate::subsystem::RecordStatus::Idle);
    Some(crate::subsystem::record::types::AudioRecordHistoryItem { task_id, task_dir: task_dir.to_string_lossy().to_string(), output_path: output_path.as_ref().map(|p| p.to_string_lossy().to_string()), metadata_path: if FileUtils::path_exists(&metadata_path) { Some(metadata_path.to_string_lossy().to_string()) } else { None }, pcm_path: if FileUtils::path_exists(&pcm_path) { Some(pcm_path.to_string_lossy().to_string()) } else { None }, record_audio, microphone_volume, system_volume, started_at_unix, recorded_duration_ms, status, output_exists: output_path.is_some(), output_size, waveform_path: if FileUtils::path_exists(&waveform_path) { Some(waveform_path.to_string_lossy().to_string()) } else { None } })
}
pub fn emit_refresh_audio_record_history(app: &tauri::AppHandle, reason: Option<String>) {
    let _ = app.emit(AUDIO_RECORD_HISTORY_REFRESH_EVENT, reason);
}
/// Returns the material id registered for the given audio-record task in
/// the given session, if any.
pub fn get_audio_record_material_for_session(task_id: &str, session_id: &str) -> Result<Option<String>, String> {
    let path = crate::subsystem::get_audio_record_metadata_path(task_id);
    if !FileUtils::path_exists(&path) {
        return Ok(None);
    }
    let content = FileUtils::read_file_to_string(&path).map_err(|e| format!("failed to read audio-record metadata: {:?}", e))?;
    let metadata: AudioRecordMetadata = serde_json::from_str(&content).map_err(|e| format!("failed to parse audio-record metadata: {}", e))?;
    Ok(metadata.session_material_map.get(session_id).cloned())
}
/// Records the material id bound to `session_id` for the given audio-record
/// task and persists the updated metadata to disk.
pub fn record_audio_record_material_for_session(task_id: &str, session_id: &str, material_id: &str) -> Result<(), String> {
    let path = crate::subsystem::get_audio_record_metadata_path(task_id);
    if !FileUtils::path_exists(&path) {
        return Ok(());
    }
    let content = FileUtils::read_file_to_string(&path).map_err(|e| format!("failed to read audio-record metadata: {:?}", e))?;
    let mut metadata: AudioRecordMetadata = serde_json::from_str(&content).map_err(|e| format!("failed to parse audio-record metadata: {}", e))?;
    metadata.session_material_map.insert(session_id.to_string(), material_id.to_string());
    let bytes = serde_json::to_vec_pretty(&metadata).map_err(|e| format!("failed to serialize audio-record metadata: {}", e))?;
    FileUtils::write_file(&path, &bytes).map_err(|e| format!("failed to write audio-record metadata: {:?}", e))?;
    Ok(())
}
/// Clears the material id bound to `session_id` for the given audio-record
/// task and persists the updated metadata to disk.
pub fn clear_audio_record_material_for_session(task_id: &str, session_id: &str) -> Result<(), String> {
    let path = crate::subsystem::get_audio_record_metadata_path(task_id);
    if !FileUtils::path_exists(&path) {
        return Ok(());
    }
    let content = FileUtils::read_file_to_string(&path).map_err(|e| format!("failed to read audio-record metadata: {:?}", e))?;
    let mut metadata: AudioRecordMetadata = serde_json::from_str(&content).map_err(|e| format!("failed to parse audio-record metadata: {}", e))?;
    if metadata.session_material_map.remove(session_id).is_some() {
        let bytes = serde_json::to_vec_pretty(&metadata).map_err(|e| format!("failed to serialize audio-record metadata: {}", e))?;
        FileUtils::write_file(&path, &bytes).map_err(|e| format!("failed to write audio-record metadata: {:?}", e))?;
    }
    Ok(())
}
/// Clears the material binding for the given `material_id` across every
/// audio-record task that maps the given `session_id` to it.
pub fn clear_audio_record_material_by_material_id(session_id: &str, material_id: &str) -> Result<(), String> {
    let root = crate::subsystem::get_audio_record_root_dir();
    if !FileUtils::path_exists(&root) {
        return Ok(());
    }
    let entries = match FileUtils::read_dir_entries(&root) {
        Ok(e) => e,
        Err(_) => return Ok(()),
    };
    for entry in entries {
        let task_dir = entry.path();
        if !task_dir.is_dir() {
            continue;
        }
        let task_id = match task_dir.file_name().and_then(|n| n.to_str()) {
            Some(s) => s.to_string(),
            None => continue,
        };
        let path = crate::subsystem::get_audio_record_metadata_path(&task_id);
        if !FileUtils::path_exists(&path) {
            continue;
        }
        let content = match FileUtils::read_file_to_string(&path) {
            Ok(c) => c,
            Err(_) => continue,
        };
        let mut metadata: AudioRecordMetadata = match serde_json::from_str(&content) {
            Ok(m) => m,
            Err(_) => continue,
        };
        let is_match = metadata.session_material_map.get(session_id).map(|m| m == material_id).unwrap_or(false);
        if !is_match {
            continue;
        }
        metadata.session_material_map.remove(session_id);
        if let Ok(bytes) = serde_json::to_vec_pretty(&metadata) {
            let _ = FileUtils::write_file(&path, &bytes);
        }
    }
    Ok(())
}
