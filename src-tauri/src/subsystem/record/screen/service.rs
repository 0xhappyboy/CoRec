use crate::commons::FileUtils;
use crate::subsystem::{encode_raw_frame, extension_for_format, get_cursor_position, get_screen_record_metadata_path, read_shared_status, record_state, CachedCaptureTarget, FrameQueue, QueuedFrame, RecordSource, RecordState, RecordStatus, RecordTaskConfig, ScreenRecordMetadata, AUDIO_PRODUCER_POLL_INTERVAL_MS, DEFAULT_FRAME_INTERVAL_MS, RECORD_PCM_BITS_PER_SAMPLE, RECORD_PCM_CHANNELS, RECORD_PCM_SAMPLE_RATE};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, VecDeque};
use std::fs::OpenOptions;
use std::io::Write;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Condvar, Mutex, OnceLock};
use std::thread;
use std::time::{Duration, Instant};
use tauri::command;
use xcap::{Monitor, Window};
/// Build the metadata record for a task and write it to disk.
pub fn write_screen_record_metadata(config: &RecordTaskConfig, frames_dir: &PathBuf, pcm_path: &PathBuf, resolution_width: u32, resolution_height: u32, resolution_label: &str) -> Result<(), String> {
    let started_at_unix = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let metadata = ScreenRecordMetadata {
        task_id: config.task_id.clone(),
        source: config.source,
        screen_id: config.screen_id.clone(),
        window_id: config.window_id.clone(),
        region: config.region,
        fps: config.fps,
        format: config.format.clone(),
        record_audio: config.metadata.record_audio,
        microphone_volume: config.metadata.microphone_volume,
        system_volume: config.metadata.system_volume,
        sample_rate: RECORD_PCM_SAMPLE_RATE,
        // The PCM file is raw f32le, so each sample is 32 bits.
        bits_per_sample: RECORD_PCM_BITS_PER_SAMPLE as u32,
        channels: RECORD_PCM_CHANNELS as u32,
        frames_dir: frames_dir.to_string_lossy().to_string(),
        pcm_path: pcm_path.to_string_lossy().to_string(),
        started_at_unix,
        recorded_duration_ms: 0,
        // A freshly written metadata file always starts as Recording.
        status: RecordStatus::Recording,
        resolution_width,
        resolution_height,
        resolution_label: resolution_label.to_string(),
        session_material_map: HashMap::default(),
    };
    let metadata_path = get_screen_record_metadata_path(&config.task_id);
    if let Some(parent) = metadata_path.parent() {
        FileUtils::ensure_dir(parent).map_err(|e| format!("failed to create metadata dir: {:?}", e))?;
    }
    let bytes = serde_json::to_vec_pretty(&metadata).map_err(|e| format!("failed to serialize metadata: {}", e))?;
    FileUtils::write_file(&metadata_path, &bytes).map_err(|e| format!("failed to write metadata file: {:?}", e))?;
    Ok(())
}
/// Read the on-disk metadata for the given task, if it exists.
fn read_task_metadata(task_id: &str) -> Result<Option<ScreenRecordMetadata>, String> {
    let path = get_screen_record_metadata_path(task_id);
    if !FileUtils::path_exists(&path) {
        return Ok(None);
    }
    let content = FileUtils::read_file_to_string(&path).map_err(|e| format!("failed to read metadata: {:?}", e))?;
    let metadata: ScreenRecordMetadata = serde_json::from_str(&content).map_err(|e| format!("failed to parse metadata: {}", e))?;
    Ok(Some(metadata))
}
/// Update the persisted metadata with the wall-clock recording duration.
pub fn update_recorded_duration(task_id: &str, duration_ms: u64) -> Result<(), String> {
    let path = get_screen_record_metadata_path(task_id);
    if !FileUtils::path_exists(&path) {
        return Ok(());
    }
    let content = FileUtils::read_file_to_string(&path).map_err(|e| format!("failed to read metadata: {:?}", e))?;
    let mut metadata: ScreenRecordMetadata = serde_json::from_str(&content).map_err(|e| format!("failed to parse metadata: {}", e))?;
    metadata.recorded_duration_ms = duration_ms;
    let bytes = serde_json::to_vec_pretty(&metadata).map_err(|e| format!("failed to serialize metadata: {}", e))?;
    FileUtils::write_file(&path, &bytes).map_err(|e| format!("failed to write metadata: {:?}", e))?;
    Ok(())
}
/// Update the persisted metadata with the current lifecycle status.
pub fn update_recorded_status(task_id: &str, status: RecordStatus) -> Result<(), String> {
    let path = get_screen_record_metadata_path(task_id);
    if !FileUtils::path_exists(&path) {
        return Ok(());
    }
    let content = FileUtils::read_file_to_string(&path).map_err(|e| format!("failed to read metadata: {:?}", e))?;
    let mut metadata: ScreenRecordMetadata = serde_json::from_str(&content).map_err(|e| format!("failed to parse metadata: {}", e))?;
    metadata.status = status;
    let bytes = serde_json::to_vec_pretty(&metadata).map_err(|e| format!("failed to serialize metadata: {}", e))?;
    FileUtils::write_file(&path, &bytes).map_err(|e| format!("failed to write metadata: {:?}", e))?;
    Ok(())
}
/// Fallback interval used only by the audio producer pacing.
#[allow(dead_code)]
fn frame_interval(fps: u32) -> Duration {
    if fps == 0 {
        Duration::from_millis(DEFAULT_FRAME_INTERVAL_MS)
    } else {
        Duration::from_millis((1000u64 / fps as u64).max(1))
    }
}
/// Lock the global state, recovering from a poisoned mutex.
pub fn lock_state() -> std::sync::MutexGuard<'static, RecordState> {
    match record_state().lock() {
        Ok(g) => g,
        Err(poisoned) => poisoned.into_inner(),
    }
}
/// Resolve the capture target from the task configuration.
fn resolve_capture_target(config: &RecordTaskConfig) -> Result<CachedCaptureTarget, String> {
    match config.source {
        RecordSource::Screen => {
            let screen_id = config.screen_id.as_deref().ok_or_else(|| "screen source requires a screen_id".to_string())?;
            let target_id: u32 = screen_id.parse().map_err(|_| format!("invalid screen id: {}", screen_id))?;
            let monitors = Monitor::all().map_err(|e| format!("failed to enumerate monitors: {}", e))?;
            let monitor = monitors.into_iter().find(|m| m.id().map(|id| id == target_id).unwrap_or(false)).ok_or_else(|| format!("screen not found: {}", screen_id))?;
            Ok(CachedCaptureTarget::Screen(monitor))
        }
        RecordSource::Window => {
            let window_id = config.window_id.as_deref().ok_or_else(|| "window source requires a window_id".to_string())?;
            let target_id: u32 = window_id.parse().map_err(|_| format!("invalid window id: {}", window_id))?;
            let windows_raw = Window::all().map_err(|e| format!("failed to enumerate windows: {}", e))?;
            let window = windows_raw.into_iter().find(|w| w.id().map(|id| id == target_id).unwrap_or(false)).ok_or_else(|| format!("window not found: {}", window_id))?;
            Ok(CachedCaptureTarget::Window(window))
        }
        RecordSource::Region => {
            let (x, y, w, h) = config.region.ok_or_else(|| "region source requires a region rectangle".to_string())?;
            Ok(CachedCaptureTarget::Region { x, y, width: w, height: h })
        }
        RecordSource::FollowMouse => {
            let (_x, _y, w, h) = config.region.ok_or_else(|| "follow-mouse source requires a size".to_string())?;
            if w == 0 || h == 0 {
                return Err("follow-mouse source requires a non-zero size".to_string());
            }
            Ok(CachedCaptureTarget::FollowMouse { width: w, height: h })
        }
        RecordSource::Webcam => Err("webcam source does not use CachedCaptureTarget".to_string()),
    }
}
/// Grab one raw RGBA frame from the cached target.
fn capture_raw_cached(target: &CachedCaptureTarget) -> Result<(Vec<u8>, u32, u32), String> {
    match target {
        CachedCaptureTarget::Screen(monitor) => {
            let image = monitor.capture_image().map_err(|e| format!("failed to capture screen frame: {}", e))?;
            let (w, h) = (image.width(), image.height());
            Ok((image.into_raw(), w, h))
        }
        CachedCaptureTarget::Window(window) => {
            let image = window.capture_image().map_err(|e| format!("failed to capture window frame: {}", e))?;
            let (w, h) = (image.width(), image.height());
            Ok((image.into_raw(), w, h))
        }
        CachedCaptureTarget::Region { x, y, width, height } => record_capture_region_raw(*x, *y, *width, *height),
        CachedCaptureTarget::FollowMouse { width, height } => {
            let (cursor_x, cursor_y) = get_cursor_position()?;
            let half_w = (*width as i64) / 2;
            let half_h = (*height as i64) / 2;
            let raw_x = cursor_x as i64 - half_w;
            let raw_y = cursor_y as i64 - half_h;
            let x = raw_x.clamp(i32::MIN as i64, i32::MAX as i64) as i32;
            let y = raw_y.clamp(i32::MIN as i64, i32::MAX as i64) as i32;
            record_capture_region_raw(x, y, *width, *height)
        }
    }
}
/// Grab one raw RGBA frame from an arbitrary rectangle of the virtual desktop.
fn record_capture_region_raw(x: i32, y: i32, width: u32, height: u32) -> Result<(Vec<u8>, u32, u32), String> {
    if width == 0 || height == 0 {
        return Err("record_capture_region_raw: zero-size rectangle".into());
    }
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
/// Force the frame dimensions to even numbers by trimming the last row and/or column when necessary.
fn normalize_to_even(raw: Vec<u8>, width: u32, height: u32) -> (Vec<u8>, u32, u32) {
    let even_w = width & !1u32;
    let even_h = height & !1u32;
    // Guard against degenerate sizes (0 width or height after trimming).
    if even_w == 0 || even_h == 0 {
        return (raw, width, height);
    }
    if even_w == width && even_h == height {
        // Already even, nothing to do.
        return (raw, width, height);
    }
    let src_stride = (width as usize) * 4;
    let dst_stride = (even_w as usize) * 4;
    let mut dst: Vec<u8> = Vec::with_capacity(dst_stride * (even_h as usize));
    for row in 0..even_h as usize {
        let src_row = row * src_stride;
        dst.extend_from_slice(&raw[src_row..src_row + dst_stride]);
    }
    (dst, even_w, even_h)
}
/// The capture thread body for the GDI / xcap backend.
fn capture_thread_body_gdi(config: RecordTaskConfig, queue: Arc<FrameQueue>, status: Arc<Mutex<RecordStatus>>) {
    let cached_target = match resolve_capture_target(&config) {
        Ok(t) => t,
        Err(e) => {
            return;
        }
    };
    let target_fps = config.fps.max(1);
    let interval = Duration::from_micros(1_000_000u64 / target_fps as u64);
    let mut next_capture_at = Instant::now();
    let mut second_start = Instant::now();
    let mut frames_this_second: u64 = 0;
    let mut capture_ms_this_second: u64 = 0;
    let mut max_capture_ms_this_second: u64 = 0;
    let mut blocked_ms_this_second: u64 = 0;
    let mut total_frames: u64 = 0;
    loop {
        if queue.is_shutdown() {
            break;
        }
        let current = read_shared_status(&status);
        if current == RecordStatus::Stopping || current == RecordStatus::Draining {
            break;
        }
        if current != RecordStatus::Recording {
            thread::sleep(Duration::from_millis(AUDIO_PRODUCER_POLL_INTERVAL_MS));
            continue;
        }
        let now = Instant::now();
        if now < next_capture_at {
            let wait = next_capture_at - now;
            // Cap the wait so a pause / stop is still responsive.
            thread::sleep(wait.min(Duration::from_millis(5)));
            continue;
        }
        let cap_start = Instant::now();
        let result = capture_raw_cached(&cached_target);
        let cap_ms = cap_start.elapsed().as_millis() as u64;
        match result {
            Ok((raw, width, height)) => {
                let (raw, width, height) = normalize_to_even(raw, width, height);
                let frame = QueuedFrame { raw, width, height, format: config.format.clone() };
                let (pushed, waited_ms) = queue.push_blocking(frame);
                if !pushed {
                    break;
                }
                frames_this_second += 1;
                total_frames += 1;
                capture_ms_this_second += cap_ms;
                if cap_ms > max_capture_ms_this_second {
                    max_capture_ms_this_second = cap_ms;
                }
                blocked_ms_this_second += waited_ms;
            }
            Err(_e) => {
                // On capture failure, back off briefly before retrying.
                thread::sleep(Duration::from_millis(2));
            }
        }
        next_capture_at += interval;
        let after = Instant::now();
        if after > next_capture_at + interval {
            next_capture_at = after;
        }
        if second_start.elapsed() >= Duration::from_secs(1) {
            let secs = second_start.elapsed().as_secs_f64();
            let avg_cap_ms = if frames_this_second > 0 { capture_ms_this_second / frames_this_second } else { 0 };
            second_start = Instant::now();
            frames_this_second = 0;
            capture_ms_this_second = 0;
            max_capture_ms_this_second = 0;
            blocked_ms_this_second = 0;
        }
    }
}
/// Parse the camera id string into a `CameraIndex`.
fn parse_camera_index(camera_id: &str) -> Result<nokhwa::utils::CameraIndex, String> {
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
/// The capture thread body for the webcam source.
fn capture_thread_body_webcam(config: RecordTaskConfig, queue: Arc<FrameQueue>, status: Arc<Mutex<RecordStatus>>) {
    use nokhwa::pixel_format::RgbAFormat;
    use nokhwa::utils::{CameraFormat, FrameFormat, RequestedFormat, RequestedFormatType, Resolution};
    // The camera id is transported through `window_id`.
    let camera_id = match config.window_id.as_deref() {
        Some(id) => id,
        None => {
            return;
        }
    };
    let index = match parse_camera_index(camera_id) {
        Ok(i) => i,
        Err(_) => {
            return;
        }
    };
    // Build the camera.
    let mut camera = {
        #[cfg(target_os = "macos")]
        {
            let candidates: &[CameraFormat] = &[CameraFormat::new(Resolution::new(640, 480), FrameFormat::MJPEG, 30), CameraFormat::new(Resolution::new(640, 480), FrameFormat::MJPEG, 15), CameraFormat::new(Resolution::new(320, 240), FrameFormat::MJPEG, 15)];
            let mut opened: Option<nokhwa::Camera> = None;
            for candidate in candidates {
                let requested = RequestedFormat::new::<RgbAFormat>(RequestedFormatType::Exact(*candidate));
                if let Ok(mut cam) = nokhwa::Camera::new(index.clone(), requested) {
                    if cam.open_stream().is_ok() {
                        opened = Some(cam);
                        break;
                    }
                }
            }
            match opened {
                Some(c) => c,
                None => {
                    return;
                }
            }
        }
        #[cfg(not(target_os = "macos"))]
        {
            let mut probe = match nokhwa::Camera::new(index.clone(), RequestedFormat::new::<RgbAFormat>(RequestedFormatType::None)) {
                Ok(p) => p,
                Err(_) => {
                    return;
                }
            };
            let supported = match probe.compatible_camera_formats() {
                Ok(list) => list,
                Err(_) => {
                    return;
                }
            };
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
            let mut candidates = supported;
            candidates.sort_by_key(|f| rank(f));
            let mut opened: Option<nokhwa::Camera> = None;
            for candidate in candidates {
                let requested = RequestedFormat::new::<RgbAFormat>(RequestedFormatType::Exact(candidate));
                if let Ok(mut cam) = nokhwa::Camera::new(index.clone(), requested) {
                    if cam.open_stream().is_ok() {
                        opened = Some(cam);
                        break;
                    }
                }
            }
            match opened {
                Some(c) => c,
                None => {
                    return;
                }
            }
        }
    };
    let target_fps = config.fps.max(1);
    let tick_ns: u128 = 1_000_000_000u128 / (target_fps as u128);
    let start = Instant::now();
    let mut tick: u64 = 0;
    // Last decoded frame, kept so we can repeat it when the webcam is slower
    // than the requested fps.
    let mut last_frame: Option<(Vec<u8>, u32, u32)> = None;
    loop {
        if queue.is_shutdown() {
            break;
        }
        let current = read_shared_status(&status);
        if current == RecordStatus::Stopping || current == RecordStatus::Draining {
            break;
        }
        if current != RecordStatus::Recording {
            thread::sleep(Duration::from_millis(AUDIO_PRODUCER_POLL_INTERVAL_MS));
            continue;
        }
        // Drain the webcam as fast as it produces frames.
        match camera.frame() {
            Ok(frame) => match frame.decode_image::<RgbAFormat>() {
                Ok(rgba) => {
                    let (w, h) = (rgba.width(), rgba.height());
                    let raw = rgba.into_raw();
                    let (raw, w, h) = normalize_to_even(raw, w, h);
                    last_frame = Some((raw, w, h));
                }
                Err(_e) => {}
            },
            Err(_e) => {
                // The webcam has no frame yet;
                thread::sleep(Duration::from_millis(2));
            }
        }
        // Emit every target tick that has elapsed.
        let now = Instant::now();
        loop {
            let tick_deadline = start + Duration::from_nanos((tick_ns * tick as u128) as u64);
            if now < tick_deadline {
                break;
            }
            if let Some((raw, w, h)) = last_frame.as_ref() {
                let queued = QueuedFrame { raw: raw.clone(), width: *w, height: *h, format: config.format.clone() };
                let (pushed, _) = queue.push_blocking(queued);
                if !pushed {
                    let _ = camera.stop_stream();
                    return;
                }
            } else {
                // No frame from the webcam yet;
            }
            tick += 1;
        }
    }
    let _ = camera.stop_stream();
}
/// The capture thread body.
pub fn capture_thread_body(config: RecordTaskConfig, queue: Arc<FrameQueue>, status: Arc<Mutex<RecordStatus>>) {
    // Webcam capture is platform-independent and uses its own thread body.
    if matches!(config.source, RecordSource::Webcam) {
        capture_thread_body_webcam(config, queue, status);
        return;
    }
    #[cfg(target_os = "windows")]
    {
        use crate::subsystem::CaptureBackend;
        if matches!(config.backend, CaptureBackend::Wgc) {
            // Resolve the window / display id from the task config.
            use crate::subsystem::pump_loop;
            let (window_id, display_index) = match config.source {
                RecordSource::Window => (config.window_id.clone(), None),
                RecordSource::Screen => (None, Some(0u32)),
                RecordSource::Region | RecordSource::FollowMouse => {
                    capture_thread_body_gdi(config, queue, status);
                    return;
                }
                RecordSource::Webcam => {
                    capture_thread_body_gdi(config, queue, status);
                    return;
                }
            };
            pump_loop(window_id, display_index, config.fps.max(1), queue, status, config.format.clone());
            return;
        }
    }
    // Default: GDI / xcap path.
    capture_thread_body_gdi(config, queue, status);
}
/// The writer thread body.
pub fn writer_thread_body(frames_dir: PathBuf, queue: Arc<FrameQueue>, frame_counter: Arc<AtomicU64>) {
    if let Err(_e) = FileUtils::ensure_dir(&frames_dir) {
        return;
    }
    let mut second_start = Instant::now();
    let mut written_this_second: u64 = 0;
    let mut encode_ms_this_second: u64 = 0;
    let mut write_ms_this_second: u64 = 0;
    while let Some(frame) = queue.pop() {
        let encode_start = Instant::now();
        let encoded = encode_raw_frame(&frame.raw, frame.width, frame.height, &frame.format);
        let encode_ms = encode_start.elapsed().as_millis() as u64;
        let write_start = Instant::now();
        let index = frame_counter.fetch_add(1, Ordering::Relaxed) + 1;
        let extension = extension_for_format(&frame.format);
        let file_name = format!("{:06}.{}", index, extension);
        let path = frames_dir.join(&file_name);
        match encoded {
            Ok(bytes) => {
                if FileUtils::write_file(&path, &bytes).is_ok() {
                    queue.mark_written();
                }
            }
            Err(_e) => {}
        }
        let write_ms = write_start.elapsed().as_millis() as u64;
        written_this_second += 1;
        encode_ms_this_second += encode_ms;
        write_ms_this_second += write_ms;
        if second_start.elapsed() >= Duration::from_secs(1) {
            let secs = second_start.elapsed().as_secs_f64();
            let avg_encode_ms = if written_this_second > 0 { encode_ms_this_second / written_this_second } else { 0 };
            let avg_write_ms = if written_this_second > 0 { write_ms_this_second / written_this_second } else { 0 };
            second_start = Instant::now();
            written_this_second = 0;
            encode_ms_this_second = 0;
            write_ms_this_second = 0;
        }
    }
}
