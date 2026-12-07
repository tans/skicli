import { readFile, stat, writeFile } from 'node:fs/promises'
import { z } from 'zod'
import { ConfigStore } from '../stores/config-store'
import { CredentialsStore } from '../stores/credentials-store'
import { resolveRegistry, resolveToken } from '../services/registry-service'
import { CliError } from '../shared/errors'
import { EXIT } from '../shared/constants'
import { resolveSkillName } from '../shared/skill-name-parser'

const identifier = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:/+-]{0,127}$/)
const summarySchema = z.object({
  reportId: z.string().uuid(), suiteId: z.string().uuid(),
  agent: identifier, model: identifier, engine: identifier,
  cases: z.array(z.object({
    caseId: identifier, repeats: z.number().int().min(1).max(20),
    baselinePassed: z.number().int().nonnegative(), skillPassed: z.number().int().nonnegative()
  }).strict()).min(1).max(50)
}).strict().refine(report => new Set(report.cases.map(c => c.caseId)).size === report.cases.length
  && report.cases.every(c => c.baselinePassed <= c.repeats && c.skillPassed <= c.repeats))
const suiteSchema = z.object({
  id: z.string().uuid(), definition: z.object({ cases: z.array(z.object({
    id: identifier, prompt: z.string().min(1).max(4000),
    acceptance: z.array(z.string().min(1).max(500)).min(1).max(12),
    forbidden: z.array(z.string().min(1).max(500)).min(1).max(12)
  })).min(1).max(50) })
})
export interface EvalTransferOptions {
  coordinate?: string
  version?: string
  skillId?: string | number
  versionId?: string | number
  registry?: string
  token?: string
  report?: string
  out?: string
}

export function parseEvalSummary(raw: unknown) {
  const parsed = summarySchema.safeParse(raw)
  if (!parsed.success) throw new CliError('Invalid summary report: only paired counts and identifiers are accepted', EXIT.validation)
  return parsed.data
}

function numericId(value: unknown): string {
  const s = String(value ?? '')
  if (!/^[1-9]\d*$/.test(s) || !Number.isSafeInteger(Number(s))) throw new CliError('Provide positive safe skill and version IDs', EXIT.usage)
  return s
}

export async function evalTransfer(action: 'pull' | 'upload', options: EvalTransferOptions): Promise<string> {
  const registry = resolveRegistry(options, process.env, await new ConfigStore().read())
  const token = resolveToken(options, process.env, await new CredentialsStore().getToken(registry))
  if (!token) throw new CliError('Run skicli login with a skill:manage token', EXIT.auth)
  const url = new URL(registry)
  if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))
      || url.username || url.password || url.search || url.hash) {
    throw new CliError('Eval transfers require HTTPS or local loopback HTTP', EXIT.usage)
  }
  async function request(path: string, body?: unknown): Promise<unknown> {
    let response: Response
    try {
      response = await fetch(registry + path, {
        method: body === undefined ? 'GET' : 'POST', redirect: 'error',
        headers: { Authorization: 'Bearer ' + token, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(30_000)
      })
    } catch { throw new CliError('Eval registry request failed', EXIT.network) }
    if (!response.ok) throw new CliError('Eval request rejected (HTTP ' + response.status + ')', [401, 403].includes(response.status) ? EXIT.auth : EXIT.validation)
    const result = await response.json() as { data?: unknown }
    return result.data
  }
  let skillId: string, versionId: string
  if (options.coordinate) {
    if (options.skillId !== undefined || options.versionId !== undefined || !options.version) {
      throw new CliError('Use --coordinate with exact --version, or --skill-id and --version-id', EXIT.usage)
    }
    const { namespace, slug } = resolveSkillName(options.coordinate)
    const detail = z.object({ id: z.number().int().positive().safe() }).parse(
      await request('/api/v1/skills/' + encodeURIComponent(namespace) + '/' + encodeURIComponent(slug)))
    const resolved = z.object({ namespace: z.string(), slug: z.string(), version: z.string(), versionId: z.number().int().positive().safe() }).parse(
      await request('/api/cli/v1/skills/' + encodeURIComponent(namespace) + '/' + encodeURIComponent(slug) + '/resolve?version=' + encodeURIComponent(options.version)))
    if (resolved.namespace !== namespace || resolved.slug !== slug || resolved.version !== options.version) {
      throw new CliError('Registry resolved a different skill or version', EXIT.validation)
    }
    skillId = numericId(detail.id)
    versionId = numericId(resolved.versionId)
  } else {
    if (options.version !== undefined) throw new CliError('--version requires --coordinate', EXIT.usage)
    skillId = numericId(options.skillId)
    versionId = numericId(options.versionId)
  }
  const path = '/api/v1/skill-evals/' + skillId + '/' + versionId
  const overview = z.object({ suite: suiteSchema.nullable() }).parse(await request(path))
  if (!overview.suite) throw new CliError('Create a test suite in SkillHub first', EXIT.validation)
  if (action === 'pull') {
    if (!options.out || options.report !== undefined) throw new CliError('Use eval pull --out suite.json', EXIT.usage)
    await writeFile(options.out, JSON.stringify(overview.suite, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
    return JSON.stringify({ ok: true, suiteId: overview.suite.id, skillId, versionId, path: options.out })
  }
  if (!options.report || options.out !== undefined) throw new CliError('Use eval upload --report report.json', EXIT.usage)
  const file = await stat(options.report)
  if (!file.isFile() || file.size > 50000) throw new CliError('Invalid report file', EXIT.validation)
  const report = parseEvalSummary(JSON.parse(await readFile(options.report, 'utf8')))
  if (report.suiteId !== overview.suite.id) throw new CliError('Report suite does not match current skill version suite', EXIT.validation)
  const ids = new Set(overview.suite.definition.cases.map(c => c.id))
  if (report.cases.length !== ids.size || report.cases.some(c => !ids.has(c.caseId))) throw new CliError('Report cases do not match suite', EXIT.validation)
  const receipt = z.object({ reports: z.array(z.object({ id: z.string().uuid() })) }).parse(await request(path + '/reports', report))
  if (!receipt.reports.some(row => row.id === report.reportId)) throw new CliError('Upload receipt could not be verified; check SkillHub before retrying', EXIT.validation)
  return JSON.stringify({ ok: true, reportId: report.reportId, suiteId: report.suiteId, agent: report.agent, model: report.model })
}
