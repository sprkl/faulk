import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { acquireTargetLockAsync, withTargetLock } from '../../web/scripts/target-lock.mjs'

const temp = () => mkdtempSync(join(tmpdir(), 'faulk-lock-'))

test('the lock is held while the function runs and released after', () => {
  const dir = temp()
  try {
    const lock = join(dir, '.faulk-build.lock')
    const result = withTargetLock(dir, () => {
      assert.equal(existsSync(lock), true)
      return 42
    })
    assert.equal(result, 42)
    assert.equal(existsSync(lock), false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the lock is released when the function throws', () => {
  const dir = temp()
  try {
    assert.throws(() => withTargetLock(dir, () => { throw new Error('boom') }), /boom/)
    assert.equal(existsSync(join(dir, '.faulk-build.lock')), false)
    assert.equal(withTargetLock(dir, () => 'again'), 'again')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a lock whose owner is gone is taken over at once', () => {
  const dir = temp()
  try {
    const lock = join(dir, '.faulk-build.lock')
    mkdirSync(lock)
    const dead = spawnSync(process.execPath, ['-e', '0'])
    writeFileSync(join(lock, 'owner'), String(dead.pid)) // a pid that has just exited
    assert.equal(withTargetLock(dir, () => 'taken'), 'taken')
    assert.equal(existsSync(lock), false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a lock left by a dead build is taken over once stale', () => {
  const dir = temp()
  try {
    const lock = join(dir, '.faulk-build.lock')
    mkdirSync(lock)
    const old = new Date(Date.now() - 16 * 60 * 1000)
    utimesSync(lock, old, old)
    assert.equal(withTargetLock(dir, () => 'taken'), 'taken')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// #1115: verify.mjs holds the lock for a whole `cargo test`, so waiters can queue behind several holders.
const LOCK_URL = new URL('../../web/scripts/target-lock.mjs', import.meta.url).href
const later = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
/** A live process whose pid can own the lock. */
const sleeper = () => spawn(process.execPath, ['-e', 'setTimeout(() => {}, 20000)'], { stdio: 'ignore' })

/** In a child process: waits for the lock of `dir` with a deadline of `waitMs`; resolves to "taken" or the error. */
function waiter(dir, waitMs) {
  const code = `
    import { withTargetLock } from ${JSON.stringify(LOCK_URL)}
    try { console.log(withTargetLock(process.argv[1], () => 'taken')) } catch (e) { console.log(e.message) }
  `
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', code, dir], {
      env: { ...process.env, FAULK_TARGET_LOCK_WAIT_MS: String(waitMs) },
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    let out = ''
    child.stdout.on('data', (d) => (out += d))
    child.on('close', () => resolve(out.trim()))
  })
}

test('each new holder gives the waiter a new deadline: a queue of holders that release in time never fails it', async () => {
  const dir = temp()
  const [a, b] = [sleeper(), sleeper()]
  try {
    const lock = join(dir, '.faulk-build.lock')
    mkdirSync(lock)
    writeFileSync(join(lock, 'owner'), String(a.pid))
    const result = waiter(dir, 1000)
    await later(700)
    writeFileSync(join(lock, 'owner'), String(b.pid)) // the next holder took it
    await later(700)
    rmSync(lock, { recursive: true, force: true }) // 1.4 s in all, more than one deadline
    assert.equal(await result, 'taken')
  } finally {
    a.kill()
    b.kill()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('one live holder past the deadline still makes the waiter give up', async () => {
  const dir = temp()
  const a = sleeper()
  try {
    const lock = join(dir, '.faulk-build.lock')
    mkdirSync(lock)
    writeFileSync(join(lock, 'owner'), String(a.pid))
    assert.match(await waiter(dir, 600), /build lock held for too long by pid \d+/)
  } finally {
    a.kill()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the async wait leaves the event loop running (signal handlers, timers), then takes the lock', async () => {
  const dir = temp()
  const a = sleeper()
  try {
    const lock = join(dir, '.faulk-build.lock')
    mkdirSync(lock)
    writeFileSync(join(lock, 'owner'), String(a.pid))
    let ticks = 0
    const timer = setInterval(() => ticks++, 100)
    setTimeout(() => rmSync(lock, { recursive: true, force: true }), 800)
    const release = await acquireTargetLockAsync(dir)
    clearInterval(timer)
    assert.ok(ticks >= 5, `the loop ran while waiting (${ticks} ticks)`)
    assert.equal(existsSync(lock), true)
    release()
    assert.equal(existsSync(lock), false)
  } finally {
    a.kill()
    rmSync(dir, { recursive: true, force: true })
  }
})
