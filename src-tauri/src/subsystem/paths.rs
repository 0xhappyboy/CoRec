use crate::commands::get_app_root_dir;
use ffmpegx::OUTPUT_FRAME_PROFUCT_FORMAT;
use image::GenericImageView;
use log::{debug, error, info, warn};
use std::fs;
use std::path::{Path, PathBuf};
use sysinfo::System;
use tauri::command;
/// Rec System directory name
const REC_DIR_NAME: &str = "rec";
/// Rec System directory: CoRec/rec
pub fn get_rec_system_root_dir() -> PathBuf {
    get_app_root_dir().join(REC_DIR_NAME)
}
/// Returns the root directory for Audio Record storage.
pub fn get_audio_record_root_dir() -> PathBuf {
    get_rec_system_root_dir().join("audiorecord")
}
/// Returns the task directory for a Audio Record task.
///
/// # Arguments
/// * `task_id` - The task identifier (a UUID)
///
/// # Returns
/// * `PathBuf` - `<drawing_root>/<task_id>`
pub fn get_audio_record_task_dir(task_id: &str) -> PathBuf {
    get_audio_record_root_dir().join(task_id)
}
/// Returns the file path for the temporary frame files of a screen recording task.
///
/// # Arguments
/// * `task_id` - The task identifier (a UUID)
///
/// # Returns
/// * `PathBuf` - `<drawing_root>/<task_id>/metadata.json`
pub fn get_audio_record_tmp_pcm_path(task_id: &str) -> PathBuf {
    get_audio_record_task_dir(task_id).join("audio.pcm")
}
/// Returns the metadata file path for a Audio Record task.
///
/// # Arguments
/// * `task_id` - The task identifier (a UUID)
///
/// # Returns
/// * `PathBuf` - `<drawing_root>/<task_id>/metadata.json`
pub fn get_audio_record_metadata_path(task_id: &str) -> PathBuf {
    get_audio_record_task_dir(task_id).join("metadata.json")
}
/// Returns the root directory for Screen Record storage.
pub fn get_screen_record_root_dir() -> PathBuf {
    get_rec_system_root_dir().join("screenrecord")
}
/// Returns the task directory for a Screen Record task.
///
/// # Arguments
/// * `task_id` - The task identifier (a UUID)
///
/// # Returns
/// * `PathBuf` - `<drawing_root>/<task_id>`
pub fn get_screen_record_task_dir(task_id: &str) -> PathBuf {
    get_screen_record_root_dir().join(task_id)
}
/// Returns the file path for the temporary frame files of a screen recording task.
///
/// # Arguments
/// * `task_id` - The task identifier (a UUID)
///
/// # Returns
/// * `PathBuf` - `<drawing_root>/<task_id>/metadata.json`
pub fn get_screen_record_tmp_frame_path(task_id: &str) -> PathBuf {
    get_screen_record_task_dir(task_id).join("frame")
}
/// Returns the file path for the temporary frame files of a screen recording task.
///
/// # Arguments
/// * `task_id` - The task identifier (a UUID)
///
/// # Returns
/// * `PathBuf` - `<drawing_root>/<task_id>/metadata.json`
pub fn get_screen_record_tmp_pcm_path(task_id: &str) -> PathBuf {
    get_screen_record_task_dir(task_id).join("audio.pcm")
}
/// Returns the metadata file path for a Screen Record task.
///
/// # Arguments
/// * `task_id` - The task identifier (a UUID)
///
/// # Returns
/// * `PathBuf` - `<drawing_root>/<task_id>/metadata.json`
pub fn get_screen_record_metadata_path(task_id: &str) -> PathBuf {
    get_screen_record_task_dir(task_id).join("metadata.json")
}
/// Gets a fallback frame file from a directory (first frame or last frame)
///
/// # Arguments
/// * `dir` - The directory to search for frame files
///
/// # Returns
/// * `Option<PathBuf>` - The path of the found frame file, or None if not found
pub fn get_fallback_frame_from_dir(dir: &Path) -> Option<PathBuf> {
    debug!("get_fallback_frame_from_dir - dir={:?}", dir);
    if !dir.exists() {
        debug!("get_fallback_frame_from_dir - Directory does not exist");
        return None;
    }
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(e) => {
            debug!("get_fallback_frame_from_dir - Failed to read directory: {}", e);
            return None;
        }
    };
    let mut frame_files: Vec<PathBuf> = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_file() {
            if let Some(ext) = path.extension() {
                if ext == "jpg" || ext == "jpeg" || ext == "png" {
                    if let Some(filename) = path.file_name().and_then(|n| n.to_str()) {
                        let is_frame = filename.starts_with(|c: char| c.is_ascii_digit()) || filename.starts_with("frame_") || filename.starts_with("keyframe_");
                        if is_frame {
                            frame_files.push(path);
                        }
                    }
                }
            }
        }
    }
    if frame_files.is_empty() {
        debug!("get_fallback_frame_from_dir - No frame files found");
        return None;
    }
    frame_files.sort();
    let fallback = frame_files[0].clone();
    debug!("get_fallback_frame_from_dir - Found fallback frame: {:?}", fallback);
    Some(fallback)
}
/// Counts the number of frame files in a directory
///
/// # Arguments
/// * `dir` - The directory to search
///
/// # Returns
/// * `usize` - The number of frame files found
pub fn count_frames_in_dir(dir: &Path) -> usize {
    debug!("count_frames_in_dir - dir={:?}", dir);
    if !dir.exists() {
        debug!("count_frames_in_dir - Directory does not exist");
        return 0;
    }
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(e) => {
            debug!("count_frames_in_dir - Failed to read directory: {}", e);
            return 0;
        }
    };
    let count = entries
        .filter_map(|entry| entry.ok())
        .filter(|entry| {
            let path = entry.path();
            path.is_file() && path.extension().and_then(|ext| ext.to_str()).map(|s| s == "jpg" || s == "jpeg" || s == "png").unwrap_or(false)
        })
        .count();
    debug!("count_frames_in_dir - Found {} frames", count);
    count
}
