use crate::commands::{load_config_from_file, write_log, APP_CONFIG};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::HashMap;
use std::sync::Arc;
use tauri::{Emitter, State};
use tokio::sync::Mutex;
use uuid::Uuid;
#[derive(Debug, Clone, Serialize, Deserialize)]
struct StoredTask {
    pub id: String,
    pub session_id: String,
    pub input: String,
    pub status: String,
    pub steps: Vec<StoredStep>,
    pub final_output: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
struct StoredStep {
    pub step_index: usize,
    pub step_name: String,
    pub status: String,
    pub output: Option<String>,
    pub error: Option<String>,
}
#[derive(Clone)]
pub struct AppState {
    pub language: Arc<Mutex<String>>,
    pub tasks: Arc<Mutex<HashMap<String, StoredTask>>>,
    pub material_preview_data: Arc<Mutex<Option<serde_json::Value>>>,
}
impl AppState {
    pub fn new() -> Self {
        Self { language: Arc::new(Mutex::new("en".to_string())), tasks: Arc::new(Mutex::new(HashMap::new())), material_preview_data: Arc::new(Mutex::new(None)) }
    }
    pub async fn set_material_preview_data(&self, data: serde_json::Value) {
        let mut guard = self.material_preview_data.lock().await;
        *guard = Some(data);
    }
    pub async fn get_material_preview_data(&self) -> Option<serde_json::Value> {
        self.material_preview_data.lock().await.clone()
    }
    pub async fn clear_material_preview_data(&self) {
        let mut guard = self.material_preview_data.lock().await;
        *guard = None;
    }
    pub async fn set_language(&self, lang: String) {
        let mut language = self.language.lock().await;
        *language = lang;
    }
    pub async fn get_language(&self) -> String {
        self.language.lock().await.clone()
    }
    pub async fn create_task(&self, task_id: String, session_id: String, user_input: String) {
        let now = chrono::Local::now().to_rfc3339();
        let task = StoredTask { id: task_id.clone(), session_id, input: user_input, status: "pending".to_string(), steps: vec![], final_output: None, created_at: now.clone(), updated_at: now };
        let mut tasks = self.tasks.lock().await;
        tasks.insert(task_id, task);
    }
    pub async fn update_task_status(&self, task_id: &str, status: &str) {
        let mut tasks = self.tasks.lock().await;
        if let Some(task) = tasks.get_mut(task_id) {
            task.status = status.to_string();
            task.updated_at = chrono::Local::now().to_rfc3339();
        }
    }
    pub async fn add_task_step(&self, task_id: &str, step_index: usize, step_name: &str, status: &str, output: Option<String>, error: Option<String>) {
        let mut tasks = self.tasks.lock().await;
        if let Some(task) = tasks.get_mut(task_id) {
            task.steps.push(StoredStep { step_index, step_name: step_name.to_string(), status: status.to_string(), output, error });
            task.updated_at = chrono::Local::now().to_rfc3339();
        }
    }
    pub async fn complete_task(&self, task_id: &str, final_output: &str) {
        let mut tasks = self.tasks.lock().await;
        if let Some(task) = tasks.get_mut(task_id) {
            task.status = "completed".to_string();
            task.final_output = Some(final_output.to_string());
            task.updated_at = chrono::Local::now().to_rfc3339();
        }
    }
    pub async fn fail_task(&self, task_id: &str, error: &str) {
        let mut tasks = self.tasks.lock().await;
        if let Some(task) = tasks.get_mut(task_id) {
            task.status = "failed".to_string();
            task.final_output = Some(error.to_string());
            task.updated_at = chrono::Local::now().to_rfc3339();
        }
    }
}
