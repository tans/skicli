import { describe, expect, test } from 'bun:test'
import { buildEvalReport, makeEvalConfig, type EvalSuite } from '../../../src/commands/eval'
const suite: EvalSuite = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', definition: { cases: [
  { id: 'case1', prompt: 'Review sample', acceptance: ['Correct'], forbidden: ['Invents'] }
] } }
const row = (label: string, success: boolean, failureReason = success ? 0 : 1) => ({
  provider: { label }, vars: { caseId: 'case1' }, success, failureReason,
  response: { output: 'private-output-not-for-upload' }
})
describe('paired Skill evaluation', () => {
  test('config uses the same model and criteria in separate read-only fixtures', () => {
    const config = makeEvalConfig(suite, { baseline: '/baseline', withSkill: '/candidate', codexHome: '/clean-home' }, 'model', 'openai:judge')
    expect(config.providers.map(p => p.label)).toEqual(['baseline', 'with-skill'])
    expect(config.providers.map(p => p.config.model)).toEqual(['model', 'model'])
    expect(config.providers.map(p => p.config.working_dir)).toEqual(['/baseline', '/candidate'])
    expect(config.providers.every(p => p.config.sandbox_mode === 'read-only')).toBe(true)
    expect(config.tests[0]?.assert).toHaveLength(2)
  })
  test('reports paired counts and never includes private outputs', () => {
    const report = buildEvalReport(suite, { results: { results: [row('baseline', false), row('baseline', true), row('with-skill', true), row('with-skill', true)] } }, 'model', 2)
    expect(report.cases).toEqual([{ caseId: 'case1', repeats: 2, baselinePassed: 1, skillPassed: 2 }])
    expect(report.suiteId).toBe(suite.id)
    expect(JSON.stringify(report)).not.toContain('private-output')
  })
  test('rejects execution errors and unpaired runs', () => {
    expect(() => buildEvalReport(suite, { results: [row('baseline', false, 2), row('with-skill', true)] }, 'model', 1)).toThrow()
    expect(() => buildEvalReport(suite, { results: [row('baseline', false), row('baseline', true)] }, 'model', 1)).toThrow()
    expect(() => buildEvalReport(suite, { results: [row('baseline', false)] }, 'model', 1)).toThrow()
  })
})
