// #1115: a build that leaves an artifact at a path every checkout sharing the target directory uses is one step with
// its use (an execution, a copy). Two processes do "build (write the artifact), then use (read it back)" at once;
// each must read back its own build.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

const LOCK_URL = new URL('../../web/scripts/target-lock.mjs', import.meta.url).href
const temp = () => mkdtempSync(join(tmpdir(), 'faulk-lock-use-'))

/** In a child process: write the artifact, wait, read it back; prints what was read. `locked` takes the lock around all three. */
function buildThenUse(dir, id, startDelayMs, locked) {
  const code = `
    import { readFileSync, writeFileSync } from 'node:fs'
    import { join } from 'node:path'
    import { withTargetLock } from ${JSON.stringify(LOCK_URL)}
    const [dir, id, delay, mode] = process.argv.slice(1)
    const file = join(dir, 'artifact')
    const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
    const step = () => { writeFileSync(file, id); sleep(600); return readFileSync(file, 'utf8') }
    sleep(Number(delay))
    console.log(mode === 'locked' ? withTargetLock(dir, step) : step())
  `
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', code, dir, id, String(startDelayMs), locked ? 'locked' : 'free'], { stdio: ['ignore', 'pipe', 'inherit'] })
    let out = ''
    child.stdout.on('data', (d) => (out += d))
    child.on('close', () => resolve(out.trim()))
  })
}

test("without the lock a second build lands between the first one's build and its use (the control)", async () => {
  const dir = temp()
  try {
    const [a, b] = await Promise.all([buildThenUse(dir, 'A', 0, false), buildThenUse(dir, 'B', 250, false)])
    assert.equal(a, 'B', "A used B's artifact: the interleaving this test must be able to see")
    assert.equal(b, 'B')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("under the lock a second build cannot land between the first one's build and its use", async () => {
  const dir = temp()
  try {
    const [a, b] = await Promise.all([buildThenUse(dir, 'A', 0, true), buildThenUse(dir, 'B', 250, true)])
    assert.equal(a, 'A')
    assert.equal(b, 'B')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// The builders of a fixed-path artifact: each takes the lock before its cargo call and keeps it through the use
// (the execution of `cargo run`, the copy of a module or of the helper's executable).
const BUILDERS = [
  ['web/scripts/gen-protocol.mjs', /withTargetLock\([^]*?'run'[^]*?\n\)/],
  ['web/scripts/build-wasm.mjs', /withTargetLock\([^]*?'build'[^]*?readFileSync/],
  ['web/scripts/build-proto.mjs', /withTargetLock\([^]*?'build'[^]*?copyFileSync/],
  ['web/tests/e2e/agent-scenario.spec.ts', /withTargetLock\([^]*?'build'[^]*?copyFileSync/],
]
for (const [file, shape] of BUILDERS) {
  test(`${file} holds the target lock from the cargo build to the end of the use`, () => {
    assert.match(readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8'), shape)
  })
  // #1115 (reopened): without the claim, cargo judges another checkout's build fresh for this one (shared-target.test.mjs).
  test(`${file} claims the target directory for its own tree`, () => {
    assert.match(readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8'), /withTargetLock\([^]*?\{ tree: (root|ROOT) \},?\s*\)/)
  })
}

// The order lock, step, release is tested on runRootStep itself (verify-plan.test.mjs); this checks verify.mjs uses it.
test('verify.mjs runs its root steps through runRootStep, with the lock that waits on timers', () => {
  const text = readFileSync(new URL('./verify.mjs', import.meta.url), 'utf8')
  assert.match(text, /for \(const s of rootSteps\(decision\)\)[^]*?await runRootStep\(s, \{ env, root, acquire: acquireTargetLockAsync,/)
})
