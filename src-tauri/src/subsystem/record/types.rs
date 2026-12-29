use crate::subsystem::{get_screen_record_metadata_path, get_screen_record_tmp_frame_path, get_screen_record_tmp_pcm_path, update_recorded_status, AudioQueue, FrameQueue, RecordAudio};
use rodio::cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, VecDeque};
use std::fmt;
use std::path::PathBuf;
use std::str::FromStr;
use std::sync::atomic::{AtomicBool, AtomicU32};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::thread;
use std::time::{Duration, Instant};
use tauri::command;
use xcap::{Monitor, Window};
/// Sample rate used for the recorded PCM stream (mono, f32 little-endian).
pub const RECORD_PCM_SAMPLE_RATE: u32 = 48_000;
/// Bytes per PCM sample (f32 mono = 4 bytes).
pub const RECORD_PCM_BYTES_PER_SAMPLE: usize = 4;
/// Number of audio channels in the recorded stream (mono).
pub const RECORD_PCM_CHANNELS: u16 = 1;
/// Bits per sample in the recorded stream (32-bit float).
pub const RECORD_PCM_BITS_PER_SAMPLE: u16 = 32;
/// Default capture interval (in milliseconds) used when the requested fps is zero or otherwise invalid.
pub const DEFAULT_FRAME_INTERVAL_MS: u64 = 33;
/// Maximum number of raw RGBA frames buffered in the in-memory queue.
pub const MAX_QUEUE_CAPACITY: usize = 240;
/// Maximum number of audio PCM packets buffered in the audio queue.
pub const MAX_AUDIO_QUEUE_CAPACITY: usize = 512;
/// Poll interval used by the writer thread when the queue is empty.
pub const WRITER_POLL_INTERVAL_MS: u64 = 5;
/// Poll interval used by the audio writer thread when the queue is empty.
pub const AUDIO_WRITER_POLL_INTERVAL_MS: u64 = 5;
/// Poll interval used by the audio producer thread between polls.
pub const AUDIO_PRODUCER_POLL_INTERVAL_MS: u64 = 10;
/// Maximum time to wait for the writer threads to drain their queues on stop.
pub const DRAIN_TIMEOUT_MS: u64 = 30_000;
/// Maximum number of PCM samples the audio producer is allowed to drain from each source ring buffer per tick.
pub const AUDIO_PRODUCER_MAX_DRAIN_PER_TICK: usize = 4_800;
/// Number of audio packets written between disk flushes.
pub const AUDIO_WRITER_FLUSH_EVERY_N_PACKETS: u64 = 8;
/// Soft-limiter knee: samples above this magnitude are compressed instead of hard-clipped, which avoids the harsh "electric" distortion that hard clipping produces.
pub const AUDIO_SOFT_LIMIT_KNEE: f32 = 0.85;
/// Recording-specific capture helpers.
pub enum CachedCaptureTarget {
    /// A specific monitor, resolved once.
    Screen(Monitor),
    /// A specific window, resolved once.
    Window(Window),
    /// A rectangular region of the virtual desktop.
    Region { x: i32, y: i32, width: u32, height: u32 },
    /// A region that follows the mouse cursor, with a fixed size.
    FollowMouse { width: u32, height: u32 },
}
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum RecordSource {
    /// Capture the entire screen.
    Screen,
    /// Capture a single application window.
    Window,
    /// Capture a user-selected rectangular region.
    Region,
    /// Capture a region that follows the mouse cursor (backend-only).
    FollowMouse,
    /// Capture from the default (or selected) webcam.
    Webcam,
}
impl RecordSource {
    /// Return the canonical string representation used across the wire.
    pub fn as_str(&self) -> &'static str {
        match self {
            RecordSource::Screen => "screen",
            RecordSource::Window => "window",
            RecordSource::Region => "region",
            RecordSource::FollowMouse => "follow-mouse",
            RecordSource::Webcam => "webcam",
        }
    }
}
impl fmt::Display for RecordSource {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}
impl FromStr for RecordSource {
    type Err = String;
    /// Parse a `RecordSource` from its canonical string form.
    ///
    /// Accepts the exact canonical names ("screen", "window", "region",
    /// "follow-mouse", "webcam").
    fn from_str(s: &str) -> Result<Self, Self::Err> {
        match s {
            "screen" => Ok(RecordSource::Screen),
            "window" => Ok(RecordSource::Window),
            "region" => Ok(RecordSource::Region),
            "follow-mouse" => Ok(RecordSource::FollowMouse),
            "webcam" => Ok(RecordSource::Webcam),
            other => Err(format!("unknown RecordSource: {}", other)),
        }
    }
}
pub static MIC_LEVEL_BITS: AtomicU32 = AtomicU32::new(0);
/// Smoothed system-audio level, stored as f32 bits inside a u32 atomic.
pub static SYSTEM_LEVEL_BITS: AtomicU32 = AtomicU32::new(0);
/// Whether the microphone capture stream is currently running.
pub static MIC_ACTIVE: AtomicBool = AtomicBool::new(false);
/// Whether the system-audio capture stream is currently running.
pub static SYSTEM_ACTIVE: AtomicBool = AtomicBool::new(false);
/// Sample rate used by the recording PCM ring buffers.
pub const PCM_SAMPLE_RATE: u32 = 48_000;
/// Maximum number of mono i16 samples buffered per source (~10 seconds at
/// 48 kHz).
pub const PCM_BUFFER_CAPACITY: usize = 48_000 * 10;
/// Raw microphone PCM samples (mono i16, 48 kHz).
pub static MIC_PCM_BUF: OnceLock<Mutex<VecDeque<i16>>> = OnceLock::new();
/// Raw system-audio PCM samples (mono i16, 48 kHz).
pub static SYSTEM_PCM_BUF: OnceLock<Mutex<VecDeque<i16>>> = OnceLock::new();
/// Get (or lazily initialize) the microphone PCM ring buffer.
pub fn mic_pcm_buf() -> &'static Mutex<VecDeque<i16>> {
    MIC_PCM_BUF.get_or_init(|| Mutex::new(VecDeque::with_capacity(PCM_BUFFER_CAPACITY)))
}
/// Get (or lazily initialize) the system-audio PCM ring buffer.
pub fn system_pcm_buf() -> &'static Mutex<VecDeque<i16>> {
    SYSTEM_PCM_BUF.get_or_init(|| Mutex::new(VecDeque::with_capacity(PCM_BUFFER_CAPACITY)))
}
/// Append mono i16 samples to a bounded ring buffer, dropping the oldest
/// samples if the buffer would exceed `PCM_BUFFER_CAPACITY`.
pub fn push_pcm_mono(buf: &Mutex<VecDeque<i16>>, samples: &[i16]) {
    if samples.is_empty() {
        return;
    }
    if let Ok(mut guard) = buf.lock() {
        let overflow = guard.len().saturating_add(samples.len()).saturating_sub(PCM_BUFFER_CAPACITY);
        for _ in 0..overflow {
            guard.pop_front();
        }
        guard.extend(samples.iter().copied());
    }
}
/// Drain up to `max` samples from a PCM ring buffer into `out`.
pub fn drain_pcm_mono(buf: &Mutex<VecDeque<i16>>, out: &mut Vec<i16>, max: usize) -> usize {
    if max == 0 {
        return 0;
    }
    let mut taken = 0usize;
    if let Ok(mut guard) = buf.lock() {
        while taken < max {
            match guard.pop_front() {
                Some(s) => {
                    out.push(s);
                    taken += 1;
                }
                None => break,
            }
        }
    }
    taken
}
/// Smoothed envelope follower for one audio source.
pub struct AudioEnvelope {
    current: f32,
    attack: f32,
    release: f32,
}
impl AudioEnvelope {
    pub fn new() -> Self {
        Self { current: 0.0, attack: 0.35, release: 0.06 }
    }
    pub fn process(&mut self, rms: f32) -> f32 {
        let target = rms.clamp(0.0, 1.0);
        let coeff = if target > self.current { self.attack } else { self.release };
        self.current += (target - self.current) * coeff;
        self.current
    }
}
/// Metadata describing a single screen-recording task.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScreenRecordTaskMetadata {
    /// Target frame rate (frames per second).
    pub fps: u32,
    /// Target capture resolution, expressed as a canonical label such as
    /// "720p", "1080p", "1440p" or "2160p".
    pub resolution: String,
    /// Microphone volume, expressed as a percentage (0..=200 by default).
    pub microphone_volume: u32,
    /// System audio volume, expressed as a percentage (0..=200 by default).
    pub system_volume: u32,
    /// Which area / source is being captured.
    pub record_source: RecordSource,
    /// Which audio sources are being captured.
    pub record_audio: RecordAudio,
}
impl Default for ScreenRecordTaskMetadata {
    fn default() -> Self {
        Self { fps: 30, resolution: "1080p".to_string(), microphone_volume: 100, system_volume: 100, record_source: RecordSource::Screen, record_audio: RecordAudio::Both }
    }
}
/// A single capturable screen / monitor exposed to the frontend.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScreenInfo {
    /// Stable identifier used by `capture_screen_frame` to target this screen.
    pub id: String,
    /// Human-readable name (e.g. "Display 1").
    pub name: String,
    /// Screen width in physical pixels.
    pub width: u32,
    /// Screen height in physical pixels.
    pub height: u32,
    /// X position of the screen in the virtual desktop coordinate space.
    pub x: i32,
    /// Y position of the screen in the virtual desktop coordinate space.
    pub y: i32,
    /// Whether this is the primary / main screen.
    pub is_primary: bool,
    /// Device pixel ratio of the screen (1.0 for non-HiDPI).
    pub scale_factor: f64,
}
/// A single capturable window exposed to the frontend.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WindowInfo {
    /// Stable identifier used by `capture_window_frame` to target this window.
    pub id: String,
    /// Window title as reported by the OS.
    pub title: String,
    /// Owning process / application name, when available.
    pub app_name: Option<String>,
    /// Window width in physical pixels.
    pub width: u32,
    /// Window height in physical pixels.
    pub height: u32,
    /// X position of the window on screen.
    pub x: i32,
    /// Y position of the window on screen.
    pub y: i32,
    /// Whether the window is currently minimized.
    pub is_minimized: bool,
}
/// A single capturable webcam exposed to the frontend.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CameraInfo {
    /// Stable identifier used by `capture_webcam_frame` to target this camera.
    pub id: String,
    /// Human-readable name (e.g. "Integrated Camera").
    pub name: String,
    /// Camera width in pixels (as negotiated with the device).
    pub width: u32,
    /// Camera height in pixels.
    pub height: u32,
}
/// Raw frame payload returned by the frame-capture commands.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CapturedFrame {
    /// Width of the captured frame in pixels.
    pub width: u32,
    /// Height of the captured frame in pixels.
    pub height: u32,
    /// Image format of the payload ("png").
    pub format: String,
    /// Base64-encoded image bytes.
    pub data: String,
}
/// Header that is msgpack-serialized and prefixed to the binary image payload.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CapturedFrameMeta {
    /// Width of the captured frame in pixels.
    pub width: u32,
    /// Height of the captured frame in pixels.
    pub height: u32,
    /// Image format of the payload ("jpeg" or "png").
    pub format: String,
    /// Length of the msgpack header prefix, in bytes.
    pub header_len: u32,
    /// Length of the raw image bytes that follow the header, in bytes.
    pub data_len: u32,
}
/// Header for the raw RGBA frame payload.
///
/// The bytes that follow the msgpack header are the raw RGBA8 pixel
/// buffer (4 bytes per pixel, row-major, no padding).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RawFrameMeta {
    /// Width of the captured frame in pixels.
    pub width: u32,
    /// Height of the captured frame in pixels.
    pub height: u32,
    /// Pixel format tag. Currently always "rgba8".
    pub pixel_format: String,
    /// Length of the msgpack header prefix, in bytes.
    pub header_len: u32,
    /// Length of the raw pixel bytes that follow the header, in bytes.
    pub data_len: u32,
}
/// JPEG quality used for the fallback JPEG path.
pub const PREVIEW_JPEG_QUALITY: u8 = 60;
/// Holds the live streams so they are not dropped.
pub struct AudioLevelService {
    pub _mic_stream: Option<rodio::cpal::Stream>,
    pub _system_stream: Option<rodio::cpal::Stream>,
    #[cfg(target_os = "windows")]
    pub _system_loopback: Option<crate::subsystem::wasapi_loopback::WasapiLoopbackHandle>,
    pub _mic_envelope: Arc<Mutex<AudioEnvelope>>,
    pub _system_envelope: Arc<Mutex<AudioEnvelope>>,
}
unsafe impl Send for AudioLevelService {}
unsafe impl Sync for AudioLevelService {}
pub static AUDIO_LEVEL_SERVICE: OnceLock<Mutex<AudioLevelService>> = OnceLock::new();
/// Smoothed audio level snapshot returned by the level-meter commands.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AudioLevelResponse {
    /// Smoothed level, 0.0 (silent) ..= 1.0 (clipping).
    pub level: f64,
    /// Whether the underlying audio source is currently active.
    pub active: bool,
}
/// Which capture backend the recorder should use on the current platform.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CaptureBackend {
    /// The legacy `xcap` / BitBlt / PrintWindow path. Always available.
    Gdi,
    /// Windows.Graphics.Capture. Windows-only; callers must fall back to
    /// `Gdi` when `is_available()` reports false.
    Wgc,
}
impl Default for CaptureBackend {
    fn default() -> Self {
        CaptureBackend::Gdi
    }
}
impl CaptureBackend {
    /// Canonical string form used across the wire.
    pub fn as_str(&self) -> &'static str {
        match self {
            CaptureBackend::Gdi => "gdi",
            CaptureBackend::Wgc => "wgc",
        }
    }
}
impl std::fmt::Display for CaptureBackend {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(self.as_str())
    }
}
impl std::str::FromStr for CaptureBackend {
    type Err = String;
    fn from_str(s: &str) -> Result<Self, Self::Err> {
        match s {
            "gdi" => Ok(CaptureBackend::Gdi),
            "wgc" => Ok(CaptureBackend::Wgc),
            other => Err(format!("unknown CaptureBackend: {}", other)),
        }
    }
}
/// Request payload accepted by `cmd_start_audio_record`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StartAudioRecordRequest {
    pub task_id: String,
    #[serde(default)]
    pub record_audio: Option<RecordAudio>,
    #[serde(default)]
    pub microphone_volume: Option<u32>,
    #[serde(default)]
    pub system_volume: Option<u32>,
    /// Full metadata for the audio task (mirrors the screen-record path).
    #[serde(default)]
    pub metadata: Option<ScreenRecordTaskMetadata>,
}
/// Request payload accepted by `cmd_resume_audio_record`.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct ResumeAudioRecordRequest {
    pub task_id: Option<String>,
    pub microphone_volume: Option<u32>,
    pub system_volume: Option<u32>,
}
/// Request payload accepted by `cmd_pause_audio_record`.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct PauseAudioRecordRequest {
    pub task_id: Option<String>,
}
/// Request payload accepted by `cmd_stop_audio_record`.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct StopAudioRecordRequest {
    pub task_id: Option<String>,
}
/// A single persisted audio-record task, returned by the list command.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AudioRecordHistoryItem {
    pub task_id: String,
    pub task_dir: String,
    pub output_path: Option<String>,
    pub metadata_path: Option<String>,
    pub pcm_path: Option<String>,
    pub record_audio: Option<RecordAudio>,
    pub microphone_volume: u32,
    pub system_volume: u32,
    pub started_at_unix: u64,
    pub recorded_duration_ms: u64,
    pub status: RecordStatus,
    pub output_exists: bool,
    pub output_size: u64,
    /// Absolute path of the cached waveform PNG (`waveform.png`) when it exists.
    pub waveform_path: Option<String>,
}
/// Lifecycle state of the current recording task.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RecordStatus {
    /// No active task.
    Idle,
    /// A task is actively capturing frames.
    Recording,
    /// A task exists but is temporarily suspended.
    Paused,
    /// A task is in the process of stopping / cleaning up.
    Stopping,
    /// A task is draining its in-memory queues before finalization.
    Draining,
}
impl RecordStatus {
    /// Canonical string representation used across the wire.
    pub fn as_str(&self) -> &'static str {
        match self {
            RecordStatus::Idle => "idle",
            RecordStatus::Recording => "recording",
            RecordStatus::Paused => "paused",
            RecordStatus::Stopping => "stopping",
            RecordStatus::Draining => "draining",
        }
    }
}
/// Process-global recording state.
pub struct RecordState {
    /// All active recording tasks, keyed by task id.
    pub tasks: HashMap<String, RecordTask>,
}
impl RecordState {
    /// Create an empty state.
    pub fn new() -> Self {
        Self { tasks: HashMap::new() }
    }
}
/// Response returned by the recording lifecycle commands.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RecordStatusResponse {
    pub status: RecordStatus,
    pub task_id: Option<String>,
    pub buffered_frames: usize,
    pub written_frames: u64,
    pub dropped_frames: u64,
    pub buffered_audio_packets: usize,
    pub written_audio_packets: u64,
    pub written_audio_bytes: u64,
    pub frames_dir: Option<String>,
    pub pcm_path: Option<String>,
    pub fps: u32,
}
/// Request payload accepted by `cmd_start_screen_record`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StartRecordRequest {
    pub task_id: String,
    pub source: RecordSource,
    pub screen_id: Option<String>,
    pub window_id: Option<String>,
    pub region: Option<(i32, i32, u32, u32)>,
    pub fps: Option<u32>,
    pub format: Option<String>,
    #[serde(default)]
    pub resolution_width: Option<u32>,
    #[serde(default)]
    pub resolution_height: Option<u32>,
    /// Optional capture backend selector. Windows-only; other platforms
    /// ignore it.
    #[serde(default)]
    pub backend: Option<crate::subsystem::record::types::CaptureBackend>,
    pub metadata: Option<ScreenRecordTaskMetadata>,
}
/// Request payload accepted by `cmd_resume_screen_record`.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct ResumeRecordRequest {
    pub task_id: Option<String>,
    pub microphone_volume: Option<u32>,
    pub system_volume: Option<u32>,
}
/// Request payload accepted by `cmd_pause_screen_record`.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct PauseRecordRequest {
    pub task_id: Option<String>,
}
/// Request payload accepted by `cmd_stop_screen_record`.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct StopRecordRequest {
    pub task_id: Option<String>,
}
/// Runtime state of a single recording task.
pub struct RecordTask {
    /// Task identifier.
    pub task_id: String,
    /// Task configuration.
    pub config: RecordTaskConfig,
    /// Directory where frames are written.
    pub frames_dir: PathBuf,
    /// Path of the raw f32le PCM file where audio is written.
    pub pcm_path: PathBuf,
    /// Path of the metadata file describing the task.
    pub metadata_path: PathBuf,
    /// Shared bounded raw-frame queue.
    pub queue: Arc<crate::subsystem::FrameQueue>,
    /// Shared bounded audio queue.
    pub audio_queue: Arc<AudioQueue>,
    /// Current lifecycle status (public mirror).
    pub status: RecordStatus,
    /// Shared lifecycle flag read by the capture and audio producer threads.
    pub shared_status: Arc<Mutex<RecordStatus>>,
    /// Handle to the capture thread.
    pub capture_handle: Option<thread::JoinHandle<()>>,
    /// Handle to the writer thread.
    pub writer_handle: Option<thread::JoinHandle<()>>,
    /// Handle to the audio producer thread.
    pub audio_producer_handle: Option<thread::JoinHandle<()>>,
    /// Handle to the audio writer thread.
    pub audio_writer_handle: Option<thread::JoinHandle<()>>,
    /// Monotonic frame counter used to name files.
    pub frame_counter: Arc<AtomicU64>,
    /// Monotonic audio packet counter used for diagnostics.
    pub audio_counter: Arc<AtomicU64>,
    /// Instant the task was created.
    pub started_at: Instant,
}
impl RecordTask {
    /// Create a brand new task from the given configuration.
    pub fn new(config: RecordTaskConfig) -> Self {
        let frames_dir = get_screen_record_tmp_frame_path(&config.task_id);
        let pcm_path = get_screen_record_tmp_pcm_path(&config.task_id);
        let metadata_path = get_screen_record_metadata_path(&config.task_id);
        Self { task_id: config.task_id.clone(), config, frames_dir, pcm_path, metadata_path, queue: Arc::new(FrameQueue::new(MAX_QUEUE_CAPACITY)), audio_queue: Arc::new(AudioQueue::new(MAX_AUDIO_QUEUE_CAPACITY)), status: RecordStatus::Idle, shared_status: Arc::new(Mutex::new(RecordStatus::Idle)), capture_handle: None, writer_handle: None, audio_producer_handle: None, audio_writer_handle: None, frame_counter: Arc::new(AtomicU64::new(0)), audio_counter: Arc::new(AtomicU64::new(0)), started_at: Instant::now() }
    }
    /// Update the in-memory status and mirror it into the shared flag.
    pub fn set_status(&mut self, status: RecordStatus) {
        self.status = status;
        {
            let mut guard = match self.shared_status.lock() {
                Ok(g) => g,
                Err(poisoned) => poisoned.into_inner(),
            };
            *guard = status;
        }
        // Best-effort persistence of the status into metadata.json.
        if let Err(e) = update_recorded_status(&self.task_id, status) {}
    }
    /// stop producers, keep writers running.
    pub fn begin_shutdown(&mut self) {
        self.set_status(RecordStatus::Draining);
        if let Some(handle) = self.capture_handle.take() {
            let _ = handle.join();
        }
        if let Some(handle) = self.audio_producer_handle.take() {
            let _ = handle.join();
        }
    }
    /// wait for writers to drain both queues, then join.
    pub fn finish_shutdown(&mut self) {
        let deadline = Instant::now() + Duration::from_millis(DRAIN_TIMEOUT_MS);
        loop {
            let frames_left = self.queue.len();
            let audio_left = self.audio_queue.len();
            if frames_left == 0 && audio_left == 0 {
                break;
            }
            if Instant::now() >= deadline {
                break;
            }
            thread::sleep(Duration::from_millis(10));
        }
        self.queue.shutdown();
        self.audio_queue.shutdown();
        if let Some(handle) = self.writer_handle.take() {
            let _ = handle.join();
        }
        if let Some(handle) = self.audio_writer_handle.take() {
            let _ = handle.join();
        }
        self.set_status(RecordStatus::Stopping);
    }
    /// Legacy combined shutdown used when replacing a task at start.
    pub fn shutdown(&mut self) {
        self.begin_shutdown();
        self.finish_shutdown();
    }
}
/// Configuration captured at the moment a recording task is started.
#[derive(Debug, Clone)]
pub struct RecordTaskConfig {
    /// Unique task identifier (a UUID supplied by the caller or generated).
    pub task_id: String,
    /// Which source is being recorded.
    pub source: RecordSource,
    /// Screen id when `source == Screen`.
    pub screen_id: Option<String>,
    /// Window id when `source == Window`; camera id when `source == Webcam`.
    pub window_id: Option<String>,
    /// Rectangle when `source == Region` (x, y, width, height).
    ///
    /// For `source == FollowMouse`, only the width / height (elements 2 and 3) are used; x / y are ignored and recomputed every frame.
    pub region: Option<(i32, i32, u32, u32)>,
    /// Requested frames per second.
    pub fps: u32,
    /// Output image format ("jpeg" or "png").
    pub format: String,
    /// Full recording metadata (volumes, audio modes, etc.).
    pub metadata: ScreenRecordTaskMetadata,
    /// Optional capture backend selector.
    pub backend: crate::subsystem::record::types::CaptureBackend,
}
