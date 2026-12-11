use serde::{Deserialize, Deserializer};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Glob(Vec<String>);

impl Glob {
    pub fn new(pattern: &str) -> Self {
        Self(pattern.to_ascii_lowercase().split('/').map(str::to_owned).collect())
    }

    pub fn matches(&self, path: &str) -> bool {
        let path = path.to_ascii_lowercase();
        let segments: Vec<&str> = path.split('/').collect();
        matches_path(&self.0, &segments)
    }
}

impl<'de> Deserialize<'de> for Glob {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        let pattern = String::deserialize(d)?;
        if pattern.is_empty() || pattern.split('/').any(str::is_empty) {
            return Err(serde::de::Error::custom(format!("bad path pattern {pattern:?}")));
        }
        Ok(Self::new(&pattern))
    }
}

fn matches_path(pattern: &[String], path: &[&str]) -> bool {
    match pattern.split_first() {
        None => path.is_empty(),
        Some((any, rest)) if any == "**" => (0..=path.len()).any(|skip| matches_path(rest, &path[skip..])),
        Some((first, rest)) => {
            path.split_first().is_some_and(|(segment, tail)| matches_segment(first, segment) && matches_path(rest, tail))
        }
    }
}

fn matches_segment(pattern: &str, segment: &str) -> bool {
    match pattern.split_once('*') {
        None => pattern == segment,
        Some((head, tail)) => segment.strip_prefix(head).is_some_and(|rest| {
            (0..=rest.len()).filter(|&at| rest.is_char_boundary(at)).any(|at| matches_segment(tail, &rest[at..]))
        }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn literal_paths_match_whole_and_ignore_case() {
        let g = Glob::new("archive/pc/mod/modlist.txt");
        assert!(g.matches("Archive/PC/mod/ModList.txt"));
        assert!(!g.matches("archive/pc/mod/modlist.txt.bak"));
        assert!(!g.matches("x/archive/pc/mod/modlist.txt"));
    }

    #[test]
    fn star_stays_inside_one_folder() {
        let g = Glob::new("plugins/acr/*.cache");
        assert!(g.matches("plugins/acr/names.cache"));
        assert!(g.matches("plugins/acr/.cache"));
        assert!(!g.matches("plugins/acr/sub/names.cache"));
        assert!(!g.matches("plugins/acr/names.cache.txt"));
    }

    #[test]
    fn double_star_spans_any_number_of_folders() {
        let logs = Glob::new("**/*.log");
        assert!(logs.matches("a.log"));
        assert!(logs.matches("r6/logs/redscript.log"));
        assert!(!logs.matches("a.log/readme.txt"));
        let cache = Glob::new("r6/cache/**");
        assert!(cache.matches("r6/cache/final.redscripts"));
        assert!(cache.matches("R6/Cache/modded/order.txt"));
        assert!(!cache.matches("r6/cachex/a"));
    }

    #[test]
    fn empty_segments_are_rejected() {
        for bad in ["\"\"", "\"a//b\"", "\"/a\"", "\"a/\""] {
            assert!(serde_json::from_str::<Glob>(bad).is_err(), "{bad}");
        }
        assert_eq!(serde_json::from_str::<Glob>("\"A/*.ini\"").unwrap(), Glob::new("a/*.ini"));
    }
}
