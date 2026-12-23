export type RuleKind = 'forbid' | 'composition' | 'selection' | 'state' | 'copy';
export type RuleStatus = 'draft' | 'candidate' | 'approved' | 'deprecated';
export type RuleSeverity = 'error' | 'warning' | 'guidance';
export type Surface = 'figma' | 'vue' | 'html';
export type RuleAction = 'forbid' | 'use' | 'prefer' | 'limit' | 'require' | 'allow';
export type AuditMode = 'flow' | 'component';
export type RawAssetType = 'color_hex' | 'icon_char' | 'generic_layer_name' | 'double_opacity' | 'custom_fixed_overlay' | 'hidden_layer' | 'detached_component' | 'button_missing_type';
export interface OntologyPropDef {
    type: 'boolean' | 'enum' | 'string' | 'number';
    values?: string[];
    default?: string | number | boolean | null;
}
export interface OntologyComponentDef {
    kind: 'primitive' | 'composite' | 'pattern' | 'overlay' | 'feedback' | 'layout';
    status: 'approved' | 'candidate' | 'legacy';
    aliases?: {
        figma?: string[];
        vue?: string[];
        html?: string[];
    };
    slots?: string[];
    props?: Record<string, OntologyPropDef>;
}
export interface OntologyPatternDef {
    title: string;
    description?: string;
    typicalSlots?: string[];
}
export interface OntologyContextDef {
    type: 'enum' | 'number' | 'string';
    values?: string[];
    description?: string;
}
export interface Ontology {
    schemaVersion: 1;
    packId: string;
    title?: string;
    components: Record<string, OntologyComponentDef>;
    patterns: Record<string, OntologyPatternDef>;
    contexts: Record<string, OntologyContextDef>;
}
export interface RuleScope {
    components?: string[];
    slots?: string[];
    patterns?: string[];
}
export interface RuleCardinality {
    metric: string;
    min?: number;
    max?: number;
}
export interface RuleWhen {
    contexts?: Record<string, string | string[]>;
    cardinality?: RuleCardinality;
    componentProp?: Record<string, string | number | boolean | null>;
    trigger?: {
        component?: string;
        icon?: string;
    };
    note?: string;
}
export interface RuleThen {
    action: RuleAction;
    target?: string;
    instead?: string | string[];
    props?: Record<string, string | number | boolean | null>;
    forbidProps?: string[];
    limit?: {
        component?: string;
        propMatch?: Record<string, unknown>;
        min?: number;
        max?: number;
    };
    allowTargets?: string[];
    forbidTargets?: string[];
    guidance: string;
}
export type RuleCheck = {
    type: 'forbid_component';
    component: string;
    propMatch?: Record<string, unknown>;
    unlessPropMatch?: Record<string, unknown>;
} | {
    type: 'slot_limit';
    slot: string;
    match: {
        component: string;
        propMatch?: Record<string, unknown>;
    };
    min?: number;
    max?: number;
} | {
    type: 'slot_child_constraint';
    slot: string;
    whenChild: {
        component: string;
        propMatch?: Record<string, unknown>;
        actionRole?: string;
    };
    requireProps: Record<string, unknown>;
} | {
    type: 'require_prop';
    component: string;
    whenProp?: Record<string, unknown>;
    require?: Record<string, unknown>;
    forbidProps?: string[];
} | {
    type: 'interaction_target';
    trigger: {
        component?: string;
        icon?: string;
    };
    allowTargets?: string[];
    forbidTargets?: string[];
} | {
    type: 'forbid_raw_asset';
    asset: RawAssetType;
    whenAuditMode?: AuditMode;
    modeSeverity?: Partial<Record<AuditMode, RuleSeverity>>;
};
export interface UiIrNode {
    id: string;
    component: string;
    slot?: string;
    actionRole?: string;
    opens?: string;
    props?: Record<string, unknown>;
    locator?: string;
    line?: number;
    frame?: string;
    rawName?: string;
}
export interface UiIrRawAsset {
    type: RawAssetType;
    value: string;
    locator?: string;
    line?: number;
    frame?: string;
    meta?: Record<string, unknown>;
}
export interface UiIr {
    surface?: Surface;
    auditMode?: AuditMode;
    nodes?: UiIrNode[];
    rawAssets?: UiIrRawAsset[];
}
export interface RuleCase {
    name: string;
    note?: string;
    uiIr?: UiIr;
}
export interface DesignRule {
    id: string;
    domain?: string;
    title: string;
    kind: RuleKind;
    status: RuleStatus;
    severity: RuleSeverity;
    surfaces?: Surface[];
    surfaceOverrides?: Partial<Record<Surface, RuleSeverity | 'off'>>;
    legacyIds?: Partial<Record<Surface, string>>;
    priority?: number;
    overrides?: string[];
    scope: RuleScope;
    when?: RuleWhen;
    then: RuleThen;
    check?: RuleCheck;
    why: string;
    source?: {
        doc?: string;
        decision?: string;
        figmaNode?: string;
    };
    cases?: {
        valid?: RuleCase[];
        invalid?: RuleCase[];
    };
}
export interface RulesPack {
    ontology: Ontology;
    rules: DesignRule[];
}
export interface ValidationIssue {
    code: 'SCHEMA_ERROR' | 'UNKNOWN_REFERENCE';
    ruleId: string;
    message: string;
}
export interface RuleViolation {
    ruleId: string;
    legacyId?: string;
    kind: RuleKind;
    severity: RuleSeverity;
    surface: Surface;
    title: string;
    guidance: string;
    nodeId?: string;
    slot?: string;
    locator?: string;
    line?: number;
    frame?: string;
    found?: string;
    meta?: Record<string, unknown>;
}
export interface UiIrEvaluation {
    ok: boolean;
    surface: Surface;
    counts: {
        error: number;
        warning: number;
        guidance: number;
    };
    violations: RuleViolation[];
}
export type ConflictCode = 'SCHEMA_ERROR' | 'UNKNOWN_REFERENCE' | 'DUPLICATE_ID' | 'DIRECT_CONTRADICTION' | 'INVARIANT_VIOLATION' | 'UNRESOLVED_OVERLAP' | 'CASE_MISMATCH';
export interface ConflictFinding {
    code: ConflictCode;
    severity: 'error' | 'warning';
    candidateId: string;
    againstRuleId: string | null;
    message: string;
}
export interface ConflictReport {
    ok: boolean;
    findings: ConflictFinding[];
    /** Active rules sharing scope with the candidate (useful for semantic review of soft rules). */
    relatedRules: Array<{
        id: string;
        kind: RuleKind;
        status: RuleStatus;
        severity: RuleSeverity;
        title: string;
    }>;
}
export interface RuleQuery {
    domain?: string;
    components?: string[];
    slots?: string[];
    patterns?: string[];
    contexts?: Record<string, string | string[]>;
    kind?: RuleKind;
    status?: RuleStatus;
    surface?: Surface;
}
export declare function validateOntology(ontology: Ontology): string[];
export declare function resolveCanonicalComponent(rawName: string | undefined, surface: Surface, ontology: Ontology): string | null;
export declare function validateRule(rule: DesignRule, ontology: Ontology): ValidationIssue[];
export declare function evaluateUiIr(uiIr: UiIr, rules: DesignRule[]): UiIrEvaluation;
export declare function detectConflicts(existingRules: DesignRule[], candidateRule: DesignRule, ontology: Ontology): ConflictReport;
export declare function queryRules(rules: DesignRule[], query?: RuleQuery): DesignRule[];
export interface GenericFigmaSnapshot {
    root?: {
        id?: string;
        name?: string;
    };
    instances?: Array<{
        name: string;
        mainComponentName?: string;
        componentSetName?: string;
        nodeId?: string;
        frame?: string;
        slot?: string;
        actionRole?: string;
        opens?: string;
        variantProperties?: Record<string, string>;
    }>;
    headers?: Array<{
        name?: string;
        nodeId?: string;
        frame?: string;
        slot?: string;
        primaryButtons: number;
    }>;
    unboundColors?: Array<{
        hex: string;
        role?: string;
        nodeId?: string;
        nodeName?: string;
        frame?: string;
    }>;
    doubleOpacity?: Array<{
        name: string;
        nodeId?: string;
        frame?: string;
        layerOpacity: number;
        fillOpacity?: number;
    }>;
    genericLayerNames?: Array<{
        name: string;
        type?: string;
        nodeId?: string;
        frame?: string;
    }>;
    suspectedDetached?: Array<{
        name: string;
        nodeId?: string;
        frame?: string;
    }>;
    hiddenLayers?: Array<{
        name: string;
        type?: string;
        nodeId?: string;
        frame?: string;
    }>;
    texts?: Array<{
        text: string;
        nodeId?: string;
        frame?: string;
    }>;
}
export declare function figmaSnapshotToUiIr(snapshot: GenericFigmaSnapshot, ontology: Ontology, options?: {
    defaultHeaderSlot?: string;
    auditMode?: AuditMode;
}): UiIr;
export declare function htmlToUiIr(html: string, ontology: Ontology): UiIr;
/**
 * Normalizes a Vue Single File Component (`<template>`) into UI IR, preserving exact 1-based
 * SFC line numbers and ignoring HTML comments so the same declarative rules run on Vue too.
 */
export declare function vueToUiIr(sfcSource: string, ontology: Ontology): UiIr;
export interface CoverageBucket {
    total: number;
    referenced: number;
    percent: number;
    unreferenced: string[];
}
export interface RulesHealthReport {
    packId: string;
    totalRules: number;
    activeRules: number;
    autoChecked: number;
    autoCheckedPercent: number;
    withCases: number;
    overridesCount: number;
    domains: string[];
    byDomain: Record<string, number>;
    byKind: Record<RuleKind, number>;
    byStatus: Record<RuleStatus, number>;
    bySeverity: Record<RuleSeverity, number>;
    bySurface: Record<Surface, number>;
    ontologyCoverage: {
        components: CoverageBucket;
        patterns: CoverageBucket;
        contexts: CoverageBucket;
    };
}
/**
 * Computes pack-level coverage and governance metrics across rules and ontology.
 * Pure, product-agnostic summary suitable for CI checks, MCP tools, and docs UI.
 */
export declare function computeRulesHealth(rules: DesignRule[], ontology: Ontology): RulesHealthReport;
//# sourceMappingURL=engine.d.ts.map