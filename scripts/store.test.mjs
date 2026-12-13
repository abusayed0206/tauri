import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

const paths = [
  'index.html', 'package.json', 'package-lock.json', 'src-tauri/Cargo.toml',
  'src-tauri/Cargo.lock', 'src-tauri/src/main.rs', 'src-tauri/tauri.conf.json',
  'src-tauri/tauri.windows.conf.json', 'src-tauri/gen/windows/bundle.config.json',
]
const args = ['setup', '--name', 'Cloud Notes-Pro', '--identifier', '123Vendor.CloudNotes',
  '--publisher', 'CN=abcdef', '--publisher-display-name', 'Cloud Inc',
  '--description', 'Take notes', '--version', '2.3.4']

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'store-test-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  for (const path of paths) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true })
    copyFileSync(path, join(cwd, path))
  }
  const read = path => readFileSync(join(cwd, path), 'utf8')
  function run(status, ...params) {
    const result = spawnSync(process.execPath, [resolve('scripts/store.mjs'), ...params], { cwd, encoding: 'utf8' })
    assert.equal(result.status, status, result.stderr || result.stdout)
    return result.stderr + result.stdout
  }
  return { run, read, snapshot: () => paths.map(read), write: (path, data) => writeFileSync(join(cwd, path), data) }
}

test('spaced names, lockfiles, Rust library and Store identity stay synchronized', t => {
  const { run, read, snapshot } = fixture(t)
  run(0, ...args)
  assert.match(run(0, 'check'), /cloudnotes-pro\.exe, MSIX 2\.3\.4\.0/)
  assert.match(read('src-tauri/src/main.rs'), /cloudnotes_pro_lib::run/)
  assert.match(read('src-tauri/Cargo.lock'), /name = "cloudnotes-pro"\r?\nversion = "2.3.4"/)
  assert.equal(JSON.parse(read('package-lock.json')).packages[''].name, 'cloudnotes-pro')
  assert.equal(JSON.parse(read(paths.at(-1))).publisher, 'CN=abcdef')
  assert.match(read('index.html'), /<title>Cloud Notes-Pro<\/title>/)
  const after = snapshot()
  run(0, ...args)
  assert.deepEqual(snapshot(), after)
})

test('dry runs and rejected input leave all files untouched', t => {
  const { run, snapshot } = fixture(t)
  const before = snapshot()
  run(0, ...args, '--dry-run')
  run(1, 'setup')
  for (const [key, value] of [['--name', 'CON'], ['--version', '1.65536.0'], ['--version', '1.0.0.1'],
    ['--publisher', 'Wrong'], ['--identifier', 'Bad_ID'], ['--description', 'A & B']]) {
    const invalid = [...args]
    invalid[args.indexOf(key) + 1] = value
    run(1, ...invalid)
  }
  assert.deepEqual(snapshot(), before)
})

test('independent edits fail validation with the affected file', t => {
  const { run, read, write } = fixture(t)
  run(0, ...args)
  for (const [path, from] of [[paths[7], 'CN=abcdef'], [paths[8], 'CN=abcdef'],
    [paths[7], '123Vendor.CloudNotes'], [paths[5], 'cloudnotes_pro_lib'], [paths[1], '2.3.4']]) {
    const original = read(path)
    write(path, original.replace(from, 'changed'))
    assert.ok(run(1, 'check').includes(path.split('/').at(-1)))
    write(path, original)
  }
})

test('renaming preserves the configured version and custom long description', t => {
  const { run, read, write } = fixture(t)
  run(0, ...args)
  const path = 'src-tauri/tauri.conf.json'
  const config = JSON.parse(read(path))
  config.bundle.longDescription = 'Custom text'
  write(path, JSON.stringify(config))
  const rename = args.slice(0, -2)
  rename[2] = 'Cloud Planner'
  run(0, ...rename)
  assert.match(run(0, 'check'), /cloudplanner\.exe, MSIX 2\.3\.4\.0/)
  assert.equal(JSON.parse(read(path)).bundle.longDescription, 'Custom text')
})
