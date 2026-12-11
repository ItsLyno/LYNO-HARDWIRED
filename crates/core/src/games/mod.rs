mod glob;

use std::sync::OnceLock;

use serde::Deserialize;

pub use glob::Glob;

use crate::archive::Checker;
use crate::game::Detect;
use crate::mo2::GameSupport;
use crate::rules::Rules;

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Game {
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
}

impl Game {
    pub fn parse(text: &str) -> Result<Self, String> {
        toml::from_str(text).map_err(|e| e.to_string())
    }
}

pub fn cyberpunk() -> &'static Game {
    static GAME: OnceLock<Game> = OnceLock::new();
    GAME.get_or_init(|| {
        let mut game = Game::parse(include_str!("../../games/cyberpunk2077/game.toml")).expect("built-in cyberpunk2077 game.toml");
        game.basic_games_plugin = Some(include_bytes!("../../games/cyberpunk2077/game_cyberpunk2077.py"));
        game
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn built_in_cyberpunk_parses() {
        assert_eq!(cyberpunk().id, "cyberpunk2077");
    }

    #[test]
    fn unknown_fields_are_errors() {
        let text = "id = \"x\"\nname = \"X\"\nnexus = \"x\"\nexe = \"x.exe\"\n[detect]\nexe = \"x.exe\"\n[mo2]\ngame_name = \"X\"\nnexus = \"x\"\nexecutable = \"X\"\n[archive]\ndata_dirs = []\n[rules]\nruntime = []\nsettings = []\nprivate_profile_files = []\n";
        assert!(Game::parse(text).unwrap_err().contains("exe"));
    }
}
