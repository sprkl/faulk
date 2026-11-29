2026-11-29
* **Update** (#1041): an undo or a redo of a time edit (`arrangement.restore_time`) puts the loop region back and leaves the loop switch as the user left it; it writes the switch only when the loop has no region at that moment (a loop emptied by `arrangement.delete_time` comes back on with the undo, off with the redo). Only the descriptions of the schema change, protocol stays 66.
