import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = name => readFileSync(new URL('../src/afterhours/' + name, import.meta.url), 'utf8')
test('vault manager uses selected upload area and refreshes editor after changes', () => {
  const uploader = read('OwnerMedia.jsx')
  assert.match(uploader, /<OwnerVaultManager key=\{area\} area=\{area\} revision=\{mediaRevision\} busy=\{busy\} api=\{api\}/)
  assert.match(uploader, /onChanged=\{\(\) => setMediaRevision\(value => value \+ 1\)\}/)
  assert.ok(uploader.indexOf('<OwnerVaultManager') > uploader.indexOf('</form>'))
  assert.match(uploader, /Skipped \(already exists\)/)
})
test('catalog management is on demand, exact-target and confirmed', () => {
  const manager = read('OwnerVaultManager.jsx')
  assert.match(manager, /if \(!open\) return/)
  assert.match(manager, /fetchPrivateMediaPages\(area, \{ signal: controller.signal \}\)/)
  assert.match(manager, /controller.abort\(\)/)
  assert.match(manager, /window.confirm\('Remove '/)
  assert.match(manager, /api\(\{ action, area, id: current.id, name: current.name/)
  assert.match(manager, /result.ok !== true/)
  assert.match(manager, /preview === current.id/)
  assert.match(manager, /preload="none"/)
  assert.match(manager, /Neither action deletes the underlying storage object/)
})
