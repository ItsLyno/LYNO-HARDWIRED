use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

pub const DEFAULT_REPO: &str = "ItsLyno/LYNO-HARDWIRED";
pub const DEFAULT_MANIFEST_URL: &str =
    "https://raw.githubusercontent.com/ItsLyno/LYNO-HARDWIRED/main/build/manifest.json";

/// A portable MO2 instance the launcher knows.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstanceEntry {
    pub name: String,
    pub dir: PathBuf,
    /// Id of the game the instance's MO2 manages; launchers before 1.3 knew only Cyberpunk.
    #[serde(default = "legacy_game")]
    pub game: String,
    /// Installed and updated from `Settings::manifest_url`. Otherwise the
    /// player's own MO2: the launcher never installs the build over it.
    #[serde(default)]
    pub build: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    /// The game the launcher shows, by id.
    #[serde(default = "legacy_game")]
    pub active_game: String,
    /// The instance the launcher works with, one of `instances` of the active game; none of
    /// them until the player sets one up.
    pub instance_dir: PathBuf,
    #[serde(default)]
    pub instances: Vec<InstanceEntry>,
    /// Each game's folder, by id; detected automatically when missing.
    #[serde(default)]
    pub game_dirs: BTreeMap<String, PathBuf>,
    /// URL of the published `manifest.json`.
    #[serde(default = "default_manifest_url")]
    pub manifest_url: String,
    /// Follow the beta channel: builds arrive here before they are released to everyone.
    #[serde(default)]
    pub beta: bool,
    /// The build author releases from this instance (see `lyno_core::author`):
    /// differences from the published build are their next release, so updates
    /// and repairs, which would undo them, are off.
    #[serde(default)]
    pub author_mode: bool,
    /// GitHub repository the author publishes to.
    #[serde(default = "default_repo")]
    pub author_repo: String,
    /// Where builds are packed; `None`: `release-out` in the launcher's data
    /// folder, next to the default instance rather than inside it.
    #[serde(default)]
    pub author_out_dir: Option<PathBuf>,
    /// How often the launcher looks for new versions of the build, itself and
    /// Nexus mods while it runs; 0: only when asked.
    #[serde(default = "default_update_check_hours")]
    pub update_check_hours: u32,
}

pub const BUILD_NAME: &str = "LYNO//HARDWIRED";

/// The only game of launchers before 1.3.
const LEGACY_GAME: &str = "cyberpunk2077";

fn legacy_game() -> String {
    LEGACY_GAME.into()
}

/// Where the build is installed by default; launchers before 0.8 had it there too.
pub fn build_dir(data_dir: &Path) -> PathBuf {
    data_dir.join("instance")
}

/// Where an official portable MO2 for `game` is installed by default.
pub fn mo2_dir(data_dir: &Path, game: &str) -> PathBuf {
    data_dir.join("games").join(game).join("mo2")
}

/// Normalizes an optional user-picked install folder, falling back to the default when empty.
pub fn resolve_install_dir(custom: Option<PathBuf>, fallback: PathBuf) -> Result<PathBuf, String> {
    let Some(dir) = custom else {
        return Ok(fallback);
    };
    let trimmed = dir.to_string_lossy().trim().to_owned();
    if trimmed.is_empty() {
        return Ok(fallback);
    }
    let path = PathBuf::from(trimmed);
    if !path.is_absolute() {
        return Err("Укажите полный путь к папке установки".into());
    }
    Ok(path)
}

fn default_repo() -> String {
    DEFAULT_REPO.into()
}

fn default_update_check_hours() -> u32 {
    6
}

fn default_manifest_url() -> String {
    DEFAULT_MANIFEST_URL.into()
}

impl Settings {
    fn defaults(data_dir: &Path) -> Self {
        Self {
            active_game: legacy_game(),
            instance_dir: build_dir(data_dir),
            instances: Vec::new(),
            game_dirs: BTreeMap::new(),
            manifest_url: default_manifest_url(),
            beta: false,
            author_mode: false,
            author_repo: default_repo(),
            author_out_dir: None,
            update_check_hours: default_update_check_hours(),
        }
    }

    pub fn load_or_default(path: &Path, data_dir: &Path) -> Self {
        std::fs::read_to_string(path).ok().and_then(|text| Self::parse(&text)).unwrap_or_else(|| Self::defaults(data_dir))
    }

    fn parse(text: &str) -> Option<Self> {
        let value: serde_json::Value = serde_json::from_str(text).ok()?;
        // Launchers before 1.3 had one game folder, Cyberpunk's.
        let legacy_dir = value.get("gameDir").and_then(|d| d.as_str()).map(PathBuf::from);
        let mut s: Self = serde_json::from_value(value).ok()?;
        if let Some(dir) = legacy_dir {
            s.game_dirs.entry(LEGACY_GAME.into()).or_insert(dir);
        }
        // Launchers before 0.8 knew only the build's instance.
        if s.instances.is_empty() {
            s.instances.push(InstanceEntry { name: BUILD_NAME.into(), dir: s.instance_dir.clone(), game: legacy_game(), build: true });
        }
        Some(s)
    }

    /// The active game's folder.
    pub fn game_dir(&self) -> Option<&Path> {
        self.game_dirs.get(&self.active_game).map(PathBuf::as_path)
    }

    /// Fills in the active game's folder when there is none and the game is installed.
    pub fn detect_game_dir(&mut self, game: &lyno_core::games::Game) {
        if self.game_dir().is_none() {
            if let Some(found) = game.detect.detect().into_iter().next() {
                self.game_dirs.insert(game.id.clone(), found.path);
            }
        }
    }

    /// Shows `game`: its first instance becomes the active one, or none when it has none yet.
    pub fn select_game(&mut self, game: &str) {
        self.active_game = game.to_owned();
        self.instance_dir = self.instances.iter().find(|i| i.game == game).map(|i| i.dir.clone()).unwrap_or_default();
    }

    /// Manifest of the channel the player follows: `manifest-beta.json` next to `manifest.json`.
    /// The author follows beta, where their releases land first.
    pub fn channel_url(&self) -> String {
        match self.manifest_url.strip_suffix("manifest.json") {
            Some(dir) if self.beta || self.author_mode => format!("{dir}manifest-beta.json"),
            _ => self.manifest_url.clone(),
        }
    }

    /// `channel_url`, then the release manifest: before the first beta there is no `manifest-beta.json`,
    /// and the release build is what is published then.
    pub fn channel_urls(&self) -> Vec<String> {
        let mut urls = vec![self.channel_url()];
        if urls[0] != self.manifest_url {
            urls.push(self.manifest_url.clone());
        }
        urls
    }

    /// The active instance is the build's.
    pub fn build(&self) -> bool {
        self.active().is_some_and(|i| i.build)
    }

    /// The game the build is for: its instance's, which the manifest it installed named. Before any is installed,
    /// the channel's: LYNO//HARDWIRED is Cyberpunk's.
    pub fn build_game(&self) -> &str {
        self.instances.iter().find(|i| i.build).map_or(lyno_core::games::CYBERPUNK, |i| i.game.as_str())
    }

    pub fn active(&self) -> Option<&InstanceEntry> {
        self.instances.iter().find(|i| i.dir == self.instance_dir)
    }

    pub fn save(&self, path: &Path) -> std::io::Result<()> {
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        std::fs::write(path, serde_json::to_string_pretty(self).expect("settings serialize"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn beta_reads_the_beta_manifest_next_to_the_release_one() {
        let mut s = Settings::defaults(Path::new("data"));
        assert_eq!(s.channel_url(), DEFAULT_MANIFEST_URL);
        s.beta = true;
        let beta = DEFAULT_MANIFEST_URL.replace("manifest.json", "manifest-beta.json");
        assert_eq!(s.channel_url(), beta);
        s.beta = false;
        s.author_mode = true;
        assert_eq!(s.channel_url(), beta);
        s.beta = true;
        s.manifest_url = "http://localhost/custom".into();
        assert_eq!(s.channel_url(), "http://localhost/custom", "a custom URL has no channels");
        assert_eq!(s.channel_urls(), ["http://localhost/custom"]);
        s.manifest_url = DEFAULT_MANIFEST_URL.into();
        assert_eq!(s.channel_urls(), [beta, DEFAULT_MANIFEST_URL.to_owned()], "beta falls back to the release manifest");
        s.author_mode = false;
        s.beta = false;
        assert_eq!(s.channel_urls(), [DEFAULT_MANIFEST_URL]);
    }

    #[test]
    fn resolve_install_dir_handles_default_absolute_and_relative() {
        let fallback = PathBuf::from("/fallback/instance");
        assert_eq!(resolve_install_dir(None, fallback.clone()).unwrap(), fallback);
        assert_eq!(resolve_install_dir(Some(PathBuf::from("   ")), fallback.clone()).unwrap(), fallback);
        let abs = std::env::temp_dir().join("lyno-custom");
        assert_eq!(resolve_install_dir(Some(abs.clone()), fallback.clone()).unwrap(), abs);
        assert!(resolve_install_dir(Some(PathBuf::from("relative/path")), fallback).is_err());
    }

    #[test]
    fn the_build_is_for_the_game_of_its_instance() {
        let mut s = Settings::defaults(Path::new("data"));
        assert_eq!(s.build_game(), "cyberpunk2077");
        s.instances.push(InstanceEntry { name: BUILD_NAME.into(), dir: "C:/L/farm".into(), game: "stardewvalley".into(), build: true });
        assert_eq!(s.build_game(), "stardewvalley");
    }

    #[test]
    fn settings_of_a_one_game_launcher_belong_to_cyberpunk() {
        let old = r#"{"instanceDir":"C:/L/instance","instances":[{"name":"LYNO//HARDWIRED","dir":"C:/L/instance","build":true},
            {"name":"Mine","dir":"D:/MO2"}],"gameDir":"D:/Games/Cyberpunk 2077","manifestUrl":"http://x/manifest.json"}"#;
        let s = Settings::parse(old).unwrap();
        assert_eq!(s.active_game, "cyberpunk2077");
        assert!(s.instances.iter().all(|i| i.game == "cyberpunk2077"));
        assert_eq!(s.game_dir(), Some(Path::new("D:/Games/Cyberpunk 2077")));
        let saved = serde_json::to_value(&s).unwrap();
        assert!(saved.get("gameDir").is_none());
        assert_eq!(Settings::parse(&saved.to_string()).unwrap().game_dir(), Some(Path::new("D:/Games/Cyberpunk 2077")));
    }

    #[test]
    fn settings_from_before_instances_get_the_build_instance() {
        let s = Settings::parse(r#"{"instanceDir":"C:/L/instance"}"#).unwrap();
        assert_eq!(s.instances.len(), 1);
        assert!(s.build() && s.instances[0].game == "cyberpunk2077");
    }

    #[test]
    fn selecting_a_game_picks_its_instance_or_none() {
        let mut s = Settings::defaults(Path::new("data"));
        let entry = |dir: &str, game: &str| InstanceEntry { name: dir.into(), dir: dir.into(), game: game.into(), build: false };
        s.instances = vec![entry("cp", "cyberpunk2077"), entry("w3", "witcher3")];
        s.game_dirs.insert("witcher3".into(), "W:/Witcher 3".into());
        s.select_game("witcher3");
        assert_eq!((s.active_game.as_str(), s.instance_dir.as_path()), ("witcher3", Path::new("w3")));
        assert_eq!(s.game_dir(), Some(Path::new("W:/Witcher 3")));
        s.select_game("bg3");
        assert!(s.active().is_none() && s.game_dir().is_none());
    }
}
