#!/usr/bin/env node
// Universal CLI for norma-rules — works with any declarative design system pack.
//
// Usage:
//   norma-rules --ontology ontology.json --domains domains/ --rules rules.json --generate
//   norma-rules --ontology ontology.json --domains domains/ --rules rules.json --check
//   norma-rules --ontology ontology.json --rules rules.json --candidate draft-rule.json
//   norma-rules --ontology ontology.json --rules rules.json --health

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { computeRulesHealth, detectConflicts, validateOntology, validateRule } from '../dist/engine.js'

const { values: args } = parseArgs({
  options: {
    ontology: { type: 'string', default: 'ontology.json' },
    domains: { type: 'string' },
    rules: { type: 'string', default: 'rules.json' },
    generate: { type: 'boolean', default: false },
    check: { type: 'boolean', default: false },
    health: { type: 'boolean', default: false },
    candidate: { type: 'string' },
  },
})

const cwd = process.cwd()
const readJson = (filePath) => JSON.parse(readFileSync(resolve(cwd, filePath), 'utf8'))

const ontology = readJson(args.ontology)
const compiledPath = resolve(cwd, args.rules)
const domainsDir = args.domains ? resolve(cwd, args.domains) : null

const errors = []
for (const msg of validateOntology(ontology)) {
  errors.push(`[ONTOLOGY] ${msg}`)
}

function loadRules() {
  if (!domainsDir || !existsSync(domainsDir)) {
    return { domainCount: 0, rules: readJson(args.rules) }
  }
  const files = readdirSync(domainsDir)
    .filter((f) => f.endsWith('.json'))
    .sort()
  const combined = []
  for (const file of files) {
    const domain = basename(file, '.json')
    const raw = JSON.parse(readFileSync(resolve(domainsDir, file), 'utf8'))
    if (!Array.isArray(raw)) {
      errors.push(`[DOMAIN ${domain}] must be a JSON array`)
      continue
    }
    for (const rule of raw) combined.push({ ...rule, domain })
  }
  const kindOrder = { forbid: 0, composition: 1, selection: 2, state: 3, copy: 4 }
  combined.sort((a, b) => (kindOrder[a.kind] ?? 9) - (kindOrder[b.kind] ?? 9) || String(a.id).localeCompare(String(b.id)))
  return { domainCount: files.length, rules: combined }
}

const { domainCount, rules } = loadRules()

if (!Array.isArray(rules)) {
  errors.push(`[RULES] ${args.rules} must be a JSON array`)
} else {
  for (const rule of rules) {
    for (const issue of validateRule(rule, ontology)) {
      errors.push(`[${issue.code}] ${issue.ruleId}: ${issue.message}`)
    }
  }
  for (let i = 0; i < rules.length; i++) {
    const candidate = rules[i]
    const others = rules.filter((_, idx) => idx !== i)
    const report = detectConflicts(others, candidate, ontology)
    for (const f of report.findings) {
      if (f.severity === 'error') {
        errors.push(`[${f.code}] ${f.candidateId}${f.againstRuleId ? ` vs ${f.againstRuleId}` : ''}: ${f.message}`)
      }
    }
  }
}

if (args.candidate) {
  const draft = JSON.parse(readFileSync(resolve(cwd, args.candidate), 'utf8'))
  const candidates = Array.isArray(draft) ? draft : [draft]
  for (const item of candidates) {
    const report = detectConflicts(rules, item, ontology)
    if (!report.ok) {
      for (const f of report.findings) {
        errors.push(
          `[CANDIDATE ${f.code}] ${f.candidateId}${f.againstRuleId ? ` vs ${f.againstRuleId}` : ''}: ${f.message}`,
        )
      }
    } else {
      console.log(
        `Candidate ${item.id}: OK (${report.relatedRules.length} related rule(s): ${report.relatedRules.map((r) => r.id).join(', ') || 'none'})`,
      )
    }
  }
}

const serialized = `${JSON.stringify(rules, null, 2)}\n`

if (errors.length === 0 && domainCount > 0) {
  if (args.generate) {
    writeFileSync(compiledPath, serialized, 'utf8')
  } else {
    const existing = existsSync(compiledPath) ? readFileSync(compiledPath, 'utf8').replace(/\r\n/g, '\n') : ''
    if (existing !== serialized) {
      errors.push(`[SYNC] ${args.rules} is out of sync with ${args.domains}/*.json — rerun with --generate`)
    }
  }
}

if (errors.length > 0) {
  console.error(`norma-rules failed with ${errors.length} error(s):`)
  for (const line of [...new Set(errors)]) console.error(`  - ${line}`)
  process.exit(1)
}

const health = computeRulesHealth(rules, ontology)
if (args.health) {
  console.log(JSON.stringify(health, null, 2))
} else {
  const cov = health.ontologyCoverage
  console.log(
    `norma-rules: ${args.generate ? 'GENERATED' : 'OK'} (${health.domains.length} domains, ${health.totalRules} rules [${health.autoChecked} UI IR checked], 0 conflicts | coverage: components ${cov.components.referenced}/${cov.components.total} (${cov.components.percent}%), patterns ${cov.patterns.referenced}/${cov.patterns.total} (${cov.patterns.percent}%), contexts ${cov.contexts.referenced}/${cov.contexts.total} (${cov.contexts.percent}%))`,
  )
}
