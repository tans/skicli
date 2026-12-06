import { mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { userStateDir } from '../platform/paths'
import { renameAtomicFile } from '../platform/atomic-rename'
import { createScheduler, type Scheduler } from '../platform/autosync-scheduler'
import { acquireAcquisitionGate } from '../services/skill-target-lock'
import { planSkillUpgrades, executeSkillUpgradePlan } from '../services/upgrade-service'
import { ConfigStore } from '../stores/config-store'
import { CredentialsStore } from '../stores/credentials-store'
import { resolveRegistry } from '../services/registry-service'
import { InventoryStore } from '../stores/inventory-store'

const coordinate = /^@[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+$/
const configSchema = z.object({
  enabled: z.boolean(),
  minutes: z.number().int().min(5).max(1440),
  registry: z.string().url(),
  skills: z.array(z.string().regex(coordinate)).min(1).max(50)
}).strict()
type Config = z.infer<typeof configSchema>
type Row = { coordinate: string; status: string }
type Report = { at: string; ok: boolean; items: Row[] }
export interface AutosyncOptions {
  interval?: number
  registry?: string
  scheduled?: boolean
  json?: boolean
}

export interface AutosyncDeps {
  home?: string
  scheduler?: Scheduler
  upgrade?: (skill: string, registry: string) => Promise<string>
}

async function read<T>(path: string): Promise<T | undefined> {
  try { return JSON.parse(await readFile(path, 'utf8')) as T }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined; throw error }
}

async function save(path: string, data: unknown): Promise<void> {
  const temp = path + '.' + randomUUID() + '.tmp'
  try {
    await writeFile(temp, JSON.stringify(data, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
    await renameAtomicFile(temp, path)
  } finally { await rm(temp, { force: true }) }
}

async function upgrade(skill: string, registry: string, home?: string): Promise<string> {
  const inventory = await new InventoryStore(home).read()
  const item = inventory.items.find(i => i.registry.replace(/\/+$/, '') === registry
    && '@' + i.namespace + '/' + i.slug === skill)
  if (!item || item.targets.length === 0) return 'not-installed'
  // Exclude disabled, Suite-owned and ambiguous targets rather than enabling or taking ownership.
  if (item.targets.some(t => t.installationState !== 'enabled'
    || (t.installedBy ?? ['direct']).length !== 1 || (t.installedBy ?? ['direct'])[0] !== 'direct')) return 'blocked'
  const credentials = new CredentialsStore(home)
  // Never forward a shell-level token override to a background registry request.
  const tokenForRegistry = (source: string) => credentials.getToken(source)
  const plan = await planSkillUpgrades({
    coordinates: [skill], registry, force: false, tokenForRegistry,
    ...(home === undefined ? {} : { home })
  })
  if (plan.blocked) return 'blocked'
  const result = await executeSkillUpgradePlan(plan, {
    tokenForRegistry, ...(home === undefined ? {} : { home })
  })
  return result.failed || result.notAttempted ? 'failed' : result.upgraded ? 'upgraded' : 'unchanged'
}

export async function autosyncCommand(action: string, skills: string[], options: AutosyncOptions,
  deps: AutosyncDeps = {}): Promise<string> {
  if (!['enable', 'disable', 'status', 'run'].includes(action)) throw new Error('Use autosync enable, disable, status or run')
  if (action !== 'enable' && (skills.length || options.interval !== undefined || options.registry !== undefined)) {
    throw new Error('Skills, --interval and --registry are only valid with autosync enable')
  }
  if (options.scheduled && action !== 'run') throw new Error('--scheduled is only valid with run')
  const dir = join(userStateDir(deps.home), 'autosync')
  const configFile = join(dir, 'config.json')
  const reportFile = join(dir, 'last-run.json')
  const scheduler = () => deps.scheduler ?? createScheduler(dir)
  const getConfig = async () => {
    const value = await read<unknown>(configFile)
    return value === undefined ? undefined : configSchema.parse(value)
  }
  const render = (value: unknown) => JSON.stringify(value, null, options.json ? 0 : 2)
  if (action === 'status') {
    const config = await getConfig()
    return render({ enabled: config?.enabled ?? false, schedulerActive: config ? await scheduler().active() : false,
      config, lastRun: await read<Report>(reportFile) })
  }
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const release = await acquireAcquisitionGate(join(dir, 'gate'), 1000)
  try {
    const config = await getConfig()
    if (action === 'enable') {
      const registry = resolveRegistry(options, process.env, await new ConfigStore(deps.home).read())
      const url = new URL(registry)
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
        throw new Error('Registry must be an HTTP(S) URL without credentials, query or fragment')
      }
      const next = configSchema.parse({
        enabled: false, minutes: options.interval ?? 15, registry, skills: [...new Set(skills)]
      })
      const inventory = await new InventoryStore(deps.home).read()
      for (const skill of next.skills) {
        if (!inventory.items.some(i => i.registry.replace(/\/+$/, '') === registry
          && '@' + i.namespace + '/' + i.slug === skill && i.targets.length)) {
          throw new Error('Install subscribed skill before enabling autosync: ' + skill)
        }
      }
      await save(configFile, next)
      await scheduler().enable(next.minutes)
      await save(configFile, { ...next, enabled: true })
      return render({ enabled: true, minutes: next.minutes, registry, skills: next.skills })
    }
    if (action === 'disable') {
      if (config) await save(configFile, { ...config, enabled: false })
      await scheduler().disable()
      return render({ enabled: false })
    }
    if (!config) {
      if (options.scheduled) return ''
      throw new Error('Enable autosync with explicit installed skill coordinates first')
    }
    if (!config.enabled && options.scheduled) return ''
    const items: Row[] = []
    for (const skill of config.skills) {
      try {
        const status = deps.upgrade ? await deps.upgrade(skill, config.registry) : await upgrade(skill, config.registry, deps.home)
        items.push({ coordinate: skill, status })
      } catch {
        // Do not persist raw network errors, credentials, paths or enterprise content.
        items.push({ coordinate: skill, status: 'failed' })
      }
    }
    const report: Report = { at: new Date().toISOString(), ok: items.every(item => ['unchanged', 'upgraded'].includes(item.status)), items }
    await save(reportFile, report)
    if (!report.ok) {
      // The report is available via status; a scheduled job must expose a nonzero exit.
      throw new Error('Autosync incomplete; run skicli autosync status for details')
    }
    return render(report)
  } finally { await release() }
}
