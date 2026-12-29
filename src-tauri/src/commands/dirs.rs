use crate::commands::{get_app_root_dir, get_cache_dir, get_data_dir, get_log_dir, get_settings_dir};
use crate::commons::FileUtils;
use std::path::Path;
/// Initialize all directories
pub fn init_directories() -> Result<(), String> {
    let dirs = vec![get_app_root_dir(), get_log_dir(), get_cache_dir(), get_settings_dir(), get_data_dir(), get_cache_dir().join("models"), get_cache_dir().join("skills"), get_cache_dir().join("temp")];
    for dir in dirs {
        if !FileUtils::path_exists(&dir) {
            FileUtils::ensure_dir(&dir).map_err(|e| format!("Failed to create directory {:?}: {}", dir, e))?;
        }
    }
    Ok(())
}
/// Save internal setting to config directory
pub fn save_internal_setting(setting_dir: &Path, key: &str, data: &str) -> Result<String, String> {
    if !FileUtils::path_exists(setting_dir) {
        FileUtils::ensure_dir(setting_dir).map_err(|e| format!("Failed to create setting directory: {}", e))?;
    }
    let file_path = setting_dir.join(format!("{}.json", key));
    FileUtils::write_file_string(&file_path, data).map_err(|e| format!("Failed to save setting: {}", e))?;
    Ok(FileUtils::to_string_lossy(&file_path))
}
/// Load internal setting from config directory
pub fn load_internal_setting(setting_dir: &Path, key: &str) -> Result<Option<String>, String> {
    let file_path = setting_dir.join(format!("{}.json", key));
    if FileUtils::path_exists(&file_path) {
        let content = FileUtils::read_file_to_string(&file_path).map_err(|e| format!("Failed to read setting: {}", e))?;
        Ok(Some(content))
    } else {
        Ok(None)
    }
}
