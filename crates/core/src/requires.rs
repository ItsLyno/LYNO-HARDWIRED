use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use serde::Deserialize;

use crate::download::Downloader;
use crate::games::{Game, Glob};
use crate::mo2::{Instance, Release, DEFAULT_PROFILE};
use crate::mod_install::{self, Download, Outcome, Target};
use crate::{Error, Result};

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Require {
    pub name: String,
    pub github: String,
    pub asset: Glob,
    #[serde(default)]
    pub installer: Option<Installer>,
    #[serde(default)]
    pub game_file: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum State {
    Missing,
    Manual,
    Installed(String),
}

pub fn state(record: &BTreeMap<String, String>, require: &Require, game_dir: Option<&Path>) -> State {
    if let Some(version) = record.get(&require.name) {
        return State::Installed(version.clone());
    }
    match (&require.game_file, game_dir) {
        (Some(file), Some(dir)) if dir.join(file).is_file() => State::Manual,
        _ => State::Missing,
    }
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Installer {
    pub run: Glob,
    #[serde(default)]
    pub args: Vec<String>,
}

pub fn latest(dl: &Downloader, require: &Require) -> Result<Release> {
    let url = format!("https://api.github.com/repos/{}/releases/latest", require.github);
    let json: serde_json::Value = serde_json::from_str(&dl.get_text(&url)?)?;
    pick(&json, &require.asset).ok_or_else(|| Error::Download(format!("{url}: no {} in the release", require.name)))
}

fn pick(json: &serde_json::Value, asset: &Glob) -> Option<Release> {
    let found = json["assets"].as_array()?.iter().find(|a| a["name"].as_str().is_some_and(|n| asset.matches(n)))?;
    Some(Release {
        version: json["tag_name"].as_str()?.trim_start_matches('v').to_owned(),
        url: found["browser_download_url"].as_str()?.to_owned(),
        size: found["size"].as_u64()?,
    })
}

fn record_path(inst: &Instance) -> PathBuf {
    inst.root().join(".lyno").join("requires.json")
}

pub fn installed(inst: &Instance) -> Result<BTreeMap<String, String>> {
    let path = record_path(inst);
    match std::fs::read_to_string(&path) {
        Ok(text) => serde_json::from_str(&text).map_err(|e| Error::Parse { path, message: e.to_string() }),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(BTreeMap::new()),
        Err(e) => Err(Error::io(path, e)),
    }
}

pub fn install(inst: &Instance, game: &'static Game, require: &Require, archive: &Path, version: &str, game_dir: Option<&Path>) -> Result<()> {
    match &require.installer {
        None => install_mod(inst, game, require, archive, version)?,
        Some(installer) => {
            let game_dir = game_dir.ok_or_else(|| Error::Require(format!("{}: the game folder is not set", require.name)))?;
            run_installer(inst, require, installer, archive, game_dir)?;
        }
    }
    let mut record = installed(inst)?;
    record.insert(require.name.clone(), version.to_owned());
    let path = record_path(inst);
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| Error::io(dir, e))?;
    }
    std::fs::write(&path, serde_json::to_string_pretty(&record)?).map_err(|e| Error::io(&path, e))
}

fn install_mod(inst: &Instance, game: &'static Game, require: &Require, archive: &Path, version: &str) -> Result<()> {
    let folder = mod_install::folder_name(&require.name);
    let target = match inst.mods_dir().join(&folder).is_dir() {
        true => Target::Replace(folder),
        false => Target::New { personal: false, after: None, name: Some(require.name.clone()) },
    };
    let dl = Download {
        mod_name: require.name.clone(),
        version: Some(version.to_owned()),
        file_name: archive.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(),
        local: true,
        ..Default::default()
    };
    let profile = inst.selected_profile().unwrap_or_else(|| DEFAULT_PROFILE.into());
    match mod_install::install(inst, game, &profile, archive, &dl, &target)? {
        Outcome::Installed { .. } => Ok(()),
        other => Err(Error::Require(format!("{}: the archive is not a mod MO2 installs as is ({other:?})", require.name))),
    }
}

fn run_installer(inst: &Instance, require: &Require, installer: &Installer, archive: &Path, game_dir: &Path) -> Result<()> {
    let kind = crate::archive::kind(archive)?;
    let entries = crate::archive::entries(archive, kind)?;
    let files: Vec<(String, String)> = entries.iter().filter(|e| crate::archive::is_safe(e)).map(|e| (e.clone(), e.clone())).collect();
    let run = entries
        .iter()
        .find(|e| installer.run.matches(e))
        .ok_or_else(|| Error::Require(format!("{}: no installer in the release", require.name)))?;
    let staging = inst.root().join(".lyno").join("staging").join("requires");
    if staging.exists() {
        std::fs::remove_dir_all(&staging).map_err(|e| Error::io(&staging, e))?;
    }
    crate::archive::extract(archive, kind, &files, &staging)?;
    let exe = staging.join(run);
    make_executable(&exe)?;
    let args = installer.args.iter().map(|a| a.replace("{game}", &game_dir.to_string_lossy()));
    let mut command = std::process::Command::new(&exe);
    command.args(args).current_dir(exe.parent().unwrap_or(&staging));
    hide_console(&mut command);
    let status = command.status().map_err(|e| Error::io(&exe, e));
    let _ = std::fs::remove_dir_all(&staging);
    let status = status?;
    if !status.success() {
        return Err(Error::Require(format!("{}: the installer failed ({status})", require.name)));
    }
    Ok(())
}

#[cfg(unix)]
fn make_executable(path: &Path) -> Result<()> {
    use std::os::unix::fs::PermissionsExt;
    std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o755)).map_err(|e| Error::io(path, e))
}

#[cfg(not(unix))]
fn make_executable(_: &Path) -> Result<()> {
    Ok(())
}

#[cfg(windows)]
fn hide_console(command: &mut std::process::Command) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    command.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(not(windows))]
fn hide_console(_: &mut std::process::Command) {}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::games;
    use crate::modlist::ModList;
    use std::io::Write;

    fn zip_with(path: &Path, files: &[(&str, &[u8])]) {
        let mut w = zip::ZipWriter::new(std::fs::File::create(path).unwrap());
        for (name, data) in files {
            w.start_file(*name, zip::write::SimpleFileOptions::default()).unwrap();
            w.write_all(data).unwrap();
        }
        w.finish().unwrap();
    }

    fn own_instance() -> (tempfile::TempDir, Instance) {
        let dir = tempfile::tempdir().unwrap();
        let inst = Instance::new(dir.path().join("mo2"));
        std::fs::create_dir_all(inst.profile_dir("Default")).unwrap();
        std::fs::write(inst.ini_path(), "[General]\nselected_profile=@ByteArray(Default)\n").unwrap();
        std::fs::write(inst.modlist_path("Default"), "+Mine\r\n").unwrap();
        (dir, inst)
    }

    fn require(toml: &str) -> Require {
        toml::from_str(toml).unwrap()
    }

    const CET: &str = r#"name = "Cyber Engine Tweaks"
github = "maximegmd/CyberEngineTweaks"
asset = "cet_*.zip""#;

    #[test]
    fn smapi_comes_from_its_github_release_through_its_installer() {
        let smapi = &games::stardew().requires[0];
        assert_eq!((smapi.name.as_str(), smapi.github.as_str()), ("SMAPI", "Pathoschild/SMAPI"));
        let installer = smapi.installer.as_ref().unwrap();
        assert!(installer.run.matches("SMAPI 4.5.2 installer/internal/windows/SMAPI.Installer.exe"));
        assert!(installer.args.contains(&"{game}".to_owned()));
        assert!(games::cyberpunk().requires.is_empty());
    }

    #[test]
    fn a_requirement_put_into_the_game_by_hand_is_found_by_its_file() {
        let dir = tempfile::tempdir().unwrap();
        let smapi = &games::stardew().requires[0];
        assert_eq!(smapi.game_file.as_deref(), Some("StardewModdingAPI.exe"));
        let mut record = BTreeMap::new();
        assert_eq!(state(&record, smapi, Some(dir.path())), State::Missing);
        assert_eq!(state(&record, smapi, None), State::Missing);
        std::fs::write(dir.path().join("StardewModdingAPI.exe"), "").unwrap();
        assert_eq!(state(&record, smapi, Some(dir.path())), State::Manual);
        record.insert("SMAPI".to_owned(), "4.5.2".to_owned());
        assert_eq!(state(&record, smapi, Some(dir.path())), State::Installed("4.5.2".into()));
        assert_eq!(state(&BTreeMap::new(), &require(CET), Some(dir.path())), State::Missing, "no file to look for");
    }

    #[test]
    fn the_release_asset_is_picked_by_its_name() {
        let json = serde_json::json!({"tag_name": "v4.5.2", "assets": [
            {"name": "SMAPI-4.5.2-installer-double-zipped.zip", "browser_download_url": "https://x/dz", "size": 1},
            {"name": "SMAPI-4.5.2-installer.zip", "browser_download_url": "https://x/i", "size": 2}]});
        let release = pick(&json, &games::stardew().requires[0].asset).unwrap();
        assert_eq!(release, Release { version: "4.5.2".into(), url: "https://x/i".into(), size: 2 });
        assert_eq!(pick(&json, &require(CET).asset), None);
    }

    #[test]
    fn a_mod_requirement_installs_as_an_enabled_mod_and_updates_in_place() {
        let (dir, inst) = own_instance();
        let cet = require(CET);
        let archive = dir.path().join("cet.zip");
        zip_with(&archive, &[("bin/x64/plugins/cyber_engine_tweaks.asi", b"v1")]);
        install(&inst, games::cyberpunk(), &cet, &archive, "1.35.0", None).unwrap();
        let folder = inst.mods_dir().join("Cyber Engine Tweaks");
        assert!(folder.join("bin/x64/plugins/cyber_engine_tweaks.asi").is_file());
        let names = |inst: &Instance| ModList::load(&inst.modlist_path("Default")).unwrap().entries.into_iter().map(|e| (e.name, e.state == crate::modlist::EntryState::Enabled)).collect::<Vec<_>>();
        assert_eq!(names(&inst), [("Mine".into(), true), ("Cyber Engine Tweaks".into(), true)]);
        assert_eq!(installed(&inst).unwrap().get("Cyber Engine Tweaks").map(String::as_str), Some("1.35.0"));

        zip_with(&archive, &[("bin/x64/plugins/cyber_engine_tweaks.asi", b"v2")]);
        install(&inst, games::cyberpunk(), &cet, &archive, "1.36.0", None).unwrap();
        assert_eq!(std::fs::read(folder.join("bin/x64/plugins/cyber_engine_tweaks.asi")).unwrap(), b"v2");
        assert_eq!(names(&inst).len(), 2);
        assert!(inst.mods_dir().read_dir().unwrap().count() == 1, "no second folder");
        assert_eq!(installed(&inst).unwrap()["Cyber Engine Tweaks"], "1.36.0");
    }

    #[cfg(unix)]
    #[test]
    fn an_installer_requirement_runs_its_installer_for_the_game_folder() {
        let (dir, inst) = own_instance();
        let game_dir = dir.path().join("Stardew Valley");
        std::fs::create_dir_all(&game_dir).unwrap();
        let smapi = require(
            r#"name = "SMAPI"
github = "Pathoschild/SMAPI"
asset = "SMAPI-*-installer.zip"
installer = { run = "*/internal/install.sh", args = ["--install", "--game-path", "{game}"] }"#,
        );
        let archive = dir.path().join("smapi.zip");
        zip_with(&archive, &[("SMAPI 4.5.2 installer/internal/install.sh", b"#!/bin/sh\necho \"$1\" > \"$3/StardewModdingAPI.exe\"\n")]);
        install(&inst, games::stardew(), &smapi, &archive, "4.5.2", Some(&game_dir)).unwrap();
        assert_eq!(std::fs::read_to_string(game_dir.join("StardewModdingAPI.exe")).unwrap(), "--install\n");
        assert_eq!(installed(&inst).unwrap()["SMAPI"], "4.5.2");
        assert_eq!(ModList::load(&inst.modlist_path("Default")).unwrap().entries.len(), 1, "not a mod of MO2");

        zip_with(&archive, &[("SMAPI 4.5.3 installer/internal/install.sh", b"#!/bin/sh\nexit 3\n")]);
        let failed = install(&inst, games::stardew(), &smapi, &archive, "4.5.3", Some(&game_dir)).unwrap_err();
        assert!(failed.to_string().contains("SMAPI"), "{failed}");
        assert_eq!(installed(&inst).unwrap()["SMAPI"], "4.5.2", "a failed install records nothing");
        assert!(install(&inst, games::stardew(), &smapi, &archive, "4.5.3", None).is_err(), "no game folder");
    }
}
