use serde::{Deserialize, Serialize};
use std::fs::{self, DirBuilder, OpenOptions};
use std::io::{ErrorKind, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Manager, WebviewWindow};
use tauri_plugin_dialog::DialogExt;
use uuid::Uuid;

pub struct DataDirectory(pub PathBuf);
pub const SETUP_WINDOW: &str = "dataDirectorySetup";

pub enum DirectoryStartup {
    Ready(PathBuf),
    Choose(DirectorySetup),
}

pub struct DirectorySetup {
    config: PathBuf,
    home: PathBuf,
    problem: Option<String>,
    appearance: Option<SetupAppearance>,
    selection: Mutex<Selection>,
}

enum Selection {
    Default,
    Folder(PathBuf),
    Confirmed,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SetupAction {
    Read,
    Browse,
    Confirm,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct SetupAppearance {
    theme: Option<String>,
    primary_color: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SetupView {
    path: String,
    problem: Option<String>,
    appearance: Option<SetupAppearance>,
}

pub enum SetupResult {
    View(SetupView),
    Start(PathBuf),
    Unchanged,
}

impl DirectorySetup {
    pub fn perform(
        &self,
        window: &WebviewWindow,
        action: SetupAction,
        input: Option<&str>,
        language: Option<&str>,
    ) -> Result<SetupResult, String> {
        let mut selection = self.selection.lock().map_err(|error| error.to_string())?;
        if matches!(*selection, Selection::Confirmed) {
            return Err("The data directory has already been confirmed.".into());
        }
        match action {
            SetupAction::Read => {
                let title = match language {
                    Some("zh-CN") => "数据目录",
                    Some("zh-TW") => "資料目錄",
                    _ => "Data directory",
                };
                let _ = window.set_title(title);
                let theme = match self
                    .appearance
                    .as_ref()
                    .and_then(|appearance| appearance.theme.as_deref())
                {
                    Some("dark") => Some(tauri::Theme::Dark),
                    Some("light") => Some(tauri::Theme::Light),
                    _ => None,
                };
                if theme.is_some() {
                    let _ = window.set_theme(theme);
                }
            }
            SetupAction::Browse => {
                let initial = match &*selection {
                    Selection::Folder(path) => path,
                    _ => &self.home,
                };
                let Some(folder) = window
                    .dialog()
                    .file()
                    .set_parent(window)
                    .set_directory(initial)
                    .blocking_pick_folder()
                else {
                    return Ok(SetupResult::Unchanged);
                };
                *selection =
                    Selection::Folder(folder.into_path().map_err(|error| error.to_string())?);
            }
            SetupAction::Confirm => {
                let path = input_path(&self.home, input.unwrap_or_default())?;
                // 保留原规则：只自动创建默认目录，手输的其他路径须已存在。
                validate(window.app_handle(), &path, path == self.home.join("vidora"))?;
                remember(&self.config, &path)?;
                *selection = Selection::Confirmed;
                return Ok(SetupResult::Start(path));
            }
        }
        Ok(SetupResult::View(SetupView {
            path: match &*selection {
                Selection::Folder(path) => path.to_string_lossy().into_owned(),
                _ if cfg!(windows) => "%USERPROFILE%\\vidora".into(),
                _ => "~/vidora".into(),
            },
            problem: if matches!(action, SetupAction::Read) {
                self.problem.clone()
            } else {
                None
            },
            appearance: self.appearance.clone(),
        }))
    }
}

fn input_path(home: &Path, input: &str) -> Result<PathBuf, String> {
    // Windows 的「复制为路径」会带外层引号；不裁掉未加引号的目录名自身包含的空格。
    let input = input
        .trim()
        .strip_prefix('"')
        .and_then(|path| path.strip_suffix('"'))
        .unwrap_or(input);
    if input.trim().is_empty() || input.contains('\0') {
        return Err("Enter a data directory.".into());
    }
    if !cfg!(windows) {
        if let Some(relative) = input.strip_prefix("~/") {
            return Ok(home.join(relative.trim_start_matches('/')));
        }
    }
    #[cfg(windows)]
    {
        let prefix = "%USERPROFILE%";
        if let Some(relative) = input.get(prefix.len()..).filter(|relative| {
            input[..prefix.len()].eq_ignore_ascii_case(prefix) && relative.starts_with(['\\', '/'])
        }) {
            let relative = relative.trim_start_matches(['\\', '/']);
            if Path::new(relative)
                .components()
                .any(|part| matches!(part, std::path::Component::Prefix(_)))
            {
                return Err("Invalid user-profile path.".into());
            }
            return Ok(home.join(relative));
        }
    }
    Ok(PathBuf::from(input))
}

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

fn read_appearance(directory: &Path) -> Option<SetupAppearance> {
    if !directory.is_absolute() {
        return None;
    }
    let path = directory.join("settings.json");
    if !fs::symlink_metadata(&path).ok()?.is_file() {
        return None;
    }
    let file = fs::File::open(path).ok()?;
    let settings: serde_json::Value = serde_json::from_reader(file.take(1024 * 1024)).ok()?;
    serde_json::from_value(settings.pointer("/settings/ui")?.clone()).ok()
}

// ACT: 只读新路径记录；目录有效时直达主应用，不启动选择窗口。
pub fn resolve(app: &AppHandle) -> Result<DirectoryStartup, String> {
    if let Some(override_path) = std::env::var_os("VIDORA_DATA_DIR") {
        let path = PathBuf::from(override_path);
        validate(app, &path, true)?;
        return Ok(DirectoryStartup::Ready(path));
    }
    if cfg!(debug_assertions) {
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../vidoraData");
        validate(app, &path, true)?;
        return Ok(DirectoryStartup::Ready(path));
    }

    let config = app
        .path()
        .app_config_dir()
        .map_err(|error| error.to_string())?
        .join("dataDirectory.json");
    let (problem, appearance) = match read_saved(&config) {
        Ok(Some(path)) => match validate(app, &path, false) {
            Ok(()) => return Ok(DirectoryStartup::Ready(path)),
            Err(error) => (
                Some(format!("{}\n{error}", path.display())),
                read_appearance(&path),
            ),
        },
        Ok(None) => (None, None),
        Err(error) => (Some(error), None),
    };
    let home = app.path().home_dir().map_err(|error| error.to_string())?;
    Ok(DirectoryStartup::Choose(DirectorySetup {
        config,
        home,
        problem,
        appearance,
        selection: Mutex::new(Selection::Default),
    }))
}
