// Universal, product-agnostic Design System Rules Engine (norma-rules core).
// Zero product-specific identifiers: every component, slot, pattern, context axis,
// and rule comes from the injected Ontology + DesignRule[] pack.
// Written in erasable TypeScript so Node 24 CLI scripts AND Cloudflare Workers/tsc
// import this exact single source file directly.
const RULE_ID_RE = /^[A-Z0-9]+-(FORBID|COMP|SEL|STATE|COPY)-[0-9]{3}$/;
const PACK_ID_RE = /^[a-z0-9-]+$/;
const VALID_KINDS = new Set(['forbid', 'composition', 'selection', 'state', 'copy']);
const VALID_STATUSES = new Set(['draft', 'candidate', 'approved', 'deprecated']);
const VALID_SEVERITIES = new Set(['error', 'warning', 'guidance']);
const VALID_SURFACES = new Set(['figma', 'vue', 'html']);
const VALID_ACTIONS = new Set(['forbid', 'use', 'prefer', 'limit', 'require', 'allow']);
const POSITIVE_ACTIONS = new Set(['use', 'prefer', 'require', 'allow']);
const RAW_COLOR_RE = /(?:#[0-9a-fA-F]{3,8}\b|\brgba?\(\s*\d+|\bhsla?\(\s*\d+)/g;
const FAKE_ICON_RE = /[✕✖×★☆⏳⌛🔍⚙🗑✏]/g;
function toArray(value) {
    if (value === undefined || value === null)
        return [];
    return Array.isArray(value) ? value : [value];
}
function propsMatch(actualProps = {}, expectedProps = {}) {
    for (const [key, expected] of Object.entries(expectedProps)) {
        const actual = actualProps[key];
        if (expected === null) {
            if (actual !== undefined && actual !== null)
                return false;
        }
        else if (actual !== expected) {
            return false;
        }
    }
    return true;
}
function rangesOverlap(a, b) {
    if (!a || !b)
        return true;
    if (a.metric !== b.metric)
        return true;
    const aMin = a.min ?? -Infinity;
    const aMax = a.max ?? Infinity;
    const bMin = b.min ?? -Infinity;
    const bMax = b.max ?? Infinity;
    return aMin <= bMax && bMin <= aMax;
}
function contextsOverlap(a = {}, b = {}) {
    for (const key of Object.keys(a)) {
        if (!(key in b))
            continue;
        const setA = new Set(toArray(a[key]));
        const valsB = toArray(b[key]);
        if (!valsB.some((v) => setA.has(v)))
            return false;
    }
    return true;
}
function propFiltersOverlap(a = {}, b = {}) {
    for (const key of Object.keys(a)) {
        if (key in b && a[key] !== b[key])
            return false;
    }
    return true;
}
function whenOverlaps(whenA, whenB) {
    if (!whenA || !whenB)
        return true;
    if (!contextsOverlap(whenA.contexts, whenB.contexts))
        return false;
    if (!rangesOverlap(whenA.cardinality, whenB.cardinality))
        return false;
    if (!propFiltersOverlap(whenA.componentProp, whenB.componentProp))
        return false;
    if (whenA.trigger && whenB.trigger) {
        if (whenA.trigger.component && whenB.trigger.component && whenA.trigger.component !== whenB.trigger.component) {
            return false;
        }
        if (whenA.trigger.icon && whenB.trigger.icon && whenA.trigger.icon !== whenB.trigger.icon) {
            return false;
        }
    }
    return true;
}
function scopesOverlap(scopeA = {}, scopeB = {}) {
    const intersect = (arrA = [], arrB = []) => arrA.some((item) => arrB.includes(item));
    return (intersect(scopeA.components, scopeB.components) ||
        intersect(scopeA.slots, scopeB.slots) ||
        intersect(scopeA.patterns, scopeB.patterns));
}
function effectiveSeverity(rule, surface) {
    const override = rule.surfaceOverrides?.[surface];
    if (override === 'off')
        return null;
    return override ?? rule.severity;
}
function isValidSlot(slotRef, ontology) {
    const [comp, slot] = String(slotRef).split('.');
    if (!comp || !slot)
        return false;
    return Boolean(ontology.components[comp]?.slots?.includes(slot));
}
export function validateOntology(ontology) {
    const errors = [];
    if (!ontology || typeof ontology !== 'object')
        return ['Ontology must be an object'];
    if (ontology.schemaVersion !== 1)
        errors.push(`Unsupported ontology schemaVersion: ${String(ontology.schemaVersion)}`);
    if (!PACK_ID_RE.test(ontology.packId ?? ''))
        errors.push(`Invalid ontology packId: "${ontology.packId}"`);
    if (!ontology.components || Object.keys(ontology.components).length === 0) {
        errors.push('Ontology must declare at least one component');
    }
    if (!ontology.contexts || Object.keys(ontology.contexts).length === 0) {
        errors.push('Ontology must declare at least one context axis');
    }
    for (const [patternId, pattern] of Object.entries(ontology.patterns ?? {})) {
        for (const slot of pattern.typicalSlots ?? []) {
            if (!isValidSlot(slot, ontology)) {
                errors.push(`Pattern "${patternId}" references unknown typicalSlot "${slot}"`);
            }
        }
    }
    return errors;
}
export function resolveCanonicalComponent(rawName, surface, ontology) {
    if (!rawName)
        return null;
    const clean = rawName.trim();
    if (!clean)
        return null;
    if (ontology.components[clean])
        return clean;
    const lower = clean.toLowerCase();
    const tail = clean.includes('/') ? clean.split('/').pop().trim().toLowerCase() : lower;
    for (const [canonical, def] of Object.entries(ontology.components)) {
        if (canonical.toLowerCase() === lower || canonical.toLowerCase() === tail)
            return canonical;
        const allAliases = [
            ...(def.aliases?.[surface] ?? []),
            ...(def.aliases?.figma ?? []),
            ...(def.aliases?.vue ?? []),
            ...(def.aliases?.html ?? []),
        ];
        if (allAliases.some((a) => a.toLowerCase() === lower || a.toLowerCase() === tail)) {
            return canonical;
        }
    }
    return null;
}
export function validateRule(rule, ontology) {
    const issues = [];
    const err = (code, message) => issues.push({ code, message, ruleId: rule?.id ?? '<missing>' });
    if (!rule || typeof rule !== 'object') {
        err('SCHEMA_ERROR', 'Rule must be an object');
        return issues;
    }
    if (!RULE_ID_RE.test(rule.id ?? ''))
        err('SCHEMA_ERROR', `Invalid rule id "${rule.id}"`);
    if (!rule.title || rule.title.length < 5)
        err('SCHEMA_ERROR', 'Missing or too-short title');
    if (!VALID_KINDS.has(rule.kind))
        err('SCHEMA_ERROR', `Invalid kind "${rule.kind}"`);
    if (!VALID_STATUSES.has(rule.status))
        err('SCHEMA_ERROR', `Invalid status "${rule.status}"`);
    if (!VALID_SEVERITIES.has(rule.severity))
        err('SCHEMA_ERROR', `Invalid severity "${rule.severity}"`);
    if (!rule.why || rule.why.length < 10)
        err('SCHEMA_ERROR', 'Missing rationale ("why")');
    if (!rule.then || !VALID_ACTIONS.has(rule.then.action) || !rule.then.guidance || rule.then.guidance.length < 10) {
        err('SCHEMA_ERROR', 'Invalid "then" clause (action + guidance >= 10 chars required)');
    }
    for (const s of rule.surfaces ?? ['figma', 'vue', 'html']) {
        if (!VALID_SURFACES.has(s))
            err('SCHEMA_ERROR', `Unknown surface "${s}"`);
    }
    // Ontology reference checks
    for (const comp of rule.scope?.components ?? []) {
        if (!ontology.components[comp]) {
            err('UNKNOWN_REFERENCE', `scope.components references unknown component "${comp}"`);
        }
    }
    for (const slot of rule.scope?.slots ?? []) {
        if (!isValidSlot(slot, ontology)) {
            err('UNKNOWN_REFERENCE', `scope.slots references unknown slot "${slot}"`);
        }
    }
    for (const pattern of rule.scope?.patterns ?? []) {
        if (!ontology.patterns[pattern]) {
            err('UNKNOWN_REFERENCE', `scope.patterns references unknown pattern "${pattern}"`);
        }
    }
    for (const [axis, val] of Object.entries(rule.when?.contexts ?? {})) {
        const def = ontology.contexts[axis];
        if (!def) {
            err('UNKNOWN_REFERENCE', `when.contexts references unknown axis "${axis}"`);
            continue;
        }
        if (def.type === 'enum') {
            for (const v of toArray(val)) {
                if (!def.values?.includes(v)) {
                    err('UNKNOWN_REFERENCE', `when.contexts.${axis} has unknown value "${v}"`);
                }
            }
        }
    }
    const check = rule.check;
    if (check) {
        if ('component' in check && check.component && !ontology.components[check.component]) {
            err('UNKNOWN_REFERENCE', `check.component references unknown component "${check.component}"`);
        }
        if ('slot' in check && check.slot && !isValidSlot(check.slot, ontology)) {
            err('UNKNOWN_REFERENCE', `check.slot references unknown slot "${check.slot}"`);
        }
        if (check.type === 'slot_limit' && !ontology.components[check.match.component]) {
            err('UNKNOWN_REFERENCE', `check.match.component references unknown component "${check.match.component}"`);
        }
        if (check.type === 'slot_child_constraint' && !ontology.components[check.whenChild.component]) {
            err('UNKNOWN_REFERENCE', `check.whenChild.component references unknown component "${check.whenChild.component}"`);
        }
        if (check.type === 'interaction_target') {
            for (const t of [...(check.allowTargets ?? []), ...(check.forbidTargets ?? [])]) {
                if (!ontology.components[t]) {
                    err('UNKNOWN_REFERENCE', `check target references unknown component "${t}"`);
                }
            }
        }
    }
    return issues;
}
function evaluateSingleCheck(rule, uiIr) {
    const check = rule.check;
    if (!check)
        return [];
    const surface = uiIr.surface ?? 'html';
    const allowedSurfaces = rule.surfaces ?? ['figma', 'vue', 'html'];
    if (!allowedSurfaces.includes(surface))
        return [];
    const severity = effectiveSeverity(rule, surface);
    if (!severity)
        return [];
    const violations = [];
    const nodes = uiIr.nodes ?? [];
    const add = (details) => violations.push({
        ruleId: rule.id,
        ...(rule.legacyIds?.[surface] ? { legacyId: rule.legacyIds[surface] } : {}),
        kind: rule.kind,
        severity,
        surface,
        title: rule.title,
        guidance: rule.then.guidance,
        ...details,
    });
    switch (check.type) {
        case 'forbid_component': {
            for (const node of nodes) {
                if (node.component !== check.component)
                    continue;
                if (check.propMatch && !propsMatch(node.props, check.propMatch))
                    continue;
                if (check.unlessPropMatch && propsMatch(node.props, check.unlessPropMatch))
                    continue;
                add({
                    nodeId: node.id,
                    locator: node.locator,
                    line: node.line,
                    frame: node.frame,
                    found: node.rawName ?? node.component,
                });
            }
            break;
        }
        case 'slot_limit': {
            const matching = nodes.filter((n) => n.slot === check.slot &&
                n.component === check.match.component &&
                (!check.match.propMatch || propsMatch(n.props, check.match.propMatch)));
            if (check.max !== undefined && matching.length > check.max) {
                add({
                    slot: check.slot,
                    nodeId: matching[0]?.id,
                    found: `${matching.length} x ${check.match.component}`,
                    locator: matching[0]?.locator,
                    line: matching[0]?.line,
                    frame: matching[0]?.frame,
                });
            }
            if (check.min !== undefined && matching.length < check.min) {
                add({
                    slot: check.slot,
                    found: `${matching.length} x ${check.match.component} (min ${check.min})`,
                });
            }
            break;
        }
        case 'slot_child_constraint': {
            for (const node of nodes) {
                if (node.slot !== check.slot)
                    continue;
                if (node.component !== check.whenChild.component)
                    continue;
                if (check.whenChild.actionRole && node.actionRole !== check.whenChild.actionRole)
                    continue;
                if (check.whenChild.propMatch && !propsMatch(node.props, check.whenChild.propMatch))
                    continue;
                if (!propsMatch(node.props, check.requireProps)) {
                    add({
                        nodeId: node.id,
                        locator: node.locator,
                        line: node.line,
                        frame: node.frame,
                        found: JSON.stringify(node.props ?? {}),
                    });
                }
            }
            break;
        }
        case 'require_prop': {
            for (const node of nodes) {
                if (node.component !== check.component)
                    continue;
                if (check.whenProp && !propsMatch(node.props, check.whenProp))
                    continue;
                const missingRequired = check.require && !propsMatch(node.props, check.require);
                const forbiddenFound = (check.forbidProps ?? []).filter((p) => node.props && node.props[p] !== undefined && node.props[p] !== null && node.props[p] !== false);
                if (missingRequired || forbiddenFound.length > 0) {
                    add({
                        nodeId: node.id,
                        locator: node.locator,
                        line: node.line,
                        frame: node.frame,
                        found: JSON.stringify(node.props ?? {}),
                    });
                }
            }
            break;
        }
        case 'interaction_target': {
            for (const node of nodes) {
                if (check.trigger.component && node.component !== check.trigger.component)
                    continue;
                if (check.trigger.icon && node.props?.icon !== check.trigger.icon)
                    continue;
                if (!node.opens)
                    continue;
                const forbidden = (check.forbidTargets ?? []).includes(node.opens);
                const disallowed = (check.allowTargets?.length ?? 0) > 0 && !check.allowTargets.includes(node.opens);
                if (forbidden || disallowed) {
                    add({
                        nodeId: node.id,
                        locator: node.locator,
                        line: node.line,
                        frame: node.frame,
                        found: `opens ${node.opens}`,
                    });
                }
            }
            break;
        }
        case 'forbid_raw_asset': {
            const mode = uiIr.auditMode ?? 'flow';
            if (check.whenAuditMode && check.whenAuditMode !== mode)
                break;
            const assetSeverity = uiIr.auditMode ? (check.modeSeverity?.[uiIr.auditMode] ?? severity) : severity;
            for (const asset of uiIr.rawAssets ?? []) {
                if (asset.type !== check.asset)
                    continue;
                add({
                    severity: assetSeverity,
                    locator: asset.locator,
                    line: asset.line,
                    frame: asset.frame,
                    found: asset.value,
                    meta: asset.meta,
                });
            }
            break;
        }
    }
    return violations;
}
export function evaluateUiIr(uiIr, rules) {
    const active = rules.filter((r) => r.status !== 'deprecated');
    const violations = [];
    for (const rule of active) {
        violations.push(...evaluateSingleCheck(rule, uiIr));
    }
    const order = { error: 0, warning: 1, guidance: 2 };
    violations.sort((a, b) => order[a.severity] - order[b.severity]);
    return {
        ok: violations.every((v) => v.severity !== 'error'),
        surface: uiIr.surface ?? 'html',
        counts: {
            error: violations.filter((v) => v.severity === 'error').length,
            warning: violations.filter((v) => v.severity === 'warning').length,
            guidance: violations.filter((v) => v.severity === 'guidance').length,
        },
        violations,
    };
}
export function detectConflicts(existingRules, candidateRule, ontology) {
    const findings = [];
    const add = (code, severity, againstRuleId, message) => findings.push({ code, severity, candidateId: candidateRule?.id ?? '<missing>', againstRuleId, message });
    // 1. Schema & Ontology integrity
    for (const issue of validateRule(candidateRule, ontology)) {
        add(issue.code, 'error', null, issue.message);
    }
    // 2. Self-consistency of candidate's own cases vs its check
    if (candidateRule?.check && candidateRule.cases) {
        for (const c of candidateRule.cases.valid ?? []) {
            if (!c.uiIr)
                continue;
            const res = evaluateSingleCheck(candidateRule, c.uiIr);
            if (res.length > 0) {
                add('CASE_MISMATCH', 'error', candidateRule.id, `Valid case "${c.name}" failed candidate's own check`);
            }
        }
        for (const c of candidateRule.cases.invalid ?? []) {
            if (!c.uiIr)
                continue;
            const res = evaluateSingleCheck(candidateRule, c.uiIr);
            if (res.length === 0) {
                add('CASE_MISMATCH', 'error', candidateRule.id, `Invalid case "${c.name}" did NOT trigger candidate's own check`);
            }
        }
    }
    const activeExisting = existingRules.filter((r) => r.status !== 'deprecated');
    const candidateOverrides = new Set(candidateRule?.overrides ?? []);
    const relatedRules = [];
    for (const existing of activeExisting) {
        // 3. Duplicate ID
        if (existing.id === candidateRule?.id) {
            add('DUPLICATE_ID', 'error', existing.id, `Rule ID "${candidateRule.id}" already exists`);
            continue;
        }
        if (!scopesOverlap(existing.scope, candidateRule?.scope))
            continue;
        relatedRules.push({
            id: existing.id,
            kind: existing.kind,
            status: existing.status,
            severity: existing.severity,
            title: existing.title,
        });
        const candidatePriority = candidateRule.priority ?? 100;
        const existingPriority = existing.priority ?? 100;
        const isExplicitOverride = (candidateOverrides.has(existing.id) && candidatePriority > existingPriority) ||
            ((existing.overrides ?? []).includes(candidateRule.id) && existingPriority > candidatePriority);
        if (!whenOverlaps(existing.when, candidateRule?.when))
            continue;
        // 4. Direct contradiction: FORBID vs USE/PREFER/ALLOW on the same target
        const existingForbidsTarget = existing.then.action === 'forbid' &&
            ['use', 'prefer', 'allow'].includes(candidateRule.then.action) &&
            existing.then.target === candidateRule.then.target;
        const candidateForbidsExisting = candidateRule.then.action === 'forbid' &&
            ['use', 'prefer', 'allow'].includes(existing.then.action) &&
            candidateRule.then.target === existing.then.target;
        if ((existingForbidsTarget || candidateForbidsExisting) && !isExplicitOverride) {
            add('DIRECT_CONTRADICTION', 'error', existing.id, `Contradiction on "${candidateRule.then.target}": ${existing.id} (${existing.then.action}) vs ${candidateRule.id} (${candidateRule.then.action}) in overlapping context`);
            continue;
        }
        // 5. Competing selection: USE/PREFER X vs USE/PREFER Y for the SAME decision
        if (['use', 'prefer'].includes(existing.then.action) &&
            ['use', 'prefer'].includes(candidateRule.then.action) &&
            existing.then.target &&
            candidateRule.then.target &&
            existing.then.target !== candidateRule.then.target &&
            !isExplicitOverride) {
            const sharedContextAxis = Object.keys(existing.when?.contexts ?? {}).some((k) => k in (candidateRule.when?.contexts ?? {}));
            const sharedCompOrSlot = (existing.scope?.components ?? []).some((c) => (candidateRule.scope?.components ?? []).includes(c)) ||
                (existing.scope?.slots ?? []).some((s) => (candidateRule.scope?.slots ?? []).includes(s));
            if (sharedContextAxis || sharedCompOrSlot) {
                add('DIRECT_CONTRADICTION', 'error', existing.id, `Competing component selection in overlapping context: ${existing.id} picks "${existing.then.target}" while ${candidateRule.id} picks "${candidateRule.then.target}"`);
                continue;
            }
        }
        // 6. Contradictory interaction targets on overlapping trigger
        if (existing.then.forbidTargets?.length &&
            candidateRule.then.target &&
            POSITIVE_ACTIONS.has(candidateRule.then.action) &&
            existing.when?.trigger &&
            candidateRule.when?.trigger) {
            if (existing.then.forbidTargets.includes(candidateRule.then.target) && !isExplicitOverride) {
                add('DIRECT_CONTRADICTION', 'error', existing.id, `Target "${candidateRule.then.target}" is explicitly forbidden by ${existing.id} for overlapping trigger`);
                continue;
            }
        }
        if (candidateRule.then.forbidTargets?.length &&
            existing.then.target &&
            POSITIVE_ACTIONS.has(existing.then.action) &&
            existing.when?.trigger &&
            candidateRule.when?.trigger) {
            if (candidateRule.then.forbidTargets.includes(existing.then.target) && !isExplicitOverride) {
                add('DIRECT_CONTRADICTION', 'error', existing.id, `Candidate forbids "${existing.then.target}" which is required by ${existing.id}`);
                continue;
            }
        }
        // 7. Slot limit mathematical conflict (min > max)
        if (existing.then.action === 'limit' && candidateRule.then.limit) {
            const sameSlot = existing.then.target === candidateRule.then.target;
            const sameComp = existing.then.limit?.component === candidateRule.then.limit?.component;
            if (sameSlot && sameComp && !isExplicitOverride) {
                const eMax = existing.then.limit?.max ?? Infinity;
                const eMin = existing.then.limit?.min ?? 0;
                const cMax = candidateRule.then.limit?.max ?? Infinity;
                const cMin = candidateRule.then.limit?.min ?? 0;
                if (cMin > eMax || eMin > cMax) {
                    add('INVARIANT_VIOLATION', 'error', existing.id, `Impossible slot count bounds on ${existing.then.target}: ${existing.id} allows [${eMin}..${eMax}] vs ${candidateRule.id} requires [${cMin}..${cMax}]`);
                    continue;
                }
            }
        }
        // 8. Prop contradiction / unresolved overlap on same target component
        if (existing.then.target && existing.then.target === candidateRule.then.target) {
            const existingProps = existing.then.props ?? {};
            const candidateProps = candidateRule.then.props ?? {};
            const existingForbidsProps = new Set(existing.then.forbidProps ?? []);
            const candidateForbidsProps = new Set(candidateRule.then.forbidProps ?? []);
            let propConflict = false;
            for (const [k, v] of Object.entries(candidateProps)) {
                if (k in existingProps && existingProps[k] !== v)
                    propConflict = true;
                if (existingForbidsProps.has(k) && v !== false && v !== null)
                    propConflict = true;
            }
            for (const [k, v] of Object.entries(existingProps)) {
                if (candidateForbidsProps.has(k) && v !== false && v !== null)
                    propConflict = true;
            }
            if (propConflict && !isExplicitOverride) {
                add('UNRESOLVED_OVERLAP', 'error', existing.id, `Conflicting prop requirements on "${existing.then.target}" between ${existing.id} and ${candidateRule.id} without explicit "overrides" + higher priority`);
                continue;
            }
        }
    }
    // 9. Emergent cross-rule invariant check:
    // Evaluate every candidate.cases.valid UI IR against ALL active existing rules (except explicitly overridden ones).
    const rulesToCrossCheck = activeExisting.filter((r) => !(candidateOverrides.has(r.id) && (candidateRule?.priority ?? 100) > (r.priority ?? 100)));
    for (const validCase of candidateRule?.cases?.valid ?? []) {
        if (!validCase.uiIr)
            continue;
        const evaluation = evaluateUiIr(validCase.uiIr, rulesToCrossCheck);
        for (const v of evaluation.violations) {
            if (v.severity === 'error') {
                add('INVARIANT_VIOLATION', 'error', v.ruleId, `Candidate's valid case "${validCase.name}" violates existing rule ${v.ruleId}: ${v.title} (${v.found ?? v.slot ?? ''})`);
            }
        }
    }
    return {
        ok: findings.every((f) => f.severity !== 'error'),
        findings,
        relatedRules,
    };
}
export function queryRules(rules, query = {}) {
    const { domain, components = [], slots = [], patterns = [], contexts = {}, kind, status, surface } = query;
    const active = rules.filter((r) => (status ? r.status === status : r.status !== 'deprecated'));
    const matched = active.filter((rule) => {
        if (domain && rule.domain !== domain)
            return false;
        if (kind && rule.kind !== kind)
            return false;
        if (surface && !(rule.surfaces ?? ['figma', 'vue', 'html']).includes(surface))
            return false;
        const hasScopeFilter = components.length > 0 || slots.length > 0 || patterns.length > 0;
        if (hasScopeFilter) {
            const hit = components.some((c) => rule.scope?.components?.includes(c)) ||
                slots.some((s) => rule.scope?.slots?.includes(s)) ||
                patterns.some((p) => rule.scope?.patterns?.includes(p));
            if (!hit)
                return false;
        }
        if (Object.keys(contexts).length > 0 && rule.when?.contexts) {
            if (!contextsOverlap(rule.when.contexts, contexts))
                return false;
        }
        return true;
    });
    const sevOrder = { error: 0, warning: 1, guidance: 2 };
    return matched.sort((a, b) => {
        const pDiff = (b.priority ?? 100) - (a.priority ?? 100);
        if (pDiff !== 0)
            return pDiff;
        return sevOrder[a.severity] - sevOrder[b.severity];
    });
}
export function figmaSnapshotToUiIr(snapshot, ontology, options = {}) {
    const nodes = [];
    const rawAssets = [];
    const allSlots = Object.entries(ontology.components).flatMap(([c, d]) => (d.slots ?? []).map((s) => `${c}.${s}`));
    const inferredHeaderSlot = options.defaultHeaderSlot ??
        allSlots.find((s) => /\.(right|actions)$/.test(s)) ??
        allSlots[0];
    const buttonComp = resolveCanonicalComponent('Button', 'figma', ontology) ?? 'Button';
    const buttonPropsDef = ontology.components[buttonComp]?.props ?? {};
    const primaryPropKey = Object.entries(buttonPropsDef).find(([, def]) => def.type === 'enum' && Array.isArray(def.values) && def.values.includes('primary'))?.[0] ?? 'severity';
    for (const inst of snapshot.instances ?? []) {
        const canonical = resolveCanonicalComponent(inst.componentSetName, 'figma', ontology) ??
            resolveCanonicalComponent(inst.mainComponentName, 'figma', ontology) ??
            resolveCanonicalComponent(inst.name, 'figma', ontology);
        if (!canonical)
            continue;
        const props = {};
        for (const [k, v] of Object.entries(inst.variantProperties ?? {})) {
            const key = k.trim().toLowerCase();
            const val = String(v).trim().toLowerCase();
            if (key === 'state' && /read[\s_-]*only/.test(val))
                props.readonly = true;
            else if (val === 'true')
                props[key] = true;
            else if (val === 'false')
                props[key] = false;
            else
                props[key] = val;
        }
        if (/\bread[\s_-]*only\b/i.test(`${inst.name} ${inst.mainComponentName ?? ''}`)) {
            props.readonly = true;
        }
        nodes.push({
            id: inst.nodeId ?? inst.name,
            component: canonical,
            rawName: inst.componentSetName || inst.mainComponentName || inst.name,
            slot: inst.slot,
            actionRole: inst.actionRole,
            opens: inst.opens ? (resolveCanonicalComponent(inst.opens, 'figma', ontology) ?? inst.opens) : undefined,
            props,
            locator: inst.nodeId ?? inst.frame,
            frame: inst.frame ?? snapshot.root?.name,
        });
    }
    for (const header of snapshot.headers ?? []) {
        const headerComp = header.name ? resolveCanonicalComponent(header.name, 'figma', ontology) : null;
        const headerCompSlots = headerComp ? (ontology.components[headerComp]?.slots ?? []) : [];
        const preferredCompSlot = headerComp && headerCompSlots.length > 0
            ? `${headerComp}.${headerCompSlots.find((s) => s === 'right' || s === 'actions') ?? headerCompSlots[0]}`
            : undefined;
        const slot = header.slot ?? preferredCompSlot ?? inferredHeaderSlot;
        for (let i = 0; i < (header.primaryButtons ?? 0); i++) {
            nodes.push({
                id: header.nodeId ?? `header-primary-${i}`,
                component: buttonComp,
                rawName: header.name ?? 'Header',
                slot,
                props: { [primaryPropKey]: 'primary' },
                locator: header.nodeId ?? header.frame,
                frame: header.frame ?? snapshot.root?.name,
            });
        }
    }
    for (const color of snapshot.unboundColors ?? []) {
        rawAssets.push({
            type: 'color_hex',
            value: color.hex,
            locator: color.nodeId ?? color.frame,
            frame: color.frame ?? snapshot.root?.name,
            meta: { role: color.role, nodeName: color.nodeName },
        });
    }
    for (const item of snapshot.doubleOpacity ?? []) {
        rawAssets.push({
            type: 'double_opacity',
            value: item.name,
            locator: item.nodeId ?? item.frame,
            frame: item.frame ?? snapshot.root?.name,
            meta: { layerOpacity: item.layerOpacity, fillOpacity: item.fillOpacity },
        });
    }
    for (const item of snapshot.genericLayerNames ?? []) {
        rawAssets.push({
            type: 'generic_layer_name',
            value: item.name,
            locator: item.nodeId ?? item.frame,
            frame: item.frame ?? snapshot.root?.name,
        });
    }
    for (const item of snapshot.suspectedDetached ?? []) {
        rawAssets.push({
            type: 'detached_component',
            value: item.name,
            locator: item.nodeId ?? item.frame,
            frame: item.frame ?? snapshot.root?.name,
        });
    }
    for (const item of snapshot.hiddenLayers ?? []) {
        rawAssets.push({
            type: 'hidden_layer',
            value: item.name,
            locator: item.nodeId ?? item.frame,
            frame: item.frame ?? snapshot.root?.name,
        });
    }
    for (const item of snapshot.texts ?? []) {
        if (/^[*✕✖×✗✘•]$/.test(item.text.trim())) {
            rawAssets.push({
                type: 'icon_char',
                value: item.text.trim(),
                locator: item.nodeId ?? item.frame,
                frame: item.frame ?? snapshot.root?.name,
            });
        }
    }
    return { surface: 'figma', auditMode: options.auditMode ?? 'flow', nodes, rawAssets };
}
function parseHtmlAttrs(attrStr) {
    const props = {};
    for (const m of attrStr.matchAll(/(?:[:@]|v-model:)?([a-zA-Z0-9_-]+)(?:=(?:"([^"]*)"|'([^']*)'))?/g)) {
        const rawKey = m[1];
        const rawVal = m[2] ?? m[3];
        const key = rawKey.replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
        if (rawVal === undefined)
            props[key] = true;
        else if (rawVal === 'true')
            props[key] = true;
        else if (rawVal === 'false')
            props[key] = false;
        else if (/^\d+$/.test(rawVal))
            props[key] = Number(rawVal);
        else
            props[key] = rawVal;
    }
    return props;
}
export function htmlToUiIr(html, ontology) {
    const nodes = [];
    const rawAssets = [];
    const lineNumberOf = (idx) => html.slice(0, idx).split('\n').length;
    const lineOf = (idx) => `line ${lineNumberOf(idx)}`;
    // Preserve byte offsets while blanking executable <script> tags (keeping text/x-template)
    const withoutScripts = html.replace(/<script\b(?![^>]*type\s*=\s*["']text\/x-template["'])[^>]*>[\s\S]*?<\/script>/gi, (s) => ' '.repeat(s.length));
    const slotRanges = [];
    for (const [compName, def] of Object.entries(ontology.components)) {
        if (!def.slots?.length)
            continue;
        const tags = [compName, ...(def.aliases?.vue ?? []), ...(def.aliases?.html ?? [])]
            .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
            .join('|');
        const hostRe = new RegExp(`<(${tags})\\b[\\s\\S]*?<\\/\\1>`, 'gi');
        for (const hostMatch of withoutScripts.matchAll(hostRe)) {
            const hostStart = hostMatch.index ?? 0;
            const hostBody = hostMatch[0];
            for (const slotName of def.slots) {
                const slotRe = new RegExp(`<template\\s+(?:v-slot:|#)${slotName}\\b[^>]*>([\\s\\S]*?)<\\/template>`, 'gi');
                for (const sm of hostBody.matchAll(slotRe)) {
                    slotRanges.push({
                        slot: `${compName}.${slotName}`,
                        start: hostStart + (sm.index ?? 0),
                        end: hostStart + (sm.index ?? 0) + sm[0].length,
                    });
                }
            }
        }
    }
    const slotAt = (offset) => slotRanges.find((r) => offset >= r.start && offset <= r.end)?.slot;
    const tagRe = /<([a-z][a-z0-9]*-[a-z0-9-]+|[A-Z][A-Za-z0-9]+)\b([^>]*?)\/?>/g;
    let idx = 0;
    for (const m of withoutScripts.matchAll(tagRe)) {
        const rawTag = m[1];
        const rawAttrs = m[2] ?? '';
        const canonical = resolveCanonicalComponent(rawTag, 'html', ontology);
        if (!canonical)
            continue;
        const props = parseHtmlAttrs(rawAttrs);
        // Normalize icon class strings like `icon="ic ic-more-horizontal"` -> `ic-more-horizontal`
        if (typeof props.icon === 'string') {
            const iconToken = /\bic-[a-z0-9-]+\b/.exec(props.icon)?.[0];
            if (iconToken)
                props.icon = iconToken;
        }
        for (const [propName, propDef] of Object.entries(ontology.components[canonical]?.props ?? {})) {
            if (props[propName] === undefined && propDef.default !== undefined) {
                props[propName] = propDef.default;
            }
        }
        const offset = m.index ?? 0;
        let opensRaw = typeof props.dataOpens === 'string' ? props.dataOpens : undefined;
        if (!opensRaw && /@click\s*=\s*["'][^"']*(?:dialog|modal)\s*=\s*true/i.test(rawAttrs)) {
            opensRaw = 'Dialog';
        }
        nodes.push({
            id: `html-${++idx}`,
            component: canonical,
            rawName: m[0].slice(0, 90),
            slot: slotAt(offset),
            actionRole: typeof props.dataActionRole === 'string' ? props.dataActionRole : undefined,
            opens: opensRaw ? (resolveCanonicalComponent(opensRaw, 'html', ontology) ?? opensRaw) : undefined,
            props,
            locator: lineOf(offset),
            line: lineNumberOf(offset),
        });
    }
    for (const m of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
        for (const cm of m[1].matchAll(RAW_COLOR_RE)) {
            const offset = (m.index ?? 0) + (cm.index ?? 0);
            rawAssets.push({ type: 'color_hex', value: cm[0], locator: lineOf(offset), line: lineNumberOf(offset) });
        }
    }
    for (const m of withoutScripts.matchAll(/\bstyle\s*=\s*["']([^"']+)["']/gi)) {
        for (const cm of m[1].matchAll(RAW_COLOR_RE)) {
            const offset = m.index ?? 0;
            rawAssets.push({ type: 'color_hex', value: cm[0], locator: lineOf(offset), line: lineNumberOf(offset) });
        }
    }
    for (const m of withoutScripts.matchAll(FAKE_ICON_RE)) {
        const offset = m.index ?? 0;
        rawAssets.push({ type: 'icon_char', value: m[0], locator: lineOf(offset), line: lineNumberOf(offset) });
    }
    for (const m of withoutScripts.matchAll(/<div\b[^>]*(?:style\s*=\s*["'][^"']*position\s*:\s*fixed|class\s*=\s*["'][^"']*\bfixed\b[^"']*\bbottom-)[^>]*>/gi)) {
        const offset = m.index ?? 0;
        rawAssets.push({
            type: 'custom_fixed_overlay',
            value: m[0].slice(0, 90),
            locator: lineOf(offset),
            line: lineNumberOf(offset),
        });
    }
    return { surface: 'html', nodes, rawAssets };
}
/**
 * Normalizes a Vue Single File Component (`<template>`) into UI IR, preserving exact 1-based
 * SFC line numbers and ignoring HTML comments so the same declarative rules run on Vue too.
 */
export function vueToUiIr(sfcSource, ontology) {
    const tplMatch = /<template\b[^>]*>([\s\S]*)<\/template>/i.exec(sfcSource);
    if (!tplMatch)
        return { surface: 'vue', nodes: [], rawAssets: [] };
    const blankKeepingNewlines = (s) => s.replace(/[^\n]/g, ' ');
    const start = tplMatch.index;
    const end = start + tplMatch[0].length;
    const masked = blankKeepingNewlines(sfcSource.slice(0, start)) +
        tplMatch[0].replace(/<!--[\s\S]*?-->/g, blankKeepingNewlines) +
        blankKeepingNewlines(sfcSource.slice(end));
    const base = htmlToUiIr(masked, ontology);
    const rawAssets = [...(base.rawAssets ?? [])];
    const lineNumberOf = (idx) => sfcSource.slice(0, idx).split('\n').length;
    for (const m of masked.matchAll(/<button\b([^>]*)>/g)) {
        const attrs = m[1] ?? '';
        if (!/\b:?type\s*=/.test(attrs)) {
            const offset = m.index ?? 0;
            rawAssets.push({
                type: 'button_missing_type',
                value: m[0].slice(0, 80),
                locator: `line ${lineNumberOf(offset)}`,
                line: lineNumberOf(offset),
            });
        }
    }
    return {
        surface: 'vue',
        nodes: (base.nodes ?? []).map((n) => ({ ...n, id: n.id.replace(/^html-/, 'vue-') })),
        rawAssets,
    };
}
function pct(part, total) {
    if (total <= 0)
        return 100;
    return Math.round((part / total) * 100);
}
function makeCoverageBucket(allKeys, usedSet) {
    const sorted = [...allKeys].sort();
    const unreferenced = sorted.filter((k) => !usedSet.has(k));
    const referenced = sorted.length - unreferenced.length;
    return {
        total: sorted.length,
        referenced,
        percent: pct(referenced, sorted.length),
        unreferenced,
    };
}
/**
 * Computes pack-level coverage and governance metrics across rules and ontology.
 * Pure, product-agnostic summary suitable for CI checks, MCP tools, and docs UI.
 */
export function computeRulesHealth(rules, ontology) {
    const active = rules.filter((r) => r.status !== 'deprecated');
    const byDomain = {};
    const byKind = { forbid: 0, composition: 0, selection: 0, state: 0, copy: 0 };
    const byStatus = { approved: 0, candidate: 0, draft: 0, deprecated: 0 };
    const bySeverity = { error: 0, warning: 0, guidance: 0 };
    const bySurface = { figma: 0, vue: 0, html: 0 };
    let autoChecked = 0;
    let withCases = 0;
    let overridesCount = 0;
    const usedComponents = new Set();
    const usedPatterns = new Set();
    const usedContexts = new Set();
    for (const r of rules) {
        if (r.domain)
            byDomain[r.domain] = (byDomain[r.domain] ?? 0) + 1;
        if (r.kind in byKind)
            byKind[r.kind]++;
        if (r.status in byStatus)
            byStatus[r.status]++;
        if (r.severity in bySeverity)
            bySeverity[r.severity]++;
        if (r.status === 'deprecated')
            continue;
        if (r.check)
            autoChecked++;
        if ((r.cases?.valid?.length ?? 0) + (r.cases?.invalid?.length ?? 0) > 0)
            withCases++;
        if (r.overrides?.length)
            overridesCount++;
        for (const s of r.surfaces ?? ['figma', 'vue', 'html']) {
            if (s in bySurface)
                bySurface[s]++;
        }
        for (const c of r.scope?.components ?? [])
            usedComponents.add(c);
        for (const slot of r.scope?.slots ?? []) {
            const comp = slot.split('.')[0];
            if (comp)
                usedComponents.add(comp);
        }
        for (const p of r.scope?.patterns ?? [])
            usedPatterns.add(p);
        for (const ctx of Object.keys(r.when?.contexts ?? {}))
            usedContexts.add(ctx);
        if (r.then?.target && r.then.target in ontology.components)
            usedComponents.add(r.then.target);
        for (const alt of toArray(r.then?.instead)) {
            if (alt in ontology.components)
                usedComponents.add(alt);
        }
    }
    const domains = Object.keys(byDomain).sort();
    return {
        packId: ontology.packId,
        totalRules: rules.length,
        activeRules: active.length,
        autoChecked,
        autoCheckedPercent: pct(autoChecked, active.length),
        withCases,
        overridesCount,
        domains,
        byDomain,
        byKind,
        byStatus,
        bySeverity,
        bySurface,
        ontologyCoverage: {
            components: makeCoverageBucket(Object.keys(ontology.components ?? {}), usedComponents),
            patterns: makeCoverageBucket(Object.keys(ontology.patterns ?? {}), usedPatterns),
            contexts: makeCoverageBucket(Object.keys(ontology.contexts ?? {}), usedContexts),
        },
    };
}
//# sourceMappingURL=engine.js.map