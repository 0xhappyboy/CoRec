use crate::commons::FileUtils;
use crate::subsystem::{audio_pcm_capture_thread_body, audio_writer_thread_body, build_audio_record_history_item, capture_thread_body, get_audio_record_tmp_pcm_path, get_screen_record_tmp_frame_path, get_screen_record_tmp_pcm_path, lock_audio_state, lock_state, pcm_bytes_to_duration_ms, resolution_label_to_size, resolve_audio_task_id, standalone_audio_capture, update_audio_record_status, update_audio_recorded_duration, update_recorded_duration, update_recorded_status, write_audio_record_metadata, write_screen_record_metadata, writer_thread_body, AudioRecordStatusResponse, AudioRecordTask, PauseRecordRequest, RecordSource, RecordState, RecordStatus, RecordStatusResponse, RecordTask, RecordTaskConfig, ResumeRecordRequest, StandaloneAudioCaptureHandle, StartRecordRequest, StopRecordRequest};
use rodio::cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::mpsc::{channel, Sender};
use std::sync::{Arc, Mutex, OnceLock};
use std::thread;
use tauri::command;
use xcap::{Monitor, Window};
/// return every screen / monitor available on the system.
#[command]
pub async fn cmd_get_screens() -> Result<Vec<crate::subsystem::ScreenInfo>, String> {
    tauri::async_runtime::spawn_blocking(crate::subsystem::record::service::enumerate_screens_impl).await.map_err(|e| format!("join error: {}", e))?
}
/// grab a single frame from the given screen.
#[command]
pub async fn cmd_capture_screen_frame(screen_id: String, format: Option<String>, max_width: Option<u32>) -> Result<tauri::ipc::Response, String> {
    let fmt = format.unwrap_or_else(|| "jpeg".into());
    let _ = max_width;
    let (data, width, height, actual_format) = tauri::async_runtime::spawn_blocking(move || crate::subsystem::capture_screen_frame_impl(&screen_id, &fmt, 0)).await.map_err(|e| format!("join error: {}", e))??;
    crate::subsystem::record::service::pack_captured_frame(width, height, actual_format, data)
}
/// return every capturable window available on the system.
#[command]
pub async fn cmd_get_windows() -> Result<Vec<crate::subsystem::WindowInfo>, String> {
    tauri::async_runtime::spawn_blocking(crate::subsystem::record::service::enumerate_windows_impl).await.map_err(|e| format!("join error: {}", e))?
}
/// grab a single frame from the given window.
#[command]
pub async fn cmd_capture_window_frame(window_id: String, format: Option<String>, max_width: Option<u32>) -> Result<tauri::ipc::Response, String> {
    let fmt = format.unwrap_or_else(|| "jpeg".into());
    let _ = max_width;
    let (data, width, height, actual_format) = tauri::async_runtime::spawn_blocking(move || crate::subsystem::capture_window_frame_impl(&window_id, &fmt, 0)).await.map_err(|e| format!("join error: {}", e))??;
    crate::subsystem::record::service::pack_captured_frame(width, height, actual_format, data)
}
/// grab a single raw RGBA frame from the given screen.
#[command]
pub async fn cmd_capture_screen_frame_raw(screen_id: String) -> Result<tauri::ipc::Response, String> {
    let (data, width, height) = tauri::async_runtime::spawn_blocking(move || crate::subsystem::record::service::capture_screen_frame_raw_impl(&screen_id)).await.map_err(|e| format!("join error: {}", e))??;
    crate::subsystem::record::service::pack_raw_frame(width, height, data)
}
/// grab a single raw RGBA frame from the given window.
#[command]
pub async fn cmd_capture_window_frame_raw(window_id: String) -> Result<tauri::ipc::Response, String> {
    let (data, width, height) = tauri::async_runtime::spawn_blocking(move || crate::subsystem::record::service::capture_window_frame_raw_impl(&window_id)).await.map_err(|e| format!("join error: {}", e))??;
    crate::subsystem::record::service::pack_raw_frame(width, height, data)
}
/// Return the current microphone input level.
#[command]
pub async fn cmd_get_microphone_audio_level() -> Result<crate::subsystem::AudioLevelResponse, String> {
    match crate::commons::ensure_audio_level_service() {
        Ok(()) => {}
        Err(e) => {}
    }
    let level = crate::commons::load_level(&crate::subsystem::MIC_LEVEL_BITS);
    let active = crate::subsystem::MIC_ACTIVE.load(Ordering::Relaxed);
    Ok(crate::subsystem::AudioLevelResponse { level: level as f64, active })
}
/// Return the current system-audio level.
#[command]
pub async fn cmd_get_system_audio_level() -> Result<crate::subsystem::AudioLevelResponse, String> {
    match crate::commons::ensure_audio_level_service() {
        Ok(()) => {}
        Err(e) => {}
    }
    let level = crate::commons::load_level(&crate::subsystem::SYSTEM_LEVEL_BITS);
    let active = crate::subsystem::SYSTEM_ACTIVE.load(Ordering::Relaxed);
    Ok(crate::subsystem::AudioLevelResponse { level: level as f64, active })
}
/// grab a single raw RGBA frame from an arbitrary rectangular region of
/// the virtual desktop.
#[command]
pub async fn cmd_capture_screen_rect_raw(x: i32, y: i32, width: u32, height: u32) -> Result<tauri::ipc::Response, String> {
    let (data, w, h) = tauri::async_runtime::spawn_blocking(move || crate::subsystem::capture_screen_rect_raw_impl(x, y, width, height)).await.map_err(|e| format!("join error: {}", e))??;
    crate::subsystem::pack_raw_frame(w, h, data)
}
/// Whether the WGC capture backend is available on this machine.
#[command]
pub async fn cmd_wgc_is_available() -> Result<bool, String> {
    #[cfg(target_os = "windows")]
    {
        let available = tauri::async_runtime::spawn_blocking(crate::subsystem::record::wgc_capture::is_available).await.map_err(|e| format!("join error: {}", e))?;
        Ok(available)
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(false)
    }
}
/// Enumerate every window the WGC backend can capture.
#[command]
pub async fn cmd_wgc_get_windows() -> Result<Vec<crate::subsystem::WindowInfo>, String> {
    #[cfg(target_os = "windows")]
    {
        let result = tauri::async_runtime::spawn_blocking(|| {
            let raw = crate::subsystem::record::wgc_capture::enumerate_windows()?;
            let mut out: Vec<crate::subsystem::WindowInfo> = Vec::with_capacity(raw.len());
            for w in raw {
                out.push(crate::subsystem::WindowInfo { id: w.id, title: w.title, app_name: w.app_name, width: w.width, height: w.height, x: w.x, y: w.y, is_minimized: w.is_minimized });
            }
            Ok::<Vec<crate::subsystem::WindowInfo>, String>(out)
        })
        .await
        .map_err(|e| format!("join error: {}", e))??;
        Ok(result)
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("WGC is only available on Windows".to_string())
    }
}
/// Grab a single raw RGBA frame from the given window using the WGC backend.
#[command]
pub async fn cmd_wgc_capture_window_frame_raw(window_id: String) -> Result<tauri::ipc::Response, String> {
    #[cfg(target_os = "windows")]
    {
        let (data, width, height) = tauri::async_runtime::spawn_blocking(move || crate::subsystem::record::wgc_capture::capture_single_raw(&window_id)).await.map_err(|e| format!("join error: {}", e))??;
        crate::subsystem::record::service::pack_raw_frame(width, height, data)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = window_id;
        Err("WGC is only available on Windows".to_string())
    }
}
/// Enumerate every persisted screen-record task directory and return its history entry.
#[command]
pub async fn cmd_list_screen_records() -> Result<Vec<crate::subsystem::ScreenRecordHistoryItem>, String> {
    let root = crate::subsystem::get_screen_record_root_dir();
    if !FileUtils::path_exists(&root) {
        return Ok(Vec::new());
    }
    let entries = FileUtils::read_dir_entries(&root).map_err(|e| format!("failed to read screen-record root: {:?}", e))?;
    let mut items: Vec<crate::subsystem::ScreenRecordHistoryItem> = Vec::new();
    for entry in entries {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        if let Some(item) = crate::subsystem::record::service::build_history_item(&path) {
            items.push(item);
        }
    }
    items.sort_by(|a, b| b.started_at_unix.cmp(&a.started_at_unix));
    Ok(items)
}
/// Delete a persisted screen-record task directory.
#[command]
pub async fn cmd_delete_screen_record(task_id: String) -> Result<(), String> {
    if task_id.trim().is_empty() {
        return Err("task_id must not be empty".to_string());
    }
    {
        let state = crate::subsystem::record::lock_state();
        if state.tasks.contains_key(&task_id) {
            return Err(format!("cannot delete an active recording task: {}", task_id));
        }
    }
    let dir = crate::subsystem::get_screen_record_task_dir(&task_id);
    if !FileUtils::path_exists(&dir) {
        return Err(format!("screen-record task not found: {}", task_id));
    }
    FileUtils::remove_dir_all_force(&dir).map_err(|e| format!("failed to delete task directory {:?}: {:?}", dir, e))?;
    Ok(())
}
/// Return the absolute path of the first captured frame for a task.
#[command]
pub async fn cmd_get_screen_record_preview_frame(task_id: String) -> Result<String, String> {
    let frames_dir = crate::subsystem::get_screen_record_tmp_frame_path(&task_id);
    if !FileUtils::path_exists(&frames_dir) {
        return Err(format!("frames directory not found for task: {}", task_id));
    }
    match crate::subsystem::record::service::find_screen_record_first_frame(&frames_dir) {
        Some(path) => Ok(path.to_string_lossy().to_string()),
        None => Err(format!("no captured frame found for task: {}", task_id)),
    }
}
/// Return every webcam the backend can enumerate.
#[command]
pub async fn cmd_enumerate_cameras() -> Result<Vec<crate::subsystem::CameraInfo>, String> {
    tauri::async_runtime::spawn_blocking(crate::subsystem::record::service::enumerate_cameras_impl).await.map_err(|e| format!("join error: {}", e))?
}
/// Grab a single raw RGBA frame from the given webcam.
#[command]
pub async fn cmd_capture_webcam_frame_raw(camera_id: String) -> Result<tauri::ipc::Response, String> {
    let (data, width, height) = tauri::async_runtime::spawn_blocking(move || crate::subsystem::record::service::capture_webcam_frame_raw_impl(&camera_id)).await.map_err(|e| format!("join error: {}", e))??;
    crate::subsystem::record::service::pack_raw_frame(width, height, data)
}
/// Stop and release the persistent webcam preview session for the given camera id.
#[command]
pub async fn cmd_release_webcam_preview(camera_id: String) -> Result<(), String> {
    crate::subsystem::record::service::release_webcam_preview_session(&camera_id);
    Ok(())
}
/// Returns the material id registered for the given screen-record task in the given session.
#[command]
pub async fn cmd_get_screen_record_material_for_session(task_id: String, session_id: String) -> Result<Option<String>, String> {
    crate::subsystem::record::service::get_screen_record_material_for_session(&task_id, &session_id)
}
/// Records the material id bound to `session_id` for the given screen-record task.
#[command]
pub async fn cmd_record_screen_record_material_for_session(task_id: String, session_id: String, material_id: String) -> Result<(), String> {
    crate::subsystem::record::service::record_screen_record_material_for_session(&task_id, &session_id, &material_id)
}
/// Clears the material id bound to `session_id` for the given screen-record task.
#[command]
pub async fn cmd_clear_screen_record_material_for_session(task_id: String, session_id: String) -> Result<(), String> {
    crate::subsystem::record::service::clear_screen_record_material_for_session(&task_id, &session_id)
}
//
/// Target sample rate for the preview PCM stream (must match the audio-record frontend `SCREEN_RECORD_PREVIEW_PCM_SAMPLE_RATE`).
pub const SCREEN_RECORD_PREVIEW_PCM_SAMPLE_RATE: u32 = 16_000;
/// Native sample rate of `mic_pcm_buf()` / `system_pcm_buf()`.
pub const SCREEN_RECORD_NATIVE_PCM_SAMPLE_RATE: u32 = 48_000;
/// Maximum number of native-rate samples a single preview read may drain.
const SCREEN_RECORD_PREVIEW_MAX_NATIVE_SAMPLES: usize = 3 * 1_024;
/// Drain up to `max_native` mono i16 samples from `buf`, decimate them from
/// 48 kHz to 16 kHz (3:1 box filter), and return the resulting 16 kHz samples.
fn drain_and_downsample_pcm(buf: &Mutex<std::collections::VecDeque<i16>>, max_native: usize) -> Vec<i16> {
    if max_native == 0 {
        return Vec::new();
    }
    let mut native: Vec<i16> = Vec::with_capacity(max_native);
    if let Ok(mut guard) = buf.lock() {
        while native.len() < max_native {
            match guard.pop_front() {
                Some(s) => native.push(s),
                None => break,
            }
        }
    }
    if native.is_empty() {
        return Vec::new();
    }
    let factor = (SCREEN_RECORD_NATIVE_PCM_SAMPLE_RATE / SCREEN_RECORD_PREVIEW_PCM_SAMPLE_RATE).max(1) as usize;
    let out_len = native.len() / factor;
    let mut out: Vec<i16> = Vec::with_capacity(out_len);
    let mut idx = 0usize;
    for _ in 0..out_len {
        let mut acc: i32 = 0;
        for _ in 0..factor {
            acc += native[idx] as i32;
            idx += 1;
        }
        out.push((acc / factor as i32).clamp(i16::MIN as i32, i16::MAX as i32) as i16);
    }
    out
}
/// Convert mono i16 samples to little-endian bytes.
fn i16_to_le_bytes(samples: &[i16]) -> Vec<u8> {
    let mut bytes: Vec<u8> = Vec::with_capacity(samples.len() * 2);
    for s in samples {
        bytes.extend_from_slice(&s.to_le_bytes());
    }
    bytes
}
/// Read up to `maxSamples` mono i16 microphone samples (16 kHz) as raw LE bytes.
#[command]
pub async fn cmd_screen_record_read_mic_pcm(max_samples: Option<u32>) -> Result<tauri::ipc::Response, String> {
    let requested = max_samples.map(|v| v as usize).unwrap_or(1_024).max(1);
    let native_cap = requested.saturating_mul(3).min(SCREEN_RECORD_PREVIEW_MAX_NATIVE_SAMPLES);
    let samples = drain_and_downsample_pcm(crate::subsystem::mic_pcm_buf(), native_cap);
    Ok(tauri::ipc::Response::new(i16_to_le_bytes(&samples)))
}
/// Read up to `maxSamples` mono i16 system-audio samples (16 kHz) as raw LE bytes.
#[command]
pub async fn cmd_screen_record_read_system_pcm(max_samples: Option<u32>) -> Result<tauri::ipc::Response, String> {
    let requested = max_samples.map(|v| v as usize).unwrap_or(1_024).max(1);
    let native_cap = requested.saturating_mul(3).min(SCREEN_RECORD_PREVIEW_MAX_NATIVE_SAMPLES);
    let samples = drain_and_downsample_pcm(crate::subsystem::system_pcm_buf(), native_cap);
    Ok(tauri::ipc::Response::new(i16_to_le_bytes(&samples)))
}
/// Return the PCM sample rate used by the preview read commands (16 kHz).
#[command]
pub async fn cmd_screen_record_get_pcm_sample_rate() -> Result<u32, String> {
    Ok(SCREEN_RECORD_PREVIEW_PCM_SAMPLE_RATE)
}
/// Start a standalone audio-only capture session that feeds the shared `mic_pcm_buf()` / `system_pcm_buf()` ring buffers.
#[command]
pub async fn cmd_screen_record_start_audio_capture() -> Result<(), String> {
    // If a recording task is already running, the recorder itself feeds the ring buffers;
    {
        let state = lock_state();
        if !state.tasks.is_empty() {
            return Ok(());
        }
    }
    {
        let audio_state = lock_audio_state();
        if !audio_state.tasks.is_empty() {
            return Ok(());
        }
    }
    let mut guard = standalone_audio_capture().lock().map_err(|_| "standalone audio capture mutex poisoned".to_string())?;
    if guard.is_some() {
        return Ok(());
    }
    // All device / stream creation happens inside the spawned worker thread so
    // that the (possibly non-`Send`) `Stream` never crosses a thread boundary.
    let (stop_tx, stop_rx) = channel::<()>();
    let join_handle = std::thread::Builder::new()
        .name("screen-record-standalone-audio".into())
        .spawn(move || {
            // Open the microphone PCM stream (created and held on this thread).
            let _mic_stream: Option<rodio::cpal::Stream> = match crate::commons::open_microphone_device() {
                Ok(device) => match crate::commons::build_pcm_input_stream(&device, crate::subsystem::mic_pcm_buf()) {
                    Ok(s) => Some(s),
                    Err(_e) => None,
                },
                Err(_e) => None,
            };
            // Open the system-audio PCM stream (created and held on this thread).
            #[cfg(target_os = "windows")]
            let _system_pcm: Option<crate::subsystem::wasapi_loopback::WasapiPcmHandle> = match crate::subsystem::wasapi_loopback::start_pcm_capture(&crate::subsystem::SYSTEM_ACTIVE) {
                Ok(h) => Some(h),
                Err(_e) => None,
            };
            #[cfg(not(target_os = "windows"))]
            let _system_stream: Option<rodio::cpal::Stream> = match crate::commons::open_system_audio_device() {
                Ok(device) => match crate::commons::build_pcm_input_stream(&device, crate::subsystem::system_pcm_buf()) {
                    Ok(s) => Some(s),
                    Err(_e) => None,
                },
                Err(_e) => None,
            };
            // Block until the stop signal is received; then exit the closure so that the streams above are dropped on this same thread.
            let _ = stop_rx.recv();
            // Explicitly drop the streams before returning so that the OS device handles are released in a deterministic order.
            drop(_mic_stream);
            #[cfg(target_os = "windows")]
            drop(_system_pcm);
            #[cfg(not(target_os = "windows"))]
            drop(_system_stream);
            // Give the OS a moment to release the device handles.
            std::thread::sleep(std::time::Duration::from_millis(50));
        })
        .map_err(|e| format!("failed to spawn standalone audio keep-alive thread: {e}"))?;
    *guard = Some(StandaloneAudioCaptureHandle { stop_tx, join_handle: Some(join_handle) });
    Ok(())
}
/// Stop the standalone audio-only capture session (if running).
#[command]
pub async fn cmd_screen_record_stop_audio_capture() -> Result<(), String> {
    let mut guard = standalone_audio_capture().lock().map_err(|_| "standalone audio capture mutex poisoned".to_string())?;
    if let Some(mut handle) = guard.take() {
        handle.stop();
    }
    Ok(())
}
/// Returns the material id registered for the given audio-record task in the given session.
#[command]
pub async fn cmd_get_audio_record_material_for_session(task_id: String, session_id: String) -> Result<Option<String>, String> {
    crate::subsystem::record::service::get_audio_record_material_for_session(&task_id, &session_id)
}
/// Records the material id bound to `session_id` for the given audio-record task.
#[command]
pub async fn cmd_record_audio_record_material_for_session(task_id: String, session_id: String, material_id: String) -> Result<(), String> {
    crate::subsystem::record::service::record_audio_record_material_for_session(&task_id, &session_id, &material_id)
}
/// Clears the material id bound to `session_id` for the given audio-record task.
#[command]
pub async fn cmd_clear_audio_record_material_for_session(task_id: String, session_id: String) -> Result<(), String> {
    crate::subsystem::record::service::clear_audio_record_material_for_session(&task_id, &session_id)
}
/// Start a new recording task.
#[command]
pub async fn cmd_start_screen_record(request: StartRecordRequest) -> Result<RecordStatusResponse, String> {
    let fps = request.fps.unwrap_or(30).max(1);
    let format = request.format.unwrap_or_else(|| match ffmpegx::OUTPUT_FRAME_PROFUCT_FORMAT {
        ffmpegx::OutputFormatTypeEnum::Png => "png".to_string(),
        ffmpegx::OutputFormatTypeEnum::Jpg => "jpg".to_string(),
    });
    let metadata = request.metadata.unwrap_or_default();
    #[cfg(target_os = "windows")]
    let backend = request.backend.unwrap_or_default();
    #[cfg(not(target_os = "windows"))]
    let backend = crate::subsystem::record::types::CaptureBackend::Gdi;
    let config = RecordTaskConfig { task_id: request.task_id.clone(), source: request.source, screen_id: request.screen_id, window_id: request.window_id, region: request.region, fps, format, metadata, backend };
    let explicit_w = request.resolution_width.unwrap_or(0);
    let explicit_h = request.resolution_height.unwrap_or(0);
    let resolution_label = config.metadata.resolution.clone();
    let (resolution_width, resolution_height) = if explicit_w > 0 && explicit_h > 0 {
        (explicit_w, explicit_h)
    } else if let Some((w, h)) = resolution_label_to_size(&resolution_label) {
        (w, h)
    } else {
        (0, 0)
    };
    {
        let frames_dir = get_screen_record_tmp_frame_path(&config.task_id);
        let pcm_path = get_screen_record_tmp_pcm_path(&config.task_id);
        write_screen_record_metadata(&config, &frames_dir, &pcm_path, resolution_width, resolution_height, &resolution_label)?;
    }
    let (queue, frames_dir, frame_counter, audio_queue, pcm_path, audio_counter, shared_status, shared_config) = {
        let mut state = lock_state();
        // If a task with the same id already exists, stop it first.
        if let Some(mut old) = state.tasks.remove(&config.task_id) {
            old.shutdown();
        }
        let task = RecordTask::new(config.clone());
        let queue = task.queue.clone();
        let frames_dir = task.frames_dir.clone();
        let frame_counter = task.frame_counter.clone();
        let audio_queue = task.audio_queue.clone();
        let pcm_path = task.pcm_path.clone();
        let audio_counter = task.audio_counter.clone();
        let shared_status = task.shared_status.clone();
        let shared_config = Arc::new(Mutex::new(task.config.clone()));
        state.tasks.insert(config.task_id.clone(), task);
        (queue, frames_dir, frame_counter, audio_queue, pcm_path, audio_counter, shared_status, shared_config)
    };
    {
        let mut guard = match shared_status.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        *guard = RecordStatus::Recording;
    }
    let capture_config = config.clone();
    let capture_queue = queue.clone();
    let capture_status = shared_status.clone();
    let capture_handle = thread::Builder::new().name(format!("screen-record-capture-{}", config.task_id)).spawn(move || capture_thread_body(capture_config, capture_queue, capture_status)).map_err(|e| format!("failed to spawn capture thread: {}", e))?;
    let writer_queue = queue.clone();
    let writer_counter = frame_counter.clone();
    let writer_handle = thread::Builder::new().name(format!("screen-record-writer-{}", config.task_id)).spawn(move || writer_thread_body(frames_dir, writer_queue, writer_counter)).map_err(|e| format!("failed to spawn writer thread: {}", e))?;
    let audio_producer_queue = audio_queue.clone();
    let audio_producer_status = shared_status.clone();
    let audio_producer_config = shared_config.clone();
    let audio_producer_handle = thread::Builder::new().name(format!("screen-record-pcm-capture-{}", config.task_id)).spawn(move || audio_pcm_capture_thread_body(audio_producer_config, audio_producer_queue, audio_producer_status)).map_err(|e| format!("failed to spawn pcm capture thread: {}", e))?;
    let audio_writer_queue = audio_queue.clone();
    let audio_writer_path = pcm_path.clone();
    let audio_writer_handle = thread::Builder::new().name(format!("screen-record-audio-writer-{}", config.task_id)).spawn(move || audio_writer_thread_body(audio_writer_path, audio_writer_queue)).map_err(|e| format!("failed to spawn audio writer thread: {}", e))?;
    {
        let mut state = lock_state();
        if let Some(current) = state.tasks.get_mut(&config.task_id) {
            current.set_status(RecordStatus::Recording);
            current.capture_handle = Some(capture_handle);
            current.writer_handle = Some(writer_handle);
            current.audio_producer_handle = Some(audio_producer_handle);
            current.audio_writer_handle = Some(audio_writer_handle);
            let _ = &audio_counter;
        } else {
            let _ = capture_handle.join();
            let _ = writer_handle.join();
            let _ = audio_producer_handle.join();
            let _ = audio_writer_handle.join();
            return Err("recording task disappeared during start".to_string());
        }
    }
    Ok(RecordStatusResponse { status: RecordStatus::Recording, task_id: Some(config.task_id), buffered_frames: 0, written_frames: 0, dropped_frames: 0, buffered_audio_packets: 0, written_audio_packets: 0, written_audio_bytes: 0, frames_dir: None, pcm_path: None, fps })
}
/// Resolve the target task from an optional task id.
fn resolve_task_id(state: &RecordState, task_id: &Option<String>) -> Result<String, String> {
    if let Some(id) = task_id {
        if state.tasks.contains_key(id) {
            return Ok(id.clone());
        }
        return Err(format!("no active recording task with id {}", id));
    }
    match state.tasks.len() {
        0 => Err("no active recording task".to_string()),
        1 => Ok(state.tasks.keys().next().unwrap().clone()),
        _ => Err("multiple active recording tasks; task_id is required".to_string()),
    }
}
/// Pause the current recording task.
#[command]
pub async fn cmd_pause_screen_record(request: Option<PauseRecordRequest>) -> Result<RecordStatusResponse, String> {
    let mut state = lock_state();
    let requested = request.unwrap_or_default();
    let task_id = resolve_task_id(&state, &requested.task_id)?;
    let Some(task) = state.tasks.get_mut(&task_id) else {
        return Err(format!("no active recording task with id {}", task_id));
    };
    if task.status == RecordStatus::Stopping || task.status == RecordStatus::Draining {
        return Err("recording task is stopping".to_string());
    }
    task.set_status(RecordStatus::Paused);
    Ok(RecordStatusResponse { status: RecordStatus::Paused, task_id: Some(task.task_id.clone()), buffered_frames: task.queue.len(), written_frames: task.queue.written(), dropped_frames: task.queue.dropped(), buffered_audio_packets: task.audio_queue.len(), written_audio_packets: task.audio_queue.written(), written_audio_bytes: task.audio_queue.written_bytes(), frames_dir: Some(task.frames_dir.to_string_lossy().to_string()), pcm_path: Some(task.pcm_path.to_string_lossy().to_string()), fps: task.config.fps })
}
/// Resume the current recording task.
#[command]
pub async fn cmd_resume_screen_record(request: Option<ResumeRecordRequest>) -> Result<RecordStatusResponse, String> {
    let mut state = lock_state();
    let requested = request.unwrap_or_default();
    let task_id = resolve_task_id(&state, &requested.task_id)?;
    let Some(task) = state.tasks.get_mut(&task_id) else {
        return Err(format!("no active recording task with id {}", task_id));
    };
    if task.status == RecordStatus::Stopping || task.status == RecordStatus::Draining {
        return Err("recording task is stopping".to_string());
    }
    if let Some(v) = requested.microphone_volume {
        task.config.metadata.microphone_volume = v;
    }
    if let Some(v) = requested.system_volume {
        task.config.metadata.system_volume = v;
    }
    task.set_status(RecordStatus::Recording);
    Ok(RecordStatusResponse { status: RecordStatus::Recording, task_id: Some(task.task_id.clone()), buffered_frames: task.queue.len(), written_frames: task.queue.written(), dropped_frames: task.queue.dropped(), buffered_audio_packets: task.audio_queue.len(), written_audio_packets: task.audio_queue.written(), written_audio_bytes: task.audio_queue.written_bytes(), frames_dir: Some(task.frames_dir.to_string_lossy().to_string()), pcm_path: Some(task.pcm_path.to_string_lossy().to_string()), fps: task.config.fps })
}
/// Stop and tear down the current recording task.
#[command]
pub async fn cmd_stop_screen_record(app: tauri::AppHandle, request: Option<StopRecordRequest>) -> Result<RecordStatusResponse, String> {
    let requested = request.unwrap_or_default();
    let task = {
        let mut state = lock_state();
        let task_id = resolve_task_id(&state, &requested.task_id)?;
        state.tasks.remove(&task_id)
    };
    let Some(task) = task else {
        return Err("no active recording task".to_string());
    };
    let task_id = task.task_id.clone();
    let frames_dir = task.frames_dir.to_string_lossy().to_string();
    let pcm_path = task.pcm_path.to_string_lossy().to_string();
    let fps = task.config.fps;
    let recorded_duration_ms = task.started_at.elapsed().as_millis() as u64;
    let written = task.queue.written();
    let dropped = task.queue.dropped();
    let audio_written = task.audio_queue.written();
    let audio_bytes = task.audio_queue.written_bytes();
    if let Err(e) = update_recorded_duration(&task_id, recorded_duration_ms) {}
    if let Err(e) = update_recorded_status(&task_id, RecordStatus::Stopping) {}
    let task_id_for_export = task_id.clone();
    let app_for_finalize = app.clone();
    let mut task = task;
    std::thread::Builder::new()
        .name(format!("screen-record-finalize-{}", task_id))
        .spawn(move || {
            // drain queues and stop all capture threads.
            task.begin_shutdown();
            task.finish_shutdown();
            crate::subsystem::record::export::export_screen_record_best_effort(&task_id_for_export);
            crate::subsystem::emit_refresh_screen_record_history(&app_for_finalize, None);
        })
        .map_err(|e| format!("failed to spawn finalize thread: {}", e))?;
    Ok(RecordStatusResponse { status: RecordStatus::Idle, task_id: Some(task_id), buffered_frames: 0, written_frames: written, dropped_frames: dropped, buffered_audio_packets: 0, written_audio_packets: audio_written, written_audio_bytes: audio_bytes, frames_dir: Some(frames_dir), pcm_path: Some(pcm_path), fps })
}
/// Query the current recording task's status.
#[command]
pub async fn cmd_get_screen_record_status(request: Option<StopRecordRequest>) -> Result<RecordStatusResponse, String> {
    let state = lock_state();
    let requested = request.unwrap_or_default();
    let task = if let Some(id) = requested.task_id.as_deref() {
        state.tasks.get(id)
    } else {
        match state.tasks.len() {
            0 => None,
            1 => state.tasks.values().next(),
            _ => return Err("multiple active recording tasks; task_id is required".to_string()),
        }
    };
    match task {
        Some(task) => Ok(RecordStatusResponse { status: task.status, task_id: Some(task.task_id.clone()), buffered_frames: task.queue.len(), written_frames: task.queue.written(), dropped_frames: task.queue.dropped(), buffered_audio_packets: task.audio_queue.len(), written_audio_packets: task.audio_queue.written(), written_audio_bytes: task.audio_queue.written_bytes(), frames_dir: Some(task.frames_dir.to_string_lossy().to_string()), pcm_path: Some(task.pcm_path.to_string_lossy().to_string()), fps: task.config.fps }),
        None => Ok(RecordStatusResponse { status: RecordStatus::Idle, task_id: None, buffered_frames: 0, written_frames: 0, dropped_frames: 0, buffered_audio_packets: 0, written_audio_packets: 0, written_audio_bytes: 0, frames_dir: None, pcm_path: None, fps: 0 }),
    }
}
/// Start a new audio-only recording task.
#[command]
pub async fn cmd_start_audio_record(request: crate::subsystem::record::types::StartAudioRecordRequest) -> Result<AudioRecordStatusResponse, String> {
    // Build a RecordTaskConfig that the shared PCM capture thread body can
    // consume. The video-specific fields are placeholders that the audio
    // path never reads.
    let mut metadata = request.metadata.unwrap_or_default();
    if let Some(ra) = request.record_audio {
        metadata.record_audio = ra;
    }
    if let Some(v) = request.microphone_volume {
        metadata.microphone_volume = v;
    }
    if let Some(v) = request.system_volume {
        metadata.system_volume = v;
    }
    let config = RecordTaskConfig {
        task_id: request.task_id.clone(),
        source: RecordSource::Screen,
        screen_id: None,
        window_id: None,
        region: None,
        fps: 0,
        format: match ffmpegx::OUTPUT_FRAME_PROFUCT_FORMAT {
            ffmpegx::OutputFormatTypeEnum::Png => "png".to_string(),
            ffmpegx::OutputFormatTypeEnum::Jpg => "jpg".to_string(),
        },
        metadata,
        backend: crate::subsystem::record::types::CaptureBackend::Gdi,
    };
    {
        let pcm_path = get_audio_record_tmp_pcm_path(&config.task_id);
        write_audio_record_metadata(&config, &pcm_path)?;
    }
    let (audio_queue, pcm_path, shared_status, shared_config) = {
        let mut state = lock_audio_state();
        // If a task with the same id already exists, stop it first.
        if let Some(mut old) = state.tasks.remove(&config.task_id) {
            old.shutdown();
        }
        let task = AudioRecordTask::new(config.clone());
        let audio_queue = task.audio_queue.clone();
        let pcm_path = task.pcm_path.clone();
        let shared_status = task.shared_status.clone();
        let shared_config = Arc::new(Mutex::new(task.config.clone()));
        state.tasks.insert(config.task_id.clone(), task);
        (audio_queue, pcm_path, shared_status, shared_config)
    };
    {
        let mut guard = match shared_status.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        *guard = RecordStatus::Recording;
    }
    let audio_producer_queue = audio_queue.clone();
    let audio_producer_status = shared_status.clone();
    let audio_producer_config = shared_config.clone();
    let audio_producer_handle = thread::Builder::new().name(format!("audio-record-pcm-capture-{}", config.task_id)).spawn(move || audio_pcm_capture_thread_body(audio_producer_config, audio_producer_queue, audio_producer_status)).map_err(|e| format!("failed to spawn audio pcm capture thread: {}", e))?;
    let audio_writer_queue = audio_queue.clone();
    let audio_writer_path = pcm_path.clone();
    let audio_writer_handle = thread::Builder::new().name(format!("audio-record-writer-{}", config.task_id)).spawn(move || audio_writer_thread_body(audio_writer_path, audio_writer_queue)).map_err(|e| format!("failed to spawn audio writer thread: {}", e))?;
    {
        let mut state = lock_audio_state();
        if let Some(current) = state.tasks.get_mut(&config.task_id) {
            current.set_status(RecordStatus::Recording);
            current.audio_producer_handle = Some(audio_producer_handle);
            current.audio_writer_handle = Some(audio_writer_handle);
        } else {
            let _ = audio_producer_handle.join();
            let _ = audio_writer_handle.join();
            return Err("audio recording task disappeared during start".to_string());
        }
    }
    Ok(AudioRecordStatusResponse { status: RecordStatus::Recording, task_id: Some(config.task_id), buffered_audio_packets: 0, written_audio_packets: 0, written_audio_bytes: 0, pcm_path: None })
}
/// Pause the current audio recording task.
#[command]
pub async fn cmd_pause_audio_record(request: Option<crate::subsystem::record::types::PauseAudioRecordRequest>) -> Result<AudioRecordStatusResponse, String> {
    let mut state = lock_audio_state();
    let requested = request.unwrap_or_default();
    let task_id = resolve_audio_task_id(&state, &requested.task_id)?;
    let Some(task) = state.tasks.get_mut(&task_id) else {
        return Err(format!("no active audio recording task with id {}", task_id));
    };
    if task.status == RecordStatus::Stopping || task.status == RecordStatus::Draining {
        return Err("audio recording task is stopping".to_string());
    }
    task.set_status(RecordStatus::Paused);
    Ok(AudioRecordStatusResponse { status: RecordStatus::Paused, task_id: Some(task.task_id.clone()), buffered_audio_packets: task.audio_queue.len(), written_audio_packets: task.audio_queue.written(), written_audio_bytes: task.audio_queue.written_bytes(), pcm_path: Some(task.pcm_path.to_string_lossy().to_string()) })
}
/// Resume the current audio recording task.
#[command]
pub async fn cmd_resume_audio_record(request: Option<crate::subsystem::record::types::ResumeAudioRecordRequest>) -> Result<AudioRecordStatusResponse, String> {
    let mut state = lock_audio_state();
    let requested = request.unwrap_or_default();
    let task_id = resolve_audio_task_id(&state, &requested.task_id)?;
    let Some(task) = state.tasks.get_mut(&task_id) else {
        return Err(format!("no active audio recording task with id {}", task_id));
    };
    if task.status == RecordStatus::Stopping || task.status == RecordStatus::Draining {
        return Err("audio recording task is stopping".to_string());
    }
    if let Some(v) = requested.microphone_volume {
        task.config.metadata.microphone_volume = v;
    }
    if let Some(v) = requested.system_volume {
        task.config.metadata.system_volume = v;
    }
    task.set_status(RecordStatus::Recording);
    Ok(AudioRecordStatusResponse { status: RecordStatus::Recording, task_id: Some(task.task_id.clone()), buffered_audio_packets: task.audio_queue.len(), written_audio_packets: task.audio_queue.written(), written_audio_bytes: task.audio_queue.written_bytes(), pcm_path: Some(task.pcm_path.to_string_lossy().to_string()) })
}
/// Stop and tear down the current audio recording task.
#[command]
pub async fn cmd_stop_audio_record(app: tauri::AppHandle, request: Option<crate::subsystem::record::types::StopAudioRecordRequest>) -> Result<AudioRecordStatusResponse, String> {
    let requested = request.unwrap_or_default();
    let task = {
        let mut state = lock_audio_state();
        let task_id = resolve_audio_task_id(&state, &requested.task_id)?;
        state.tasks.remove(&task_id)
    };
    let Some(task) = task else {
        return Err("no active audio recording task".to_string());
    };
    let task_id = task.task_id.clone();
    let pcm_path = task.pcm_path.to_string_lossy().to_string();
    let audio_written = task.audio_queue.written();
    let audio_bytes = task.audio_queue.written_bytes();
    // Derive the persisted duration from the actual PCM byte count so the
    // metadata matches the real playback length of the recorded file.
    let recorded_duration_ms = pcm_bytes_to_duration_ms(audio_bytes);
    if let Err(e) = update_audio_recorded_duration(&task_id, recorded_duration_ms) {}
    if let Err(e) = update_audio_record_status(&task_id, RecordStatus::Stopping) {}
    let task_id_for_export = task_id.clone();
    let app_for_finalize = app.clone();
    let mut task = task;
    std::thread::Builder::new()
        .name(format!("audio-record-finalize-{}", task_id))
        .spawn(move || {
            // Drain the queue and stop the producer thread.
            task.begin_shutdown();
            task.finish_shutdown();
            crate::subsystem::record::export::export_audio_record_best_effort(&task_id_for_export);
            crate::subsystem::emit_refresh_audio_record_history(&app_for_finalize, None);
        })
        .map_err(|e| format!("failed to spawn audio finalize thread: {}", e))?;
    Ok(AudioRecordStatusResponse { status: RecordStatus::Idle, task_id: Some(task_id), buffered_audio_packets: 0, written_audio_packets: audio_written, written_audio_bytes: audio_bytes, pcm_path: Some(pcm_path) })
}
/// Query the current audio recording task's status.
#[command]
pub async fn cmd_get_audio_record_status(request: Option<crate::subsystem::record::types::StopAudioRecordRequest>) -> Result<AudioRecordStatusResponse, String> {
    let state = lock_audio_state();
    let requested = request.unwrap_or_default();
    let task = if let Some(id) = requested.task_id.as_deref() {
        state.tasks.get(id)
    } else {
        match state.tasks.len() {
            0 => None,
            1 => state.tasks.values().next(),
            _ => return Err("multiple active audio recording tasks; task_id is required".to_string()),
        }
    };
    match task {
        Some(task) => Ok(AudioRecordStatusResponse { status: task.status, task_id: Some(task.task_id.clone()), buffered_audio_packets: task.audio_queue.len(), written_audio_packets: task.audio_queue.written(), written_audio_bytes: task.audio_queue.written_bytes(), pcm_path: Some(task.pcm_path.to_string_lossy().to_string()) }),
        None => Ok(AudioRecordStatusResponse { status: RecordStatus::Idle, task_id: None, buffered_audio_packets: 0, written_audio_packets: 0, written_audio_bytes: 0, pcm_path: None }),
    }
}
#[command]
pub async fn cmd_list_audio_records() -> Result<Vec<crate::subsystem::record::types::AudioRecordHistoryItem>, String> {
    let root = crate::subsystem::get_audio_record_root_dir();
    if !FileUtils::path_exists(&root) {
        return Ok(Vec::new());
    }
    let entries = FileUtils::read_dir_entries(&root).map_err(|e| format!("failed to read audio-record root: {:?}", e))?;
    let mut items: Vec<crate::subsystem::record::types::AudioRecordHistoryItem> = Vec::new();
    for entry in entries {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        if let Some(item) = build_audio_record_history_item(&path) {
            items.push(item);
        }
    }
    items.sort_by(|a, b| b.started_at_unix.cmp(&a.started_at_unix));
    Ok(items)
}
#[command]
pub async fn cmd_delete_audio_record(task_id: String) -> Result<(), String> {
    if task_id.trim().is_empty() {
        return Err("task_id must not be empty".to_string());
    }
    {
        let state = lock_audio_state();
        if state.tasks.contains_key(&task_id) {
            return Err(format!("cannot delete an active audio recording task: {}", task_id));
        }
    }
    let dir = crate::subsystem::get_audio_record_task_dir(&task_id);
    if !FileUtils::path_exists(&dir) {
        return Err(format!("audio-record task not found: {}", task_id));
    }
    FileUtils::remove_dir_all_force(&dir).map_err(|e| format!("failed to delete task directory {:?}: {:?}", dir, e))?;
    Ok(())
}
