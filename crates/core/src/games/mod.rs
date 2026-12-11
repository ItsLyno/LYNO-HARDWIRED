mod glob;

use std::sync::OnceLock;

use serde::Deserialize;

pub use glob::Glob;

use crate::archive::Checker;
use crate::game::Detect;
use crate::rules::Rules;

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Game {
    pub id: String,
    pub name: String,
    pub detect: Detect,
    pub archive: Checker,
    pub rules: Rules,
}

impl Game {
    pub fn parse(text: &str) -> Result<Self, String> {
        toml::from_str(text).map_err(|e| e.to_string())
    }
}

pub fn cyberpunk() -> &'static Game {
    static GAME: OnceLock<Game> = OnceLock::new();
    GAME.get_or_init(|| Game::parse(include_str!("../../games/cyberpunk2077/game.toml")).expect("built-in cyberpunk2077 game.toml"))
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
        let text = "id = \"x\"\nname = \"X\"\nexe = \"x.exe\"\n[detect]\nexe = \"x.exe\"\n[archive]\ndata_dirs = []\n[rules]\nruntime = []\nsettings = []\nprivate_profile_files = []\n";
        assert!(Game::parse(text).unwrap_err().contains("exe"));
    }
}
