use crate::commons::FileUtils;
use crate::subsystem::get_screen_record_metadata_path;
use crate::subsystem::get_screen_record_task_dir;
use crate::subsystem::get_screen_record_tmp_frame_path;
use crate::subsystem::get_screen_record_tmp_pcm_path;
use crate::subsystem::AudioRecordMetadata;
use crate::subsystem::RecordStatus;
use ffmpegx::encode::{EncoderPreset, FrameSequence, VideoCodec, VideoEncodeOptions};
use ffmpegx::{Ffmpeg, HwAccel};
use image::{Rgba, RgbaImage};
use log::{debug, error, info, warn};
use rayon::prelude::*;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::OnceLock;
/// Fallback PCM parameters, used only when the on-disk metadata is missing.
const FALLBACK_PCM_SAMPLE_RATE: u32 = 48_000;
const FALLBACK_PCM_CHANNELS: u16 = 1;
/// Audio codec / bitrate used when muxing the recorded PCM into the final video.
const EXPORT_AUDIO_FORMAT: &str = "aac";
const EXPORT_AUDIO_BITRATE: u32 = 128_000;
/// Audio format / bitrate used for the audio-only export path.
const EXPORT_AUDIO_ONLY_FORMAT: &str = "mp3";
const EXPORT_AUDIO_ONLY_BITRATE: u32 = 192_000;
/// File extension for the audio-only export output.
const EXPORT_AUDIO_ONLY_EXTENSION: &str = "mp3";
/// File name of the cached waveform thumbnail generated after export.
const AUDIO_WAVEFORM_FILE_NAME: &str = "waveform.png";
/// Width of the generated waveform thumbnail PNG, in pixels.
const AUDIO_WAVEFORM_WIDTH: u32 = 1024;
/// Height of the generated waveform thumbnail PNG, in pixels.
const AUDIO_WAVEFORM_HEIGHT: u32 = 128;
/// Background color of the generated waveform thumbnail.
const AUDIO_WAVEFORM_BG: Rgba<u8> = Rgba([20, 30, 46, 255]);
/// Foreground color of the generated waveform thumbnail.
const AUDIO_WAVEFORM_FG: Rgba<u8> = Rgba([56, 189, 248, 255]);
/// Center-line color of the generated waveform thumbnail.
const AUDIO_WAVEFORM_MID: Rgba<u8> = Rgba([44, 60, 84, 255]);
/// How often (in frames) to log compositing progress.
const COMPOSE_PROGRESS_LOG_EVERY: u64 = 60;
/// Upper bound for the compositing worker threads, independent of the
/// encode-side limit, so the ffmpeg process still gets CPU headroom.
const MAX_COMPOSE_THREADS_ABSOLUTE: usize = 8;
/// Cached compositing thread count, initialized once per process.
static COMPOSE_THREAD_COUNT: OnceLock<usize> = OnceLock::new();
/// Compute the number of worker threads for the compositing stage.
fn get_compose_thread_count() -> usize {
    *COMPOSE_THREAD_COUNT.get_or_init(|| {
        let cores = num_cpus::get();
        let workers = if cores <= 1 {
            1
        } else if cores <= 4 {
            2
        } else if cores <= 8 {
            4
        } else {
            (cores - 2).min(MAX_COMPOSE_THREADS_ABSOLUTE)
        };
        debug!("get_compose_thread_count - CPU cores: {}, compose workers: {}", cores, workers);
        workers
    })
}
/// Build (or reuse) a scoped Rayon pool with the computed worker count.
fn with_compose_pool<F, R>(f: F) -> R
where
    F: FnOnce() -> R + Send,
    R: Send,
{
    let threads = get_compose_thread_count();
    match rayon::ThreadPoolBuilder::new().num_threads(threads).thread_name(|idx| format!("compose-frame-{}", idx)).build() {
        Ok(pool) => pool.install(f),
        Err(e) => {
            warn!("with_compose_pool - failed to build local pool ({}), running inline on {} thread(s)", e, threads);
            f()
        }
    }
}
/// Result of a successful export.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct ScreenRecordExportResult {
    pub output_path: String,
    pub frame_count: u64,
    pub has_audio: bool,
}
/// Result of a successful audio-only export.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct AudioRecordExportResult {
    pub output_path: String,
    pub has_audio: bool,
}
/// Read the on-disk metadata for the given task.
fn read_task_metadata(task_id: &str) -> Result<Option<crate::subsystem::ScreenRecordMetadata>, String> {
    let path = get_screen_record_metadata_path(task_id);
    if !FileUtils::path_exists(&path) {
        return Ok(None);
    }
    let content = FileUtils::read_file_to_string(&path).map_err(|e| format!("failed to read screen-record metadata: {:?}", e))?;
    let metadata: crate::subsystem::ScreenRecordMetadata = serde_json::from_str(&content).map_err(|e| format!("failed to parse screen-record metadata: {}", e))?;
    Ok(Some(metadata))
}
/// Read the on-disk audio metadata for the given audio task.
fn read_audio_task_metadata(task_id: &str) -> Result<Option<AudioRecordMetadata>, String> {
    let path = crate::subsystem::get_audio_record_metadata_path(task_id);
    if !FileUtils::path_exists(&path) {
        return Ok(None);
    }
    let content = FileUtils::read_file_to_string(&path).map_err(|e| format!("failed to read audio-record metadata: {:?}", e))?;
    let metadata: AudioRecordMetadata = serde_json::from_str(&content).map_err(|e| format!("failed to parse audio-record metadata: {}", e))?;
    Ok(Some(metadata))
}
/// Locate the recorded PCM file for a task.
fn get_task_pcm_path(task_id: &str) -> PathBuf {
    if let Ok(Some(metadata)) = read_task_metadata(task_id) {
        let candidate = PathBuf::from(&metadata.pcm_path);
        if FileUtils::path_exists(&candidate) {
            return candidate;
        }
    }
    get_screen_record_tmp_pcm_path(task_id)
}
/// Locate the recorded PCM file for an audio-only task.
fn get_audio_task_pcm_path(task_id: &str) -> PathBuf {
    if let Ok(Some(metadata)) = read_audio_task_metadata(task_id) {
        let candidate = PathBuf::from(&metadata.pcm_path);
        if FileUtils::path_exists(&candidate) {
            return candidate;
        }
    }
    crate::subsystem::get_audio_record_tmp_pcm_path(task_id)
}
/// Map the recorded format string to a `VideoCodec`.
fn codec_for_format(_format: &str) -> VideoCodec {
    VideoCodec::H264
}
/// Pick a reasonable encoder preset.
fn default_preset() -> EncoderPreset {
    EncoderPreset::VeryFast
}
/// Determine the output file extension from the codec.
fn output_extension_for_codec(codec: VideoCodec) -> &'static str {
    match codec {
        VideoCodec::H264 | VideoCodec::H265 | VideoCodec::AV1 => "mp4",
        VideoCodec::VP9 => "webm",
        VideoCodec::ProRes => "mov",
        VideoCodec::DNxHD => "mxf",
    }
}
/// Find the first frame file in the given directory.
fn find_first_frame(frames_dir: &Path) -> Option<PathBuf> {
    let entries = FileUtils::read_dir_entries(frames_dir).ok()?;
    let mut frames: Vec<PathBuf> = entries
        .into_iter()
        .map(|entry| entry.path())
        .filter(|path| {
            FileUtils::file_exists(path)
                && path
                    .extension()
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
/// Read the pixel dimensions of an image file using the `image` crate.
fn read_image_dimensions(path: &Path) -> Result<(u32, u32), String> {
    let reader = image::ImageReader::open(path).map_err(|e| format!("failed to open frame {:?}: {}", path, e))?;
    let reader = reader.with_guessed_format().map_err(|e| format!("failed to guess frame format {:?}: {}", path, e))?;
    let (w, h) = reader.into_dimensions().map_err(|e| format!("failed to read frame dimensions {:?}: {}", path, e))?;
    Ok((w, h))
}
/// Collect every frame file in the given directory, sorted by filename.
fn collect_frame_files(frames_dir: &Path) -> Result<Vec<PathBuf>, String> {
    let entries = FileUtils::read_dir_entries(frames_dir).map_err(|e| format!("failed to read frames directory {:?}: {:?}", frames_dir, e))?;
    let mut frames: Vec<PathBuf> = entries
        .into_iter()
        .map(|entry| entry.path())
        .filter(|path| {
            FileUtils::file_exists(path)
                && path
                    .extension()
                    .and_then(|ext| ext.to_str())
                    .map(|ext| {
                        let lower = ext.to_lowercase();
                        lower == "jpg" || lower == "jpeg" || lower == "png"
                    })
                    .unwrap_or(false)
        })
        .collect();
    frames.sort();
    Ok(frames)
}
/// Round a dimension down to an even number, clamped to a small minimum.
fn even_dim(v: u32) -> u32 {
    let even = v & !1u32;
    even.max(2)
}
/// Remove the intermediate `frames_composited` directory if it exists.
fn cleanup_composited_frames(task_id: &str) {
    let dir = get_screen_record_task_dir(task_id).join("frames_composited");
    if FileUtils::path_exists(&dir) {
        let _ = FileUtils::remove_dir_all_force(&dir);
    }
}
/// Remove the raw capture assets (frame directory, PCM file, and any
/// leftover composited frames) once the final video artifact has been
/// produced.
pub fn cleanup_raw_screen_record_assets(task_id: &str) {
    let task_dir = get_screen_record_task_dir(task_id);
    let raw_frames_dir = task_dir.join("frame");
    if FileUtils::path_exists(&raw_frames_dir) {
        if let Err(e) = FileUtils::remove_dir_all_force(&raw_frames_dir) {
            warn!("cleanup_raw_screen_record_assets - failed to remove raw frames dir {:?}: {:?}", raw_frames_dir, e);
        }
    }
    let raw_pcm_path = task_dir.join("audio.pcm");
    if FileUtils::path_exists(&raw_pcm_path) {
        if let Err(e) = FileUtils::remove_file(&raw_pcm_path) {
            warn!("cleanup_raw_screen_record_assets - failed to remove raw PCM {:?}: {:?}", raw_pcm_path, e);
        }
    }
    let composited_dir = task_dir.join("frames_composited");
    if FileUtils::path_exists(&composited_dir) {
        if let Err(e) = FileUtils::remove_dir_all_force(&composited_dir) {
            warn!("cleanup_raw_screen_record_assets - failed to remove composited frames dir {:?}: {:?}", composited_dir, e);
        }
    }
}
/// Remove the raw audio assets (PCM file) once the final audio artifact
/// has been produced.
pub fn cleanup_raw_audio_record_assets(task_id: &str) {
    let task_dir = crate::subsystem::get_audio_record_task_dir(task_id);
    let raw_pcm_path = task_dir.join("audio.pcm");
    if FileUtils::path_exists(&raw_pcm_path) {
        if let Err(e) = FileUtils::remove_file(&raw_pcm_path) {
            warn!("cleanup_raw_audio_record_assets - failed to remove raw PCM {:?}: {:?}", raw_pcm_path, e);
        }
    }
}
/// Remove a file if it exists.
fn remove_if_exists(path: &Path) {
    if FileUtils::path_exists(path) {
        let _ = FileUtils::remove_file(path);
    }
}
/// Compute the destination rectangle for drawing a source image of size
/// `(src_w, src_h)` onto a `(dst_w, dst_h)` canvas while preserving aspect
/// ratio and centering.
fn fit_rect_centered(src_w: u32, src_h: u32, dst_w: u32, dst_h: u32) -> (i64, i64, u32, u32) {
    if src_w == 0 || src_h == 0 || dst_w == 0 || dst_h == 0 {
        return (0, 0, 0, 0);
    }
    let src_ar = src_w as f64 / src_h as f64;
    let dst_ar = dst_w as f64 / dst_h as f64;
    let (draw_w, draw_h) = if src_ar > dst_ar {
        let w = dst_w;
        let h = ((dst_w as f64) / src_ar).round().max(1.0) as u32;
        (w, h.min(dst_h))
    } else {
        let h = dst_h;
        let w = ((dst_h as f64) * src_ar).round().max(1.0) as u32;
        (w.min(dst_w), h)
    };
    let x = ((dst_w as i64) - (draw_w as i64)) / 2;
    let y = ((dst_h as i64) - (draw_h as i64)) / 2;
    (x, y, draw_w, draw_h)
}
/// Encode an RGBA image to a PNG byte buffer.
fn encode_png_bytes(img: &RgbaImage) -> Result<Vec<u8>, String> {
    let mut buf: Vec<u8> = Vec::new();
    img.write_to(&mut std::io::Cursor::new(&mut buf), image::ImageFormat::Png).map_err(|e| format!("failed to encode PNG: {}", e))?;
    Ok(buf)
}
/// Persist an RGBA image as a PNG file using the shared file utilities.
fn save_png(img: &RgbaImage, path: &Path) -> Result<(), String> {
    let bytes = encode_png_bytes(img)?;
    FileUtils::write_file(path, &bytes).map_err(|e| format!("failed to save {}: {:?}", path.display(), e))
}
/// Compose a single captured frame onto a black canvas and save it.
fn compose_single_frame(src: &Path, dst: &Path, canvas_w: u32, canvas_h: u32) -> Result<(), String> {
    let mut canvas = RgbaImage::from_pixel(canvas_w, canvas_h, Rgba([0, 0, 0, 255]));
    let img = match image::ImageReader::open(src) {
        Ok(r) => match r.with_guessed_format() {
            Ok(r) => match r.decode() {
                Ok(img) => Some(img),
                Err(e) => {
                    warn!("compose_single_frame - decode failed for {:?}: {}", src, e);
                    None
                }
            },
            Err(e) => {
                warn!("compose_single_frame - guess format failed for {:?}: {}", src, e);
                None
            }
        },
        Err(e) => {
            warn!("compose_single_frame - open failed for {:?}: {}", src, e);
            None
        }
    };
    if let Some(img) = img {
        let src_rgba = img.to_rgba8();
        let (src_w, src_h) = (src_rgba.width(), src_rgba.height());
        let (x, y, draw_w, draw_h) = fit_rect_centered(src_w, src_h, canvas_w, canvas_h);
        if draw_w > 0 && draw_h > 0 {
            let resized = image::imageops::resize(&src_rgba, draw_w, draw_h, image::imageops::FilterType::Triangle);
            image::imageops::overlay(&mut canvas, &resized, x, y);
        }
    }
    save_png(&canvas, dst)
}
fn compose_frames_on_black_canvas(task_id: &str, frames_dir: &Path, out_width: u32, out_height: u32) -> Result<PathBuf, String> {
    let composited_dir = get_screen_record_task_dir(task_id).join("frames_composited");
    if FileUtils::path_exists(&composited_dir) {
        let _ = FileUtils::remove_dir_all_force(&composited_dir);
    }
    FileUtils::ensure_dir(&composited_dir).map_err(|e| format!("failed to create composited frames dir {:?}: {:?}", composited_dir, e))?;
    let files = collect_frame_files(frames_dir)?;
    if files.is_empty() {
        return Err(format!("no captured frames found in {:?}", frames_dir));
    }
    let canvas_w = even_dim(out_width);
    let canvas_h = even_dim(out_height);
    if canvas_w == 0 || canvas_h == 0 {
        return Err(format!("invalid output resolution {}x{}", out_width, out_height));
    }
    let total = files.len() as u64;
    let written = AtomicU64::new(0);
    let compose_result: Result<(), String> = with_compose_pool(|| {
        files.par_iter().enumerate().try_for_each(|(idx, src)| -> Result<(), String> {
            let dst = composited_dir.join(format!("{:06}.png", idx + 1));
            compose_single_frame(src, &dst, canvas_w, canvas_h)?;
            let done = written.fetch_add(1, Ordering::Relaxed) + 1;
            if done % COMPOSE_PROGRESS_LOG_EVERY == 0 || done == total {
                debug!("compose_frames_on_black_canvas - progress: {}/{}", done, total);
            }
            Ok(())
        })
    });
    if let Err(e) = compose_result {
        let _ = FileUtils::remove_dir_all_force(&composited_dir);
        return Err(format!("compositing failed: {}", e));
    }
    let produced = written.load(Ordering::Relaxed);
    if produced == 0 {
        return Err(format!("no composited frames written to {:?}", composited_dir));
    }
    debug!("compose_frames_on_black_canvas - done: {} frames written ({} workers)", produced, get_compose_thread_count());
    Ok(composited_dir)
}
/// Update the persisted metadata status after a successful export.
fn mark_exported_status(task_id: &str, status: RecordStatus) {
    let path = get_screen_record_metadata_path(task_id);
    if !FileUtils::path_exists(&path) {
        return;
    }
    let content = match FileUtils::read_file_to_string(&path) {
        Ok(c) => c,
        Err(_) => return,
    };
    let mut metadata: crate::subsystem::ScreenRecordMetadata = match serde_json::from_str(&content) {
        Ok(m) => m,
        Err(_) => return,
    };
    metadata.status = status;
    let bytes = match serde_json::to_vec_pretty(&metadata) {
        Ok(b) => b,
        Err(_) => return,
    };
    let _ = FileUtils::write_file(&path, &bytes);
}
/// Update the persisted audio metadata status after a successful export.
fn mark_audio_exported_status(task_id: &str, status: RecordStatus) {
    let path = crate::subsystem::get_audio_record_metadata_path(task_id);
    if !FileUtils::path_exists(&path) {
        return;
    }
    let content = match FileUtils::read_file_to_string(&path) {
        Ok(c) => c,
        Err(_) => return,
    };
    let mut metadata: AudioRecordMetadata = match serde_json::from_str(&content) {
        Ok(m) => m,
        Err(_) => return,
    };
    metadata.status = status;
    let bytes = match serde_json::to_vec_pretty(&metadata) {
        Ok(b) => b,
        Err(_) => return,
    };
    let _ = FileUtils::write_file(&path, &bytes);
}
/// Generate a waveform thumbnail PNG for an audio-only recording.
pub fn generate_audio_waveform_png(task_id: &str) -> Result<Option<PathBuf>, String> {
    let pcm_path = get_audio_task_pcm_path(task_id);
    if !FileUtils::path_exists(&pcm_path) {
        debug!("generate_audio_waveform_png - PCM not found: {:?}", pcm_path);
        return Ok(None);
    }
    let bytes = match std::fs::read(&pcm_path) {
        Ok(b) => b,
        Err(e) => {
            warn!("generate_audio_waveform_png - failed to read PCM {:?}: {}", pcm_path, e);
            return Ok(None);
        }
    };
    let usable = bytes.len() - (bytes.len() % 4);
    if usable == 0 {
        debug!("generate_audio_waveform_png - PCM empty: {:?}", pcm_path);
        return Ok(None);
    }
    let sample_count = usable / 4;
    let total_samples = sample_count as u64;
    let width = AUDIO_WAVEFORM_WIDTH.max(1);
    let height = AUDIO_WAVEFORM_HEIGHT.max(1);
    let samples_per_col = ((total_samples as f64) / (width as f64)).max(1.0);
    let mut peaks: Vec<f32> = Vec::with_capacity(width as usize);
    let mut cursor: u64 = 0;
    for col in 0..width {
        let col_start = (col as f64 * samples_per_col).floor() as u64;
        let col_end = (((col as f64) + 1.0) * samples_per_col).floor() as u64;
        let col_end = col_end.min(total_samples);
        if col_start >= col_end {
            peaks.push(0.0);
            cursor = col_end;
            continue;
        }
        if col_start < cursor {
            // Skip ahead in the byte stream without re-reading.
        }
        let mut peak: f32 = 0.0;
        for s in col_start..col_end {
            let off = (s as usize) * 4;
            let v = f32::from_le_bytes([bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]]);
            let a = v.abs();
            if a > peak {
                peak = a;
            }
        }
        peaks.push(peak.clamp(0.0, 1.0));
        cursor = col_end;
    }
    // Draw the waveform onto the canvas.
    let mut canvas = RgbaImage::from_pixel(width, height, AUDIO_WAVEFORM_BG);
    let mid = height / 2;
    // Centre line.
    for x in 0..width {
        canvas.put_pixel(x, mid, AUDIO_WAVEFORM_MID);
    }
    for (x, peak) in peaks.iter().enumerate() {
        if *peak <= 0.0 {
            continue;
        }
        let half_h = (*peak as f32) * (height as f32 * 0.46);
        let half_h_u = half_h.round() as i32;
        let top = (mid as i32 - half_h_u).max(0) as u32;
        let bottom = (mid as i32 + half_h_u).min(height as i32 - 1) as u32;
        if top > bottom {
            continue;
        }
        for y in top..=bottom {
            canvas.put_pixel(x as u32, y, AUDIO_WAVEFORM_FG);
        }
    }
    let task_dir = crate::subsystem::get_audio_record_task_dir(task_id);
    if !FileUtils::path_exists(&task_dir) {
        FileUtils::ensure_dir(&task_dir).map_err(|e| format!("failed to create audio task directory {:?}: {:?}", task_dir, e))?;
    }
    let out_path = task_dir.join(AUDIO_WAVEFORM_FILE_NAME);
    remove_if_exists(&out_path);
    save_png(&canvas, &out_path)?;
    debug!("generate_audio_waveform_png - wrote {:?}", out_path);
    Ok(Some(out_path))
}
/// Export a screen-record task into a single playable video file.
/// Export a screen-record task into a single playable video file.
pub fn export_screen_record(task_id: &str) -> Result<ScreenRecordExportResult, String> {
    cleanup_composited_frames(task_id);
    let frames_dir: PathBuf = get_screen_record_tmp_frame_path(task_id);
    let pcm_path: PathBuf = get_task_pcm_path(task_id);
    let task_dir: PathBuf = get_screen_record_task_dir(task_id);
    if !FileUtils::path_exists(&frames_dir) {
        let msg = format!("screen-record frames directory not found: {:?}", frames_dir);
        return Err(msg);
    }
    if !FileUtils::path_exists(&task_dir) {
        if let Err(e) = FileUtils::ensure_dir(&task_dir) {
            let msg = format!("failed to create task directory {:?}: {:?}", task_dir, e);
            return Err(msg);
        }
    }
    let metadata = match read_task_metadata(task_id) {
        Ok(m) => m,
        Err(e) => {
            return Err(e);
        }
    };
    let fps = metadata.as_ref().map(|m| m.fps as f64).unwrap_or(30.0);
    let format = metadata.as_ref().map(|m| m.format.clone()).unwrap_or_else(|| match ffmpegx::OUTPUT_FRAME_PROFUCT_FORMAT {
        ffmpegx::OutputFormatTypeEnum::Png => "png".to_string(),
        ffmpegx::OutputFormatTypeEnum::Jpg => "jpg".to_string(),
    });
    let pcm_sample_rate = metadata.as_ref().map(|m| m.sample_rate).unwrap_or(FALLBACK_PCM_SAMPLE_RATE);
    let pcm_channels = metadata.as_ref().map(|m| m.channels as u16).unwrap_or(FALLBACK_PCM_CHANNELS);
    let persisted_w = metadata.as_ref().map(|m| m.resolution_width).unwrap_or(0);
    let persisted_h = metadata.as_ref().map(|m| m.resolution_height).unwrap_or(0);
    let recorded_duration_ms = metadata.as_ref().map(|m| m.recorded_duration_ms).unwrap_or(0);
    let first_frame = match find_first_frame(&frames_dir) {
        Some(f) => f,
        None => {
            let msg = format!("no frame files found in {:?}", frames_dir);
            return Err(msg);
        }
    };
    let (first_w, first_h) = match read_image_dimensions(&first_frame) {
        Ok(d) => d,
        Err(e) => {
            return Err(e);
        }
    };
    let (out_width, out_height) = if persisted_w > 0 && persisted_h > 0 {
        (persisted_w, persisted_h)
    } else if first_w > 0 && first_h > 0 {
        (first_w, first_h)
    } else {
        let msg = format!("first frame {:?} has zero dimensions and no persisted resolution", first_frame);
        return Err(msg);
    };
    // Strict resample: target frame count = fps * duration.
    let target_frame_count = ((recorded_duration_ms as f64 / 1000.0) * fps).round().max(1.0) as u64;
    let composited_dir = match compose_frames_resampled(task_id, &frames_dir, out_width, out_height, target_frame_count) {
        Ok(dir) => dir,
        Err(e) => {
            cleanup_composited_frames(task_id);
            return Err(e);
        }
    };
    let canvas_w = even_dim(out_width);
    let canvas_h = even_dim(out_height);
    let frame_seq = match FrameSequence::from_dir(&composited_dir) {
        Ok(seq) => seq,
        Err(e) => {
            let msg = format!("failed to scan composited frames at {:?}: {}", composited_dir, e);
            cleanup_composited_frames(task_id);
            return Err(msg);
        }
    };
    if frame_seq.frame_count == 0 {
        let msg = format!("no composited frames available for encoding in {:?}", composited_dir);
        cleanup_composited_frames(task_id);
        return Err(msg);
    }
    let codec = codec_for_format(&format);
    let extension = output_extension_for_codec(codec);
    let final_output_path: PathBuf = task_dir.join(format!("record.{}", extension));
    let silent_video_path: PathBuf = task_dir.join(format!("record.silent.{}", extension));
    remove_if_exists(&silent_video_path);
    remove_if_exists(&final_output_path);
    let ffmpeg = Ffmpeg::with_priority(ffmpegx::ProcessPriority::Low);
    if !ffmpeg.is_available() {
        let msg = "ffmpeg is not available for screen-record export".to_string();
        cleanup_composited_frames(task_id);
        return Err(msg);
    }
    let video_opts = VideoEncodeOptions { width: canvas_w, height: canvas_h, fps, codec, bit_rate: 8_000_000, crf: 23, preset: default_preset(), hwaccel: HwAccel::None, pixel_format: "yuv420p".to_string(), extra_args: Vec::new() };
    if let Err(e) = ffmpeg.encode_frames_to_video(&frame_seq, &silent_video_path, &video_opts) {
        let msg = format!("failed to encode screen-record frames: {}", e);
        remove_if_exists(&silent_video_path);
        cleanup_composited_frames(task_id);
        return Err(msg);
    }
    let pcm_has_bytes = FileUtils::path_exists(&pcm_path) && FileUtils::get_file_size(&pcm_path).map(|len| len > 0).unwrap_or(false);
    if !pcm_has_bytes {
        if let Err(e) = std::fs::rename(&silent_video_path, &final_output_path) {
            if let Err(e2) = FileUtils::copy_file(&silent_video_path, &final_output_path) {
                remove_if_exists(&silent_video_path);
                remove_if_exists(&final_output_path);
                cleanup_composited_frames(task_id);
                let msg = format!("failed to move silent video into place: {} / {}", e, e2);
                return Err(msg);
            }
            let _ = FileUtils::remove_file(&silent_video_path);
        }
        cleanup_composited_frames(task_id);
        mark_exported_status(task_id, RecordStatus::Idle);
        cleanup_raw_screen_record_assets(task_id);
        return Ok(ScreenRecordExportResult { output_path: final_output_path.to_string_lossy().to_string(), frame_count: frame_seq.frame_count, has_audio: false });
    }
    let pcm_bytes_len = FileUtils::get_file_size(&pcm_path).unwrap_or(0);
    let _ = pcm_bytes_len;
    if let Err(e) = ffmpeg.merge_pcm_into_video(&silent_video_path, &pcm_path, &final_output_path, EXPORT_AUDIO_FORMAT, pcm_sample_rate, pcm_channels, EXPORT_AUDIO_BITRATE) {
        remove_if_exists(&silent_video_path);
        remove_if_exists(&final_output_path);
        cleanup_composited_frames(task_id);
        return Err(format!("audio merge failed: {}", e));
    }
    remove_if_exists(&silent_video_path);
    cleanup_composited_frames(task_id);
    mark_exported_status(task_id, RecordStatus::Idle);
    cleanup_raw_screen_record_assets(task_id);
    Ok(ScreenRecordExportResult { output_path: final_output_path.to_string_lossy().to_string(), frame_count: frame_seq.frame_count, has_audio: true })
}
/// Compose captured frames onto a black canvas, resampled to exactly `target_count` frames.
fn compose_frames_resampled(task_id: &str, frames_dir: &Path, out_width: u32, out_height: u32, target_count: u64) -> Result<PathBuf, String> {
    let composited_dir = get_screen_record_task_dir(task_id).join("frames_composited");
    if FileUtils::path_exists(&composited_dir) {
        let _ = FileUtils::remove_dir_all_force(&composited_dir);
    }
    FileUtils::ensure_dir(&composited_dir).map_err(|e| format!("failed to create composited frames dir {:?}: {:?}", composited_dir, e))?;
    let files = collect_frame_files(frames_dir)?;
    if files.is_empty() {
        return Err(format!("no captured frames found in {:?}", frames_dir));
    }
    let canvas_w = even_dim(out_width);
    let canvas_h = even_dim(out_height);
    if canvas_w == 0 || canvas_h == 0 {
        return Err(format!("invalid output resolution {}x{}", out_width, out_height));
    }
    let source_count = files.len() as u64;
    let total = target_count;
    let written = AtomicU64::new(0);
    let compose_result: Result<(), String> = with_compose_pool(|| {
        (0..target_count).into_par_iter().try_for_each(|idx| -> Result<(), String> {
            // Uniform sampling: pick source frame by progress ratio.
            let src_idx = if target_count <= 1 { 0 } else { ((idx as f64 / (target_count - 1) as f64) * (source_count - 1) as f64).round() as usize };
            let src_idx = src_idx.min(source_count as usize - 1);
            let src = &files[src_idx];
            let dst = composited_dir.join(format!("{:06}.png", idx + 1));
            compose_single_frame(src, &dst, canvas_w, canvas_h)?;
            let done = written.fetch_add(1, Ordering::Relaxed) + 1;
            if done % COMPOSE_PROGRESS_LOG_EVERY == 0 || done == total {
                debug!("compose_frames_resampled - progress: {}/{}", done, total);
            }
            Ok(())
        })
    });
    if let Err(e) = compose_result {
        let _ = FileUtils::remove_dir_all_force(&composited_dir);
        return Err(format!("compositing failed: {}", e));
    }
    let produced = written.load(Ordering::Relaxed);
    if produced == 0 {
        return Err(format!("no composited frames written to {:?}", composited_dir));
    }
    debug!("compose_frames_resampled - done: {} frames written ({} workers)", produced, get_compose_thread_count());
    Ok(composited_dir)
}
/// Export an audio-only record task into a single playable MP3 file.
pub fn export_audio_record(task_id: &str) -> Result<AudioRecordExportResult, String> {
    let pcm_path: PathBuf = get_audio_task_pcm_path(task_id);
    let task_dir: PathBuf = crate::subsystem::get_audio_record_task_dir(task_id);
    if !FileUtils::path_exists(&task_dir) {
        if let Err(e) = FileUtils::ensure_dir(&task_dir) {
            let msg = format!("failed to create audio task directory {:?}: {:?}", task_dir, e);
            return Err(msg);
        }
    }
    let metadata = match read_audio_task_metadata(task_id) {
        Ok(m) => m,
        Err(e) => {
            return Err(e);
        }
    };
    let pcm_sample_rate = metadata.as_ref().map(|m| m.sample_rate).unwrap_or(FALLBACK_PCM_SAMPLE_RATE);
    let pcm_channels = metadata.as_ref().map(|m| m.channels as u16).unwrap_or(FALLBACK_PCM_CHANNELS);
    let pcm_has_bytes = FileUtils::path_exists(&pcm_path) && FileUtils::get_file_size(&pcm_path).map(|len| len > 0).unwrap_or(false);
    let final_output_path: PathBuf = task_dir.join(format!("record.{}", EXPORT_AUDIO_ONLY_EXTENSION));
    remove_if_exists(&final_output_path);
    if !pcm_has_bytes {
        mark_audio_exported_status(task_id, RecordStatus::Idle);
        cleanup_raw_audio_record_assets(task_id);
        return Ok(AudioRecordExportResult { output_path: final_output_path.to_string_lossy().to_string(), has_audio: false });
    }
    let ffmpeg = Ffmpeg::with_priority(ffmpegx::ProcessPriority::Low);
    if !ffmpeg.is_available() {
        let msg = "ffmpeg is not available for audio-record export".to_string();
        return Err(msg);
    }
    if let Err(e) = ffmpeg.encode_audio_to_format(&pcm_path, &final_output_path, EXPORT_AUDIO_ONLY_FORMAT, pcm_sample_rate, pcm_channels, EXPORT_AUDIO_ONLY_BITRATE) {
        remove_if_exists(&final_output_path);
        return Err(format!("audio encode failed: {}", e));
    }
    if let Err(e) = generate_audio_waveform_png(task_id) {
        warn!("export_audio_record - waveform generation failed for task {}: {}", task_id, e);
    }
    mark_audio_exported_status(task_id, RecordStatus::Idle);
    cleanup_raw_audio_record_assets(task_id);
    Ok(AudioRecordExportResult { output_path: final_output_path.to_string_lossy().to_string(), has_audio: true })
}
/// Convenience wrapper that swallows errors and just logs them.
pub fn export_screen_record_best_effort(task_id: &str) {
    match export_screen_record(task_id) {
        Ok(result) => {
            info!("export_screen_record_best_effort - task {} exported: output={} frames={} has_audio={}", task_id, result.output_path, result.frame_count, result.has_audio);
        }
        Err(e) => {
            error!("export_screen_record_best_effort - task {} export failed: {}", task_id, e);
        }
    }
}
/// Convenience wrapper for the audio-only export that swallows errors.
pub fn export_audio_record_best_effort(task_id: &str) {
    match export_audio_record(task_id) {
        Ok(result) => {
            info!("export_audio_record_best_effort - task {} exported: output={} has_audio={}", task_id, result.output_path, result.has_audio);
        }
        Err(e) => {
            error!("export_audio_record_best_effort - task {} export failed: {}", task_id, e);
        }
    }
}
/// Return the absolute path of the exported video for a task, if it exists.
pub fn get_screen_record_output_path(task_id: &str) -> Option<PathBuf> {
    let task_dir = get_screen_record_task_dir(task_id);
    for ext in ["mp4", "webm", "mov", "mxf"] {
        let candidate = task_dir.join(format!("record.{}", ext));
        if FileUtils::path_exists(&candidate) {
            return Some(candidate);
        }
    }
    None
}
/// Return the absolute path of the exported audio for an audio task, if it
/// exists.
pub fn get_audio_record_output_path(task_id: &str) -> Option<PathBuf> {
    let task_dir = crate::subsystem::get_audio_record_task_dir(task_id);
    for ext in ["mp3", "m4a", "wav", "aac", "flac"] {
        let candidate = task_dir.join(format!("record.{}", ext));
        if FileUtils::path_exists(&candidate) {
            return Some(candidate);
        }
    }
    None
}
/// Return the absolute path of the cached waveform PNG for an audio task,
/// if it exists.
pub fn get_audio_record_waveform_path(task_id: &str) -> Option<PathBuf> {
    let task_dir = crate::subsystem::get_audio_record_task_dir(task_id);
    let candidate = task_dir.join(AUDIO_WAVEFORM_FILE_NAME);
    if FileUtils::path_exists(&candidate) {
        Some(candidate)
    } else {
        None
    }
}
