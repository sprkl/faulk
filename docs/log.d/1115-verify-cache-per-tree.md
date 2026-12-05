2026-12-05
* **Update** (#1115): `agents/verification.md`: the build cache of `verify.mjs` is one directory per tree (`faulk-build/target-<id>`, from the root path), no longer one for every worktree; two worktrees no longer read each other's uplifted binaries (`gen:check`, vitest). `--prune-cache` empties this tree's directory only.
