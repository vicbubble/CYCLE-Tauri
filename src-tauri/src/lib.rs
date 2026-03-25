use std::mem;
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
use windows_sys::Win32::System::SystemInformation::GetTickCount;
use tauri::{
    Manager, 
    AppHandle, 
    tray::{TrayIconBuilder, TrayIconEvent, MouseButton, MouseButtonState},
    path::BaseDirectory
};
use serde::{Serialize, Deserialize};
use std::fs;

#[derive(Serialize, Deserialize, Clone)]
pub struct LogEntry {
    time: String,
    duration: String,
    label: String,
}

#[tauri::command]
fn get_idle_time() -> u32 {
    let mut last_input_info: LASTINPUTINFO = unsafe { mem::zeroed() };
    last_input_info.cbSize = mem::size_of::<LASTINPUTINFO>() as u32;

    unsafe {
        if GetLastInputInfo(&mut last_input_info) != 0 {
            let now = GetTickCount();
            if now > last_input_info.dwTime {
                (now - last_input_info.dwTime) / 1000
            } else {
                0
            }
        } else {
            0
        }
    }
}

#[tauri::command]
fn update_tray_tooltip(app: AppHandle, title: String) {
    if let Some(tray) = app.tray_by_id("main") {
        let _ = tray.set_tooltip(Some(format!("CYCLE: {}", title)));
    }
}

#[tauri::command]
fn save_log(app: AppHandle, entries: Vec<LogEntry>) -> Result<(), String> {
    let path = app.path().resolve("SessionLog.json", BaseDirectory::AppData)
        .map_err(|e| e.to_string())?;
    
    // Create directory if not exists
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }

    let json = serde_json::to_string(&entries).map_err(|e| e.to_string())?;
    fs::write(path, json).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn load_log(app: AppHandle) -> Result<Vec<LogEntry>, String> {
    let path = app.path().resolve("SessionLog.json", BaseDirectory::AppData)
        .map_err(|e| e.to_string())?;
    
    if !path.exists() {
        return Ok(Vec::new());
    }

    let json = fs::read_to_string(path).map_err(|e| e.to_string())?;
    let entries = serde_json::from_str(&json).map_err(|e| e.to_string())?;
    Ok(entries)
}

#[tauri::command]
fn force_window_to_front(window: tauri::Window) {
    let _ = window.unminimize();
    let _ = window.show();
    let _ = window.set_focus();
    let _ = window.set_always_on_top(true);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let _ = TrayIconBuilder::with_id("main")
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("CYCLE: Ready")
                .on_tray_icon_event(|tray, event| {
                    match event {
                        TrayIconEvent::Click {
                            button: MouseButton::Left,
                            button_state: MouseButtonState::Up,
                            ..
                        } => {
                            let app = tray.app_handle();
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
                .build(app)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_idle_time, 
            update_tray_tooltip,
            save_log,
            load_log,
            force_window_to_front
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
