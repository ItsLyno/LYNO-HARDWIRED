use std::path::{Path, PathBuf};

use base64::Engine;

use crate::download::Downloader;
use crate::games::Game;
use crate::{Error, Result};

pub fn steam_url(steam_id: u32) -> String {
    format!("https://shared.steamstatic.com/store_item_assets/steam/apps/{steam_id}/library_600x900.jpg")
}

fn cached(covers: &Path, game: &Game) -> PathBuf {
    covers.join(format!("{}.jpg", game.id))
}

pub fn cover_url(game: &Game, covers: &Path) -> Option<String> {
    game.cover_url().or_else(|| {
        let bytes = std::fs::read(cached(covers, game)).ok()?;
        Some(format!("data:image/jpeg;base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)))
    })
}

pub fn missing<'a>(games: impl IntoIterator<Item = &'a Game>, covers: &Path) -> Vec<&'a Game> {
    games.into_iter().filter(|g| g.cover.is_none() && g.detect.steam_id().is_some() && !cached(covers, g).is_file()).collect()
}

pub fn fetch(dl: &Downloader, url: &str, covers: &Path, game: &Game) -> Result<()> {
    let bytes = dl.get_bytes(url)?;
    std::fs::create_dir_all(covers).map_err(|e| Error::io(covers, e))?;
    let to = cached(covers, game);
    let part = to.with_extension("part");
    std::fs::write(&part, bytes).map_err(|e| Error::io(&part, e))?;
    std::fs::rename(&part, &to).map_err(|e| Error::io(&to, e))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::games::{self, Catalog};
    use std::io::{Read, Write};

    const WITCHER: &str = r#"api = 1
id = "witcher3"
name = "The Witcher 3"
nexus = "witcher3"
[detect]
exe = "bin/x64/witcher3.exe"
steam_id = 292030
[mo2]
game_name = "The Witcher 3"
executable = "The Witcher 3"
[archive]
data_dirs = ["mods"]
[rules]
runtime = []
settings = []
private_profile_files = []
"#;

    fn witcher(plugins: &Path) -> &'static Game {
        std::fs::create_dir_all(plugins.join("witcher3")).unwrap();
        std::fs::write(plugins.join("witcher3/game.toml"), WITCHER).unwrap();
        Catalog::load(plugins).get("witcher3").unwrap()
    }

    fn serve_once(body: &'static [u8]) -> String {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/cover.jpg", listener.local_addr().unwrap());
        std::thread::spawn(move || {
            let (mut s, _) = listener.accept().unwrap();
            let _ = s.read(&mut [0u8; 4096]).unwrap();
            write!(s, "HTTP/1.1 200 OK\r\nContent-Type: image/jpeg\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len()).unwrap();
            s.write_all(body).unwrap();
        });
        url
    }

    #[test]
    fn a_game_without_its_own_cover_gets_steams_once_and_keeps_it() {
        let dir = tempfile::tempdir().unwrap();
        let covers = dir.path().join("covers");
        let game = witcher(&dir.path().join("plugins"));
        assert_eq!(game.detect.steam_id(), Some(292030));
        assert_eq!(steam_url(292030), "https://shared.steamstatic.com/store_item_assets/steam/apps/292030/library_600x900.jpg");
        assert_eq!(cover_url(game, &covers), None);
        assert_eq!(missing([game, games::cyberpunk()], &covers).iter().map(|g| g.id.as_str()).collect::<Vec<_>>(), ["witcher3"]);

        fetch(&Downloader::new(), &serve_once(b"jpeg"), &covers, game).unwrap();
        assert_eq!(cover_url(game, &covers).as_deref(), Some("data:image/jpeg;base64,anBlZw=="));
        assert!(missing([game], &covers).is_empty());
        assert!(cover_url(games::cyberpunk(), &covers).unwrap().starts_with("data:image/jpeg;base64,/9j/"), "its own first");
    }

    #[test]
    fn a_game_without_a_steam_id_has_nothing_to_fetch() {
        let dir = tempfile::tempdir().unwrap();
        let plugins = dir.path().join("plugins");
        std::fs::create_dir_all(plugins.join("w")).unwrap();
        std::fs::write(plugins.join("w/game.toml"), WITCHER.replace("steam_id = 292030\n", "")).unwrap();
        let game = Catalog::load(&plugins).get("witcher3").unwrap();
        assert!(missing([game], &dir.path().join("covers")).is_empty());
    }
}
