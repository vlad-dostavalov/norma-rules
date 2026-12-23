import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  computeRulesHealth,
  detectConflicts,
  evaluateUiIr,
  figmaSnapshotToUiIr,
  htmlToUiIr,
  queryRules,
  validateOntology,
  validateRule,
  vueToUiIr,
} from '../dist/engine.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const starterDir = resolve(root, 'examples/starter-pack')
const ontology = JSON.parse(readFileSync(resolve(starterDir, 'ontology.json'), 'utf8'))
const rules = JSON.parse(readFileSync(resolve(starterDir, 'rules.json'), 'utf8'))

describe('norma-rules core engine', () => {
  it('validates starter ontology and rules with zero conflicts', () => {
    assert.deepEqual(validateOntology(ontology), [])
    assert.equal(rules.length, 7)
    for (const rule of rules) {
      assert.deepEqual(validateRule(rule, ontology), [], `Rule ${rule.id} failed validation`)
    }
    for (let i = 0; i < rules.length; i++) {
      const candidate = rules[i]
      const others = rules.filter((_, idx) => idx !== i)
      const report = detectConflicts(others, candidate, ontology)
      assert.equal(report.ok, true, `Rule ${candidate.id} conflicts: ${JSON.stringify(report.findings)}`)
    }
  })

  it('rejects unknown component, slot, pattern, and context references', () => {
    const bad = {
      id: 'ACME-SEL-090',
      title: 'Rule with unknown ontology references',
      kind: 'selection',
      status: 'draft',
      severity: 'warning',
      scope: {
        components: ['GhostWidget'],
        slots: ['PageHeader.missingSlot'],
        patterns: ['unknown-pattern'],
      },
      when: {
        contexts: { mode: 'teleport' },
      },
      then: {
        action: 'use',
        target: 'GhostWidget',
        guidance: 'Should fail validation against closed ontology.',
      },
      why: 'Tests closed-world ontology validation.',
    }
    const issues = validateRule(bad, ontology)
    assert.ok(issues.length >= 4)
    assert.ok(issues.every((i) => i.code === 'UNKNOWN_REFERENCE'))
  })

  it('detects direct contradictions, cardinality overlaps, invariant violations, and supports symmetric overrides', () => {
    // 1. Direct contradiction: recommending forbidden TextInput[readonly]
    const direct = detectConflicts(
      rules,
      {
        id: 'ACME-SEL-091',
        title: 'Use TextInput readonly for detail views',
        kind: 'selection',
        status: 'draft',
        severity: 'warning',
        scope: { components: ['TextInput'], patterns: ['detail-screen'] },
        when: { contexts: { mode: 'view' }, componentProp: { readonly: true } },
        then: { action: 'use', target: 'TextInput', guidance: 'Use TextInput with readonly=true.' },
        why: 'Contradicts ACME-FORBID-001.',
      },
      ontology,
    )
    assert.equal(direct.ok, false)
    assert.ok(direct.findings.some((f) => f.code === 'DIRECT_CONTRADICTION' && f.againstRuleId === 'ACME-FORBID-001'))

    // 2. Cardinality overlap: Select 3..10 overlaps RadioGroup 2..4
    const cardinality = detectConflicts(
      rules,
      {
        id: 'ACME-SEL-092',
        title: 'Use Select for 3 to 10 options',
        kind: 'selection',
        status: 'draft',
        severity: 'guidance',
        scope: { components: ['Select'], patterns: ['form-section'] },
        when: { contexts: { choiceKind: 'single' }, cardinality: { metric: 'options', min: 3, max: 10 } },
        then: { action: 'prefer', target: 'Select', guidance: 'Use Select for 3–10 options.' },
        why: 'Overlaps ACME-SEL-001 (2..4).',
      },
      ontology,
    )
    assert.equal(cardinality.ok, false)
    assert.ok(cardinality.findings.some((f) => f.code === 'DIRECT_CONTRADICTION' && f.againstRuleId === 'ACME-SEL-001'))

    // 3. Invariant violation (static slot limit + emergent cases.valid check)
    const draftConflict = JSON.parse(readFileSync(resolve(starterDir, 'draft-conflict.json'), 'utf8'))
    const inv = detectConflicts(rules, draftConflict, ontology)
    assert.equal(inv.ok, false)
    assert.equal(
      inv.findings.filter((f) => f.code === 'INVARIANT_VIOLATION' && f.againstRuleId === 'ACME-COMP-001').length,
      2,
    )

    // 4. Unresolved overlap vs explicit symmetric override
    const overlap = {
      id: 'ACME-STATE-093',
      title: 'Allow closing non-blocking import error banners',
      kind: 'state',
      status: 'draft',
      severity: 'guidance',
      scope: { components: ['AlertBanner'], patterns: ['form-section'] },
      when: { contexts: { errorScope: 'section' }, componentProp: { severity: 'error' } },
      then: { action: 'require', target: 'AlertBanner', props: { closable: true }, guidance: 'Allow closable=true.' },
      why: 'Tests overlap and explicit override precedence.',
    }
    assert.equal(detectConflicts(rules, overlap, ontology).ok, false)
    const overridden = { ...overlap, priority: 200, overrides: ['ACME-STATE-001'] }
    assert.equal(detectConflicts(rules, overridden, ontology).ok, true)
    const baseState001 = rules.find((r) => r.id === 'ACME-STATE-001')
    assert.equal(detectConflicts([overridden], baseState001, ontology).ok, true)
  })

  it('audits Figma, HTML, and Vue consistently via UI IR with surfaceOverrides', () => {
    const figmaSnapshot = {
      root: { id: '0:1', name: 'Detail Screen' },
      instances: [
        {
          nodeId: '1:1',
          name: 'TextInput',
          componentSetName: 'Acme / TextInput',
          variantProperties: { State: 'Read-only' },
        },
      ],
      headers: [{ nodeId: '1:2', name: 'PageHeader', primaryButtons: 2 }],
      unboundColors: [{ nodeId: '1:3', hex: '#1d4ed8' }],
      texts: [],
    }
    const html = `
      <page-header>
        <template #actions>
          <acme-button label="Approve" />
          <acme-button label="Sign" variant="primary" />
        </template>
      </page-header>
      <div style="color: #1d4ed8">
        <acme-text-input readonly value="42" />
      </div>
    `
    const vue = `
      <template>
        <!-- <TextInput readonly /> ignored inside comment -->
        <PageHeader>
          <template #actions>
            <Button label="Approve" />
            <Button label="Sign" variant="primary" />
          </template>
        </PageHeader>
        <div style="color: #1d4ed8">
          <TextInput readonly />
        </div>
      </template>
    `

    const figmaRes = evaluateUiIr(figmaSnapshotToUiIr(figmaSnapshot, ontology), rules)
    const htmlRes = evaluateUiIr(htmlToUiIr(html, ontology), rules)
    const vueRes = evaluateUiIr(vueToUiIr(vue, ontology), rules)

    const expected = ['ACME-COMP-001', 'ACME-FORBID-001', 'ACME-FORBID-002']
    assert.deepEqual(figmaRes.violations.map((v) => v.ruleId).sort(), expected)
    assert.deepEqual(htmlRes.violations.map((v) => v.ruleId).sort(), expected)
    assert.deepEqual(vueRes.violations.map((v) => v.ruleId).sort(), expected)

    // surfaceOverrides: ACME-FORBID-002 is warning on Figma, error on HTML & Vue
    assert.equal(figmaRes.violations.find((v) => v.ruleId === 'ACME-FORBID-002')?.severity, 'warning')
    assert.equal(htmlRes.violations.find((v) => v.ruleId === 'ACME-FORBID-002')?.severity, 'error')
    assert.equal(vueRes.violations.find((v) => v.ruleId === 'ACME-FORBID-002')?.severity, 'error')
  })

  it('queries scoped rules and computes pack health metrics', () => {
    const headerRules = queryRules(rules, { slots: ['PageHeader.actions'], surface: 'vue' })
    assert.deepEqual(
      headerRules.map((r) => r.id).sort(),
      ['ACME-COMP-001', 'ACME-STATE-002'],
    )

    const health = computeRulesHealth(rules, ontology)
    assert.equal(health.packId, 'acme-ui')
    assert.equal(health.totalRules, 7)
    assert.equal(health.autoChecked, 5)
    assert.equal(health.ontologyCoverage.components.percent, 100)
    assert.equal(health.ontologyCoverage.patterns.percent, 100)
    assert.equal(health.ontologyCoverage.contexts.percent, 100)
  })

  it('runs standalone CLI for --check, --health, and rejects conflicting --candidate', () => {
    const cli = resolve(root, 'bin/norma-rules.mjs')
    const okOut = execFileSync(
      process.execPath,
      [
        cli,
        '--ontology',
        resolve(starterDir, 'ontology.json'),
        '--domains',
        resolve(starterDir, 'domains'),
        '--rules',
        resolve(starterDir, 'rules.json'),
        '--check',
      ],
      { encoding: 'utf8' },
    )
    assert.match(okOut, /norma-rules: OK/)

    const healthJson = JSON.parse(
      execFileSync(
        process.execPath,
        [cli, '--ontology', resolve(starterDir, 'ontology.json'), '--rules', resolve(starterDir, 'rules.json'), '--health'],
        { encoding: 'utf8' },
      ),
    )
    assert.equal(healthJson.packId, 'acme-ui')

    assert.throws(
      () =>
        execFileSync(
          process.execPath,
          [
            cli,
            '--ontology',
            resolve(starterDir, 'ontology.json'),
            '--rules',
            resolve(starterDir, 'rules.json'),
            '--candidate',
            resolve(starterDir, 'draft-conflict.json'),
          ],
          { encoding: 'utf8', stdio: 'pipe' },
        ),
      /CANDIDATE INVARIANT_VIOLATION/,
    )
  })

  it('stays 100% product-agnostic with zero hardcoded design system names', () => {
    const engineSource = readFileSync(resolve(root, 'src/engine.ts'), 'utf8')
    assert.equal(/\b(unio|efs|expera|acme-ui|primevue|material-ui)\b/i.test(engineSource), false)
  })
})
