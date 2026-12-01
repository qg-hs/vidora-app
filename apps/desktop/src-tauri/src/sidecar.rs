use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_shell::process::CommandEvent;
use tauri_plugin_shell::ShellExt;
use tauri_plugin_dialog::DialogExt;
use uuid::Uuid;

use crate::{DesktopConfig, DesktopState};

pub struct StartupClock(pub Instant);

pub fn startup_ms(app: &AppHandle) -> u128 {
    app.state::<StartupClock>().0.elapsed().as_millis()
}

fn timestamp() -> String {
    let seconds = SystemTime::now().duration_since(UNIX_EPOCH).map(|value| value.as_secs()).unwrap_or_default();
    format!("[{seconds}]")
}

pub fn data_directory(app: &AppHandle) -> PathBuf {
    if let Ok(value) = std::env::var("VIDORA_DATA_DIR") {
        return PathBuf::from(value);
    }
    if cfg!(debug_assertions) {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../vidoraData")
    } else {
        app.path()
            .app_data_dir()
            .map(|path| path.join("vidoraData"))
            .unwrap_or_else(|_| PathBuf::from("vidoraData"))
    }
}

pub fn log_path(app: &AppHandle) -> PathBuf {
    data_directory(app).join("logs/desktop.log")
}

pub fn log(app: &AppHandle, message: &str) {
    append_log(&log_path(app), message);
}

fn append_log(path: &Path, message: &str) {
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(metadata) = fs::metadata(path) {
        if metadata.len() > 5 * 1024 * 1024 {
            let _ = fs::rename(path, path.with_extension("log.1"));
        }
    }
    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(path) {
        let _ = writeln!(file, "{} {message}", timestamp());
    }
}

fn report_failure(app: &AppHandle, log_path: &Path, message: &str) {
    append_log(log_path, message);
    eprintln!("[vidora] {message}");
    let _ = app.emit("desktop-server-error", message);
    let app = app.clone();
    let message = message.to_string();
    let _ = app.clone().run_on_main_thread(move || {
        app.dialog()
            .message(message)
            .title("Vidora 启动失败")
            .blocking_show();
    });
}

pub fn spawn(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let token = format!(
            "{}{}",
            Uuid::new_v4().simple(),
            Uuid::new_v4().simple()
        );
        let port = std::env::var("VIDORA_SERVER_PORT").unwrap_or_else(|_| "0".to_string());
        let data_dir = data_directory(&app).to_string_lossy().into_owned();
        let log_path: PathBuf = Path::new(&data_dir).join("logs/desktop.log");
        append_log(&log_path, &format!("启动 sidecar：port={port} data_dir={data_dir}"));
        let shell = app.shell();
        let command = if cfg!(debug_assertions) {
            shell
                .command("bun")
                .current_dir(Path::new(env!("CARGO_MANIFEST_DIR")).join("../../.."))
                .env("NODE_ENV", "dev")
                .args(["--watch", "apps/server/src/index.ts"])
        } else {
            let entry = app
                .path()
                .resource_dir()
                .map(|path| path.join("build/server/index.js"))
                .unwrap_or_else(|_| Path::new("build/server/index.js").to_path_buf());
            append_log(&log_path, &format!("sidecar entry={}", entry.to_string_lossy()));
            match shell.sidecar("vidora-server") {
                Ok(command) => command.args([entry.to_string_lossy().to_string()]),
                Err(error) => {
                    report_failure(&app, &log_path, &format!("找不到 sidecar：{error}"));
                    return;
                }
            }
        };

        let command = command
            .env("VIDORA_DESKTOP", "1")
            .env("VIDORA_SERVER_PORT", &port)
            .env("VIDORA_DESKTOP_TOKEN", &token)
            .env("VIDORA_DATA_DIR", &data_dir);

        let (mut rx, child) = match command.spawn() {
            Ok(value) => value,
            Err(error) => {
                report_failure(&app, &log_path, &format!("启动 sidecar 失败：{error}"));
                return;
            }
        };
        let child_pid = child.pid();
        append_log(&log_path, &format!("sidecar 已启动：pid={child_pid} desktop_ms={}", startup_ms(&app)));
        {
            let app = app.clone();
            let log_path = log_path.clone();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_secs(60));
                let started = app.state::<DesktopState>().config.lock().map(|slot| slot.is_some()).unwrap_or(false);
                if !started {
                    report_failure(&app, &log_path, "sidecar 在 60 秒内未完成启动握手，请查看日志");
                }
            });
        }

        {
            let state = app.state::<DesktopState>();
            if let Ok(mut slot) = state.child.lock() {
                *slot = Some(child);
            };
        }

        while let Some(event) = rx.recv().await {
            match event {
                CommandEvent::Stdout(bytes) => {
                    let output = String::from_utf8_lossy(&bytes);
                    for line in output.lines() {
                        let Some(payload) = line.trim().strip_prefix("VIDORA_READY ") else {
                            if !line.trim().is_empty() {
                                append_log(&log_path, &format!("[server] {}", line.trim_end()));
                            }
                            continue;
                        };
                        let Ok(value) = serde_json::from_str::<serde_json::Value>(payload) else {
                            eprintln!("[vidora] sidecar 握手格式无效：{payload}");
                            continue;
                        };
                        let Some(port) = value.get("port").and_then(|value| value.as_u64()) else {
                            eprintln!("[vidora] sidecar 握手缺少端口：{payload}");
                            continue;
                        };
                        let config = DesktopConfig {
                            api_base: format!("http://127.0.0.1:{port}"),
                            token: token.clone(),
                            platform: std::env::consts::OS.to_string(),
                            version: app.package_info().version.to_string(),
                        };
                        {
                            let state = app.state::<DesktopState>();
                            if let Ok(mut slot) = state.config.lock() {
                                *slot = Some(config.clone());
                            };
                        }
                        append_log(&log_path, &format!("sidecar 握手完成：port={port} desktop_ms={}", startup_ms(&app)));
                        let _ = app.emit("desktop-ready", &config);
                        let window_app = app.clone();
                        let _ = app.run_on_main_thread(move || create_main_window(&window_app));
                    }
                }
                CommandEvent::Stderr(bytes) => {
                    let output = String::from_utf8_lossy(&bytes);
                    if !output.trim().is_empty() {
                        append_log(&log_path, &format!("[server] {}", output.trim_end()));
                    }
                }
                CommandEvent::Terminated(payload) => {
                    eprintln!(
                        "[vidora] sidecar 已退出：code={:?} signal={:?}",
                        payload.code, payload.signal
                    );
                    append_log(&log_path, &format!("sidecar 已退出：code={:?} signal={:?}", payload.code, payload.signal));
                    let _ = app.emit("desktop-server-exit", payload.code);
                    break;
                }
                _ => {}
            }
        }
    });
}

fn create_main_window(app: &AppHandle) {
    if app.get_webview_window("main").is_some() {
        return;
    }
    eprintln!("[vidora] creating main window");
    let mut builder = tauri::WebviewWindowBuilder::new(
        app,
        "main",
        tauri::WebviewUrl::App("index.html?immersiveTitlebar=1".into()),
    )
    .title("维景 · Vidora")
    .inner_size(1440.0, 900.0)
    .min_inner_size(960.0, 640.0)
    .decorations(cfg!(target_os = "macos"))
    .visible(false)
    .on_page_load(|_window, payload| {
        eprintln!("[vidora] page load {:?} {}", payload.event(), payload.url());
    });
    #[cfg(target_os = "macos")]
    {
        builder = builder
            .title_bar_style(tauri::TitleBarStyle::Overlay)
            .hidden_title(true)
            .traffic_light_position(tauri::LogicalPosition::new(18.0, 22.0));
    }
    if let Err(error) = builder.build() {
        eprintln!("[vidora] 创建主窗口失败：{error}");
    } else {
        eprintln!("[vidora] 主窗口已创建");
        let message = format!("[启动] 主窗口已创建：desktop_ms={}", startup_ms(app));
        let app = app.clone();
        tauri::async_runtime::spawn_blocking(move || log(&app, &message));
    }
}
