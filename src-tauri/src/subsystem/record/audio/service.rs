use crate::commons::FileUtils;
use crate::subsystem::{get_audio_record_metadata_path, AudioQueue, AudioRecordMetadata, AudioRecordState, QueuedAudioPacket, RecordAudio, RecordStatus, RecordTaskConfig, AUDIO_PRODUCER_MAX_DRAIN_PER_TICK, AUDIO_PRODUCER_POLL_INTERVAL_MS, AUDIO_RECORD_STATE, AUDIO_SOFT_LIMIT_KNEE, AUDIO_WRITER_FLUSH_EVERY_N_PACKETS, RECORD_PCM_BITS_PER_SAMPLE, RECORD_PCM_BYTES_PER_SAMPLE, RECORD_PCM_CHANNELS, RECORD_PCM_SAMPLE_RATE};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs::OpenOptions;
use std::io::Write;
use std::path::PathBuf;
use std::sync::{Arc, Condvar, Mutex, OnceLock};
use std::thread;
use std::time::{Duration, Instant};
/// Handle bundling the PCM capture streams and thread.
pub struct PcmCaptureHandle {
    _mic_stream: Option<rodio::cpal::Stream>,
    #[cfg(not(target_os = "windows"))]
    _system_stream: Option<rodio::cpal::Stream>,
    #[cfg(target_os = "windows")]
    _system_pcm: Option<crate::subsystem::wasapi_loopback::WasapiPcmHandle>,
}
/// Access the global audio recording state, initializing it on first use.
pub fn audio_record_state() -> &'static Mutex<AudioRecordState> {
    AUDIO_RECORD_STATE.get_or_init(|| Mutex::new(AudioRecordState::new()))
}
/// Lock the global audio state, recovering from a poisoned mutex.
pub fn lock_audio_state() -> std::sync::MutexGuard<'static, AudioRecordState> {
    match audio_record_state().lock() {
        Ok(g) => g,
        Err(poisoned) => poisoned.into_inner(),
    }
}
/// Build the audio metadata record for a task and write it to disk.
pub fn write_audio_record_metadata(config: &RecordTaskConfig, pcm_path: &PathBuf) -> Result<(), String> {
    let started_at_unix = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let metadata = AudioRecordMetadata { task_id: config.task_id.clone(), record_audio: config.metadata.record_audio, microphone_volume: config.metadata.microphone_volume, system_volume: config.metadata.system_volume, sample_rate: RECORD_PCM_SAMPLE_RATE, bits_per_sample: RECORD_PCM_BITS_PER_SAMPLE as u32, channels: RECORD_PCM_CHANNELS as u32, pcm_path: pcm_path.to_string_lossy().to_string(), started_at_unix, recorded_duration_ms: 0, status: RecordStatus::Recording, session_material_map: HashMap::default() };
    let metadata_path = get_audio_record_metadata_path(&config.task_id);
    if let Some(parent) = metadata_path.parent() {
        FileUtils::ensure_dir(parent).map_err(|e| format!("failed to create audio metadata dir: {:?}", e))?;
    }
    let bytes = serde_json::to_vec_pretty(&metadata).map_err(|e| format!("failed to serialize audio metadata: {}", e))?;
    FileUtils::write_file(&metadata_path, &bytes).map_err(|e| format!("failed to write audio metadata file: {:?}", e))?;
    Ok(())
}
/// Update the persisted audio metadata with the wall-clock duration.
pub fn update_audio_recorded_duration(task_id: &str, duration_ms: u64) -> Result<(), String> {
    let path = get_audio_record_metadata_path(task_id);
    if !FileUtils::path_exists(&path) {
        return Ok(());
    }
    let content = FileUtils::read_file_to_string(&path).map_err(|e| format!("failed to read audio metadata: {:?}", e))?;
    let mut metadata: AudioRecordMetadata = serde_json::from_str(&content).map_err(|e| format!("failed to parse audio metadata: {}", e))?;
    metadata.recorded_duration_ms = duration_ms;
    let bytes = serde_json::to_vec_pretty(&metadata).map_err(|e| format!("failed to serialize audio metadata: {}", e))?;
    FileUtils::write_file(&path, &bytes).map_err(|e| format!("failed to write audio metadata: {:?}", e))?;
    Ok(())
}
/// Update the persisted audio metadata with the current lifecycle status.
pub fn update_audio_record_status(task_id: &str, status: RecordStatus) -> Result<(), String> {
    let path = get_audio_record_metadata_path(task_id);
    if !FileUtils::path_exists(&path) {
        return Ok(());
    }
    let content = FileUtils::read_file_to_string(&path).map_err(|e| format!("failed to read audio metadata: {:?}", e))?;
    let mut metadata: AudioRecordMetadata = serde_json::from_str(&content).map_err(|e| format!("failed to parse audio metadata: {}", e))?;
    metadata.status = status;
    let bytes = serde_json::to_vec_pretty(&metadata).map_err(|e| format!("failed to serialize audio metadata: {}", e))?;
    FileUtils::write_file(&path, &bytes).map_err(|e| format!("failed to write audio metadata: {:?}", e))?;
    Ok(())
}
/// Resolve the target audio task from an optional task id.
pub fn resolve_audio_task_id(state: &AudioRecordState, task_id: &Option<String>) -> Result<String, String> {
    if let Some(id) = task_id {
        if state.tasks.contains_key(id) {
            return Ok(id.clone());
        }
        return Err(format!("no active audio recording task with id {}", id));
    }
    match state.tasks.len() {
        0 => Err("no active audio recording task".to_string()),
        1 => Ok(state.tasks.keys().next().unwrap().clone()),
        _ => Err("multiple active audio recording tasks; task_id is required".to_string()),
    }
}
/// Derive the PCM duration, in milliseconds, from the number of bytes written to the PCM file.
pub fn pcm_bytes_to_duration_ms(pcm_bytes: u64) -> u64 {
    let bytes_per_second = (RECORD_PCM_SAMPLE_RATE as u64) * (RECORD_PCM_BYTES_PER_SAMPLE as u64) * (RECORD_PCM_CHANNELS as u64);
    if bytes_per_second == 0 {
        return 0;
    }
    (pcm_bytes.saturating_mul(1000)) / bytes_per_second
}
/// The real PCM audio capture + production thread body.
pub fn audio_pcm_capture_thread_body(config: Arc<Mutex<RecordTaskConfig>>, queue: Arc<AudioQueue>, status: Arc<Mutex<RecordStatus>>) {
    let (record_audio, _mic_volume, _system_volume) = {
        let guard = match config.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        (guard.metadata.record_audio, guard.metadata.microphone_volume, guard.metadata.system_volume)
    };
    let use_mic = matches!(record_audio, RecordAudio::Microphone | RecordAudio::Both);
    let use_system = matches!(record_audio, RecordAudio::System | RecordAudio::Both);
    let mic_stream: Option<rodio::cpal::Stream> = if use_mic {
        match crate::commons::open_microphone_device() {
            Ok(device) => match crate::commons::build_pcm_input_stream(&device, crate::subsystem::mic_pcm_buf()) {
                Ok(s) => Some(s),
                Err(e) => None,
            },
            Err(e) => None,
        }
    } else {
        None
    };
    #[cfg(target_os = "windows")]
    let (system_stream, system_pcm) = {
        let handle = if use_system {
            match crate::subsystem::wasapi_loopback::start_pcm_capture(&crate::subsystem::SYSTEM_ACTIVE) {
                Ok(h) => Some(h),
                Err(e) => None,
            }
        } else {
            None
        };
        let system_stream: Option<rodio::cpal::Stream> = None;
        (system_stream, handle)
    };
    #[cfg(not(target_os = "windows"))]
    let (system_stream, _system_pcm_unused) = {
        let stream = if use_system {
            match crate::commons::open_system_audio_device() {
                Ok(device) => match crate::commons::build_pcm_input_stream(&device, crate::subsystem::system_pcm_buf()) {
                    Ok(s) => Some(s),
                    Err(_e) => None,
                },
                Err(_e) => None,
            }
        } else {
            None
        };
        (stream, ())
    };
    #[cfg(not(target_os = "windows"))]
    let _ = _system_pcm_unused;
    let _pcm_handle = {
        #[cfg(target_os = "windows")]
        {
            PcmCaptureHandle { _mic_stream: mic_stream, _system_pcm: system_pcm }
        }
        #[cfg(not(target_os = "windows"))]
        {
            PcmCaptureHandle { _mic_stream: mic_stream, _system_stream: system_stream }
        }
    };
    let mut mic_scratch: Vec<i16> = Vec::with_capacity(RECORD_PCM_SAMPLE_RATE as usize / 10 * 2);
    let mut sys_scratch: Vec<i16> = Vec::with_capacity(RECORD_PCM_SAMPLE_RATE as usize / 10 * 2);
    let tick_samples: usize = (RECORD_PCM_SAMPLE_RATE as usize / 100).max(1);
    let tick_interval = Duration::from_millis(AUDIO_PRODUCER_POLL_INTERVAL_MS);
    let mut second_start = Instant::now();
    let mut mic_samples_this_second: u64 = 0;
    let mut sys_samples_this_second: u64 = 0;
    let mut emitted_samples_this_second: u64 = 0;
    let mut peak_abs_this_second: i32 = 0;
    let mut total_mic_samples: u64 = 0;
    let mut total_sys_samples: u64 = 0;
    let mut total_emitted_samples: u64 = 0;
    let mut total_packets: u64 = 0;
    loop {
        if queue.is_shutdown() {
            break;
        }
        let current = read_shared_status(&status);
        if current == RecordStatus::Stopping || current == RecordStatus::Draining {
            break;
        }
        if current != RecordStatus::Recording {
            thread::sleep(tick_interval);
            continue;
        }
        let (mic_volume, system_volume) = {
            let guard = match config.lock() {
                Ok(g) => g,
                Err(poisoned) => poisoned.into_inner(),
            };
            (guard.metadata.microphone_volume, guard.metadata.system_volume)
        };
        let mic_gain = mic_volume as f32 / 100.0;
        let system_gain = system_volume as f32 / 100.0;
        mic_scratch.clear();
        sys_scratch.clear();
        let mic_avail = if use_mic { crate::subsystem::drain_pcm_mono(crate::subsystem::mic_pcm_buf(), &mut mic_scratch, AUDIO_PRODUCER_MAX_DRAIN_PER_TICK) } else { 0 };
        let sys_avail = if use_system { crate::subsystem::drain_pcm_mono(crate::subsystem::system_pcm_buf(), &mut sys_scratch, AUDIO_PRODUCER_MAX_DRAIN_PER_TICK) } else { 0 };
        let mut bytes = Vec::with_capacity(tick_samples * RECORD_PCM_BYTES_PER_SAMPLE);
        for i in 0..tick_samples {
            let mic_s = if use_mic && i < mic_avail { mic_scratch[i] as f32 / i16::MAX as f32 } else { 0.0 };
            let sys_s = if use_system && i < sys_avail { sys_scratch[i] as f32 / i16::MAX as f32 } else { 0.0 };
            let mut mixed = mic_s * mic_gain + sys_s * system_gain;
            let abs = mixed.abs();
            if abs > AUDIO_SOFT_LIMIT_KNEE {
                let over = abs - AUDIO_SOFT_LIMIT_KNEE;
                let headroom = 1.0 - AUDIO_SOFT_LIMIT_KNEE;
                let compressed = AUDIO_SOFT_LIMIT_KNEE + headroom * (over / (over + headroom)).min(1.0);
                mixed = mixed.signum() * compressed;
            }
            if mixed > 1.0 {
                mixed = 1.0;
            } else if mixed < -1.0 {
                mixed = -1.0;
            }
            let peak = (mixed.abs() * i16::MAX as f32) as i32;
            if peak > peak_abs_this_second {
                peak_abs_this_second = peak;
            }
            bytes.extend_from_slice(&mixed.to_le_bytes());
        }
        if !bytes.is_empty() {
            if !queue.push_blocking(QueuedAudioPacket { data: bytes }) {
                break;
            }
            total_packets += 1;
        }
        mic_samples_this_second += mic_avail as u64;
        sys_samples_this_second += sys_avail as u64;
        emitted_samples_this_second += tick_samples as u64;
        total_mic_samples += mic_avail as u64;
        total_sys_samples += sys_avail as u64;
        total_emitted_samples += tick_samples as u64;
        if second_start.elapsed() >= Duration::from_secs(1) {
            let secs = second_start.elapsed().as_secs_f64();
            second_start = Instant::now();
            mic_samples_this_second = 0;
            sys_samples_this_second = 0;
            emitted_samples_this_second = 0;
            peak_abs_this_second = 0;
        }
        thread::sleep(tick_interval);
    }
    drop(_pcm_handle);
}
/// The audio writer thread body.
pub fn audio_writer_thread_body(pcm_path: PathBuf, queue: Arc<AudioQueue>) {
    if let Some(parent) = pcm_path.parent() {
        if let Err(_e) = FileUtils::ensure_dir(parent) {
            return;
        }
    }
    let mut file = match OpenOptions::new().create(true).truncate(true).write(true).open(&pcm_path) {
        Ok(f) => f,
        Err(e) => {
            return;
        }
    };
    let mut pcm_bytes_written: u64 = 0;
    let mut packets_written: u64 = 0;
    while let Some(packet) = queue.pop() {
        if file.write_all(&packet.data).is_ok() {
            queue.mark_written(packet.data.len());
            pcm_bytes_written += packet.data.len() as u64;
            packets_written += 1;
        }
        // Flush in batches instead of on every packet.
        if packets_written % AUDIO_WRITER_FLUSH_EVERY_N_PACKETS == 0 {
            let _ = file.flush();
        }
    }
    let _ = file.flush();
}
/// LEGACY pseudo-PCM producer.
#[allow(dead_code)]
fn audio_producer_thread_body(config: Arc<Mutex<RecordTaskConfig>>, queue: Arc<AudioQueue>, status: Arc<Mutex<RecordStatus>>) {
    let tick_samples: u32 = (RECORD_PCM_SAMPLE_RATE / 100).max(1);
    let tick_interval = Duration::from_millis(AUDIO_PRODUCER_POLL_INTERVAL_MS);
    loop {
        if queue.is_shutdown() {
            break;
        }
        let current = read_shared_status(&status);
        if current == RecordStatus::Stopping || current == RecordStatus::Draining {
            break;
        }
        if current != RecordStatus::Recording {
            thread::sleep(tick_interval);
            continue;
        }
        let (record_audio, mic_volume, system_volume) = {
            let guard = match config.lock() {
                Ok(g) => g,
                Err(poisoned) => poisoned.into_inner(),
            };
            (guard.metadata.record_audio, guard.metadata.microphone_volume, guard.metadata.system_volume)
        };
        let use_mic = matches!(record_audio, RecordAudio::Microphone | RecordAudio::Both);
        let use_system = matches!(record_audio, RecordAudio::System | RecordAudio::Both);
        let mic_level = if use_mic { crate::commons::load_level(&crate::subsystem::MIC_LEVEL_BITS) } else { 0.0 };
        let system_level = if use_system { crate::commons::load_level(&crate::subsystem::SYSTEM_LEVEL_BITS) } else { 0.0 };
        let mic_gain = mic_volume as f32 / 100.0;
        let system_gain = system_volume as f32 / 100.0;
        let mic_scaled = mic_level * mic_gain;
        let system_scaled = system_level * system_gain;
        let combined = (mic_scaled * mic_scaled + system_scaled * system_scaled).sqrt().clamp(0.0, 1.0);
        let sample_value = combined;
        let mut bytes = Vec::with_capacity(tick_samples as usize * RECORD_PCM_BYTES_PER_SAMPLE);
        for _ in 0..tick_samples {
            bytes.extend_from_slice(&sample_value.to_le_bytes());
        }
        if !queue.push_blocking(QueuedAudioPacket { data: bytes }) {
            break;
        }
        thread::sleep(tick_interval);
    }
}
/// Read the shared status flag, recovering from a poisoned mutex.
pub fn read_shared_status(shared: &Arc<Mutex<RecordStatus>>) -> RecordStatus {
    match shared.lock() {
        Ok(g) => *g,
        Err(poisoned) => *poisoned.into_inner(),
    }
}
