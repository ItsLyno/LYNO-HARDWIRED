from pathlib import Path
from typing import List

from PyQt6.QtCore import QDir

import mobase

from ..basic_features import BasicGameSaveGameInfo, BasicModDataChecker, GlobPatterns
from ..basic_features.basic_save_game_info import BasicGameSaveGame
from ..basic_features.utils import is_directory
from ..basic_game import BasicGame


class Witcher3SaveGame(BasicGameSaveGame):
    def allFiles(self):
        return [self._filepath.name, self._filepath.name.replace(".sav", ".png")]


class Witcher3ModDataChecker(BasicModDataChecker):
    def __init__(self):
        super().__init__(
            GlobPatterns(
                valid=["mods", "dlc", "bin"],
                delete=["*.txt", "*.md", "*.pdf", "*.url", "*.jpg", "*.jpeg", "*.png", "*.gif", "*.webp"],
                move={"mod*": "mods/", "dlc*": "dlc/"},
            )
        )

    def dataLooksValid(self, filetree: mobase.IFileTree) -> mobase.ModDataChecker.CheckReturn:
        rp = self._regex_patterns
        for entry in filetree:
            name = entry.name().casefold()
            if rp.valid.match(name) or rp.delete.match(name) or rp.move_match(name) is None:
                continue
            content = entry.find("content") if is_directory(entry) else None
            if content is None or not is_directory(content):
                return mobase.ModDataChecker.INVALID
        return super().dataLooksValid(filetree)


class Witcher3Game(BasicGame):
    Name = "Witcher 3 Support Plugin"
    Author = "Holt59"
    Version = "1.1.0"

    GameName = "The Witcher 3: Wild Hunt"
    GameShortName = "witcher3"
    GameNexusName = "witcher3"
    GameNexusId = 952
    GameSteamId = [499450, 292030]
    GameGogId = [1640424747, 1495134320, 1207664663, 1207664643]
    GameBinary = "bin/x64/witcher3.exe"
    _DX12_BINARY = "bin/x64_dx12/witcher3.exe"
    GameDataPath = "%GAME_PATH%"
    GameSaveExtension = "sav"
    GameDocumentsDirectory = "%DOCUMENTS%/The Witcher 3"
    GameSavesDirectory = "%GAME_DOCUMENTS%/gamesaves"
    GameSupportURL = (
        r"https://github.com/ModOrganizer2/modorganizer-basic_games/wiki/"
        "Game:-The-Witcher-3"
    )

    def init(self, organizer: mobase.IOrganizer):
        super().init(organizer)
        self._register_feature(BasicGameSaveGameInfo(lambda s: s.with_suffix(".png")))
        self._register_feature(Witcher3ModDataChecker())
        return True

    def binaryName(self) -> str:
        game_dir = self.gameDirectory()
        if not game_dir.exists(self.GameBinary) and game_dir.exists(self._DX12_BINARY):
            return self._DX12_BINARY
        return super().binaryName()

    def looksValid(self, directory: QDir):
        return directory.exists(self.GameBinary) or directory.exists(self._DX12_BINARY)

    def executables(self) -> list[mobase.ExecutableInfo]:
        executables = super().executables()
        game_dir = self.gameDirectory()
        if self.binaryName() != self._DX12_BINARY and game_dir.exists(self._DX12_BINARY):
            executables.append(
                mobase.ExecutableInfo(
                    f"{self.gameName()} (DX12)",
                    game_dir.absoluteFilePath(self._DX12_BINARY),
                )
            )
        return executables

    def iniFiles(self):
        return ["user.settings", "dx12user.settings", "input.settings"]

    def listSaves(self, folder: QDir) -> List[mobase.ISaveGame]:
        ext = self._mappings.savegameExtension.get()
        return [
            Witcher3SaveGame(path)
            for path in Path(folder.absolutePath()).glob(f"*.{ext}")
        ]
