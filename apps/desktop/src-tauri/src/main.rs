#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod sidecar;

use base64::Engine as _;
use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use std::time::Instant;
use tauri::{Manager, RunEvent, State};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
use tauri_plugin_shell::process::CommandChild;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopConfig {
    pub api_base: String,
    pub token: String,
    pub platform: String,
    pub version: String,
}

#[derive(Default)]
pub struct DesktopState {
    config: Mutex<Option<DesktopConfig>>,
    child: Mutex<Option<CommandChild>>,
    quit_dialog_open: Mutex<bool>,
}

#[tauri::command]
fn desktop_config(state: State<'_, DesktopState>) -> Result<DesktopConfig, String> {
    state
        .config
        .lock()
        .map_err(|_| "桌面状态锁失败".to_string())?
        .clone()
        .ok_or_else(|| "服务尚未就绪".to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct TextFile {
    name: String,
    source: String,
    last_modified: u64,
}

#[tauri::command]
fn save_file(path: String, contents: Vec<u8>) -> Result<(), String> {
    std::fs::write(path, contents).map_err(|error| error.to_string())
}

#[tauri::command]
fn read_text_file(path: String) -> Result<TextFile, String> {
    let metadata = std::fs::metadata(&path).map_err(|error| error.to_string())?;
    if !metadata.is_file() || metadata.len() > 2 * 1024 * 1024 {
        return Err("请选择不超过 2 MB 的 .ts 文件".to_string());
    }
    let name = std::path::Path::new(&path)
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("provider.ts")
        .to_string();
    let source = std::fs::read_to_string(&path).map_err(|error| error.to_string())?;
    let last_modified = metadata
        .modified()
        .ok()
        .and_then(|value| value.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|value| value.as_millis() as u64)
        .unwrap_or_default();
    Ok(TextFile { name, source, last_modified })
}

#[tauri::command]
fn set_app_icon(app: tauri::AppHandle, png: String) -> Result<(), String> {
    const PNG_PREFIX: &str = "data:image/png;base64,";
    if png.len() > 4 * 1024 * 1024 {
        return Err("图标数据过大".to_string());
    }
    let encoded = png.strip_prefix(PNG_PREFIX).ok_or("图标格式无效")?;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(encoded)
        .map_err(|_| "图标数据无效".to_string())?;
    #[cfg(target_os = "macos")]
    {
        use objc2::AnyThread;
        use objc2::MainThreadMarker;
        use objc2_app_kit::{NSApplication, NSImage};
        use objc2_foundation::NSData;
        app.run_on_main_thread(move || {
            let Some(marker) = MainThreadMarker::new() else {
                return;
            };
            let data = NSData::with_bytes(&bytes);
            let Some(image) = NSImage::initWithData(NSImage::alloc(), &data) else {
                return;
            };
            let application = NSApplication::sharedApplication(marker);
            unsafe { application.setApplicationIconImage(Some(&image)) };
        })
        .map_err(|error| error.to_string())?;
    }
    #[cfg(not(target_os = "macos"))]
    {
        let icon = tauri::image::Image::from_bytes(&bytes).map_err(|error| error.to_string())?;
        if let Some(window) = app.get_webview_window("main") {
            window.set_icon(icon).map_err(|error| error.to_string())?;
        }
    }
    Ok(())
}

#[tauri::command]
fn open_devtools(app: tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        window.open_devtools();
    }
}

#[tauri::command]
fn restart_app(app: tauri::AppHandle) {
    sidecar::log(&app, "前端请求重启应用");
    app.restart();
}

#[tauri::command]
fn log_desktop_error(app: tauri::AppHandle, message: String) {
    sidecar::log(&app, &format!("前端启动失败：{message}"));
}

#[tauri::command]
fn open_desktop_logs(app: tauri::AppHandle) -> Result<String, String> {
    let directory = sidecar::data_directory(&app).join("logs");
    std::fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
    #[cfg(target_os = "macos")]
    let program = "open";
    #[cfg(target_os = "windows")]
    let program = "explorer";
    #[cfg(all(unix, not(target_os = "macos")))]
    let program = "xdg-open";
    std::process::Command::new(program)
        .arg(&directory)
        .spawn()
        .map_err(|error| error.to_string())?;
    Ok(directory.to_string_lossy().into_owned())
}

#[tauri::command]
fn app_ready(app: tauri::AppHandle, timings: Option<FrontendStartupTimings>) {
    eprintln!("[vidora] app_ready");
    let shown = if let Some(main) = app.get_webview_window("main") {
        let shown = main.show().is_ok();
        let _ = main.set_focus();
        shown
    } else {
        false
    };
    if let Some(splash) = app.get_webview_window("splash") {
        let _ = splash.close();
        if let Some(timings) = timings.filter(|_| shown) {
            let elapsed = sidecar::startup_ms(&app);
            // ACT: WebView 内各阶段从本次页面导航开始计时；桌面总耗时从 Rust 入口计时。
            let message = format!(
                "[启动] 首页就绪：desktop_ms={elapsed} web_entry_ms={} api_ready_ms={} mounted_ms={} web_ready_ms={}",
                timings.web_entry_ms, timings.api_ready_ms, timings.mounted_ms, timings.web_ready_ms,
            );
            tauri::async_runtime::spawn_blocking(move || sidecar::log(&app, &message));
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct FrontendStartupTimings {
    web_entry_ms: u64,
    api_ready_ms: u64,
    mounted_ms: u64,
    web_ready_ms: u64,
}

fn startup_animation_enabled(app: &tauri::AppHandle) -> bool {
    let path = sidecar::data_directory(app).join("settings.json");
    let Ok(contents) = std::fs::read_to_string(path) else { return true };
    let Ok(settings) = serde_json::from_str::<serde_json::Value>(&contents) else { return true };
    settings.pointer("/settings/ui/startupAnimation").and_then(|value| value.as_bool()).unwrap_or(true)
}

fn main() {
    let startup_clock = sidecar::StartupClock(Instant::now());
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_deep_link::init())
        .manage(DesktopState::default())
        .manage(startup_clock)
        .invoke_handler(tauri::generate_handler![desktop_config, save_file, read_text_file, set_app_icon, open_devtools, app_ready, restart_app, log_desktop_error, open_desktop_logs])
        .setup(|app| {
            if startup_animation_enabled(app.handle()) {
                let splash = tauri::WebviewWindowBuilder::new(
                    app,
                    "splash",
                    tauri::WebviewUrl::App("splash.html".into()),
                )
                .title("Vidora")
                .inner_size(520.0, 320.0)
                .decorations(false)
                .transparent(true)
                .shadow(false)
                .resizable(false)
                .center()
                .build()?;
                let _ = splash.show();
            }
            sidecar::spawn(app.handle().clone());
            Ok(())
        });

    #[cfg(not(debug_assertions))]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.show();
            let _ = window.set_focus();
        }
    }));

    let app = builder
        .build(tauri::generate_context!())
        .expect("failed to build Vidora");

    // ACT: 正常退出走 RunEvent；SIGINT/SIGTERM 需要显式清理 sidecar，避免留下 Bun 子进程。
    let signal_handle = app.handle().clone();
    ctrlc::set_handler(move || {
        let state = signal_handle.state::<DesktopState>();
        if let Ok(mut child) = state.child.lock() {
            if let Some(child) = child.take() {
                let _ = child.kill();
            }
        }
        std::process::exit(0);
    })
    .ok();

    app.run(|app_handle, event| {
        if let RunEvent::WindowEvent { label, event, .. } = &event {
            if label == "main" {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    // ACT: 使用原生确认框，避免 WebView 未监听事件时关闭按钮无响应。
                    api.prevent_close();
                    let state = app_handle.state::<DesktopState>();
                    let mut open = state.quit_dialog_open.lock().unwrap_or_else(|value| value.into_inner());
                    if *open {
                        return;
                    }
                    *open = true;
                    drop(open);
                    let app = app_handle.clone();
                    app.dialog()
                        .message("退出后，正在运行的任务将被中断。确定要退出吗？")
                        .title("退出 Vidora")
                        .buttons(MessageDialogButtons::OkCancelCustom("退出".to_string(), "取消".to_string()))
                        .show(move |confirmed| {
                            let state = app.state::<DesktopState>();
                            if let Ok(mut open) = state.quit_dialog_open.lock() {
                                *open = false;
                            }
                            if !confirmed {
                                return;
                            }
                            if let Ok(mut child) = state.child.lock() {
                                if let Some(child) = child.take() {
                                    let _ = child.kill();
                                }
                            }
                            app.exit(0);
                        });
                }
            }
        }
        // ACT: macOS 从 Dock 退出可能直接发出 Exit，跳过 ExitRequested。
        if matches!(event, RunEvent::ExitRequested { .. } | RunEvent::Exit) {
            let state = app_handle.state::<DesktopState>();
            if let Ok(mut child) = state.child.lock() {
                if let Some(child) = child.take() {
                    if let Err(error) = child.kill() {
                        sidecar::log(app_handle, &format!("停止 sidecar 失败：{error}"));
                    }
                }
            };
        }
    });
}
