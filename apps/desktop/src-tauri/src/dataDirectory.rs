use std::fs::{self, DirBuilder, OpenOptions};
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::{
    DialogExt, MessageDialogButtons, MessageDialogKind, MessageDialogResult,
};
use uuid::Uuid;

pub struct DataDirectory(pub PathBuf);

fn create_directory(path: &Path) -> std::io::Result<()> {
    let mut builder = DirBuilder::new();
    builder.recursive(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        builder.mode(0o700);
    }
    builder.create(path)
}

fn validate(app: &AppHandle, path: &Path, create: bool) -> Result<(), String> {
    if !path.is_absolute() || path.to_str().is_none() {
        return Err("An absolute local path is required.".into());
    }
    let mut existing = path;
    let canonical = loop {
        match existing.canonicalize() {
            Ok(canonical) => break canonical,
            Err(error) if create && error.kind() == ErrorKind::NotFound => {
                existing = existing.parent().ok_or_else(|| error.to_string())?;
            }
            Err(error) => return Err(error.to_string()),
        }
    };
    let executable = std::env::current_exe().map_err(|error| error.to_string())?;
    let install_dir = executable
        .ancestors()
        .find(|path| path.extension().is_some_and(|ext| ext == "app"))
        .or_else(|| executable.parent());
    if install_dir
        .and_then(|path| path.canonicalize().ok())
        .is_some_and(|path| canonical.starts_with(path))
        || app
            .path()
            .resource_dir()
            .ok()
            .and_then(|path| path.canonicalize().ok())
            .is_some_and(|path| canonical.starts_with(path))
    {
        return Err("Choose a directory outside the application installation.".into());
    }
    if create && existing != path {
        create_directory(path).map_err(|error| error.to_string())?;
    }
    fs::read_dir(path).map_err(|error| error.to_string())?;
    let probe = path.join(format!(".vidora-write-{}", Uuid::new_v4()));
    let file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&probe)
        .map_err(|error| error.to_string())?;
    drop(file);
    fs::remove_file(&probe).map_err(|error| error.to_string())
}

fn remember(config: &Path, directory: &Path) -> Result<(), String> {
    let parent = config
        .parent()
        .ok_or("No application configuration directory.")?;
    create_directory(parent).map_err(|error| error.to_string())?;
    let content = serde_json::to_vec(directory).map_err(|error| error.to_string())?;
    let temporary = parent.join(format!(".data-directory-{}.tmp", Uuid::new_v4()));
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&temporary)
        .map_err(|error| error.to_string())?;
    let written = file.write_all(&content).and_then(|_| file.sync_all());
    drop(file);
    let result = written.and_then(|_| fs::rename(&temporary, config));
    if result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    result.map_err(|error| error.to_string())
}

fn read_saved(config: &Path) -> Result<Option<PathBuf>, String> {
    match fs::read_to_string(config) {
        Ok(content) => serde_json::from_str(&content)
            .map(Some)
            .map_err(|error| error.to_string()),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error.to_string()),
    }
}

// ACT: 首启发生在 WebView 和后台服务之前，只读新路径记录，不探测任何旧数据目录。
pub fn resolve(app: &AppHandle) -> Result<Option<PathBuf>, String> {
    if let Some(override_path) = std::env::var_os("VIDORA_DATA_DIR") {
        let path = PathBuf::from(override_path);
        validate(app, &path, true)?;
        return Ok(Some(path));
    }
    if cfg!(debug_assertions) {
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../vidoraData");
        validate(app, &path, true)?;
        return Ok(Some(path));
    }

    let config = app
        .path()
        .app_config_dir()
        .map_err(|error| error.to_string())?
        .join("dataDirectory.json");
    let mut problem = match read_saved(&config) {
        Ok(Some(path)) => match validate(app, &path, false) {
            Ok(()) => return Ok(Some(path)),
            Err(error) => Some(format!("{}\n{error}", path.display())),
        },
        Ok(None) => None,
        Err(error) => Some(error),
    };
    let home = app.path().home_dir().map_err(|error| error.to_string())?;
    let default = home.join("vidora");
    loop {
        let use_default = "使用默认 / Use default";
        let browse = "另选目录 / Browse";
        let mut message = format!(
            "请选择 Vidora 数据目录。\nChoose where Vidora stores its data.\n\n默认 / Default: {}",
            default.display()
        );
        if let Some(error) = &problem {
            message =
                format!("未能使用数据目录 / Cannot use data directory:\n{error}\n\n{message}");
        }
        let choice = app
            .dialog()
            .message(message)
            .title("Vidora · 数据目录 / Data directory")
            .kind(if problem.is_some() {
                MessageDialogKind::Warning
            } else {
                MessageDialogKind::Info
            })
            .buttons(MessageDialogButtons::YesNoCancelCustom(
                use_default.into(),
                browse.into(),
                "退出 / Quit".into(),
            ))
            .blocking_show_with_result();
        let (path, create) = match choice {
            MessageDialogResult::Custom(label) if label == use_default => (default.clone(), true),
            MessageDialogResult::Custom(label) if label == browse => {
                let Some(path) = app
                    .dialog()
                    .file()
                    .set_title("选择数据目录 / Choose data directory")
                    .set_directory(&home)
                    .blocking_pick_folder()
                else {
                    continue;
                };
                match path.into_path() {
                    Ok(path) => (path, false),
                    Err(error) => {
                        problem = Some(error.to_string());
                        continue;
                    }
                }
            }
            _ => return Ok(None),
        };
        match validate(app, &path, create).and_then(|_| remember(&config, &path)) {
            Ok(()) => return Ok(Some(path)),
            Err(error) => problem = Some(format!("{}\n{error}", path.display())),
        }
    }
}
