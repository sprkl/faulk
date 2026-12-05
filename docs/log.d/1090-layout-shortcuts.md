2026-12-05
* **Update**: the Alt shortcuts named by a letter (Alt+M, Alt+Shift+M, Alt+Z, and twelve more) follow the character of the user's layout through `navigator.keyboard.getLayoutMap()` (`bindMnemonicKeys`, `web/src/lib/keyboard.ts`), and keep their QWERTY position without the map; bare keys and Alt+Period/Comma stay by position, named by the map (#1090).
