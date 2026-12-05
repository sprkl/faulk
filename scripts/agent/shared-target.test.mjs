// #1115 (reopened): two worktrees building into one CARGO_TARGET_DIR. Cargo names a workspace member's artifacts and
// fingerprint by the package path relative to the workspace root, the same in every worktree, and judges them fresh
// when no source file of the tree that runs cargo is newer than the last build. So "A edits, B builds, A builds"
// gave A the artifact built from B's sources. These tests run the real cargo on a one-crate workspace.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { acquireTargetLock, claimTree, rustFiles, withTargetLock } from '../../web/scripts/target-lock.mjs'

const cargoMissing = spawnSync('cargo', ['--version'], { stdio: 'ignore' }).status !== 0
const skip = cargoMissing && 'cargo is not installed'

/** A repository A holding a one-binary workspace, a worktree B of it, and one target directory for both. */
function setup() {
  const top = mkdtempSync(join(tmpdir(), 'faulk-shared-target-'))
  const a = join(top, 'a')
  const b = join(top, 'b')
  mkdirSync(join(a, 'crates/proto/src'), { recursive: true })
  writeFileSync(join(a, 'Cargo.toml'), '[workspace]\nmembers = ["crates/proto"]\nresolver = "2"\n')
  writeFileSync(join(a, 'crates/proto/Cargo.toml'), '[package]\nname = "proto"\nversion = "0.1.0"\nedition = "2021"\n')
  writeFileSync(join(a, '.gitignore'), 'target/\n')
  setValue(a, 1)
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: a, stdio: 'ignore' })
  git('init', '-q')
  git('add', '.')
  git('commit', '-qm', 'v1')
  git('worktree', 'add', '-q', b)
  return { top, a, b, target: join(top, 'shared-target') }
}

function setValue(tree, value) {
  writeFileSync(join(tree, 'crates/proto/src/main.rs'), `fn main() {\n    println!("{}", ${value});\n}\n`)
}

/** `cargo run` of the binary in `tree`, as the builders run it: under the target lock, with or without the tree claim. */
function run(tree, target, { claim }) {
  return withTargetLock(
    target,
    () => {
      const out = spawnSync('cargo', ['run', '-p', 'proto'], { cwd: tree, encoding: 'utf8', env: { ...process.env, CARGO_TARGET_DIR: target } })
      if (out.status !== 0) throw new Error(`cargo run failed in ${tree}: ${out.stderr}`)
      return { value: out.stdout.trim(), compiled: /Compiling proto/.test(out.stderr) }
    },
    claim ? { tree } : undefined,
  )
}

test("without the tree claim a tree runs the binary another tree built (the control: cargo's own rule)", { skip }, () => {
  const s = setup()
  try {
    setValue(s.a, 2)
    assert.equal(run(s.b, s.target, { claim: false }).value, '1')
    assert.equal(run(s.a, s.target, { claim: false }).value, '1', "A got B's binary: the defect this test must be able to see")
  } finally {
    rmSync(s.top, { recursive: true, force: true })
  }
})

test('with the tree claim each tree runs the binary built from its own sources', { skip }, () => {
  const s = setup()
  try {
    setValue(s.a, 2) // an edit, a checkout or a merge in A: written before B's build
    assert.equal(run(s.b, s.target, { claim: true }).value, '1')
    assert.equal(run(s.a, s.target, { claim: true }).value, '2')
    assert.equal(run(s.b, s.target, { claim: true }).value, '1')
  } finally {
    rmSync(s.top, { recursive: true, force: true })
  }
})

test('the tree that built last builds nothing again: the claim only invalidates on a change of tree', { skip }, () => {
  const s = setup()
  try {
    assert.equal(run(s.a, s.target, { claim: true }).compiled, true)
    assert.equal(run(s.a, s.target, { claim: true }).compiled, false)
    assert.equal(run(s.b, s.target, { claim: true }).compiled, true)
  } finally {
    rmSync(s.top, { recursive: true, force: true })
  }
})

/** `claimTree` with an in-memory claim file and a recorded touch, for the state transitions. */
function fakeClaim(claim, { files = ['crates/x/src/lib.rs', 'crates/x/src/gone.rs'], failOn = {} } = {}) {
  const log = []
  const deps = {
    canonical: (p) => p,
    files: () => files,
    now: () => new Date(1000),
    read: () => {
      if (claim === null) throw Object.assign(new Error('no claim'), { code: 'ENOENT' })
      return claim
    },
    write: (p, text) => {
      claim = text
      log.push(['write', p, text])
    },
    touch: (p) => {
      const code = Object.entries(failOn).find(([name]) => p.endsWith(name))?.[1]
      if (code) throw Object.assign(new Error(code), { code })
      log.push(['touch', p])
    },
  }
  return { deps, log, claim: () => claim }
}

test('no claim yet: every .rs file of the tree is touched, then the tree claims the directory', () => {
  const f = fakeClaim(null)
  assert.equal(claimTree('T', 'A', f.deps), true)
  assert.deepEqual(
    f.log.map((e) => e[0]),
    ['touch', 'touch', 'write'],
  )
  assert.equal(f.claim(), 'A')
})

test("another tree's claim: touched, then claimed", () => {
  const f = fakeClaim('B\n')
  assert.equal(claimTree('T', 'A', f.deps), true)
  assert.deepEqual(f.log.at(-1), ['write', join('T', '.faulk-build-tree'), 'A'])
})

test("the tree's own claim: nothing is touched nor written", () => {
  const f = fakeClaim('A')
  assert.equal(claimTree('T', 'A', f.deps), false)
  assert.deepEqual(f.log, [])
})

test('a file deleted since it was listed is skipped; any other touch error keeps the old claim', () => {
  const gone = fakeClaim('B', { failOn: { 'gone.rs': 'ENOENT' } })
  assert.equal(claimTree('T', 'A', gone.deps), true)
  assert.equal(gone.claim(), 'A')
  const denied = fakeClaim('B', { failOn: { 'gone.rs': 'EPERM' } })
  assert.throws(() => claimTree('T', 'A', denied.deps), /EPERM/)
  assert.equal(denied.claim(), 'B', 'an interrupted touch must not claim the directory')
})

test('a tree git cannot list (no .git: a source archive, a build copy) is walked for its .rs files', () => {
  const tree = mkdtempSync(join(tmpdir(), 'faulk-no-git-'))
  try {
    for (const file of ['crates/x/src/lib.rs', 'crates/x/build.rs', 'target/debug/build/out.rs', 'web/node_modules/p/a.rs', 'crates/x/Cargo.toml']) {
      mkdirSync(join(tree, file, '..'), { recursive: true })
      writeFileSync(join(tree, file), '')
    }
    assert.deepEqual(rustFiles(tree).sort(), [join('crates', 'x', 'build.rs'), join('crates', 'x', 'src', 'lib.rs')])
  } finally {
    rmSync(tree, { recursive: true, force: true })
  }
})

test('a claim that fails releases the lock it was taken under', () => {
  const dir = mkdtempSync(join(tmpdir(), 'faulk-claim-'))
  try {
    assert.throws(() => acquireTargetLock(dir, { tree: join(dir, 'no-such-tree') }))
    const release = acquireTargetLock(dir) // taken at once: the failed claim did not leave it held
    release()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
