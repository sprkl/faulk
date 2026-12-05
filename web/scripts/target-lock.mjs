// A lock around "cargo build, then copy the artifact". Cargo locks its target directory only while it
// builds; the artifact it leaves (`<target>/<triple>/release/<crate>.wasm`) has the same path for every
// checkout that shares the directory (CARGO_TARGET_DIR, #372), so a second checkout could replace it
// between the first one's build and its copy. Holding this lock for both makes them one step.
//
// The lock also carries the tree claim (#1115, reopened): cargo names a workspace member's artifacts and fingerprint
// by the package path relative to the workspace root, the same in every checkout, and judges them fresh while no
// source file of the tree that runs cargo is newer than the last build. A checkout whose sources were written before
// another checkout's build would get that build's artifacts. `<target>/.faulk-build-tree` names the tree that built
// last; a build from another tree first sets the mtime of its own `.rs` files to now, so cargo rebuilds its
// workspace members (the registry dependencies stay shared).
//
// The lock is a folder holding the pid of its owner. A waiter takes it over when that process is gone
// (a build killed by force cannot clean up) or, when no pid was written, when it is older than 15 minutes; the
// takeover renames the folder first, which only one waiter can do. A waiter gives up when one holder keeps the lock
// for more than 60 minutes (each new holder starts a new 60 minutes).
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const STALE_MS = 15 * 60 * 1000
// A live holder is never taken over: this only stops a wait behind a hung one. A whole `cargo test` of verify.mjs,
// with the rebuild of the workspace members after a change of tree, is one hold (#1115).
const WAIT_MS = 60 * 60 * 1000

/** @param {number} ms */
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

/** @param {number} pid */
function alive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    return /** @type {NodeJS.ErrnoException} */ (e).code === 'EPERM' // exists, belongs to someone else
  }
}

/**
 * True when the lock folder belongs to nobody any more.
 * @param {string} lock
 */
function abandoned(lock) {
  try {
    const pid = ownerOf(lock)
    if (pid) return !alive(pid) // a live owner keeps its lock, however long the build takes
    return Date.now() - statSync(lock).mtimeMs > STALE_MS // no pid written: only age tells
  } catch {
    return false // just released
  }
}

/** @param {string} lock */
function ownerOf(lock) {
  try {
    const pid = Number(readFileSync(join(lock, 'owner'), 'utf8'))
    return Number.isInteger(pid) && pid > 0 ? pid : 0
  } catch {
    return 0
  }
}

/** Folders never searched for sources when git cannot list them: build outputs, dependencies, git's own. */
const NOT_SOURCES = new Set(['.git', 'node_modules', 'target'])

/**
 * The `.rs` files of a tree, tracked or untracked but not ignored: every crate root of the tree is one of them. A tree
 * git cannot list (no `.git`: a source archive, a build copy; git missing or refusing the folder) is walked instead.
 * @param {string} tree
 * @returns {string[]} paths relative to `tree`
 */
export function rustFiles(tree) {
  let out
  try {
    out = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', '*.rs'], {
      cwd: tree,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
  } catch {
    return walkRustFiles(tree)
  }
  return [...new Set(out.split('\0').filter(Boolean))]
}

/**
 * @param {string} tree
 * @returns {string[]} the `.rs` files under `tree`, relative to it, outside `NOT_SOURCES` folders
 */
function walkRustFiles(tree) {
  const found = []
  const stack = ['']
  while (stack.length) {
    const rel = /** @type {string} */ (stack.pop())
    for (const entry of readdirSync(join(tree, rel), { withFileTypes: true })) {
      const path = rel ? join(rel, entry.name) : entry.name
      if (entry.isDirectory()) {
        if (!NOT_SOURCES.has(entry.name)) stack.push(path)
      } else if (entry.isFile() && entry.name.endsWith('.rs')) found.push(path)
    }
  }
  return found
}

/** The file of the target directory that names the tree whose build ran there last. */
export const CLAIM_FILE = '.faulk-build-tree'

/**
 * Makes cargo rebuild the workspace members of `tree` when the last build in `targetDir` came from another tree (or
 * from no known tree); call it holding the lock, right before the build. Returns true when it invalidated.
 * @param {string} targetDir
 * @param {string} tree the root of the checkout that is about to build
 * @param {{ files?: (tree: string) => string[], touch?: (path: string, time: Date) => void, now?: () => Date, read?: (path: string) => string, write?: (path: string, text: string) => void, canonical?: (path: string) => string }} [deps] injected by the tests
 * @returns {boolean}
 */
export function claimTree(targetDir, tree, deps = {}) {
  const {
    files = rustFiles,
    touch = (p, t) => utimesSync(p, t, t),
    now = () => new Date(),
    read = (p) => readFileSync(p, 'utf8'),
    write = (p, text) => writeFileSync(p, text),
    canonical = (p) => realpathSync.native(p),
  } = deps
  const me = canonical(tree)
  const claim = join(targetDir, CLAIM_FILE)
  let last = ''
  try {
    last = read(claim).trim()
  } catch {
    /* no claim yet: any artifact there may be another tree's */
  }
  if (last === me) return false
  const time = now()
  for (const file of files(me)) {
    try {
      touch(join(me, file), time)
    } catch (e) {
      if (/** @type {NodeJS.ErrnoException} */ (e).code !== 'ENOENT') throw e // deleted since it was listed: not built
    }
  }
  write(claim, me) // after every touch: an interrupted touch leaves the claim to the other tree
  return true
}

/** How long one holder may keep a waiter waiting (FAULK_TARGET_LOCK_WAIT_MS, for the tests). */
const waitMs = () => Number(process.env.FAULK_TARGET_LOCK_WAIT_MS) || WAIT_MS

/**
 * One try at the lock. The deadline runs from the moment the current holder took it, not from the start of the wait:
 * a queue of holders that each release in time never makes a waiter give up (#1115, a whole `cargo test` is one hold).
 * @param {string} lock
 * @param {{ since: number, owner: number }} wait the holder seen last and since when
 * @returns {boolean} true once taken
 */
function attempt(lock, wait) {
  try {
    mkdirSync(lock) // atomic: fails when it exists
    writeFileSync(join(lock, 'owner'), String(process.pid))
    return true
  } catch (e) {
    if (/** @type {NodeJS.ErrnoException} */ (e).code !== 'EEXIST') throw e
    if (abandoned(lock)) {
      try {
        const moved = `${lock}.dead-${process.pid}`
        renameSync(lock, moved) // one waiter wins this
        const pid = ownerOf(moved)
        if (pid && alive(pid))
          renameSync(moved, lock) // a new, live lock taken in between: give it back
        else rmSync(moved, { recursive: true, force: true })
      } catch {
        /* another waiter took it over first */
      }
      return false
    }
    const owner = ownerOf(lock)
    if (owner !== wait.owner)
      Object.assign(wait, { owner, since: Date.now() }) // another holder: its own deadline
    else if (Date.now() - wait.since > waitMs()) throw new Error(`build lock held for too long by pid ${owner}: ${lock}`, { cause: e })
    return false
  }
}

/**
 * Takes the lock of the target directory, waiting for it, and returns the function that releases it. With `tree`
 * (the root of the checkout about to run cargo), also claims the directory for that tree (`claimTree`). The wait
 * blocks the thread: an async caller that must stay interruptible uses `acquireTargetLockAsync`.
 * @param {string} targetDir
 * @param {{ tree?: string }} [options]
 * @returns {() => void}
 */
export function acquireTargetLock(targetDir, { tree } = {}) {
  mkdirSync(targetDir, { recursive: true })
  const lock = join(targetDir, '.faulk-build.lock')
  const wait = { since: Date.now(), owner: -1 }
  while (!attempt(lock, wait)) sleep(500)
  return held(targetDir, lock, tree)
}

/**
 * `acquireTargetLock` that waits on timers, so the caller's signal handlers (Ctrl+C) still run while it waits.
 * @param {string} targetDir
 * @param {{ tree?: string }} [options]
 * @returns {Promise<() => void>}
 */
export async function acquireTargetLockAsync(targetDir, { tree } = {}) {
  mkdirSync(targetDir, { recursive: true })
  const lock = join(targetDir, '.faulk-build.lock')
  const wait = { since: Date.now(), owner: -1 }
  while (!attempt(lock, wait)) await new Promise((resolve) => setTimeout(resolve, 500))
  return held(targetDir, lock, tree)
}

/**
 * The lock is ours: arms its removal at exit, claims the directory for `tree`, returns the release.
 * @param {string} targetDir
 * @param {string} lock
 * @param {string | undefined} tree
 */
function held(targetDir, lock, tree) {
  const remove = () => rmSync(lock, { recursive: true, force: true })
  process.once('exit', remove) // an interrupted script leaves nothing behind
  const release = () => {
    process.removeListener('exit', remove)
    remove()
  }
  try {
    if (tree) claimTree(targetDir, tree)
  } catch (e) {
    release()
    throw e
  }
  return release
}

/**
 * Runs `fn` while holding the lock of the target directory; releases it whatever happens. Pass `{ tree }`, the root
 * of the checkout, when `fn` runs cargo (`claimTree`).
 * @template T
 * @param {string} targetDir
 * @param {() => T} fn
 * @param {{ tree?: string }} [options]
 * @returns {T}
 */
export function withTargetLock(targetDir, fn, options) {
  const release = acquireTargetLock(targetDir, options)
  try {
    return fn()
  } finally {
    release()
  }
}
