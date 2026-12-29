use crate::commons::FileUtils;
use chrono::Local;
use log::{debug, error};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use sysinfo::Disks;
use walkdir::WalkDir;
/// Application root directory name
const APP_DIR_NAME: &str = "CoRec";
/// This directory is the metadata directory for the file system within the code editor subsystem.
pub const CODEEDITOR_METADATA_PATH: &str = ".hippox";
/// Log directory name
const LOG_DIR_NAME: &str = "logs";
/// Temporary directory
const TMP_DIR_NAME: &str = "tmp";
/// Cache directory name
const CACHE_DIR_NAME: &str = "cache";
/// Settings directory name
const SETTINGS_DIR_NAME: &str = "settings";
/// Data directory name
const DATA_DIR_NAME: &str = "data";
/// Favorites natural subdirectory name
const FAVORITES_NATURAL_DIR_NAME: &str = "natural";
/// Get application root directory
///
/// Windows: C:\Users\<username>\AppData\Roaming\CoRec\
/// macOS:   /Users/<username>/Library/Application Support/CoRec/
/// Linux:   /home/<username>/.local/share/CoRec/
pub fn get_app_root_dir() -> PathBuf {
    if cfg!(target_os = "windows") {
        // Windows: %APPDATA%\CoRec
        dirs::data_dir().unwrap_or_else(|| PathBuf::from(".")).join(APP_DIR_NAME)
    } else if cfg!(target_os = "macos") {
        // macOS: ~/Library/Application Support/CoRec
        dirs::home_dir().unwrap_or_else(|| PathBuf::from(".")).join("Library").join("Application Support").join(APP_DIR_NAME)
    } else {
        // Linux: ~/.local/share/CoRec
        dirs::data_dir().unwrap_or_else(|| PathBuf::from(".")).join(APP_DIR_NAME)
    }
}
/// Log directory: CoRec/logs
pub fn get_log_dir() -> PathBuf {
    get_app_root_dir().join(LOG_DIR_NAME)
}
/// Cache directory: CoRec/cache
pub fn get_cache_dir() -> PathBuf {
    get_app_root_dir().join(CACHE_DIR_NAME)
}
/// Temporary directory: CoRec/tmp
pub fn get_tmp_dir() -> PathBuf {
    get_app_root_dir().join(TMP_DIR_NAME)
}
/// Settings directory: CoRec/settings
pub fn get_settings_dir() -> PathBuf {
    get_app_root_dir().join(SETTINGS_DIR_NAME)
}
/// Data directory: CoRec/data
pub fn get_data_dir() -> PathBuf {
    get_app_root_dir().join(DATA_DIR_NAME)
}
/// Get system update download directory
pub fn get_system_update_download_dir() -> Result<PathBuf, String> {
    dirs::download_dir().ok_or_else(|| "Failed to get download directory".to_string())
}
/// Get total size of log files (in bytes)
pub fn get_logs_size() -> Result<u64, String> {
    let log_dir = get_log_dir();
    if !FileUtils::path_exists(&log_dir) {
        return Ok(0);
    }
    let mut total_size = 0;
    for entry in WalkDir::new(&log_dir).into_iter().filter_map(|e| e.ok()).filter(|e| e.path().is_file() && e.path().extension().map_or(false, |ext| ext == "log")) {
        if let Ok(metadata) = entry.metadata() {
            total_size += metadata.len();
        }
    }
    Ok(total_size)
}
/// Clean up old log files when exceeding max size
pub fn cleanup_old_logs(max_size_mb: u64) -> Result<u64, String> {
    let log_dir = get_log_dir();
    if !FileUtils::path_exists(&log_dir) {
        return Ok(0);
    }
    let max_size_bytes = max_size_mb * 1024 * 1024;
    let mut log_files: Vec<(PathBuf, std::time::SystemTime, u64)> = Vec::new();
    for entry in WalkDir::new(&log_dir).into_iter().filter_map(|e| e.ok()).filter(|e| e.path().is_file() && e.path().extension().map_or(false, |ext| ext == "log")) {
        if let Ok(metadata) = entry.metadata() {
            if let Ok(modified) = metadata.modified() {
                log_files.push((entry.path().to_path_buf(), modified, metadata.len()));
            }
        }
    }
    // Sort by modified time (oldest first)
    log_files.sort_by(|a, b| a.1.cmp(&b.1));
    let mut current_total: u64 = log_files.iter().map(|(_, _, size)| size).sum();
    let mut deleted_count = 0;
    for (path, _, size) in log_files {
        if current_total <= max_size_bytes {
            break;
        }
        if let Err(e) = FileUtils::remove_file(&path) {
            log::error!("Failed to remove old log file {:?}: {}", path, e);
        } else {
            current_total -= size;
            deleted_count += 1;
        }
    }
    Ok(deleted_count)
}
/// Write log to file (daily rotation with size limit, auto split when exceeding 10MB)
pub fn write_log(level: &str, message: &str, details: Option<&str>) -> Result<(), String> {
    let log_dir = get_log_dir();
    if !FileUtils::path_exists(&log_dir) {
        FileUtils::ensure_dir(&log_dir).map_err(|e| format!("Failed to create log directory: {}", e))?;
    }
    let now = Local::now();
    let date_str = now.format("%Y%m%d").to_string();
    let timestamp = now.format("%Y-%m-%d %H:%M:%S%.3f").to_string();
    let log_content = format!("[{}] [{}] {}\n", timestamp, level.to_uppercase(), message);
    let details_content = details.map(|d| format!("  Details: {}\n", d)).unwrap_or_default();
    let full_content = log_content + &details_content;
    let mut log_file_path = log_dir.join(format!("{}.log", date_str));
    let mut index = 1;
    while FileUtils::path_exists(&log_file_path) {
        if let Ok(metadata) = FileUtils::get_metadata(&log_file_path) {
            // If file exceeds 10MB, create a new file
            if metadata.len() > 10 * 1024 * 1024 {
                index += 1;
                log_file_path = log_dir.join(format!("{}_{}.log", date_str, index));
                continue;
            }
        }
        break;
    }
    let mut file = fs::OpenOptions::new().create(true).append(true).open(&log_file_path).map_err(|e| format!("Failed to open log file: {}", e))?;
    file.write_all(full_content.as_bytes()).map_err(|e| format!("Failed to write log: {}", e))?;
    Ok(())
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DataPaths {
    pub app_root_dir: String,
    pub log_dir: String,
    pub cache_dir: String,
    pub settings_dir: String,
}
#[tauri::command]
pub fn cmd_get_data_paths() -> DataPaths {
    DataPaths { app_root_dir: FileUtils::to_string_lossy(&get_app_root_dir()), log_dir: FileUtils::to_string_lossy(&get_log_dir()), cache_dir: FileUtils::to_string_lossy(&get_cache_dir()), settings_dir: FileUtils::to_string_lossy(&get_settings_dir()) }
}
#[tauri::command]
pub fn cmd_get_directory_size(path: String) -> Result<u64, String> {
    let dir = Path::new(&path);
    if !FileUtils::path_exists(dir) {
        return Ok(0);
    }
    let mut total_size = 0;
    let mut file_count = 0;
    for entry in WalkDir::new(dir).follow_links(false).into_iter().filter_map(|e| e.ok()) {
        let file_path = entry.path();
        if file_path.is_file() {
            if let Ok(metadata) = entry.metadata() {
                let size = metadata.len();
                total_size += size;
                file_count += 1;
            }
        }
    }
    Ok(total_size)
}
#[tauri::command]
pub fn cmd_get_disk_info(path: String) -> Result<serde_json::Value, String> {
    use std::path::Path;
    let path = Path::new(&path);
    let disks = Disks::new_with_refreshed_list();
    let disk = disks.iter().find(|d| path.starts_with(d.mount_point()));
    if let Some(disk) = disk {
        let total = disk.total_space();
        let free = disk.available_space();
        let used = total - free;
        Ok(serde_json::json!({
            "total": total,
            "free": free,
            "used": used
        }))
    } else {
        Err(format!("No disk found for path: {:?}", path))
    }
}
#[tauri::command]
pub fn cmd_get_logs_size_command() -> Result<u64, String> {
    get_logs_size()
}
// Dialog History Config
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DialogHistoryConfig {
    #[serde(default)]
    pub pinned_sessions: Vec<String>,
    #[serde(default = "default_sort_by")]
    pub sort_by: String,
    #[serde(default = "default_sort_order")]
    pub sort_order: String,
    #[serde(default = "default_page_size")]
    pub page_size: usize,
    #[serde(default)]
    pub expanded_categories: Vec<String>,
    #[serde(flatten)]
    pub extra: HashMap<String, serde_json::Value>,
}
fn default_sort_by() -> String {
    "updated_at".to_string()
}
fn default_sort_order() -> String {
    "desc".to_string()
}
fn default_page_size() -> usize {
    50
}
impl Default for DialogHistoryConfig {
    fn default() -> Self {
        Self { pinned_sessions: vec![], sort_by: "updated_at".to_string(), sort_order: "desc".to_string(), page_size: 50, expanded_categories: vec![], extra: HashMap::new() }
    }
}
pub fn is_codeeditor_metadata_path(file: &str) -> bool {
    file.replace('\\', "/").split('/').any(|seg| seg == CODEEDITOR_METADATA_PATH)
}
