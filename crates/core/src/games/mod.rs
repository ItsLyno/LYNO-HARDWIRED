mod glob;

use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use serde::{Deserialize, Serialize};

pub use glob::Glob;

use crate::archive::Checker;
use crate::game::Detect;
use crate::mo2::GameSupport;
use crate::rules::Rules;

/// The `game.toml` format this launcher reads.
pub const API: u32 = 1;
const GAME_FILE: &str = "game.toml";

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Game {
    api: u32,
    pub id: String,
    pub name: String,
    /// The game's domain on Nexus Mods: what MO2 writes as `gameName` of a download.
    pub nexus: String,
    pub detect: Detect,
    pub mo2: GameSupport,
    pub archive: Checker,
    pub rules: Rules,
    /// The `basic_games` plugin `mo2.basic_games` names.
    #[serde(skip)]
    pub basic_games_plugin: Option<&'static [u8]>,
    /// `cover.<ext>` next to `game.toml`, 3:4: (MIME type, bytes).
    #[serde(skip)]
    pub cover: Option<(&'static str, &'static [u8])>,
}

const COVERS: &[(&str, &str)] = &[("cover.jpg", "image/jpeg"), ("cover.png", "image/png"), ("cover.webp", "image/webp")];

impl Game {
    pub fn parse(text: &str) -> Result<Self, String> {
        let game: Self = toml::from_str(text).map_err(|e| e.to_string())?;
        if game.api != API {
            return Err(format!("api = {}: this launcher reads api = {API}", game.api));
        }
        let valid_id = |c: char| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_' || c == '-';
        if game.id.is_empty() || !game.id.chars().all(valid_id) {
            return Err(format!("id {:?}: only a-z, 0-9, _ and -", game.id));
        }
        Ok(game)
    }

    /// A game from its folder: `game.toml` and the files it names.
    fn load(dir: &Path) -> Result<Self, String> {
        let path = dir.join(GAME_FILE);
        let text = std::fs::read_to_string(&path).map_err(|e| e.to_string())?;
        let mut game = Self::parse(&text)?;
        if let Some(name) = &game.mo2.basic_games {
            if !crate::archive::is_safe(name) || name.contains('/') {
                return Err(format!("mo2.basic_games {name:?}: a file name next to game.toml"));
            }
            let bytes = std::fs::read(dir.join(name)).map_err(|e| format!("mo2.basic_games {name:?}: {e}"))?;
            game.basic_games_plugin = Some(Box::leak(bytes.into_boxed_slice()));
        }
        game.cover = COVERS.iter().find_map(|(file, mime)| Some((*mime, &*Box::leak(std::fs::read(dir.join(file)).ok()?.into_boxed_slice()))));
        Ok(game)
    }

    /// The cover as a `data:` URL for the UI.
    pub fn cover_url(&self) -> Option<String> {
        use base64::Engine;
        self.cover.map(|(mime, bytes)| format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)))
    }
}

/// `game.toml` of each built-in game and the `basic_games` plugin it names.
const BUILT_IN: &[(&str, Option<&[u8]>)] = &[
    (include_str!("../../games/cyberpunk2077/game.toml"), Some(include_bytes!("../../games/cyberpunk2077/game_cyberpunk2077.py"))),
    (include_str!("../../games/stardewvalley/game.toml"), None),
];

pub fn built_in() -> &'static [Game] {
    static GAMES: OnceLock<Vec<Game>> = OnceLock::new();
    GAMES.get_or_init(|| {
        BUILT_IN
            .iter()
            .map(|(text, plugin)| {
                let mut game = Game::parse(text).unwrap_or_else(|e| panic!("built-in game.toml: {e}"));
                game.basic_games_plugin = *plugin;
                game
            })
            .collect()
    })
}

pub fn built_in_game(id: &str) -> Option<&'static Game> {
    built_in().iter().find(|g| g.id == id)
}

/// The first game, with Rust extensions of its own: REDmod, CD Projekt's patch names, Coop.
pub const CYBERPUNK: &str = "cyberpunk2077";

pub fn cyberpunk() -> &'static Game {
    built_in_game(CYBERPUNK).expect("Cyberpunk is built in")
}

#[cfg(test)]
pub(crate) fn stardew() -> &'static Game {
    built_in_game("stardewvalley").unwrap()
}

/// A game folder of `plugins/` the launcher could not take.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginError {
    pub dir: PathBuf,
    pub message: String,
}

/// The games the launcher knows: built in, then one per folder of `plugins/`.
/// Games live as long as the process: a loaded plugin is never unloaded.
#[derive(Debug)]
pub struct Catalog {
    pub games: Vec<&'static Game>,
    pub errors: Vec<PluginError>,
}

impl Catalog {
    pub fn load(plugins: &Path) -> Self {
        let mut games: Vec<&'static Game> = built_in().iter().collect();
        let mut errors = Vec::new();
        let mut dirs: Vec<PathBuf> = std::fs::read_dir(plugins)
            .map(|entries| entries.flatten().map(|e| e.path()).filter(|p| p.is_dir()).collect())
            .unwrap_or_default();
        dirs.sort();
        for dir in dirs {
            let game = Game::load(&dir).and_then(|game| match games.iter().any(|g| g.id == game.id) {
                true => Err(format!("id {:?} is already taken", game.id)),
                false => Ok(game),
            });
            match game {
                Ok(game) => games.push(Box::leak(Box::new(game))),
                Err(message) => errors.push(PluginError { dir, message }),
            }
        }
        Self { games, errors }
    }

    pub fn get(&self, id: &str) -> Option<&'static Game> {
        self.games.iter().copied().find(|g| g.id == id)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const MINIMAL: &str = r#"api = 1
id = "witcher3"
name = "The Witcher 3"
nexus = "witcher3"
[detect]
exe = "bin/x64/witcher3.exe"
[mo2]
game_name = "The Witcher 3"
executable = "The Witcher 3"
[archive]
data_dirs = ["mods", "dlc", "bin"]
[rules]
runtime = []
settings = []
private_profile_files = []
"#;

    fn plugin(plugins: &Path, dir: &str, files: &[(&str, &str)]) {
        let dir = plugins.join(dir);
        std::fs::create_dir_all(&dir).unwrap();
        for (name, text) in files {
            std::fs::write(dir.join(name), text).unwrap();
        }
    }

    #[test]
    fn built_in_games_parse() {
        assert_eq!(cyberpunk().id, "cyberpunk2077");
        assert!(cyberpunk().basic_games_plugin.is_some());
        assert_eq!(stardew().mo2.executable, "SMAPI");
        assert!(stardew().basic_games_plugin.is_none());
    }

    #[test]
    fn unknown_fields_are_errors() {
        let text = MINIMAL.replace("[detect]", "exe = \"x.exe\"\n[detect]");
        assert!(Game::parse(&text).unwrap_err().contains("exe"));
    }

    #[test]
    fn other_api_versions_and_bad_ids_are_errors() {
        assert!(Game::parse(&MINIMAL.replace("api = 1", "api = 2")).unwrap_err().contains("api = 2"));
        assert!(Game::parse(&MINIMAL.replace("id = \"witcher3\"", "id = \"../x\"")).unwrap_err().contains("id"));
    }

    #[test]
    fn catalog_has_built_ins_and_good_plugins_and_reports_bad_ones() {
        let dir = tempfile::tempdir().unwrap();
        let plugins = dir.path().join("plugins");
        let with_plugin = MINIMAL.replace("executable = \"The Witcher 3\"", "executable = \"The Witcher 3\"\nbasic_games = \"game_witcher3.py\"");
        plugin(&plugins, "witcher3", &[("game.toml", &with_plugin), ("game_witcher3.py", "plugin"), ("cover.png", "png")]);
        plugin(&plugins, "broken", &[("game.toml", "api = 1\nid = ")]);
        plugin(&plugins, "empty", &[]);
        plugin(&plugins, "twin", &[("game.toml", &MINIMAL.replace("id = \"witcher3\"", "id = \"cyberpunk2077\""))]);
        plugin(&plugins, "no-py", &[("game.toml", &with_plugin.replace("witcher3", "w3"))]);
        std::fs::write(plugins.join("stray.toml"), MINIMAL).unwrap();

        let c = Catalog::load(&plugins);
        let ids: Vec<&str> = c.games.iter().map(|g| g.id.as_str()).collect();
        assert_eq!(ids, ["cyberpunk2077", "stardewvalley", "witcher3"]);
        assert_eq!(c.get("witcher3").unwrap().basic_games_plugin, Some(&b"plugin"[..]));
        assert_eq!(c.get("witcher3").unwrap().cover_url().as_deref(), Some("data:image/png;base64,cG5n"));
        assert_eq!(cyberpunk().cover_url(), None);
        let failed: Vec<&str> = c.errors.iter().map(|e| e.dir.file_name().unwrap().to_str().unwrap()).collect();
        assert_eq!(failed, ["broken", "empty", "no-py", "twin"]);
        assert!(c.errors[3].message.contains("already taken"), "{:?}", c.errors[3]);
        assert!(c.errors[2].message.contains("game_w3.py"), "{:?}", c.errors[2]);
    }

    #[test]
    fn no_plugins_folder_is_just_the_built_ins() {
        let c = Catalog::load(Path::new("/nonexistent/plugins"));
        assert_eq!(c.games.len(), built_in().len());
        assert!(c.errors.is_empty());
    }
}
