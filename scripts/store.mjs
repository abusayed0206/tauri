import { readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'

const usage = `npm run setup -- --name "Cloud Notes" --identifier Vendor.CloudNotes --publisher "CN=..." --publisher-display-name "Vendor" --description "Take notes" [--version 1.0.0] [--dry-run]
npm run store:check [-- --allow-template]
Use exact Partner Center values. Names must form a Windows binary name using ASCII letters, digits and hyphens after removing spaces.`

function main() {
  const [, , command, ...args] = process.argv
  const setup = command === 'setup'
  const string = { type: 'string' }
  const flag = { type: 'boolean' }
  const { values } = parseArgs({ args, options: {
    help: flag,
    ...(setup ? {
      name: string, identifier: string, publisher: string,
      'publisher-display-name': string, description: string, version: string, 'dry-run': flag,
    } : { 'allow-template': flag }),
  } })
  if (values.help) return console.log(usage)

  const files = new Map()
  function read(path) {
    const data = readFileSync(path, 'utf8')
    files.set(path, data)
    return data
  }
  const json = path => JSON.parse(read(path))
  const base = json('src-tauri/tauri.conf.json')
  const windows = json('src-tauri/tauri.windows.conf.json')
  const bundle = json('src-tauri/gen/windows/bundle.config.json')
  const pkg = json('package.json')
  const lock = json('package-lock.json')
  const name = setup ? values.name : base.productName
  const identifier = setup ? values.identifier : base.identifier
  const publisher = setup ? values.publisher : base.bundle.publisher
  const display = setup ? values['publisher-display-name'] : bundle.publisherDisplayName
  const description = setup ? values.description : base.bundle.shortDescription
  const version = setup ? values.version ?? (base.productName === 'MyApp' ? '1.0.0' : base.version) : base.version
  const errors = []
  function check(condition, message) {
    if (!condition) errors.push(message)
  }
  const template = values['allow-template'] && name === 'MyApp' && identifier === 'com.example.myapp'
    && publisher === 'CN=YourName' && display === 'Your Name' && description === 'A MyApp built with Tauri'
  // tauri-windows-bundle substitutes these strings directly into XML via replaceAll.
  for (const [key, value] of Object.entries({ name, identifier, publisher, 'publisher-display-name': display, description, version })) {
    check(typeof value === 'string' && value.trim() && value.trim() === value &&
      !/[<>&"\x00-\x1f]|\$[&$'`]|\{\{/.test(value), `Missing or unsafe --${key} value`)
  }
  if (errors.length) throw Error(errors.join('\n') + '\n' + usage)
  const binary = name.replaceAll(' ', '').toLowerCase()
  check(/^[a-z][a-z0-9-]*$/.test(binary) && binary.length <= 64 &&
    !/^(con|prn|aux|nul|com\d|lpt\d|test|build|deps|examples|incremental)$/.test(binary), 'Invalid or reserved binary name derived from --name')
  check(/^[a-zA-Z0-9.-]{3,50}$/.test(identifier), 'Invalid --identifier (expected 3-50 letters, digits, dots or hyphens)')
  check(/^CN=[^\s,.]/.test(publisher), 'Expected --publisher starting with CN= and a common name')
  check(/^(0|[1-9]\d{0,4})(\.(0|[1-9]\d{0,4})){2}$/.test(version) &&
    version.split('.').every(n => Number(n) <= 65535) && (template || !version.startsWith('0.')),
    'Use a three-part --version with major >= 1 and components <= 65535')
  if (!template) {
    check(binary !== 'myapp' && !/^com\.example\./i.test(identifier) && publisher !== 'CN=YourName'
      && display !== 'Your Name' && description !== 'A MyApp built with Tauri', 'Template identity remains. Run npm run setup -- --help')
  }

  const edits = new Map()
  function sync(file, object, fields) {
    for (const [key, value] of Object.entries(fields)) {
      check(setup || object[key] === value, `${file}: ${key} should be ${value}`)
      object[key] = value
    }
  }
  for (const [path, config] of [['src-tauri/tauri.conf.json', base], ['src-tauri/tauri.windows.conf.json', windows]]) {
    sync(path, config, { productName: name, identifier })
    sync(path, config.bundle, { publisher })
    if (config === base || 'version' in config) sync(path, config, { version })
    if ('mainBinaryName' in config) sync(path, config, { mainBinaryName: binary })
    const previous = config.bundle.shortDescription
    if (config === base || 'shortDescription' in config.bundle) sync(path, config.bundle, { shortDescription: description })
    if (setup && (config.bundle.longDescription === previous ||
        config.bundle.longDescription === 'A MyApp built with Tauri. Replace this with your own description.')) {
      config.bundle.longDescription = description
    }
    if (config.app?.windows) sync(path, config.app.windows.find(w => w.label === 'main'), { title: name })
  }
  sync('bundle.config.json', bundle, { publisher, publisherDisplayName: display })
  sync('package.json', pkg, { name: binary, version })
  for (const obj of [lock, lock.packages['']]) sync('package-lock.json', obj, { name: binary, version })
  for (const [path, obj] of [
    ['package.json', pkg], ['package-lock.json', lock], ['src-tauri/tauri.conf.json', base],
    ['src-tauri/tauri.windows.conf.json', windows], ['src-tauri/gen/windows/bundle.config.json', bundle],
  ]) edits.set(path, JSON.stringify(obj, null, 2) + '\n')

  // Only edit the template's named sections and local lock entry, never dependency names.
  const cargo = 'src-tauri/Cargo.toml'
  let toml = read(cargo)
  const oldName = toml.match(/^\[package\]\s+name = "([^"]+)"/m)?.[1]
  const lib = binary.replaceAll('-', '_') + '_lib'
  function replace(path, text, regex, replacement) {
    if (!regex.test(text)) throw Error(`Missing expected field in ${path}: ${regex}`)
    const next = text.replace(regex, replacement)
    check(setup || next === text, `${path}: expected ${replacement}`)
    return next
  }
  for (const [section, fields] of [['package', { name: binary, version, description }], ['lib', { name: lib }]]) {
    const start = toml.indexOf('[' + section + ']')
    if (start < 0) throw Error('Missing Cargo section ' + section)
    const end = toml.indexOf('\n[', start)
    let block = toml.slice(start, end < 0 ? undefined : end)
    for (const [key, value] of Object.entries(fields)) {
      block = replace(cargo, block, new RegExp('^' + key + ' = .*$', 'm'), key + ' = ' + JSON.stringify(value))
    }
    toml = toml.slice(0, start) + block + (end < 0 ? '' : toml.slice(end))
  }
  edits.set(cargo, toml)
  const cargoLock = 'src-tauri/Cargo.lock'
  const entries = read(cargoLock).split('[[package]]')
  const local = entries.findIndex(entry => entry.trimStart().startsWith(`name = "${oldName}"`) && !/^source = /m.test(entry))
  if (local < 0) throw Error('Cargo.lock is missing the local Cargo package')
  entries[local] = replace(cargoLock, entries[local], /^name = .*$/m, `name = "${binary}"`)
  entries[local] = replace(cargoLock, entries[local], /^version = .*$/m, `version = "${version}"`)
  edits.set(cargoLock, entries.join('[[package]]'))
  const main = 'src-tauri/src/main.rs'
  edits.set(main, replace(main, read(main), /\b\w+::run\(\)/, lib + '::run()'))
  const html = 'index.html'
  edits.set(html, replace(html, read(html), /<title>.*?<\/title>/, `<title>${name}</title>`))
  if (errors.length) throw Error(errors.join('\n'))
  if (setup) {
    for (const [path, data] of edits) {
      if (files.get(path) === data) continue
      console.log(values['dry-run'] ? 'Would update' : 'Updating', path)
      if (!values['dry-run']) writeFileSync(path, data)
    }
  }
  console.log(`${template ? 'Template' : 'Local identity'} OK: ${identifier}, ${binary}.exe, MSIX ${version}.0`)
}

try {
  main()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}

