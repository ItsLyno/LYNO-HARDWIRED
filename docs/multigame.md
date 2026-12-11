# Multi-game launcher

The launcher becomes an MO2 front end for any game MO2 supports. Cyberpunk 2077 is the first game, and
LYNO//HARDWIRED the first modpack.

## Decisions

- **MO2 stays the engine.** Instances, profiles, `modlist.txt`, USVFS and the launch through
  `ModOrganizer.exe` are kept. One MO2 instance holds one game; the launcher can manage only games MO2
  supports (its own game plugins, or a `basic_games` `.py` the game plugin ships).
- **Game plugins are declarative, with Rust extensions.** A game is a `game.toml` (store ids, executables,
  archive layout, runtime and settings files, MO2 game name, Nexus domain). Logic a file can't hold
  (exe version, conflicts inside game archives, log diagnostics, pre-launch hooks, load order) lives in
  built-in Rust code keyed by the game id. Third-party code plugins (WASM) only if someone needs them.
- **The build becomes modpacks for any game.** Manifest, packages, publish, update and verify take their
  rules from the game. Coop stays a Cyberpunk feature.
- **Second game: Stardew Valley** (small, cheap, heavily modded: quick to check by hand), through `game.toml`
  only; its checker needed `folder_with` (a mod is any folder holding `manifest.json`) and SMAPI a `process`. BG3 is third: it needs `modsettings.lsx`, the
  first load-order extension. Bethesda games (plugins.txt, LOOT) later.

## Model

```
Game (plugin)       cyberpunk2077, witcher3, ...
 └─ Instance        portable MO2
     ├─ modpack?    optional binding to a manifest (replaces InstanceEntry.build)
     └─ Profiles    MO2 profiles
```

## Phases

1. **Cyberpunk behind the game definition, no behavior change.** *Done for the data part* (rules, archive
   checker, detection, MO2 support, Nexus domain); the launcher passes `games::cyberpunk()` until phase 3.
   Exe version naming, REDmod, archive conflicts, diagnostics and Coop become the Cyberpunk extension
   with phase 5, where a second game makes the gating testable. Check: existing tests and `e2e.rs` pass
   unchanged.
2. **External game files.** Loader for `game.toml` from the launcher's `plugins/`, `api` version,
   errors shown instead of crashing. *Done*: `games::Catalog`; errors are logged and returned by `games`.
3. **Settings v2.** `games → instances → profiles`, `active_game`; migration from older `settings.json`.
   Existing folders stay where they are. Check: migration tests on old settings fixtures. *Done* (backend and
   types): commands use the active game; `games` / `game_select`; an nxm link for another game is refused.
4. **UI.** Game picker (a select with covers: sidebar card, settings, onboarding), sidebar sections per instance
   with their MO2 profiles, profile create/copy/rename/delete, "no MO2 yet" in place of the mod list.
   "Profile" in the UI means an MO2 profile; instances are "Mod Organizer 2" in the settings.
   Check: `pnpm build`, mock with two games, manual run on Windows. *Done but the manual run.*
5. **Stardew Valley.** Built in. Check: install of a SMAPI pack (`mod_install` test); manual run through MO2 + SMAPI.
   *Done but the manual run.* Still Cyberpunk-only and not gated by game: log diagnostics and archive conflicts
   (empty for other games), the patch name (shown for Cyberpunk only).
6. **Modpacks for any game.** `game` in the manifest (`serde(default)`: Cyberpunk, no schema bump),
   `lyno-pack --game` / `--name`. Check: e2e build → install → update for the second game. *Done*: `Installer::apply`
   refuses a manifest of another game, `build` a `previous` of another game; REDmod and patch names (`game_exe`)
   only for Cyberpunk. The launcher takes the build's game from its instance (`Settings::build_game`, Cyberpunk before
   one is installed) and refuses a channel manifest of another game. Still one channel (`manifest_url`) for the
   launcher: a modpack per game, each with its own channel, comes with plugin management.
7. **Plugin management in the UI.**

## Constraints

- The Tauri `identifier` stays: settings path, updater and nxm registration hang on it.
- One nxm handler for all games: a link goes to the game by its Nexus domain.
