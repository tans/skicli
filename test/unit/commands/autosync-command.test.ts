import { test, expect } from 'bun:test'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { autosyncCommand } from '../../../src/commands/autosync'
import { systemdUnits, launchAgentPlist, windowsTaskXml } from '../../../src/platform/autosync-scheduler'
import { userStateDir } from '../../../src/platform/paths'

test('explicit subscription, failed run isolation, disable and scheduled no-op', async () => {
  const home = await mkdtemp(join(tmpdir(), 'skicli-autosync-'))
  const registry = 'https://example.com'
  let active = false
  let calls = 0
  const deps = {
    home,
    scheduler: {
      enable: async (minutes: number) => { expect(minutes).toBe(15); active = true },
      disable: async () => { active = false },
      active: async () => active
    },
    upgrade: async (skill: string, source: string) => {
      expect(source).toBe(registry)
      calls++
      return skill.endsWith('/one') ? 'blocked' : 'upgraded'
    }
  }
  try {
    const stateDir = userStateDir(home)
    await mkdir(stateDir)
    await writeFile(join(stateDir, 'inventory.json'), JSON.stringify({
      schemaVersion: 2, records: ['one', 'two'].map(slug => ({
        registry, namespace: 'team', slug,
        targets: [{ agent: 'codex', rootDir: home, installDir: join(home, slug), installedAt: '2026-12-01', version: '1.0.0' }]
      }))
    }))
    await expect(autosyncCommand('enable', [], { registry }, deps)).rejects.toThrow()
    await autosyncCommand('enable', ['@team/one', '@team/two'], { registry }, deps)
    expect(active).toBe(true)
    await expect(autosyncCommand('run', [], {}, deps)).rejects.toThrow('Autosync incomplete')
    const status = JSON.parse(await autosyncCommand('status', [], {}, deps))
    expect(status.lastRun.items.map((item: { status: string }) => item.status)).toEqual(['blocked', 'upgraded'])
    await autosyncCommand('disable', [], {}, deps)
    expect(active).toBe(false)
    expect(await autosyncCommand('run', [], { scheduled: true }, deps)).toBe('')
    expect(calls).toBe(2)
  } finally { await rm(home, { recursive: true, force: true }) }
})

test('scheduler templates preserve paths and use native interval settings', () => {
  const paths = { home: '/home/a & b', executable: '/opt/node', entry: '/home/a & b/cli.js', stateDir: '/tmp/state' }
  expect(systemdUnits(paths, 15).timer).toContain('OnUnitInactiveSec=15min')
  expect(systemdUnits(paths, 15).service).toContain('"/home/a & b/cli.js"')
  expect(launchAgentPlist(paths, 15)).toContain('a &amp; b')
  expect(windowsTaskXml(paths, 15, 'S-1-5-21', '2026-12-01T12:00:00Z')).toContain('<Interval>PT15M</Interval>')
})
