use crate::subsystem::{RecordAudio, RecordSource, RecordState, RecordStatus, WRITER_POLL_INTERVAL_MS};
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
/// Global singleton holding the current recording state.
pub static RECORD_STATE: OnceLock<Mutex<RecordState>> = OnceLock::new();
/// Access the global recording state, initializing it on first use.
pub fn record_state() -> &'static Mutex<RecordState> {
    RECORD_STATE.get_or_init(|| Mutex::new(RecordState::new()))
}
/// Default value used when an older metadata.json has no `status` field.
fn default_record_status() -> RecordStatus {
    RecordStatus::Idle
}
/// Metadata persisted to disk on every recording start.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScreenRecordMetadata {
    pub task_id: String,
    pub source: RecordSource,
    pub screen_id: Option<String>,
    pub window_id: Option<String>,
    pub region: Option<(i32, i32, u32, u32)>,
    pub fps: u32,
    pub format: String,
    pub record_audio: RecordAudio,
    pub microphone_volume: u32,
    pub system_volume: u32,
    pub sample_rate: u32,
    pub bits_per_sample: u32,
    pub channels: u32,
    pub frames_dir: String,
    pub pcm_path: String,
    pub started_at_unix: u64,
    /// Wall-clock duration of the recording, in milliseconds.
    #[serde(default)]
    pub recorded_duration_ms: u64,
    #[serde(default = "default_record_status")]
    pub status: RecordStatus,
    /// Concrete output width in pixels, chosen on the frontend and used as the black-canvas size during export. Falls back to the first captured frame's width when missing (older metadata).
    #[serde(default)]
    pub resolution_width: u32,
    /// Concrete output height in pixels, chosen on the frontend and used as the black-canvas size during export. Falls back to the first captured frame's height when missing (older metadata).
    #[serde(default)]
    pub resolution_height: u32,
    /// Canonical resolution label the frontend sent ("720p", "1080p", "1440p", "2160p"). Kept for diagnostics and older readers.
    #[serde(default)]
    pub resolution_label: String,
    /// Session-scoped material mapping: session_id -> material_id.
    #[serde(default)]
    pub session_material_map: HashMap<String, String>,
}
/// A single RAW captured frame buffered in the in-memory queue.
#[derive(Debug, Clone)]
pub struct QueuedFrame {
    /// Raw RGBA8 pixel bytes (4 bytes per pixel, row-major, no padding).
    pub raw: Vec<u8>,
    /// Width in pixels.
    pub width: u32,
    /// Height in pixels.
    pub height: u32,
    /// Output image format requested by the task ("jpeg" / "png").
    pub format: String,
}
/// Shared, bounded raw-frame queue.
pub struct FrameQueue {
    inner: Mutex<VecDeque<QueuedFrame>>,
    not_empty: Condvar,
    not_full: Condvar,
    shutdown: AtomicBool,
    dropped: AtomicU64,
    written: AtomicU64,
    capacity: usize,
}
impl FrameQueue {
    /// Create a new bounded frame queue with the given capacity.
    pub fn new(capacity: usize) -> Self {
        Self { inner: Mutex::new(VecDeque::with_capacity(capacity)), not_empty: Condvar::new(), not_full: Condvar::new(), shutdown: AtomicBool::new(false), dropped: AtomicU64::new(0), written: AtomicU64::new(0), capacity }
    }
    /// Push a raw frame, blocking only on shutdown.
    pub fn push_blocking(&self, frame: QueuedFrame) -> (bool, u64) {
        let mut guard = match self.inner.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        if self.shutdown.load(Ordering::Relaxed) {
            return (false, 0);
        }
        guard.push_back(frame);
        self.not_empty.notify_one();
        (true, 0)
    }
    /// Pop the next frame, blocking until one is available or shutdown.
    pub fn pop(&self) -> Option<QueuedFrame> {
        let mut guard = match self.inner.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        loop {
            if let Some(frame) = guard.pop_front() {
                self.not_full.notify_one();
                return Some(frame);
            }
            if self.shutdown.load(Ordering::Relaxed) {
                return None;
            }
            let (next, timeout) = match self.not_empty.wait_timeout(guard, Duration::from_millis(WRITER_POLL_INTERVAL_MS)) {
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
    /// Number of frames currently buffered.
    pub fn len(&self) -> usize {
        match self.inner.lock() {
            Ok(g) => g.len(),
            Err(poisoned) => poisoned.into_inner().len(),
        }
    }
    /// Total number of frames dropped due to a full queue.
    pub fn dropped(&self) -> u64 {
        self.dropped.load(Ordering::Relaxed)
    }
    /// Total number of frames written to disk by the writer thread.
    pub fn written(&self) -> u64 {
        self.written.load(Ordering::Relaxed)
    }
    /// Record that the writer thread persisted a frame.
    pub fn mark_written(&self) {
        self.written.fetch_add(1, Ordering::Relaxed);
    }
}
