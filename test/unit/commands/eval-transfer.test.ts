import { test, expect } from 'bun:test'
import { parseEvalSummary } from '../../../src/commands/eval-transfer'
import { randomUUID } from 'node:crypto'

const sample = () => ({ reportId: randomUUID(), suiteId: randomUUID(), agent: 'claude-code',
  model: 'example-model', engine: 'promptfoo', cases: [{ caseId: 'case-1', repeats: 3, baselinePassed: 1, skillPassed: 3 }] })

test('preserves external agent identity', () => {
  expect(parseEvalSummary(sample()).agent).toBe('claude-code')
})
test('rejects raw outputs and impossible counts', () => {
  expect(() => parseEvalSummary({ ...sample(), output: 'private' })).toThrow()
  expect(() => parseEvalSummary({ ...sample(), cases: [{ caseId: 'case-1', repeats: 3, baselinePassed: 1, skillPassed: 4 }] })).toThrow()
})
test('rejects duplicate case IDs', () => {
  const report = sample()
  expect(() => parseEvalSummary({ ...report, cases: [...report.cases, ...report.cases] })).toThrow()
})
