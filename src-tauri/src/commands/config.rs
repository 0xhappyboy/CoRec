use crate::{commands::get_settings_dir, commons::FileUtils};
use once_cell::sync::Lazy;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::Arc;
use tokio::sync::RwLock;
use uuid::Uuid;
pub static APP_CONFIG: Lazy<Arc<RwLock<AppConfig>>> = Lazy::new(|| Arc::new(RwLock::new(AppConfig::default())));
/// Default value for the maximum number of tokens the model is allowed
/// to generate in a single response.
pub const DEFAULT_MAX_TOKENS: u32 = 16384;
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppConfig {
    pub language: String,
    pub theme: String,
    pub workspace: WorkspaceConfig,
    pub system: SystemConfig,
}
/// Serde default helper for `max_tokens`.
fn default_max_tokens() -> u32 {
    DEFAULT_MAX_TOKENS
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModelConfig {
    pub name: String,
    pub api_key: String,
    pub is_default: bool,
    pub provider: String,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkspaceConfig {
    pub skills_dir: String,
    pub logs_path: String,
    pub data_path: String,
    pub temp_path: String,
    pub backup_path: String,
    pub max_log_size: u32,
    pub max_backup_count: u32,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SystemConfig {
    pub auto_update: bool,
    pub telemetry: bool,
    pub log_level: String,
    pub max_concurrent_tasks: u32,
    pub request_timeout: u32,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DatabaseConfig {
    pub host: String,
    pub port: u16,
    pub database: String,
    pub username: String,
    pub password: String,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RedisConfig {
    pub host: String,
    pub port: u16,
    pub password: String,
    pub db: i32,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SqliteConfig {
    pub path: String,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TcpConfig {
    pub host: String,
    pub port: u16,
    pub encoding: String,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UdpConfig {
    pub host: String,
    pub port: u16,
    pub encoding: String,
    pub broadcast: bool,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FtpConfig {
    pub host: String,
    pub port: u16,
    pub username: String,
    pub password: String,
    pub remote_dir: String,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DockerConfig {
    pub host: String,
    pub api_version: String,
    pub tls_verify: bool,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct K8sConfig {
    pub kubeconfig: String,
    pub context: String,
    pub namespace: String,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SmtpConfig {
    pub host: String,
    pub port: u16,
    pub username: String,
    pub password: String,
    pub from: String,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TelegramConfig {
    pub bot_token: String,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DingtalkConfig {
    pub access_token: String,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FeishuConfig {
    pub webhook: String,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WecomConfig {
    pub webhook: String,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GithubConfig {
    pub token: String,
    pub api_url: String,
}
impl Default for AppConfig {
    fn default() -> Self {
        let default_id = String::new();
        Self { language: "en".to_string(), theme: "dark".to_string(), workspace: WorkspaceConfig { skills_dir: "~/.hippox/skills".to_string(), logs_path: "~/.hippox/logs".to_string(), data_path: "~/.hippox/data".to_string(), temp_path: "~/.hippox/tmp".to_string(), backup_path: "~/.hippox/backup".to_string(), max_log_size: 100, max_backup_count: 10 }, system: SystemConfig { auto_update: true, telemetry: false, log_level: "info".to_string(), max_concurrent_tasks: 10, request_timeout: 30 } }
    }
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum ConfigPath {
    Language,
    Theme,
    Workspace(String),
    Engine(String),
    System(String),
}
#[tauri::command]
pub async fn cmd_get_config() -> Result<AppConfig, String> {
    let config = APP_CONFIG.read().await;
    Ok(config.clone())
}
#[tauri::command]
pub async fn cmd_set_config(config: AppConfig) -> Result<bool, String> {
    let mut global_config = APP_CONFIG.write().await;
    *global_config = config;
    if let Err(e) = save_config_to_file().await {
        log::error!("Failed to save config to file: {}", e);
    }
    Ok(true)
}
#[tauri::command]
pub async fn cmd_update_config(path: ConfigPath, value: serde_json::Value) -> Result<bool, String> {
    let mut config = APP_CONFIG.write().await;
    match path {
        ConfigPath::Language => {
            if let Some(lang) = value.as_str() {
                config.language = lang.to_string();
            }
        }
        ConfigPath::Theme => {
            if let Some(theme) = value.as_str() {
                config.theme = theme.to_string();
            }
        }
        ConfigPath::Workspace(key) => match key.as_str() {
            "skills_dir" => {
                if let Some(v) = value.as_str() {
                    config.workspace.skills_dir = v.to_string();
                }
            }
            "logs_path" => {
                if let Some(v) = value.as_str() {
                    config.workspace.logs_path = v.to_string();
                }
            }
            "data_path" => {
                if let Some(v) = value.as_str() {
                    config.workspace.data_path = v.to_string();
                }
            }
            "temp_path" => {
                if let Some(v) = value.as_str() {
                    config.workspace.temp_path = v.to_string();
                }
            }
            "backup_path" => {
                if let Some(v) = value.as_str() {
                    config.workspace.backup_path = v.to_string();
                }
            }
            "max_log_size" => {
                if let Some(v) = value.as_u64() {
                    config.workspace.max_log_size = v as u32;
                }
            }
            "max_backup_count" => {
                if let Some(v) = value.as_u64() {
                    config.workspace.max_backup_count = v as u32;
                }
            }
            _ => {}
        },
        ConfigPath::System(key) => match key.as_str() {
            "auto_update" => {
                if let Some(v) = value.as_bool() {
                    config.system.auto_update = v;
                }
            }
            "telemetry" => {
                if let Some(v) = value.as_bool() {
                    config.system.telemetry = v;
                }
            }
            "log_level" => {
                if let Some(v) = value.as_str() {
                    config.system.log_level = v.to_string();
                }
            }
            "max_concurrent_tasks" => {
                if let Some(v) = value.as_u64() {
                    config.system.max_concurrent_tasks = v as u32;
                }
            }
            "request_timeout" => {
                if let Some(v) = value.as_u64() {
                    config.system.request_timeout = v as u32;
                }
            }
            _ => {}
        },
        ConfigPath::Engine(_key) => {}
    }
    if let Err(e) = save_config_to_file().await {
        log::error!("Failed to save config to file: {}", e);
    }
    Ok(true)
}
#[tauri::command]
pub async fn cmd_get_config_value(path: ConfigPath) -> Result<serde_json::Value, String> {
    let config = APP_CONFIG.read().await;
    let value = match path {
        ConfigPath::Language => serde_json::json!(config.language),
        ConfigPath::Theme => serde_json::json!(config.theme),
        ConfigPath::Workspace(key) => match key.as_str() {
            "skills_dir" => serde_json::json!(config.workspace.skills_dir),
            "logs_path" => serde_json::json!(config.workspace.logs_path),
            "data_path" => serde_json::json!(config.workspace.data_path),
            "temp_path" => serde_json::json!(config.workspace.temp_path),
            "backup_path" => serde_json::json!(config.workspace.backup_path),
            "max_log_size" => serde_json::json!(config.workspace.max_log_size),
            "max_backup_count" => serde_json::json!(config.workspace.max_backup_count),
            _ => serde_json::Value::Null,
        },
        ConfigPath::System(key) => match key.as_str() {
            "auto_update" => serde_json::json!(config.system.auto_update),
            "telemetry" => serde_json::json!(config.system.telemetry),
            "log_level" => serde_json::json!(config.system.log_level),
            "max_concurrent_tasks" => serde_json::json!(config.system.max_concurrent_tasks),
            "request_timeout" => serde_json::json!(config.system.request_timeout),
            _ => serde_json::Value::Null,
        },
        ConfigPath::Engine(_key) => serde_json::json!({}),
    };
    Ok(value)
}
pub async fn load_config_from_file() -> Result<(), String> {
    let config_path = get_config_file_path();
    if let Ok(content) = FileUtils::read_file_to_string(&config_path) {
        let full_config: serde_json::Value = serde_json::from_str(&content).unwrap_or_else(|_| serde_json::json!({}));
        if let Ok(mut config) = serde_json::from_str::<AppConfig>(&content) {
            let mut updated_full = full_config.clone();
            if let Some(obj) = updated_full.as_object_mut() {
                if !obj.contains_key("disabled_drivers") {
                    obj.insert("disabled_drivers".to_string(), serde_json::json!([]));
                }
                if !obj.contains_key("max_tokens") {
                    obj.insert("max_tokens".to_string(), serde_json::json!(DEFAULT_MAX_TOKENS));
                }
            }
            let mut global_config = APP_CONFIG.write().await;
            *global_config = config;
        }
    }
    Ok(())
}
pub async fn save_config_to_file() -> Result<(), String> {
    let config_path = get_config_file_path();
    if let Some(parent) = config_path.parent() {
        if !FileUtils::path_exists(parent) {
            let _ = FileUtils::ensure_dir(parent);
        }
    }
    let mut full_config: serde_json::Value = if FileUtils::path_exists(&config_path) {
        let content = FileUtils::read_file_to_string(&config_path).map_err(|e| e.to_string())?;
        serde_json::from_str(&content).unwrap_or_else(|_| serde_json::json!({}))
    } else {
        serde_json::json!({})
    };
    let config = APP_CONFIG.read().await;
    let main_config = serde_json::to_value(&*config).map_err(|e| e.to_string())?;
    if let Some(obj) = full_config.as_object_mut() {
        for (key, value) in main_config.as_object().unwrap() {
            obj.insert(key.clone(), value.clone());
        }
        if !obj.contains_key("disabled_drivers") {
            obj.insert("disabled_drivers".to_string(), serde_json::json!([]));
        }
        if !obj.contains_key("max_tokens") {
            obj.insert("max_tokens".to_string(), serde_json::json!(DEFAULT_MAX_TOKENS));
        }
    }
    let content = serde_json::to_string_pretty(&full_config).map_err(|e| e.to_string())?;
    FileUtils::write_file_string(&config_path, &content).map_err(|e| e.to_string())?;
    Ok(())
}
fn get_config_file_path() -> std::path::PathBuf {
    super::paths::get_settings_dir().join("config.json")
}
#[tauri::command]
pub fn cmd_get_settings_language() -> Result<String, String> {
    let value = crate::commons::get_setting_with_default("language", serde_json::json!("en"))?;
    Ok(value.as_str().unwrap_or("en").to_string())
}
#[tauri::command]
pub fn cmd_save_settings_language(language: String) -> Result<(), String> {
    crate::commons::set_setting("language", serde_json::json!(language))
}
#[tauri::command]
pub fn cmd_get_settings_theme() -> Result<String, String> {
    let value = crate::commons::get_setting_with_default("theme", serde_json::json!("dark"))?;
    Ok(value.as_str().unwrap_or("dark").to_string())
}
#[tauri::command]
pub fn cmd_save_settings_theme(theme: String) -> Result<(), String> {
    crate::commons::set_setting("theme", serde_json::json!(theme))
}
#[tauri::command]
pub async fn cmd_get_max_log_size() -> Result<u64, String> {
    let settings_dir = crate::commands::paths::get_settings_dir();
    let config_path = settings_dir.join("config.json");
    if FileUtils::path_exists(&config_path) {
        let content = FileUtils::read_file_to_string(&config_path).map_err(|e| format!("Failed to read settings config: {}", e))?;
        let full_config: serde_json::Value = serde_json::from_str(&content).unwrap_or_else(|_| serde_json::json!({}));
        if let Some(size) = full_config.get("max_log_size_mb").and_then(|v| v.as_u64()) {
            return Ok(size);
        }
    }
    Ok(500)
}
#[tauri::command]
pub async fn cmd_set_max_log_size(max_size_mb: u64) -> Result<(), String> {
    let settings_dir = crate::commands::paths::get_settings_dir();
    if !FileUtils::path_exists(&settings_dir) {
        FileUtils::ensure_dir(&settings_dir).map_err(|e| format!("Failed to create settings directory: {}", e))?;
    }
    let config_path = settings_dir.join("config.json");
    let mut full_config: serde_json::Value = if FileUtils::path_exists(&config_path) {
        let content = FileUtils::read_file_to_string(&config_path).map_err(|e| format!("Failed to read settings config: {}", e))?;
        serde_json::from_str(&content).unwrap_or_else(|_| serde_json::json!({}))
    } else {
        serde_json::json!({})
    };
    full_config["max_log_size_mb"] = serde_json::json!(max_size_mb);
    let content = serde_json::to_string_pretty(&full_config).map_err(|e| format!("Failed to serialize settings config: {}", e))?;
    FileUtils::write_file_string(&config_path, &content).map_err(|e| format!("Failed to save settings config: {}", e))?;
    let _ = crate::commands::paths::cleanup_old_logs(max_size_mb);
    Ok(())
}
#[tauri::command]
pub async fn cmd_get_max_dialog_size() -> Result<u64, String> {
    let settings_dir = crate::commands::paths::get_settings_dir();
    let config_path = settings_dir.join("config.json");
    if FileUtils::path_exists(&config_path) {
        let content = FileUtils::read_file_to_string(&config_path).map_err(|e| format!("Failed to read settings config: {}", e))?;
        let full_config: serde_json::Value = serde_json::from_str(&content).unwrap_or_else(|_| serde_json::json!({}));
        if let Some(size) = full_config.get("max_dialog_size_mb").and_then(|v| v.as_u64()) {
            return Ok(size);
        }
    }
    Ok(500)
}
#[tauri::command]
pub async fn cmd_set_max_dialog_size(max_size_mb: u64) -> Result<(), String> {
    let settings_dir = crate::commands::paths::get_settings_dir();
    if !FileUtils::path_exists(&settings_dir) {
        FileUtils::ensure_dir(&settings_dir).map_err(|e| format!("Failed to create settings directory: {}", e))?;
    }
    let config_path = settings_dir.join("config.json");
    let mut full_config: serde_json::Value = if FileUtils::path_exists(&config_path) {
        let content = FileUtils::read_file_to_string(&config_path).map_err(|e| format!("Failed to read settings config: {}", e))?;
        serde_json::from_str(&content).unwrap_or_else(|_| serde_json::json!({}))
    } else {
        serde_json::json!({})
    };
    full_config["max_dialog_size_mb"] = serde_json::json!(max_size_mb);
    let content = serde_json::to_string_pretty(&full_config).map_err(|e| format!("Failed to serialize settings config: {}", e))?;
    FileUtils::write_file_string(&config_path, &content).map_err(|e| format!("Failed to save settings config: {}", e))?;
    Ok(())
}
#[tauri::command]
pub fn cmd_get_settings_auto_start() -> Result<bool, String> {
    let value = crate::commons::get_setting_with_default("auto_start", serde_json::json!(false))?;
    Ok(value.as_bool().unwrap_or(false))
}
#[tauri::command]
pub fn cmd_save_settings_auto_start(enabled: bool) -> Result<(), String> {
    crate::commons::set_setting("auto_start", serde_json::json!(enabled))
}
