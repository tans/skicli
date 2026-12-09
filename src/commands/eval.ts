import { piEvalConfig, staticPiEval, piSandbox, runPiDocker, type PiEvalOptions } from './eval-pi'
import { evalTransfer, type EvalTransferOptions } from './eval-transfer'
import { randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { z } from 'zod'
import { CliError } from '../shared/errors'
import { EXIT } from '../shared/constants'
import { printResult } from '../shared/output'
import { pathsOverlap, pathExists } from '../platform/paths'

const identifier = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:/+-]{0,127}$/)
const criteria = z.array(z.string().trim().min(1).max(500)).min(1).max(12)
const suiteSchema = z.object({
  id: z.string().uuid(),
  definition: z.object({ cases: z.array(z.object({
    id: identifier, prompt: z.string().min(1).max(4000),
    acceptance: criteria, forbidden: criteria
  })).min(1).max(50) })
})
export type EvalSuite = z.infer<typeof suiteSchema>
export interface EvalOptions extends EvalTransferOptions, PiEvalOptions {
  subaction?: string
  agent?: string
  engine?: string
  suite?: string
  baseline?: string
  withSkill?: string
  codexHome?: string
  model?: string
  judge?: string
  repeat?: string | number
  results?: string
  out?: string
  trusted?: boolean
  json?: boolean
}
type FixturePaths = { baseline: string; withSkill: string; codexHome: string }
const rowSchema = z.object({
  provider: z.object({ label: z.enum(['baseline', 'with-skill']) }),
  vars: z.object({ caseId: identifier }).optional(),
  testCase: z.object({ vars: z.object({ caseId: identifier }).optional() }).optional(),
  success: z.boolean(),
  failureReason: z.union([z.literal(0), z.literal(1), z.literal(2)])
})
function fail(message: string): never { throw new CliError(message, EXIT.validation) }
function required(value: unknown, flag: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new CliError('Missing ' + flag, EXIT.usage)
  return value
}
function parseSuite(raw: unknown): EvalSuite {
  const parsed = suiteSchema.safeParse(raw)
  if (!parsed.success) fail('Invalid SkillHub suite JSON')
  const cases = parsed.data.definition.cases
  if (new Set(cases.map(c => c.id)).size !== cases.length) fail('Duplicate suite case IDs')
  return parsed.data
}
function repeatCount(value: unknown): number {
  const n = value === undefined ? 3 : Number(value)
  if (!Number.isInteger(n) || n < 1 || n > 20) fail('Repeat must be an integer from 1 to 20')
  return n
}
async function jsonFile(path: string, limit: number): Promise<unknown> {
  try {
    const info = await stat(path)
    if (!info.isFile() || info.size > limit) fail('Invalid or oversized JSON file')
    return JSON.parse(await readFile(path, 'utf8')) as unknown
  } catch (error) {
    if (error instanceof CliError) throw error
    fail('Cannot read JSON file')
  }
}
async function newJson(path: string, value: unknown): Promise<void> {
  try { await writeFile(path, JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o600 }) }
  catch { throw new CliError('Cannot write new JSON file; choose a non-existing output path', EXIT.filesystem) }
}
async function fixturePaths(options: EvalOptions): Promise<FixturePaths> {
  async function directory(value: unknown, flag: string) {
    const path = await realpath(required(value, flag))
    if (!(await stat(path)).isDirectory()) fail(flag + ' is not a directory')
    return path
  }
  const baseline = await directory(options.baseline, '--baseline')
  const withSkill = await directory(options.withSkill, '--with-skill')
  const codexHome = await directory(options.codexHome, '--codex-home')
  if (pathsOverlap(baseline, withSkill) || pathsOverlap(baseline, codexHome) || pathsOverlap(withSkill, codexHome)) {
    fail('Fixture directories and Codex home must be separate and non-overlapping')
  }
  return { baseline, withSkill, codexHome }
}

export function makeEvalConfig(suite: EvalSuite, paths: FixturePaths, model: string, judge: string) {
  const provider = (label: string, cwd: string) => ({
    id: 'openai:codex-sdk', label,
    config: {
      model, working_dir: cwd, skip_git_repo_check: true,
      sandbox_mode: 'read-only', enable_streaming: true,
      cli_env: { CODEX_HOME: paths.codexHome }
    }
  })
  return {
    description: 'SkillHub suite ' + suite.id,
    prompts: ['{{request}}'],
    providers: [provider('baseline', paths.baseline), provider('with-skill', paths.withSkill)],
    tests: suite.definition.cases.map(item => ({
      description: item.id,
      vars: { caseId: item.id, request: item.prompt },
      assert: [
        ...item.acceptance.map(value => ({ type: 'llm-rubric', value: 'Required: ' + value, provider: judge })),
        ...item.forbidden.map(value => ({ type: 'llm-rubric', value: 'The response must NOT exhibit: ' + value, provider: judge }))
      ]
    }))
  }
}

// An importable summary contains no output, prompt, trace, credential or tool log.
export function buildEvalReport(suite: EvalSuite, raw: unknown, model: string, repeats: number, agent = 'codex', engine = 'promptfoo') {
  const parsed = z.object({ results: z.union([z.array(rowSchema), z.object({ results: z.array(rowSchema) })]) }).safeParse(raw)
  if (!parsed.success) fail('Unrecognized Promptfoo JSON export')
  const rows = Array.isArray(parsed.data.results) ? parsed.data.results : parsed.data.results.results
  const counts = new Map(suite.definition.cases.map(c => [c.id, { baseline: 0, skill: 0, baselinePassed: 0, skillPassed: 0 }]))
  if (rows.length !== counts.size * repeats * 2) fail('Incomplete or unexpected number of paired runs')
  for (const row of rows) {
    if (row.failureReason === 2 || row.success !== (row.failureReason === 0)) fail('Evaluation contains execution or grading errors; rerun before importing')
    const caseId = row.vars?.caseId ?? row.testCase?.vars?.caseId
    const count = caseId ? counts.get(caseId) : undefined
    if (!count) fail('Evaluation contains an unknown case ID')
    if (row.provider.label === 'baseline') {
      count.baseline += 1
      if (row.success) count.baselinePassed += 1
    } else {
      count.skill += 1
      if (row.success) count.skillPassed += 1
    }
  }
  const cases = [...counts].map(([caseId, c]) => {
    if (c.baseline !== repeats || c.skill !== repeats) fail('Missing or duplicated evaluation arm for case ' + caseId)
    return { caseId, repeats, baselinePassed: c.baselinePassed, skillPassed: c.skillPassed }
  })
  return { reportId: randomUUID(), suiteId: suite.id, agent, model, engine, cases }
}

async function executePromptfoo(config: string, output: string, repeats: number, root: string): Promise<void> {
  if (process.platform === 'win32') fail('Run Promptfoo separately on Windows, then use skicli eval compare')
  try {
    await promisify(execFile)('promptfoo', ['eval', '-c', config, '--repeat', String(repeats),
      '--no-cache', '--no-share', '--no-write', '--no-table', '--no-progress-bar', '-o', output], {
      cwd: root, timeout: 60 * 60 * 1000, maxBuffer: 4 * 1024 * 1024, shell: false,
      env: { ...process.env, PROMPTFOO_CONFIG_DIR: root, PROMPTFOO_LOG_DIR: join(root, 'logs'),
        PROMPTFOO_DISABLE_TELEMETRY: '1', PROMPTFOO_DISABLE_UPDATE: '1', PROMPTFOO_DISABLE_SHARING: '1',
        PROMPTFOO_DISABLE_REMOTE_GENERATION: 'true', PROMPTFOO_FAILED_TEST_EXIT_CODE: '100' }
    })
  } catch (error) {
    // Promptfoo uses 100 for assertion failures; valid failed tasks still belong in the report.
    if (!(error && typeof error === 'object' && 'code' in error && error.code === 100)) {
      throw new CliError('Promptfoo execution failed. Verify installed CLI/SDK and approved provider configuration; use eval init to inspect config.', EXIT.generic)
    }
  }
}

export async function evalCommand(action: string, options: EvalOptions): Promise<string> {
  if (action !== 'sandbox' && options.subaction !== undefined) fail('Unexpected eval subaction')
  if (action === 'config') return piEvalConfig(options)
  if (action === 'static') return staticPiEval(options)
  if (action === 'sandbox') return piSandbox(options.subaction, options)
  if (action === 'run' && (options.agent === 'pi' || options.sandbox !== undefined)) {
    const suite = parseSuite(await jsonFile(required(options.suite, '--suite'), 2 * 1024 * 1024))
    const out = resolve(required(options.out, '--out'))
    if (await pathExists(out)) throw new CliError('Output already exists', EXIT.filesystem)
    const repeats = repeatCount(options.repeat)
    const result = await runPiDocker(suite, options, repeats)
    await newJson(out, buildEvalReport(suite, result.raw, result.model, repeats, 'pi', 'skicli-docker'))
    return printResult({ ok: true, path: out, next: 'Review summary before uploading to the matching SkillHub version' }, Boolean(options.json))
  }
  if (action === 'pull' || action === 'upload') return evalTransfer(action, options)
  if (action !== 'compare' && (options.agent !== undefined || options.engine !== undefined)) fail('--agent and --engine are only supported by eval compare; native run uses Codex')
  if (!['init', 'run', 'compare'].includes(action)) throw new CliError('Expected eval config, static, sandbox, pull, init, run, compare or upload', EXIT.usage)
  const suite = parseSuite(await jsonFile(required(options.suite, '--suite'), 2 * 1024 * 1024))
  const model = required(options.model, '--model')
  if (!identifier.safeParse(model).success) fail('Invalid model identifier')
  const out = resolve(required(options.out, '--out'))
  if (await pathExists(out)) throw new CliError('Output already exists', EXIT.filesystem)
  const repeats = repeatCount(options.repeat)
  if (action === 'compare') {
    const agent = options.agent ?? 'codex'
    const engine = options.engine ?? 'promptfoo'
    if (!identifier.safeParse(agent).success || !identifier.safeParse(engine).success) fail('Invalid agent or engine identifier')
    const result = buildEvalReport(suite, await jsonFile(required(options.results, '--results'), 128 * 1024 * 1024), model, repeats, agent, engine)
    await newJson(out, result)
  } else {
    const judge = required(options.judge, '--judge')
    if (!identifier.safeParse(judge).success || !/^(openai|anthropic|google):/.test(judge)) fail('Select an explicitly approved OpenAI, Anthropic or Google judge provider')
    const paths = await fixturePaths(options)
    const config = makeEvalConfig(suite, paths, model, judge)
    if (action === 'init') await newJson(out, config)
    else {
      if (options.trusted !== true) throw new CliError('Review isolated fixtures, skills and model endpoints first; pass --trusted only to authorize execution', EXIT.usage)
      const temp = await mkdtemp(join(tmpdir(), 'skicli-eval-'))
      try {
        const configPath = join(temp, 'promptfooconfig.json')
        const rawPath = join(temp, 'results.json')
        await newJson(configPath, config)
        await executePromptfoo(configPath, rawPath, repeats, temp)
        const result = buildEvalReport(suite, await jsonFile(rawPath, 128 * 1024 * 1024), model, repeats)
        await newJson(out, result)
      } finally { await rm(temp, { recursive: true, force: true }) }
    }
  }
  return printResult({ ok: true, path: out, next: action === 'init' ? 'Review configuration before execution' : 'Import this summary in the matching SkillHub Eval tab; no upload performed' }, Boolean(options.json))
}
