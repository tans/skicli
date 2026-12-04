import { describe, expect, test } from 'bun:test'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ConfigStore } from '../../../src/stores/config-store'

function makeTempHome() {
  return mkdtemp(join(tmpdir(), 'skillhub-store-test-'))
}

describe('ConfigStore', () => {
  test('does not read or overwrite legacy or upstream state', async () => {
    const home = await makeTempHome()
    for (const dir of ['.skillcli', '.skillhub']) {
      await mkdir(join(home, dir))
      await writeFile(join(home, dir, 'config.json'), '{"registry":"https://old.example.com"}')
    }
    const store = new ConfigStore(home)
    expect(await store.read()).toEqual({})
    await store.setRegistry('https://new.example.com')
    expect(JSON.parse(await readFile(join(home, '.skicli', 'config.json'), 'utf8'))).toEqual({ registry: 'https://new.example.com' })
    for (const dir of ['.skillcli', '.skillhub']) {
      expect(JSON.parse(await readFile(join(home, dir, 'config.json'), 'utf8'))).toEqual({ registry: 'https://old.example.com' })
    }
  })

  test('read() returns empty object when file missing', async () => {
    const home = await makeTempHome()
    const store = new ConfigStore(home)

    const config = await store.read()
    expect(config).toEqual({})
  })

  test('write() then read() round-trips', async () => {
    const home = await makeTempHome()
    const store = new ConfigStore(home)

    const original = { registry: 'https://example.com', defaultAgent: 'codex' }
    await store.write(original)

    const config = await store.read()
    expect(config).toEqual(original)
  })

  test('setRegistry() merges into existing config', async () => {
    const home = await makeTempHome()
    const store = new ConfigStore(home)

    // Write initial config with defaultAgent only
    await store.write({ defaultAgent: 'codex' })

    // setRegistry should merge, not overwrite
    await store.setRegistry('https://new.com')

    const config = await store.read()
    expect(config.registry).toBe('https://new.com')
    expect(config.defaultAgent).toBe('codex')
  })

  test('setRegistry() preserves third-party and unknown fields', async () => {
    const home = await makeTempHome()
    const store = new ConfigStore(home)
    await store.write({
      self_update_url: 'https://skillhub.example.com/version.json',
      auto_self_upgrade: false,
      futureField: { enabled: true }
    })

    await store.setRegistry('https://registry.example.com')

    expect(await store.read()).toEqual({
      self_update_url: 'https://skillhub.example.com/version.json',
      auto_self_upgrade: false,
      futureField: { enabled: true },
      registry: 'https://registry.example.com'
    })
  })
})
