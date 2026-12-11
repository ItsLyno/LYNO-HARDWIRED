use std::path::Path;
use std::sync::atomic::AtomicBool;

use lyno_core::download::Downloader;
use lyno_core::games::Game;
use lyno_core::install;
use lyno_core::mo2::Instance;
use lyno_core::requires::{self, State};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

use crate::commands::{claim_update, err, fetch_with_progress, running_processes, CmdResult, Finished};
use crate::AppState;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RequireInfo {
    name: String,
    github: String,
    installed: Option<String>,
    latest: Option<String>,
    manual: bool,
}

#[tauri::command]
pub async fn requires(app: AppHandle) -> CmdResult<Vec<RequireInfo>> {
    let state = app.state::<AppState>();
    let game = state.game();
    let settings = state.settings.lock().unwrap().clone();
    let inst = Instance::new(&settings.instance_dir);
    if settings.build() || game.requires.is_empty() || !inst.is_installed() {
        return Ok(Vec::new());
    }
    let record = requires::installed(&inst).map_err(err)?;
    let game_dir = settings.game_dir().map(Path::to_owned).filter(|d| game.detect.is_game_dir(d));
    tauri::async_runtime::spawn_blocking(move || {
        let dl = Downloader::new();
        game.requires
            .iter()
            .map(|r| {
                let state = requires::state(&record, r, game_dir.as_deref());
                RequireInfo {
                    name: r.name.clone(),
                    github: r.github.clone(),
                    installed: match &state {
                        State::Installed(v) => Some(v.clone()),
                        State::Missing | State::Manual => None,
                    },
                    latest: requires::latest(&dl, r).map(|l| l.version).inspect_err(|e| log::warn!("{}: {e}", r.github)).ok(),
                    manual: state == State::Manual,
                }
            })
            .collect()
    })
    .await
    .map_err(err)
}

#[tauri::command]
pub fn start_requires_install(app: AppHandle) -> CmdResult<()> {
    let state = app.state::<AppState>();
    let settings = state.settings.lock().unwrap().clone();
    if settings.build() {
        return Err("Обязательные моды сборки приходят вместе со сборкой".into());
    }
    if running_processes(&state) != (false, false) {
        return Err("Закройте игру и Mod Organizer 2: открытый MO2 перезапишет список модов".into());
    }
    let data_dir = app.path().app_local_data_dir().map_err(err)?;
    let cancel = claim_update(&state)?;
    let game = state.game();
    let inst = Instance::new(&settings.instance_dir);
    let game_dir = settings.game_dir().map(Path::to_owned).filter(|d| game.detect.is_game_dir(d));
    std::thread::spawn(move || {
        let result = install_all(&app, game, &inst, &data_dir, game_dir.as_deref(), &cancel, 0);
        *app.state::<AppState>().update.lock().unwrap() = None;
        let _ = app.emit("update-finished", finished(result, ""));
    });
    Ok(())
}

pub(crate) fn finished(result: lyno_core::Result<()>, prefix: &str) -> Finished {
    match result {
        Ok(()) => Finished { ok: true, error: None },
        Err(lyno_core::Error::Cancelled) => Finished { ok: false, error: None },
        Err(e) => {
            log::error!("required mods: {e}");
            Finished { ok: false, error: Some(format!("{prefix}Не удалось поставить обязательные моды: {e}")) }
        }
    }
}

pub(crate) fn install_all(
    app: &AppHandle,
    game: &'static Game,
    inst: &Instance,
    data_dir: &Path,
    game_dir: Option<&Path>,
    cancel: &AtomicBool,
    steps_before: usize,
) -> lyno_core::Result<()> {
    let total = steps_before + game.requires.len();
    let record = requires::installed(inst)?;
    let dl = Downloader::new();
    for (i, require) in game.requires.iter().enumerate() {
        let _ = app.emit("update-progress", install::Event::Step { index: steps_before + i + 1, total, label: format!("Установка {}", require.name) });
        let state = requires::state(&record, require, game_dir);
        if state == State::Manual {
            continue;
        }
        let release = requires::latest(&dl, require)?;
        if state == State::Installed(release.version.clone()) {
            continue;
        }
        log::info!("{} {} from {}", require.name, release.version, release.url);
        let archive = data_dir.join(release.url.rsplit('/').next().unwrap_or("require.zip"));
        fetch_with_progress(app, &dl, &release.url, release.size, &archive, cancel)?;
        let result = requires::install(inst, game, require, &archive, &release.version, game_dir);
        let _ = std::fs::remove_file(&archive);
        result?;
    }
    Ok(())
}
