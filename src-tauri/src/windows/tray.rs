use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem, Submenu},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, Runtime, WebviewWindow, WebviewWindowBuilder, WindowEvent,
};
pub(crate) struct TrayManager;
use crate::commons::FileUtils;
use crate::windows::{WindowIdentifier, WindowType};
use once_cell::sync::Lazy;
use std::sync::Mutex;
static LLM_HEALTH_CACHE: Lazy<Mutex<std::collections::HashMap<String, bool>>> = Lazy::new(|| Mutex::new(std::collections::HashMap::new()));
const TRAY_MENU_WIDTH: f64 = 200.0;
const TRAY_MENU_HEIGHT: f64 = 115.0;
impl TrayManager {
    pub fn setup<R: Runtime>(app: &tauri::App<R>) -> Result<(), Box<dyn std::error::Error>> {
        let app_handle = app.app_handle().clone();
        let app_handle_for_events = app_handle.clone();
        let empty_menu = Menu::new(app)?;
        let _tray = TrayIconBuilder::with_id("main_tray")
            .icon(app.default_window_icon().unwrap().clone())
            .menu(&empty_menu)
            .menu_on_left_click(false)
            .on_tray_icon_event(move |_tray, event| match event {
                TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } => {
                    Self::toggle_window(&app_handle_for_events);
                }
                TrayIconEvent::Click { button: MouseButton::Right, button_state: MouseButtonState::Up, position, .. } => {
                    let _ = Self::show_tray_window(&app_handle_for_events, position.x, position.y);
                }
                _ => {}
            })
            .build(app)?;
        let _ = Self::ensure_tray_window_precreated(&app_handle);
        let _ = crate::windows::SubmenuManager::precreate_submenu_window(&app_handle);
        Ok(())
    }
    /// Create the tray webview window once (hidden, off-screen).
    fn ensure_tray_window_precreated<R: Runtime>(app_handle: &AppHandle<R>) -> Result<(), Box<dyn std::error::Error>> {
        let window_label = format!("{}", WindowIdentifier::Tray);
        if app_handle.get_webview_window(&window_label).is_some() {
            return Ok(());
        }
        let url_type = format!("{}", WindowType::Tray);
        let window = WebviewWindowBuilder::new(app_handle, &window_label, tauri::WebviewUrl::App(format!("index.html?type={}", url_type).into()))
            .title("")
            .inner_size(TRAY_MENU_WIDTH, TRAY_MENU_HEIGHT)
            // Start far off-screen so nothing flashes on launch.
            .position(-10000.0, -10000.0)
            .decorations(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .focused(false)
            .resizable(false)
            .transparent(true)
            .shadow(false)
            .visible(false)
            .build()?;
        let window_clone = window.clone();
        let app_handle_clone = app_handle.clone();
        window.on_window_event(move |event| {
            if let WindowEvent::Focused(false) = event {
                let submenu_label = format!("{}", WindowIdentifier::TraySubmenu);
                let app = app_handle_clone.clone();
                let window = window_clone.clone();
                tauri::async_runtime::spawn(async move {
                    tokio::time::sleep(tokio::time::Duration::from_millis(120)).await;
                    let submenu = app.get_webview_window(&submenu_label);
                    // Hide only when the submenu is not visible (or missing).
                    let submenu_visible = submenu.as_ref().map(|w| w.is_visible().unwrap_or(false)).unwrap_or(false);
                    if !submenu_visible {
                        let _ = window.hide();
                    }
                });
            }
        });
        Ok(())
    }
    /// Reposition the pre-created tray window next to the icon and show it.
    fn show_tray_window<R: Runtime>(app_handle: &AppHandle<R>, icon_physical_x: f64, icon_physical_y: f64) -> Result<(), Box<dyn std::error::Error>> {
        let window_label = format!("{}", WindowIdentifier::Tray);
        // Defensive: if the window was somehow destroyed, recreate it.
        if app_handle.get_webview_window(&window_label).is_none() {
            Self::ensure_tray_window_precreated(app_handle)?;
        }
        let (pos_x, pos_y) = Self::calculate_window_position(app_handle, icon_physical_x, icon_physical_y, TRAY_MENU_WIDTH, TRAY_MENU_HEIGHT)?;
        if let Some(window) = app_handle.get_webview_window(&window_label) {
            let _ = window.set_position(tauri::LogicalPosition::new(pos_x, pos_y));
            let _ = window.show();
            let _ = window.set_focus();
            let _ = window.emit("tray-opened", ());
        }
        Ok(())
    }
    /// Place the tray popover next to the tray icon.
    fn calculate_window_position<R: Runtime>(app_handle: &AppHandle<R>, icon_physical_x: f64, icon_physical_y: f64, menu_width: f64, menu_height: f64) -> Result<(f64, f64), Box<dyn std::error::Error>> {
        let monitor = match app_handle.primary_monitor()? {
            Some(m) => m,
            None => {
                return Ok((icon_physical_x, icon_physical_y));
            }
        };
        let scale = monitor.scale_factor();
        // Convert icon physical position -> logical, top-left origin.
        let icon_x = icon_physical_x / scale;
        let icon_y = icon_physical_y / scale;
        let screen_width = monitor.size().width as f64 / scale;
        let screen_height = monitor.size().height as f64 / scale;
        let monitor_x = monitor.position().x as f64 / scale;
        let monitor_y = monitor.position().y as f64 / scale;
        let screen_left = monitor_x;
        let screen_right = monitor_x + screen_width;
        let screen_top = monitor_y;
        let screen_bottom = monitor_y + screen_height;
        let mut pos_x = icon_x - menu_width + 30.0;
        let mut pos_y = icon_y + 8.0;
        // If it overflows the bottom, open upward instead.
        if pos_y + menu_height > screen_bottom {
            pos_y = icon_y - menu_height - 8.0;
        }
        // If it overflows the right, shift left.
        if pos_x + menu_width > screen_right {
            pos_x = screen_right - menu_width;
        }
        // Clamp to the visible frame.
        if pos_x < screen_left {
            pos_x = screen_left;
        }
        if pos_y < screen_top {
            pos_y = screen_top;
        }
        Ok((pos_x, pos_y))
    }
    fn toggle_window<R: Runtime>(app_handle: &AppHandle<R>) {
        if let Some(window) = app_handle.get_webview_window("main") {
            if window.is_visible().unwrap_or(false) {
                let _ = window.hide();
            } else {
                let _ = window.show();
                let _ = window.set_focus();
            }
        }
    }
    fn ensure_window_and_emit<R: Runtime>(app_handle: &AppHandle<R>, event: &str) {
        if let Some(window) = app_handle.get_webview_window("main") {
            if !window.is_visible().unwrap_or(false) {
                let _ = window.show();
            }
            let _ = window.set_focus();
        }
        let _ = app_handle.emit(event, ());
    }
    fn new_session<R: Runtime>(app_handle: &AppHandle<R>) {
        Self::ensure_window_and_emit(app_handle, "new-session");
    }
    fn open_llm_config<R: Runtime>(app_handle: &AppHandle<R>) {
        Self::ensure_window_and_emit(app_handle, "open-llm-config");
    }
    fn open_skills_market<R: Runtime>(app_handle: &AppHandle<R>) {
        Self::ensure_window_and_emit(app_handle, "open-skills-market");
    }
    fn open_history<R: Runtime>(app_handle: &AppHandle<R>) {
        Self::ensure_window_and_emit(app_handle, "open-history");
    }
    fn open_favorites<R: Runtime>(app_handle: &AppHandle<R>) {
        Self::ensure_window_and_emit(app_handle, "open-favorites");
    }
    fn open_scheduled_tasks<R: Runtime>(app_handle: &AppHandle<R>) {
        Self::ensure_window_and_emit(app_handle, "open-scheduled-tasks");
    }
    fn open_settings<R: Runtime>(app_handle: &AppHandle<R>) {
        Self::ensure_window_and_emit(app_handle, "open-settings");
    }
    fn check_updates<R: Runtime>(app_handle: &AppHandle<R>) {
        Self::ensure_window_and_emit(app_handle, "check-updates");
    }
    fn about<R: Runtime>(app_handle: &AppHandle<R>) {
        Self::ensure_window_and_emit(app_handle, "show-about");
    }
    #[cfg(target_os = "windows")]
    fn open_path(path: &std::path::Path) {
        let _ = crate::commons::hidden_cmd("explorer").arg(path).spawn();
    }
    #[cfg(target_os = "macos")]
    fn open_path(path: &std::path::Path) {
        let _ = crate::commons::hidden_cmd("open").arg(path).spawn();
    }
    #[cfg(target_os = "linux")]
    fn open_path(path: &std::path::Path) {
        let _ = crate::commons::hidden_cmd("xdg-open").arg(path).spawn();
    }
}
