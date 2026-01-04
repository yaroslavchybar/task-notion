mod notion;

use notion::{NotionManager, Task, Counts};
use tauri::{AppHandle, Manager, State, WebviewWindowBuilder, WebviewUrl};
use tokio::sync::Mutex;
use tokio::time::{sleep, Duration};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

struct NotionState {
    manager: Mutex<Option<NotionManager>>,
}

#[derive(Serialize, Deserialize, Default)]
struct AppSettings {
    notion_token: String,
    notion_database_id: String,
    launch_on_startup: bool,
    window_x: Option<f64>,
    window_y: Option<f64>,
}

fn get_settings_path(app: &AppHandle) -> Result<PathBuf, String> {
    let config_dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&config_dir).map_err(|e| e.to_string())?;
    Ok(config_dir.join("settings.json"))
}

#[tauri::command]
async fn get_settings(app: AppHandle) -> Result<AppSettings, String> {
    let path = get_settings_path(&app)?;
    if path.exists() {
        let data = fs::read_to_string(path).map_err(|e| e.to_string())?;
        let settings: AppSettings = serde_json::from_str(&data).unwrap_or_default();
        Ok(settings)
    } else {
        Ok(AppSettings::default())
    }
}

#[tauri::command]
async fn save_settings(
    app: AppHandle,
    state: State<'_, NotionState>,
    settings: AppSettings,
) -> Result<(), String> {
    let path = get_settings_path(&app)?;
    let data = serde_json::to_string_pretty(&settings).map_err(|e| e.to_string())?;
    fs::write(path, data).map_err(|e| e.to_string())?;

    // Auto-configure backend
    let mut manager = state.manager.lock().await;
    *manager = Some(NotionManager::new(settings.notion_token.clone(), settings.notion_database_id.clone()));

    // TODO: Handle autostart logic if needed
    Ok(())
}

#[tauri::command]
async fn save_window_position(
    app: AppHandle,
    x: f64,
    y: f64,
) -> Result<(), String> {
    let path = get_settings_path(&app)?;
    let mut settings = if path.exists() {
        let data = fs::read_to_string(&path).map_err(|e| e.to_string())?;
        serde_json::from_str::<AppSettings>(&data).unwrap_or_default()
    } else {
        AppSettings::default()
    };

    settings.window_x = Some(x);
    settings.window_y = Some(y);

    let data = serde_json::to_string_pretty(&settings).map_err(|e| e.to_string())?;
    fs::write(path, data).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
async fn configure_notion(
    state: State<'_, NotionState>,
    token: String,
    database_id: String,
) -> Result<(), String> {
    let mut manager = state.manager.lock().await;
    *manager = Some(NotionManager::new(token, database_id));
    Ok(())
}
// ... existing commands ...
#[tauri::command]
async fn notion_get_tasks(
    state: State<'_, NotionState>,
    filter: String,
) -> Result<Vec<Task>, String> {
    let manager_guard = state.manager.lock().await;
    if let Some(manager) = &*manager_guard {
        manager.get_tasks(&filter).await
    } else {
        Err("Notion client not configured".to_string())
    }
}

#[tauri::command]
async fn notion_create_task(
    state: State<'_, NotionState>,
    title: String,
) -> Result<Task, String> {
    let manager_guard = state.manager.lock().await;
    if let Some(manager) = &*manager_guard {
        manager.create_task(&title).await
    } else {
        Err("Notion client not configured".to_string())
    }
}

#[tauri::command]
async fn notion_update_task(
    state: State<'_, NotionState>,
    task_id: String,
    updates: serde_json::Value,
) -> Result<bool, String> {
    let manager_guard = state.manager.lock().await;
    if let Some(manager) = &*manager_guard {
        manager.update_task(&task_id, updates).await
    } else {
        Err("Notion client not configured".to_string())
    }
}

#[tauri::command]
async fn notion_complete_task(
    state: State<'_, NotionState>,
    task_id: String,
) -> Result<bool, String> {
    let manager_guard = state.manager.lock().await;
    if let Some(manager) = &*manager_guard {
        manager.complete_task(&task_id).await
    } else {
        Err("Notion client not configured".to_string())
    }
}

#[tauri::command]
async fn notion_get_counts(state: State<'_, NotionState>) -> Result<Counts, String> {
    let manager_guard = state.manager.lock().await;
    if let Some(manager) = &*manager_guard {
        manager.get_counts().await
    } else {
        Err("Notion client not configured".to_string())
    }
}

#[tauri::command]
async fn toggle_expand(window: tauri::Window, expanded: bool, content_height: Option<f64>) -> Result<(), String> {
    let target_height = if expanded {
        content_height.unwrap_or(400.0) // Use provided height or default to 400
    } else {
        64.0
    };
    
    window.set_size(tauri::Size::Logical(tauri::LogicalSize {
        width: 420.0,
        height: target_height,
    })).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
async fn minimize_app(window: tauri::Window) -> Result<(), String> {
    window.minimize().map_err(|e| e.to_string())
}

#[tauri::command]
async fn close_app(app: AppHandle) {
    app.exit(0);
}

#[tauri::command]
async fn open_settings(app: AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("settings") {
        window.set_focus().map_err(|e| e.to_string())?;
        return Ok(());
    }

    let _win = WebviewWindowBuilder::new(
        &app,
        "settings",
        WebviewUrl::App("settings.html".into()),
    )
    .title("Settings")
    .inner_size(400.0, 520.0)
    .resizable(false)
    .decorations(false)
    //.transparent(false) // Settings might not be transparent
    .build()
    .map_err(|e| e.to_string())?;
    
    // Fix drag issue in settings by using a custom drag region handler if needed, 
    // but Tauri handles data-tauri-drag-region natively or CSS app-region: drag works too.
    Ok(())
}

#[tauri::command]
async fn open_snooze(app: AppHandle, x: f64, y: f64) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("snooze") {
        let _ = window.set_position(tauri::Position::Physical(tauri::PhysicalPosition {
            x: x as i32,
            y: y as i32,
        }));
        window.show().and_then(|_| window.set_focus()).map_err(|e| e.to_string())?;
        return Ok(());
    }

    let win = WebviewWindowBuilder::new(&app, "snooze", WebviewUrl::App("snooze.html".into()))
        .title("Snooze")
        .inner_size(240.0, 240.0)
        .resizable(false)
        .decorations(false)
        .always_on_top(true)
        .transparent(true)
        .shadow(false)
        .build()
        .map_err(|e| e.to_string())?;

    let _ = win.set_position(tauri::Position::Physical(tauri::PhysicalPosition {
        x: x as i32,
        y: y as i32,
    }));

    Ok(())
}

#[tauri::command]
async fn close_settings_window(app: AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("settings") {
        window.close().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
async fn close_snooze_window(app: AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("snooze") {
        window.close().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
async fn hide_main_for(app: AppHandle, duration_ms: u64) -> Result<(), String> {
    let window = app.get_webview_window("main").ok_or("Main window not found")?;
    window.hide().map_err(|e| e.to_string())?;

    let app_handle = app.clone();
    tauri::async_runtime::spawn(async move {
        sleep(Duration::from_millis(duration_ms)).await;
        if let Some(window) = app_handle.get_webview_window("main") {
            let _ = window.show().and_then(|_| window.set_focus());
        }
    });

    Ok(())
}

#[tauri::command]
async fn toggle_main_visibility(app: AppHandle) -> Result<bool, String> {
    let window = app.get_webview_window("main").ok_or("Main window not found")?;
    let visible = window.is_visible().map_err(|e| e.to_string())?;
    if visible {
        window.hide().map_err(|e| e.to_string())?;
        Ok(false)
    } else {
        window.show().and_then(|_| window.set_focus()).map_err(|e| e.to_string())?;
        Ok(true)
    }
}

#[tauri::command]
async fn start_dragging(window: tauri::Window) -> Result<(), String> {
    window.start_dragging().map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_shell::init())
    .plugin(tauri_plugin_store::Builder::default().build())
    .manage(NotionState {
        manager: Mutex::new(None),
    })
    .invoke_handler(tauri::generate_handler![
        configure_notion,
        notion_get_tasks,
        notion_create_task,
        notion_update_task,
        notion_complete_task,
        notion_get_counts,
        toggle_expand,
        minimize_app,
        close_app,
        open_settings,
        close_settings_window,
        open_snooze,
        close_snooze_window,
        hide_main_for,
        toggle_main_visibility,
        start_dragging,
        get_settings,
        save_settings,
        save_window_position
    ])
    .setup(|app| {
        // System Tray Setup
        use tauri::menu::{Menu, MenuItem};
        use tauri::tray::{TrayIconBuilder, TrayIconEvent};

        let quit_i = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
        let show_i = MenuItem::with_id(app, "show", "Show/Hide", true, None::<&str>)?;
        let menu = Menu::with_items(app, &[&show_i, &quit_i])?;

        let _tray = TrayIconBuilder::new()
            .icon(app.default_window_icon().unwrap().clone())
            .menu(&menu)
            .on_menu_event(|app, event| {
                match event.id.as_ref() {
                    "quit" => app.exit(0),
                    "show" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = if window.is_visible().unwrap_or(false) {
                                window.hide()
                            } else {
                                window.show().and_then(|_| window.set_focus())
                            };
                        }
                    }
                    _ => {}
                }
            })
            .on_tray_icon_event(|tray, event| {
                if let TrayIconEvent::Click { .. } = event {
                    let app = tray.app_handle();
                    if let Some(window) = app.get_webview_window("main") {
                        let _ = if window.is_visible().unwrap_or(false) {
                            window.hide()
                        } else {
                            window.show().and_then(|_| window.set_focus())
                        };
                    }
                }
            })
            .build(app)?;

        #[cfg(desktop)]
        {
            use tauri_plugin_global_shortcut::{Code, Modifiers, ShortcutState};
            app.handle().plugin(
                tauri_plugin_global_shortcut::Builder::new()
                    .with_shortcuts(["ctrl+alt+h"])? 
                    .with_handler(|app, shortcut, event| {
                        if event.state != ShortcutState::Pressed {
                            return;
                        }
                        if shortcut.matches(Modifiers::CONTROL | Modifiers::ALT, Code::KeyH) {
                            if let Some(window) = app.get_webview_window("main") {
                                let _ = if window.is_visible().unwrap_or(false) {
                                    window.hide()
                                } else {
                                    window.show().and_then(|_| window.set_focus())
                                };
                            }
                        }
                    })
                    .build(),
            )?;
        }

      if cfg!(debug_assertions) {
        // Log plugin might be useful but removing for brevity if not installed via cargo add tauri-plugin-log
        // app.handle().plugin(tauri_plugin_log::Builder::default().build())?; 
      }
      
      // Auto-load settings
      let settings_path = get_settings_path(app.handle()).unwrap_or_default();
      if settings_path.exists() {
         if let Ok(data) = fs::read_to_string(settings_path) {
             if let Ok(settings) = serde_json::from_str::<AppSettings>(&data) {
                 if !settings.notion_token.is_empty() && !settings.notion_database_id.is_empty() {
                    let state = app.state::<NotionState>();
                    let mut manager = state.manager.blocking_lock();
                    *manager = Some(NotionManager::new(settings.notion_token, settings.notion_database_id));
                 }
                 
                 // Restore window position
                 if let (Some(x), Some(y)) = (settings.window_x, settings.window_y) {
                     if let Some(window) = app.get_webview_window("main") {
                         let _ = window.set_position(tauri::Position::Physical(tauri::PhysicalPosition {
                             x: x as i32,
                             y: y as i32,
                         }));
                     }
                 }
             }
         }
      }
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}
