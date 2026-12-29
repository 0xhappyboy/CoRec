use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use windows::core::{Interface, GUID};
use windows::Win32::Media::Audio::{eConsole, eRender, IAudioCaptureClient, IAudioClient, IMMDeviceEnumerator, MMDeviceEnumerator, AUDCLNT_BUFFERFLAGS_SILENT, AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_LOOPBACK, WAVEFORMATEX, WAVEFORMATEXTENSIBLE};
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_ALL, COINIT_MULTITHREADED};
/// WAVE_FORMAT_PCM = 0x0001
const WAVE_FORMAT_PCM: u16 = 0x0001;
/// WAVE_FORMAT_IEEE_FLOAT = 0x0003
const WAVE_FORMAT_IEEE_FLOAT: u16 = 0x0003;
/// WAVE_FORMAT_EXTENSIBLE = 0xFFFE
const WAVE_FORMAT_EXTENSIBLE: u16 = 0xFFFE;
/// KSDATAFORMAT_SUBTYPE_IEEE_FLOAT = {00000003-0000-0010-8000-00AA00389B71}
const KSDATAFORMAT_SUBTYPE_IEEE_FLOAT: GUID = GUID::from_u128(0x00000003_0000_0010_8000_00AA00389B71);
/// KSDATAFORMAT_SUBTYPE_PCM = {00000001-0000-0010-8000-00AA00389B71}
const KSDATAFORMAT_SUBTYPE_PCM: GUID = GUID::from_u128(0x00000001_0000_0010_8000_00AA00389B71);
/// How long the capture loop sleeps between polls when no packet is
/// available. 10ms keeps latency low while using negligible CPU.
const POLL_SLEEP_MS: u64 = 10;
/// Handle to the WASAPI loopback capture thread.
pub struct WasapiLoopbackHandle {
    stop_flag: Arc<std::sync::atomic::AtomicBool>,
    join: Option<std::thread::JoinHandle<()>>,
}
impl WasapiLoopbackHandle {
    /// Signal the capture thread to stop and join it.
    pub fn stop(&mut self) {
        self.stop_flag.store(true, Ordering::Relaxed);
        if let Some(join) = self.join.take() {
            let _ = join.join();
        }
    }
}
impl Drop for WasapiLoopbackHandle {
    fn drop(&mut self) {
        self.stop();
    }
}
/// Handle to a WASAPI loopback PCM capture thread that writes raw samples
/// into a process-global ring buffer for real audio recording.
pub struct WasapiPcmHandle {
    stop_flag: Arc<std::sync::atomic::AtomicBool>,
    join: Option<std::thread::JoinHandle<()>>,
}
impl WasapiPcmHandle {
    /// Signal the capture thread to stop and join it.
    pub fn stop(&mut self) {
        self.stop_flag.store(true, Ordering::Relaxed);
        if let Some(join) = self.join.take() {
            let _ = join.join();
        }
    }
}
impl Drop for WasapiPcmHandle {
    fn drop(&mut self) {
        self.stop();
    }
}
/// Sample kind of the active system-audio mix format.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum SampleKind {
    F32,
    I16,
    I32,
    Unknown,
}
/// Inspect a `WAVEFORMATEX` pointer and decide which conversion path
/// the capture loop should use.
unsafe fn classify_format(fmt: *const WAVEFORMATEX) -> SampleKind {
    let base = &*fmt;
    let bits = base.wBitsPerSample;
    let tag = base.wFormatTag;
    if tag == WAVE_FORMAT_IEEE_FLOAT {
        return if bits == 32 { SampleKind::F32 } else { SampleKind::Unknown };
    }
    if tag == WAVE_FORMAT_PCM {
        return match bits {
            16 => SampleKind::I16,
            32 => SampleKind::I32,
            _ => SampleKind::Unknown,
        };
    }
    if tag == WAVE_FORMAT_EXTENSIBLE {
        let ext = &*(fmt as *const WAVEFORMATEXTENSIBLE);
        let sub = ext.SubFormat;
        // Compare the SubFormat GUID against the well-known PCM and
        // IEEE_FLOAT GUIDs.
        if sub == KSDATAFORMAT_SUBTYPE_IEEE_FLOAT {
            return if bits == 32 { SampleKind::F32 } else { SampleKind::Unknown };
        }
        if sub == KSDATAFORMAT_SUBTYPE_PCM {
            return match bits {
                16 => SampleKind::I16,
                32 => SampleKind::I32,
                _ => SampleKind::Unknown,
            };
        }
        return SampleKind::Unknown;
    }
    SampleKind::Unknown
}
/// Compute the RMS of a raw interleaved PCM byte buffer.
fn rms_from_bytes(buf: &[u8], kind: SampleKind) -> f32 {
    match kind {
        SampleKind::F32 => {
            let count = buf.len() / 4;
            if count == 0 {
                return 0.0;
            }
            let mut samples = Vec::with_capacity(count);
            for i in 0..count {
                let off = i * 4;
                let bytes = [buf[off], buf[off + 1], buf[off + 2], buf[off + 3]];
                samples.push(f32::from_le_bytes(bytes));
            }
            crate::commons::rms_f32(&samples)
        }
        SampleKind::I16 => {
            let count = buf.len() / 2;
            if count == 0 {
                return 0.0;
            }
            let mut samples = Vec::with_capacity(count);
            for i in 0..count {
                let off = i * 2;
                let bytes = [buf[off], buf[off + 1]];
                samples.push(i16::from_le_bytes(bytes));
            }
            crate::commons::rms_i16(&samples)
        }
        SampleKind::I32 => {
            let count = buf.len() / 4;
            if count == 0 {
                return 0.0;
            }
            let mut samples = Vec::with_capacity(count);
            for i in 0..count {
                let off = i * 4;
                let bytes = [buf[off], buf[off + 1], buf[off + 2], buf[off + 3]];
                samples.push(i32::from_le_bytes(bytes));
            }
            crate::commons::rms_i32(&samples)
        }
        SampleKind::Unknown => 0.0,
    }
}
/// Convert a raw interleaved PCM byte buffer to mono i16 and append to the
/// system PCM ring buffer for real audio recording.
fn push_pcm_from_bytes(buf: &[u8], kind: SampleKind, channels: usize) {
    if channels == 0 || buf.is_empty() {
        return;
    }
    let target = crate::subsystem::system_pcm_buf();
    match kind {
        SampleKind::F32 => {
            let count = buf.len() / 4;
            if count == 0 {
                return;
            }
            let mut samples = Vec::with_capacity(count);
            for i in 0..count {
                let off = i * 4;
                let bytes = [buf[off], buf[off + 1], buf[off + 2], buf[off + 3]];
                samples.push(f32::from_le_bytes(bytes));
            }
            crate::commons::push_mono_from_f32(channels, &samples, target);
        }
        SampleKind::I16 => {
            let count = buf.len() / 2;
            if count == 0 {
                return;
            }
            let mut samples = Vec::with_capacity(count);
            for i in 0..count {
                let off = i * 2;
                let bytes = [buf[off], buf[off + 1]];
                samples.push(i16::from_le_bytes(bytes));
            }
            crate::commons::push_mono_from_i16(channels, &samples, target);
        }
        SampleKind::I32 => {
            let count = buf.len() / 4;
            if count == 0 {
                return;
            }
            let mut samples = Vec::with_capacity(count);
            for i in 0..count {
                let off = i * 4;
                let bytes = [buf[off], buf[off + 1], buf[off + 2], buf[off + 3]];
                samples.push(i32::from_le_bytes(bytes));
            }
            // Convert i32 to i16 by shifting down.
            let mut mono: Vec<i16> = Vec::with_capacity(samples.len() / channels);
            let frames = samples.len() / channels;
            for f in 0..frames {
                let mut acc: i64 = 0;
                for c in 0..channels {
                    acc += (samples[f * channels + c] as i64) >> 16;
                }
                let avg = acc / channels as i64;
                mono.push(avg.clamp(i16::MIN as i64, i16::MAX as i64) as i16);
            }
            crate::subsystem::push_pcm_mono(target, &mono);
        }
        SampleKind::Unknown => {}
    }
}
/// Start the WASAPI loopback capture thread.
pub fn start(level_bits: &'static std::sync::atomic::AtomicU32, active_flag: &'static std::sync::atomic::AtomicBool, envelope: Arc<Mutex<crate::subsystem::AudioEnvelope>>) -> Result<WasapiLoopbackHandle, String> {
    let stop_flag = Arc::new(std::sync::atomic::AtomicBool::new(false));
    let stop_flag_thread = stop_flag.clone();
    let join = std::thread::Builder::new()
        .name("wasapi-loopback".into())
        .spawn(move || {
            if let Err(e) = run(level_bits, active_flag, envelope, stop_flag_thread) {
                active_flag.store(false, Ordering::Relaxed);
            }
        })
        .map_err(|e| format!("failed to spawn WASAPI loopback thread: {e}"))?;
    Ok(WasapiLoopbackHandle { stop_flag, join: Some(join) })
}
/// Start a WASAPI loopback PCM capture thread that writes the RAW
/// (mono, 48 kHz, i16) system-audio samples into `SYSTEM_PCM_BUF` for
/// real audio recording.
pub fn start_pcm_capture(active_flag: &'static std::sync::atomic::AtomicBool) -> Result<WasapiPcmHandle, String> {
    let stop_flag = Arc::new(std::sync::atomic::AtomicBool::new(false));
    let stop_flag_thread = stop_flag.clone();
    let join = std::thread::Builder::new()
        .name("wasapi-pcm-capture".into())
        .spawn(move || {
            if let Err(e) = run_pcm_capture(active_flag, stop_flag_thread) {
                active_flag.store(false, Ordering::Relaxed);
            }
        })
        .map_err(|e| format!("failed to spawn WASAPI PCM capture thread: {e}"))?;
    Ok(WasapiPcmHandle { stop_flag, join: Some(join) })
}
/// The actual capture loop, executed on the worker thread.
fn run(level_bits: &'static std::sync::atomic::AtomicU32, active_flag: &'static std::sync::atomic::AtomicBool, envelope: Arc<Mutex<crate::subsystem::AudioEnvelope>>, stop_flag: Arc<std::sync::atomic::AtomicBool>) -> Result<(), String> {
    unsafe {
        let hr = CoInitializeEx(None, COINIT_MULTITHREADED);
        if hr.is_err() {
            return Err(format!("CoInitializeEx failed: {hr:?}"));
        }
    }
    /// Ensures CoUninitialize runs on every exit path.
    struct ComGuard;
    impl Drop for ComGuard {
        fn drop(&mut self) {
            unsafe { CoUninitialize() };
        }
    }
    let _com_guard = ComGuard;
    unsafe {
        // Create the MMDeviceEnumerator.
        let enumerator: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).map_err(|e| format!("CoCreateInstance(MMDeviceEnumerator) failed: {e:?}"))?;
        let device = enumerator.GetDefaultAudioEndpoint(eRender, eConsole).map_err(|e| format!("GetDefaultAudioEndpoint(eRender) failed: {e:?}"))?;
        let audio_client: IAudioClient = device.Activate(CLSCTX_ALL, None).map_err(|e| format!("Activate(IAudioClient) failed: {e:?}"))?;
        let mix_format_ptr = audio_client.GetMixFormat().map_err(|e| format!("GetMixFormat failed: {e:?}"))?;
        let sample_kind = classify_format(mix_format_ptr);
        let block_align = (*mix_format_ptr).nBlockAlign as usize;
        let channels = (*mix_format_ptr).nChannels as usize;
        let sample_rate = (*mix_format_ptr).nSamplesPerSec;
        let bits = (*mix_format_ptr).wBitsPerSample;
        let tag = (*mix_format_ptr).wFormatTag;
        if sample_kind == SampleKind::Unknown || block_align == 0 {
            CoTaskMemFree(Some(mix_format_ptr as *const _));
            return Err("unsupported system-audio mix format".into());
        }
        const BUFFER_DURATION_HNS: i64 = 1_000_000; // 100ms
        let init_result = audio_client.Initialize(AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_LOOPBACK, BUFFER_DURATION_HNS, 0, mix_format_ptr, None);
        if let Err(e) = init_result {
            CoTaskMemFree(Some(mix_format_ptr as *const _));
            return Err(format!("IAudioClient::Initialize failed: {e:?}"));
        }
        CoTaskMemFree(Some(mix_format_ptr as *const _));
        let capture_client: IAudioCaptureClient = audio_client.GetService().map_err(|e| format!("GetService(IAudioCaptureClient) failed: {e:?}"))?;
        audio_client.Start().map_err(|e| format!("IAudioClient::Start failed: {e:?}"))?;
        active_flag.store(true, Ordering::Relaxed);
        let silent_flag_raw = AUDCLNT_BUFFERFLAGS_SILENT.0 as u32;
        let mut scratch: Vec<u8> = Vec::with_capacity(64 * 1024);
        let mut packet_count: u64 = 0;
        loop {
            if stop_flag.load(Ordering::Relaxed) {
                break;
            }
            let mut any_packet = false;
            loop {
                let packet_frames = match capture_client.GetNextPacketSize() {
                    Ok(n) => n,
                    Err(e) => {
                        break;
                    }
                };
                if packet_frames == 0 {
                    break;
                }
                any_packet = true;
                let mut data_ptr: *mut u8 = std::ptr::null_mut();
                let mut frames: u32 = 0;
                let mut flags: u32 = 0;
                if let Err(e) = capture_client.GetBuffer(&mut data_ptr, &mut frames, &mut flags, None, None) {
                    break;
                }
                let silent = (flags & silent_flag_raw) != 0;
                if !silent && frames > 0 && !data_ptr.is_null() {
                    let total_bytes = (frames as usize).saturating_mul(block_align);
                    scratch.clear();
                    scratch.resize(total_bytes, 0);
                    std::ptr::copy_nonoverlapping(data_ptr, scratch.as_mut_ptr(), total_bytes);
                    let rms = rms_from_bytes(&scratch, sample_kind);
                    if let Ok(mut env) = envelope.lock() {
                        let smoothed = env.process(rms);
                        crate::commons::store_level(level_bits, smoothed);
                    }
                    // Log every 100th packet to avoid flooding stderr.
                    packet_count += 1;
                    if packet_count % 100 == 0 {}
                }
                if let Err(e) = capture_client.ReleaseBuffer(frames) {
                    break;
                }
            }
            if !any_packet {
                std::thread::sleep(Duration::from_millis(POLL_SLEEP_MS));
            }
        }
        let _ = audio_client.Stop();
        active_flag.store(false, Ordering::Relaxed);
    }
    Ok(())
}
/// The PCM capture loop, executed on the worker thread. Mirrors `run()`
/// but instead of computing the RMS, it pushes the raw mono i16 samples
/// into `SYSTEM_PCM_BUF` for real audio recording.
fn run_pcm_capture(active_flag: &'static std::sync::atomic::AtomicBool, stop_flag: Arc<std::sync::atomic::AtomicBool>) -> Result<(), String> {
    unsafe {
        let hr = CoInitializeEx(None, COINIT_MULTITHREADED);
        if hr.is_err() {
            return Err(format!("CoInitializeEx failed: {hr:?}"));
        }
    }
    /// Ensures CoUninitialize runs on every exit path.
    struct ComGuard;
    impl Drop for ComGuard {
        fn drop(&mut self) {
            unsafe { CoUninitialize() };
        }
    }
    let _com_guard = ComGuard;
    unsafe {
        let enumerator: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).map_err(|e| format!("CoCreateInstance(MMDeviceEnumerator) failed: {e:?}"))?;
        let device = enumerator.GetDefaultAudioEndpoint(eRender, eConsole).map_err(|e| format!("GetDefaultAudioEndpoint(eRender) failed: {e:?}"))?;
        let audio_client: IAudioClient = device.Activate(CLSCTX_ALL, None).map_err(|e| format!("Activate(IAudioClient) failed: {e:?}"))?;
        let mix_format_ptr = audio_client.GetMixFormat().map_err(|e| format!("GetMixFormat failed: {e:?}"))?;
        let sample_kind = classify_format(mix_format_ptr);
        let block_align = (*mix_format_ptr).nBlockAlign as usize;
        let channels = (*mix_format_ptr).nChannels as usize;
        let sample_rate = (*mix_format_ptr).nSamplesPerSec;
        let bits = (*mix_format_ptr).wBitsPerSample;
        let tag = (*mix_format_ptr).wFormatTag;
        if sample_kind == SampleKind::Unknown || block_align == 0 {
            CoTaskMemFree(Some(mix_format_ptr as *const _));
            return Err("unsupported system-audio mix format".into());
        }
        const BUFFER_DURATION_HNS: i64 = 1_000_000; // 100ms
        let init_result = audio_client.Initialize(AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_LOOPBACK, BUFFER_DURATION_HNS, 0, mix_format_ptr, None);
        if let Err(e) = init_result {
            CoTaskMemFree(Some(mix_format_ptr as *const _));
            return Err(format!("IAudioClient::Initialize failed: {e:?}"));
        }
        CoTaskMemFree(Some(mix_format_ptr as *const _));
        let capture_client: IAudioCaptureClient = audio_client.GetService().map_err(|e| format!("GetService(IAudioCaptureClient) failed: {e:?}"))?;
        audio_client.Start().map_err(|e| format!("IAudioClient::Start failed: {e:?}"))?;
        active_flag.store(true, Ordering::Relaxed);
        let silent_flag_raw = AUDCLNT_BUFFERFLAGS_SILENT.0 as u32;
        let mut scratch: Vec<u8> = Vec::with_capacity(64 * 1024);
        loop {
            if stop_flag.load(Ordering::Relaxed) {
                break;
            }
            let mut any_packet = false;
            loop {
                let packet_frames = match capture_client.GetNextPacketSize() {
                    Ok(n) => n,
                    Err(e) => {
                        break;
                    }
                };
                if packet_frames == 0 {
                    break;
                }
                any_packet = true;
                let mut data_ptr: *mut u8 = std::ptr::null_mut();
                let mut frames: u32 = 0;
                let mut flags: u32 = 0;
                if let Err(e) = capture_client.GetBuffer(&mut data_ptr, &mut frames, &mut flags, None, None) {
                    break;
                }
                let silent = (flags & silent_flag_raw) != 0;
                if !silent && frames > 0 && !data_ptr.is_null() {
                    let total_bytes = (frames as usize).saturating_mul(block_align);
                    scratch.clear();
                    scratch.resize(total_bytes, 0);
                    std::ptr::copy_nonoverlapping(data_ptr, scratch.as_mut_ptr(), total_bytes);
                    // Push the raw samples into the system PCM ring buffer
                    // so the recorder can write them to the final .pcm file.
                    push_pcm_from_bytes(&scratch, sample_kind, channels);
                }
                if let Err(e) = capture_client.ReleaseBuffer(frames) {
                    break;
                }
            }
            if !any_packet {
                std::thread::sleep(Duration::from_millis(POLL_SLEEP_MS));
            }
        }
        let _ = audio_client.Stop();
        active_flag.store(false, Ordering::Relaxed);
    }
    Ok(())
}
