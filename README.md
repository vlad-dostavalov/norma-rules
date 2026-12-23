# Norma (`norma-rules`)

**Declarative Design System Rules Engine** — zero-dependency, product-agnostic core for teams where **human designers** and **AI agents** share one enforceable source of truth across **Figma, Vue, and HTML**.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

---

## Why Norma?

Design system rules usually live scattered across Figma sticky notes, Notion pages, Storybook prose, and tribal knowledge. Both humans and AI agents miss them — and when a new rule is added, nobody notices it silently contradicts an existing one.

**Norma** treats design system governance like a compiler:

1. **Closed Ontology (`ontology.json`)** — defines canonical components, slots (`PageHeader.actions`), screen patterns, context axes (`mode`, `choiceKind`, `errorScope`), and platform aliases (`figma`, `vue`, `html`). Rules cannot reference typos or non-existent components.
2. **Formal Conflict Detection (`detectConflicts`)** — checks every new rule against all existing rules *before* it enters your knowledge base:
   - `DIRECT_CONTRADICTION` — `forbid` vs `use`/`prefer`/`allow`, competing selections in overlapping context/cardinality ranges, conflicting interaction targets.
   - `INVARIANT_VIOLATION` — impossible slot limits (`min > max`) and **emergent cross-rule checks** that execute every `cases.valid` UI IR against all other active rules.
   - `UNRESOLVED_OVERLAP` — conflicting required/forbidden props without an explicit `overrides` + higher `priority`.
   - `CASE_MISMATCH` — rule test cases contradicting the rule's own `check`.
   - `UNKNOWN_REFERENCE` & `DUPLICATE_ID`.
3. **Cross-Surface UI IR (`evaluateUiIr`)** — normalizes **Figma snapshots**, **HTML prototypes**, and **Vue SFCs** into one surface-neutral `UiIr` graph and runs 6 declarative checks (`forbid_component`, `slot_limit`, `slot_child_constraint`, `require_prop`, `interaction_target`, `forbid_raw_asset`) with optional per-surface severity overrides (`surfaceOverrides`).
4. **Scoped Retrieval for AI Agents (`queryRules`)** — query only rules matching a specific `domain`, `components`, `slots`, `patterns`, `contexts`, `kind`, `status`, or `surface` instead of stuffing entire docs into a prompt.
5. **Pack Health & Coverage (`computeRulesHealth`)** — track ontology coverage (components / patterns / contexts), UI IR automation ratio, test coverage, and override chains.

---

## Install

```bash
npm install norma-rules
```

Requires **Node.js >= 20** (zero runtime dependencies; also runs directly in Cloudflare Workers, Deno, Bun, and Vite).

---

## Quick Start (CLI)

Try it right away with the included starter pack (`examples/starter-pack/`):

```bash
# 1. Compile modular domains/*.json -> rules.json with full conflict detection
npx norma-rules \
  --ontology examples/starter-pack/ontology.json \
  --domains examples/starter-pack/domains \
  --rules examples/starter-pack/rules.json \
  --generate

# 2. Validate in CI (fails on schema errors, conflicts, or out-of-sync rules.json)
npx norma-rules \
  --ontology examples/starter-pack/ontology.json \
  --domains examples/starter-pack/domains \
  --rules examples/starter-pack/rules.json \
  --check

# 3. Pre-check a candidate rule before accepting it (catches conflicts immediately)
npx norma-rules \
  --ontology examples/starter-pack/ontology.json \
  --rules examples/starter-pack/rules.json \
  --candidate examples/starter-pack/draft-conflict.json

# 4. Print JSON health & ontology coverage metrics
npx norma-rules \
  --ontology examples/starter-pack/ontology.json \
  --rules examples/starter-pack/rules.json \
  --health
```

---

## Programmatic API

```ts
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
} from 'norma-rules'

// 1. Validate ontology & detect conflicts for a newly proposed rule
const conflictReport = detectConflicts(existingRules, candidateRule, ontology)
if (!conflictReport.ok) {
  console.error(conflictReport.findings)
}

// 2. Audit Figma, HTML, and Vue through the exact same UI IR rules
const figmaResult = evaluateUiIr(figmaSnapshotToUiIr(figmaSnapshot, ontology), existingRules)
const htmlResult = evaluateUiIr(htmlToUiIr(htmlMarkup, ontology), existingRules)
const vueResult = evaluateUiIr(vueToUiIr(vueSfcSource, ontology), existingRules)

// 3. Query only rules relevant to an AI agent's current screen/slot
const headerRules = queryRules(existingRules, {
  slots: ['PageHeader.actions'],
  surface: 'vue',
})

// 4. Measure pack health & ontology coverage
const health = computeRulesHealth(existingRules, ontology)
```

---

## Package Structure

- `src/engine.ts` — pure erasable TypeScript engine (zero runtime dependencies)
- `dist/engine.js` + `dist/engine.d.ts` — compiled ESM bundle & type declarations
- `bin/norma-rules.mjs` — standalone CLI
- `schemas/ontology.schema.json` — JSON Schema (draft 2020-12) for ontologies
- `schemas/rule.schema.json` — JSON Schema (draft 2020-12) for declarative rules
- `examples/starter-pack/` — self-contained starter design system pack (`acme-ui`)

---

## License

[MIT](./LICENSE) © 2026 Vladislav Dostavalov
