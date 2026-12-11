//! MO2 profiles of an instance: folders of `profiles/`, each a mod list (`modlist.txt`) with its own
//! settings. MO2 keeps the open profile in memory and writes it back, so all of this needs MO2 closed.

use std::path::Path;

use crate::mo2::Instance;
use crate::modlist::ModList;
use crate::{Error, Result};

/// The profiles of the instance, in MO2's order (by name, any case).
pub fn list(inst: &Instance) -> Result<Vec<String>> {
    let dir = inst.root().join("profiles");
    let Ok(entries) = std::fs::read_dir(&dir) else { return Ok(Vec::new()) };
    let mut names = Vec::new();
    for e in entries {
        let e = e.map_err(|e| Error::io(&dir, e))?;
        if e.file_type().map_err(|err| Error::io(e.path(), err))?.is_dir() {
            names.push(e.file_name().to_string_lossy().into_owned());
        }
    }
    names.sort_by_key(|n| n.to_lowercase());
    Ok(names)
}

/// Makes profile `name`: a copy of profile `from` (its list, settings and local saves, as MO2 copies),
/// or an empty list, where MO2 adds every mod switched off. Goes through `<name>.part`, so a failed
/// copy leaves no half profile behind.
pub fn create(inst: &Instance, name: &str, from: Option<&str>) -> Result<()> {
    let to = inst.profile_dir(name);
    if to.exists() {
        return Err(Error::Io { path: to, source: std::io::ErrorKind::AlreadyExists.into() });
    }
    let part = inst.root().join("profiles").join(format!("{name}.part"));
    if part.exists() {
        std::fs::remove_dir_all(&part).map_err(|e| Error::io(&part, e))?;
    }
    match from {
        Some(from) => copy_dir(&inst.profile_dir(from), &part)?,
        None => {
            std::fs::create_dir_all(&part).map_err(|e| Error::io(&part, e))?;
            ModList::default().save(&part.join("modlist.txt"))?;
        }
    }
    std::fs::rename(&part, &to).map_err(|e| Error::io(&to, e))
}

/// Renames profile `from`; MO2 opens it under the new name if it was the one it opened last.
pub fn rename(inst: &Instance, from: &str, to: &str) -> Result<()> {
    let target = inst.profile_dir(to);
    if target.exists() {
        return Err(Error::Io { path: target, source: std::io::ErrorKind::AlreadyExists.into() });
    }
    let source = inst.profile_dir(from);
    std::fs::rename(&source, &target).map_err(|e| Error::io(&source, e))?;
    if inst.selected_profile().as_deref() == Some(from) {
        select(inst, to)?;
    }
    Ok(())
}

/// Deletes profile `name` with its local saves. The last profile stays: MO2 can't start without one.
/// If MO2 opened it last, it opens the first other one next.
pub fn remove(inst: &Instance, name: &str) -> Result<()> {
    let others: Vec<String> = list(inst)?.into_iter().filter(|p| p != name).collect();
    let Some(first) = others.first() else {
        return Err(Error::Io { path: inst.profile_dir(name), source: std::io::ErrorKind::PermissionDenied.into() });
    };
    let dir = inst.profile_dir(name);
    std::fs::remove_dir_all(&dir).map_err(|e| Error::io(&dir, e))?;
    if inst.selected_profile().as_deref() == Some(name) {
        select(inst, first)?;
    }
    Ok(())
}

/// Makes `name` the profile MO2 opens: `selected_profile` of `ModOrganizer.ini`.
pub fn select(inst: &Instance, name: &str) -> Result<()> {
    let path = inst.ini_path();
    let text = std::fs::read_to_string(&path).map_err(|e| Error::io(&path, e))?;
    let line = format!("selected_profile=@ByteArray({name})");
    let mut found = false;
    let mut lines: Vec<String> = text
        .lines()
        .map(|l| match l.trim_start().starts_with("selected_profile=") {
            true => {
                found = true;
                line.clone()
            }
            false => l.to_owned(),
        })
        .collect();
    if !found {
        let at = lines.iter().position(|l| l.trim() == "[General]").map_or(0, |i| i + 1);
        if at == 0 {
            lines.insert(0, "[General]".into());
            lines.insert(1, line);
        } else {
            lines.insert(at, line);
        }
    }
    let out = lines.join("\r\n") + "\r\n";
    std::fs::write(&path, out).map_err(|e| Error::io(&path, e))
}

pub(crate) fn copy_dir(from: &Path, to: &Path) -> Result<()> {
    std::fs::create_dir_all(to).map_err(|e| Error::io(to, e))?;
    for e in std::fs::read_dir(from).map_err(|e| Error::io(from, e))? {
        let e = e.map_err(|e| Error::io(from, e))?;
        let dest = to.join(e.file_name());
        if e.file_type().map_err(|err| Error::io(e.path(), err))?.is_dir() {
            copy_dir(&e.path(), &dest)?;
        } else {
            std::fs::copy(e.path(), &dest).map_err(|err| Error::io(e.path(), err))?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn instance(profiles: &[&str], selected: &str) -> (tempfile::TempDir, Instance) {
        let dir = tempfile::tempdir().unwrap();
        let inst = Instance::new(dir.path());
        for p in profiles {
            std::fs::create_dir_all(inst.profile_dir(p).join("saves")).unwrap();
            std::fs::write(inst.modlist_path(p), format!("+{p} mod\r\n")).unwrap();
            std::fs::write(inst.profile_dir(p).join("saves/s.sav"), "save").unwrap();
        }
        std::fs::write(inst.ini_path(), format!("[General]\r\ngameName=X\r\nselected_profile=@ByteArray({selected})\r\n")).unwrap();
        (dir, inst)
    }

    #[test]
    fn lists_profiles_by_name() {
        let (_d, inst) = instance(&["b", "Default", "a"], "Default");
        assert_eq!(list(&inst).unwrap(), ["a", "b", "Default"]);
        assert!(list(&Instance::new("/nonexistent")).unwrap().is_empty());
    }

    #[test]
    fn creates_a_copy_or_an_empty_profile() {
        let (_d, inst) = instance(&["Default"], "Default");
        create(&inst, "Test", Some("Default")).unwrap();
        assert_eq!(std::fs::read_to_string(inst.modlist_path("Test")).unwrap(), "+Default mod\r\n");
        assert!(inst.profile_dir("Test").join("saves/s.sav").is_file());
        create(&inst, "Clean", None).unwrap();
        assert!(ModList::load(&inst.modlist_path("Clean")).unwrap().entries.is_empty());
        assert!(create(&inst, "Test", None).is_err());
        assert_eq!(list(&inst).unwrap(), ["Clean", "Default", "Test"]);
    }

    #[test]
    fn rename_keeps_the_profile_mo2_opens() {
        let (_d, inst) = instance(&["Default", "Other"], "Default");
        rename(&inst, "Default", "Main").unwrap();
        assert_eq!(inst.selected_profile().as_deref(), Some("Main"));
        assert!(inst.modlist_path("Main").is_file());
        rename(&inst, "Other", "Second").unwrap();
        assert_eq!(inst.selected_profile().as_deref(), Some("Main"));
        assert!(rename(&inst, "Second", "Main").is_err());
    }

    #[test]
    fn remove_moves_mo2_to_another_profile_and_keeps_the_last() {
        let (_d, inst) = instance(&["Default", "Other"], "Other");
        remove(&inst, "Other").unwrap();
        assert_eq!(list(&inst).unwrap(), ["Default"]);
        assert_eq!(inst.selected_profile().as_deref(), Some("Default"));
        assert!(remove(&inst, "Default").is_err());
    }

    #[test]
    fn select_writes_or_adds_the_line() {
        let (_d, inst) = instance(&["Default", "Other"], "Default");
        select(&inst, "Other").unwrap();
        assert_eq!(inst.selected_profile().as_deref(), Some("Other"));
        std::fs::write(inst.ini_path(), "[General]\r\ngameName=X\r\n[Settings]\r\na=1\r\n").unwrap();
        select(&inst, "Default").unwrap();
        let ini = std::fs::read_to_string(inst.ini_path()).unwrap();
        assert!(ini.starts_with("[General]\r\nselected_profile=@ByteArray(Default)\r\ngameName=X"), "{ini}");
    }
}
