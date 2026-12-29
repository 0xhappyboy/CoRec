use crate::subsystem::{get_audio_record_metadata_path, get_audio_record_tmp_pcm_path, update_audio_record_status, RecordStatus, RecordTaskConfig, AUDIO_WRITER_POLL_INTERVAL_MS, DRAIN_TIMEOUT_MS, MAX_AUDIO_QUEUE_CAPACITY};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, VecDeque};
use std::fs::OpenOptions;
use std::io::Write;
use std::path::PathBuf;
use std::str::FromStr;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{channel, Sender};
use std::sync::{Arc, Condvar, Mutex, OnceLock};
use std::time::{Duration, Instant};
use std::{fmt, thread};
use tauri::command;
use xcap::{Monitor, Window};
pub struct StandaloneAudioCaptureHandle {
    pub stop_tx: Sender<()>,
    pub join_handle: Option<std::thread::JoinHandle<()>>,
}
impl StandaloneAudioCaptureHandle {
    pub fn stop(&mut self) {
        // Signal the worker thread to exit. It will drop the streams on its own thread, which is required by CoreAudio on macOS.
        let _ = self.stop_tx.send(());
        if let Some(handle) = self.join_handle.take() {
            let _ = handle.join();
        }
        // Give the OS a moment to release the device handles before another consumer (level service, recorder) opens them.
        std::thread::sleep(std::time::Duration::from_millis(100));
    }
}
impl Drop for StandaloneAudioCaptureHandle {
    fn drop(&mut self) {
        self.stop();
    }
}
static STANDALONE_AUDIO_CAPTURE: OnceLock<Mutex<Option<StandaloneAudioCaptureHandle>>> = OnceLock::new();
pub fn standalone_audio_capture() -> &'static Mutex<Option<StandaloneAudioCaptureHandle>> {
    STANDALONE_AUDIO_CAPTURE.get_or_init(|| Mutex::new(None))
}
/// Default value used when an older metadata.json has no `status` field.
fn default_record_status() -> RecordStatus {
    RecordStatus::Idle
}
/// Global singleton holding the current audio recording state.
pub static AUDIO_RECORD_STATE: OnceLock<Mutex<AudioRecordState>> = OnceLock::new();
/// Audio capture mode.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RecordAudio {
    /// Capture only the microphone input.
    Microphone,
    /// Capture only the system / loopback audio.
    System,
    /// Capture both the microphone and the system audio.
    Both,
}
impl RecordAudio {
    /// Return the canonical string representation used across the wire.
    pub fn as_str(&self) -> &'static str {
        match self {
            RecordAudio::Microphone => "microphone",
            RecordAudio::System => "system",
            RecordAudio::Both => "both",
        }
    }
}
impl fmt::Display for RecordAudio {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}
impl FromStr for RecordAudio {
    type Err = String;
    /// Parse a `RecordAudio` from its canonical string form.
    fn from_str(s: &str) -> Result<Self, Self::Err> {
        match s {
            "microphone" => Ok(RecordAudio::Microphone),
            "system" => Ok(RecordAudio::System),
            "both" => Ok(RecordAudio::Both),
            other => Err(format!("unknown RecordAudio: {}", other)),
        }
    }
}
/// Response returned by the audio-record lifecycle commands.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AudioRecordStatusResponse {
    pub status: RecordStatus,
    pub task_id: Option<String>,
    pub buffered_audio_packets: usize,
    pub written_audio_packets: u64,
    pub written_audio_bytes: u64,
    pub pcm_path: Option<String>,
}
/// Metadata persisted to disk on every audio recording start.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AudioRecordMetadata {
    pub task_id: String,
    pub record_audio: RecordAudio,
    pub microphone_volume: u32,
    pub system_volume: u32,
    pub sample_rate: u32,
    pub bits_per_sample: u32,
    pub channels: u32,
    pub pcm_path: String,
    pub started_at_unix: u64,
    /// Wall-clock duration of the recording, in milliseconds.
    #[serde(default)]
    pub recorded_duration_ms: u64,
    #[serde(default = "default_record_status")]
    pub status: RecordStatus,
    /// Session-scoped material mapping: session_id -> material_id.
    #[serde(default)]
    pub session_material_map: HashMap<String, String>,
}
// The audio-record subsystem reuses the exact same queue types, PCM capture thread body and audio writer thread body as the screen-record path.
pub struct AudioRecordTask {
    /// Task identifier.
    pub task_id: String,
    /// Task configuration (reuses the screen-record config shape; only the
    /// audio-related fields are meaningful).
    pub config: RecordTaskConfig,
    /// Path of the raw f32le PCM file where audio is written.
    pub pcm_path: PathBuf,
    /// Path of the metadata file describing the task.
    pub metadata_path: PathBuf,
    /// Shared bounded audio queue.
    pub audio_queue: Arc<AudioQueue>,
    /// Current lifecycle status (public mirror).
    pub status: RecordStatus,
    /// Shared lifecycle flag read by the audio producer thread.
    pub shared_status: Arc<Mutex<RecordStatus>>,
    /// Handle to the audio producer thread.
    pub audio_producer_handle: Option<thread::JoinHandle<()>>,
    /// Handle to the audio writer thread.
    pub audio_writer_handle: Option<thread::JoinHandle<()>>,
    /// Monotonic audio packet counter used for diagnostics.
    pub audio_counter: Arc<AtomicU64>,
    /// Instant the task was created.
    pub started_at: Instant,
}
impl AudioRecordTask {
    /// Create a brand new audio task from the given configuration.
    pub fn new(config: RecordTaskConfig) -> Self {
        let pcm_path = get_audio_record_tmp_pcm_path(&config.task_id);
        let metadata_path = get_audio_record_metadata_path(&config.task_id);
        Self { task_id: config.task_id.clone(), config, pcm_path, metadata_path, audio_queue: Arc::new(AudioQueue::new(MAX_AUDIO_QUEUE_CAPACITY)), status: RecordStatus::Idle, shared_status: Arc::new(Mutex::new(RecordStatus::Idle)), audio_producer_handle: None, audio_writer_handle: None, audio_counter: Arc::new(AtomicU64::new(0)), started_at: Instant::now() }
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
        if let Err(e) = update_audio_record_status(&self.task_id, status) {}
    }
    /// Stop the producer thread, keeping the writer running so the queue
    /// can drain.
    pub fn begin_shutdown(&mut self) {
        self.set_status(RecordStatus::Draining);
        if let Some(handle) = self.audio_producer_handle.take() {
            let _ = handle.join();
        }
    }
    /// Wait for the writer to drain the audio queue, then join it.
    pub fn finish_shutdown(&mut self) {
        let deadline = Instant::now() + Duration::from_millis(DRAIN_TIMEOUT_MS);
        loop {
            if self.audio_queue.len() == 0 {
                break;
            }
            if Instant::now() >= deadline {
                break;
            }
            thread::sleep(Duration::from_millis(10));
        }
        self.audio_queue.shutdown();
        if let Some(handle) = self.audio_writer_handle.take() {
            let _ = handle.join();
        }
        self.set_status(RecordStatus::Stopping);
    }
    /// Combined shutdown used when replacing a task at start.
    pub fn shutdown(&mut self) {
        self.begin_shutdown();
        self.finish_shutdown();
    }
}
/// Process-global audio recording state.
pub struct AudioRecordState {
    /// All active audio recording tasks, keyed by task id.
    pub tasks: HashMap<String, AudioRecordTask>,
}
impl AudioRecordState {
    /// Create an empty state.
    pub fn new() -> Self {
        Self { tasks: HashMap::new() }
    }
}
/// A single PCM packet buffered in the audio queue.
#[derive(Debug, Clone)]
pub struct QueuedAudioPacket {
    /// Raw f32le mono PCM bytes.
    pub data: Vec<u8>,
}
/// Shared, bounded audio PCM queue.
pub struct AudioQueue {
    inner: Mutex<VecDeque<QueuedAudioPacket>>,
    not_empty: Condvar,
    not_full: Condvar,
    shutdown: AtomicBool,
    dropped: AtomicU64,
    written: AtomicU64,
    written_bytes: AtomicU64,
    capacity: usize,
}
impl AudioQueue {
    /// Create a new bounded audio queue with the given capacity.
    pub fn new(capacity: usize) -> Self {
        Self { inner: Mutex::new(VecDeque::with_capacity(capacity)), not_empty: Condvar::new(), not_full: Condvar::new(), shutdown: AtomicBool::new(false), dropped: AtomicU64::new(0), written: AtomicU64::new(0), written_bytes: AtomicU64::new(0), capacity }
    }
    /// Push a PCM packet into the queue, blocking only on shutdown.
    pub fn push_blocking(&self, packet: QueuedAudioPacket) -> bool {
        let mut guard = match self.inner.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        if self.shutdown.load(Ordering::Relaxed) {
            return false;
        }
        guard.push_back(packet);
        self.not_empty.notify_one();
        true
    }
    /// Pop the next PCM packet, blocking until one is available or shutdown.
    pub fn pop(&self) -> Option<QueuedAudioPacket> {
        let mut guard = match self.inner.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        loop {
            if let Some(packet) = guard.pop_front() {
                self.not_full.notify_one();
                return Some(packet);
            }
            if self.shutdown.load(Ordering::Relaxed) {
                return None;
            }
            let (next, timeout) = match self.not_empty.wait_timeout(guard, Duration::from_millis(AUDIO_WRITER_POLL_INTERVAL_MS)) {
                Ok(v) => v,
                Err(poisoned) => poisoned.into_inner(),
            };
            guard = next;
            if timeout.timed_out() && self.shutdown.load(Ordering::Relaxed) && guard.is_empty() {
                return None;
            }
        }
    }
    /// Signal all waiters to wake up and exit.
    pub fn shutdown(&self) {
        self.shutdown.store(true, Ordering::Relaxed);
        self.not_empty.notify_all();
        self.not_full.notify_all();
    }
    /// Whether the queue has been shut down.
    pub fn is_shutdown(&self) -> bool {
        self.shutdown.load(Ordering::Relaxed)
    }
    /// Number of packets currently buffered.
    pub fn len(&self) -> usize {
        match self.inner.lock() {
            Ok(g) => g.len(),
            Err(poisoned) => poisoned.into_inner().len(),
        }
    }
    /// Total number of packets dropped due to a full queue.
    pub fn dropped(&self) -> u64 {
        self.dropped.load(Ordering::Relaxed)
    }
    /// Total number of packets written to disk by the writer thread.
    pub fn written(&self) -> u64 {
        self.written.load(Ordering::Relaxed)
    }
    /// Total number of PCM bytes written to disk.
    pub fn written_bytes(&self) -> u64 {
        self.written_bytes.load(Ordering::Relaxed)
    }
    /// Record that the writer thread persisted a packet.
    pub fn mark_written(&self, bytes: usize) {
        self.written.fetch_add(1, Ordering::Relaxed);
        self.written_bytes.fetch_add(bytes as u64, Ordering::Relaxed);
    }
}
