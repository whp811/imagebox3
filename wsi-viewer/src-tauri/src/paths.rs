use regex::Regex;
use std::env;
use std::fs;
use std::path::{Path, PathBuf};

fn bundle_root_if_under_wsi_usb(exe: &Path, fallback: PathBuf) -> PathBuf {
  let s = exe.to_string_lossy();
  let Ok(re) = Regex::new(r"(?i)^(.+)[/\\]\.wsi-usb[/\\]") else {
    return fallback;
  };
  if let Some(c) = re.captures(&s) {
    let mut r = c.get(1).map(|m| m.as_str()).unwrap_or("").to_string();
    if cfg!(target_os = "windows") {
      let drive_only = Regex::new(r"(?i)^[a-z]:$").ok().map(|x| x.is_match(&r)).unwrap_or(false);
      if drive_only {
        r.push('\\');
      }
    }
    return PathBuf::from(r);
  }
  fallback
}

/// Matches Electron `getApplicationRootDir` / flash-drive layout.
pub fn application_root_dir() -> PathBuf {
  if let Ok(p) = std::env::var("WSI_DEBUG_PORTABLE") {
    return PathBuf::from(p);
  }
  if let Ok(p) = std::env::var("PORTABLE_EXECUTABLE_DIR") {
    return PathBuf::from(p);
  }
  if cfg!(debug_assertions) {
    return std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
  }
  let exe = std::env::current_exe().unwrap_or_else(|_| PathBuf::from("."));
  let base = if cfg!(target_os = "macos") {
    exe.parent()
      .and_then(|p| p.parent())
      .and_then(|p| p.parent())
      .and_then(|p| p.parent())
      .map(Path::to_path_buf)
      .unwrap_or_else(|| exe.parent().unwrap_or_else(|| Path::new(".")).to_path_buf())
  } else {
    exe.parent().unwrap_or_else(|| Path::new(".")).to_path_buf()
  };
  bundle_root_if_under_wsi_usb(&exe, base)
}

pub fn slides_root(session_override: Option<&str>) -> PathBuf {
  if let Some(p) = session_override {
    if !p.is_empty() {
      return PathBuf::from(p);
    }
  }
  application_root_dir().join("Slides")
}

pub fn ensure_slides_dir(session_override: Option<&str>) -> PathBuf {
  let p = slides_root(session_override);
  let _ = fs::create_dir_all(&p);
  p
}

fn home_dir() -> Option<PathBuf> {
  env::var_os("HOME")
    .or_else(|| env::var_os("USERPROFILE"))
    .map(PathBuf::from)
}

fn host_cache_root() -> Option<PathBuf> {
  if cfg!(target_os = "macos") {
    return home_dir().map(|home| home.join("Library").join("Caches").join("WSI Hive"));
  }
  if cfg!(target_os = "windows") {
    let base = env::var_os("LOCALAPPDATA")
      .map(PathBuf::from)
      .or_else(|| home_dir().map(|home| home.join("AppData").join("Local")))?;
    return Some(base.join("WSI Hive").join("Cache"));
  }
  let base = env::var_os("XDG_CACHE_HOME")
    .map(PathBuf::from)
    .or_else(|| home_dir().map(|home| home.join(".cache")))?;
  Some(base.join("wsi-hive"))
}

static SESSION: std::sync::OnceLock<Result<PathBuf, String>> = std::sync::OnceLock::new();

fn create_session() -> Result<PathBuf, String> {
    let portable = application_root_dir().join(".wsi-hive-data");
    let mode = env::var("WSI_HIVE_FORCE_PORTABLE_CACHE").unwrap_or_default();
    let mut roots = Vec::new();
    if let Some(path) = env::var_os("WSI_HIVE_CACHE_ROOT").filter(|p| !p.is_empty()) {
        roots.push(PathBuf::from(path));
    }
    if mode == "0" {
        roots.extend(host_cache_root());
        roots.push(portable);
    } else {
        roots.push(portable);
        if mode != "1" {
            roots.extend(host_cache_root());
        }
    }

    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let name = format!("session-{}-{stamp}", std::process::id());
    for root in roots {
        let session = root.join(&name);
        if fs::create_dir_all(&root).is_err() || fs::create_dir(&session).is_err() {
            continue;
        }
        if fs::create_dir(session.join("zip-cache")).is_ok() {
            return Ok(session);
        }
        let _ = fs::remove_dir(session);
    }
    Err("WSI Hive could not create a writable session folder.".into())
}

pub fn ensure_cache_dir() -> Result<&'static Path, String> {
    SESSION
        .get_or_init(create_session)
        .as_deref()
        .map_err(Clone::clone)
}

pub fn clear_cache_dir() -> std::io::Result<()> {
    if let Some(Ok(session)) = SESSION.get() {
        fs::remove_dir_all(session)?;
    }
    Ok(())
}
