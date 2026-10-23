import { stableId } from "./identity";
import type { ColumnMapping, ExceptionItem, Fragment } from "./types";
import { OBSERVED_AT } from "./types";

/** A StructureDefinition reduced to the fields this adapter is willing to trust. */
export interface StructureDefinitionLite {
  url: string;
  name: string;
  /** HL7 message name or FHIR resource type. This becomes the URN type. */
  type: string;
  kind: "logical" | "resource";
  /** Element ids, either `PID-5.1` or `Patient.name.family`. */
  elements: string[];
}

export interface StructureMapRule {
  name: string;
  source?: { context?: string; element?: string }[];
  target?: { context?: string; element?: string; transform?: string; parameter?: { valueString?: string }[] }[];
  rule?: StructureMapRule[];
}

export interface StructureMapResource {
  resourceType: "StructureMap";
  url: string;
  name: string;
  structure?: { url: string; mode: "source" | "target" | "produced"; alias?: string }[];
  group?: { name: string; rule?: StructureMapRule[] }[];
}

export interface FhirMapResult {
  fragments: Fragment[];
  quarantined: ExceptionItem[];
}

const IDENTITY = new Set(["copy"]);
const EXPRESSION = new Set(["truncate", "append", "cast", "escape", "dateop", "translate", "cc", "pointer", "qty"]);

function declared(def: StructureDefinitionLite, element: string): boolean {
  return def.elements.some((id) => id === element || id === `${def.type}.${element}` || id.endsWith(`.${element}`));
}

function looksComputed(element: string): boolean {
  return element.includes("(") || element.includes("%") || element.includes("'");
}

function qualify(element: string, parent: string | undefined): string {
  if (!parent || element.includes(".") || element.includes("-")) return element;
  return `${parent}.${element}`;
}

interface Pending {
  rule: string;
  reason: string;
  hints: string[];
}

function walk(
  rules: StructureMapRule[] | undefined,
  parentSource: string | undefined,
  parentTarget: string | undefined,
  sourceDef: StructureDefinitionLite,
  targetDef: StructureDefinitionLite,
  sourceUrn: string,
  columns: ColumnMapping[],
  pending: Pending[],
): void {
  for (const rule of rules ?? []) {
    const sources = (rule.source ?? []).map((s) => s.element).filter((e): e is string => Boolean(e));
    const targets = rule.target ?? [];
    const namedTargets = targets.filter((t) => t.element);
    if (sources.length > 0 && namedTargets.length > 0) {
      for (const target of namedTargets) {
        const transform = (target.transform ?? "copy").toLowerCase();
        const sourcePaths = sources.map((element) => qualify(element, parentSource));
        const targetPath = qualify(target.element as string, parentTarget);
        if (transform === "evaluate" || sourcePaths.some(looksComputed) || looksComputed(targetPath)) {
          pending.push({
            rule: rule.name,
            reason: `Rule ${rule.name} uses FHIRPath or evaluate. The mapping engine is not run, so this rule is not an edge.`,
            hints: [...sourcePaths, targetPath],
          });
          continue;
        }
        if (!IDENTITY.has(transform) && !EXPRESSION.has(transform)) {
          pending.push({
            rule: rule.name,
            reason: `Rule ${rule.name} uses transform ${transform}, which this adapter does not classify.`,
            hints: [targetPath],
          });
          continue;
        }
        const missing = [
          ...sourcePaths.filter((element) => !declared(sourceDef, element)).map((element) => `source ${element}`),
          ...(!declared(targetDef, targetPath) ? [`target ${targetPath}`] : []),
        ];
        if (missing.length > 0) {
          pending.push({
            rule: rule.name,
            reason: `Rule ${rule.name} names ${missing.join(" and ")}, which is not on the StructureDefinition.`,
            hints: [...sourcePaths, targetPath],
          });
          continue;
        }
        const parameter = target.parameter?.find((p) => p.valueString)?.valueString;
        columns.push({
          outputColumn: targetPath,
          inputs: sourcePaths.map((column) => ({ table: sourceUrn, column })),
          expression: parameter ? `${transform}(${parameter})` : transform,
          transformation: IDENTITY.has(transform) ? "identity" : "expression",
        });
      }
    }
    const nextSource = sources[0] ? qualify(sources[0], parentSource) : parentSource;
    const nextTarget = namedTargets[0]?.element ? qualify(namedTargets[0].element, parentTarget) : parentTarget;
    if (rule.rule?.length) walk(rule.rule, nextSource, nextTarget, sourceDef, targetDef, sourceUrn, columns, pending);
  }
}

/** Design-time lineage from a StructureMap. Does not execute a mapping engine and does not read a message. */
export function adaptStructureMap(map: StructureMapResource, definitions: StructureDefinitionLite[]): FhirMapResult {
  const artefactUri = `fhir-map://${map.url}`;
  const fail = (reason: string, hints: string[] = []): FhirMapResult => ({
    fragments: [],
    quarantined: [{ id: stableId(["fhir", map.url, reason]), jobName: map.name, artefactUri, reason, hints, recommended: "Supply the StructureDefinitions and literal element paths. Do not execute the map to discover the edge." }],
  });

  const sourceRef = map.structure?.find((s) => s.mode === "source");
  const targetRef = map.structure?.find((s) => s.mode === "target");
  if (!sourceRef || !targetRef) return fail("StructureMap.structure does not name both a source and a target.");
  if (definitions.length === 0) return fail("No StructureDefinition was supplied. The map alone does not prove the nodes.");

  const sourceDef = definitions.find((d) => d.url === sourceRef.url);
  const targetDef = definitions.find((d) => d.url === targetRef.url);
  if (!sourceDef || !targetDef) {
    return fail("A structure URL on the map has no StructureDefinition in the supplied set.", [sourceRef.url, targetRef.url]);
  }
  if (sourceDef.kind !== "logical" || targetDef.kind !== "resource") {
    return fail("The source definition must be a logical model and the target definition a FHIR resource.");
  }

  const sourceUrn = `hl7://v2/${sourceDef.type}`;
  const targetUrn = `fhir://r4/${targetDef.type}`;
  const columns: ColumnMapping[] = [];
  const pending: Pending[] = [];
  for (const group of map.group ?? []) walk(group.rule, undefined, undefined, sourceDef, targetDef, sourceUrn, columns, pending);

  const quarantined: ExceptionItem[] = pending.map((item) => ({
    id: stableId(["fhir-rule", map.url, item.rule, item.reason]),
    jobName: map.name,
    artefactUri,
    reason: item.reason,
    hints: item.hints,
    recommended: "Keep the rule as an exception. A later steward may propose it. The model does not publish it.",
  }));

  if (columns.length === 0) {
    return {
      fragments: [],
      quarantined: quarantined.length > 0 ? quarantined : fail("The StructureMap has no field rule with both a source element and a target element.").quarantined,
    };
  }

  const fragment: Fragment = {
    jobId: `fhir-${map.name.toLowerCase()}`,
    jobNamespace: "fhir-map://clinical-prod",
    jobName: map.name,
    extractor: "hl7-fhir",
    operation: "MAP",
    inputs: [sourceUrn],
    outputs: [targetUrn],
    columns,
    joins: [],
    transformation: "StructureMap field rules. Transforms other than copy are expressions. The mapping engine was not executed.",
    confidence: 0.94,
    method: "deterministic",
    reviewStatus: "not_required",
    policyFlags: [],
    artefactUri,
    evidenceNote: "Each column is a rule whose source and target elements are declared on the StructureDefinitions.",
    project: "clinical-prod",
    dataset: "fhir_r4",
    region: "us-central1",
    runId: stableId([map.url, columns.map((c) => c.outputColumn).join(","), OBSERVED_AT]),
    serviceAccount: "sa-fhir-map@clinical-prod.iam.gserviceaccount.com",
  };
  return { fragments: [fragment], quarantined };
}

/** Synthetic ADT_A08 to Patient. Field numbers only. No message payload. */
export const SAMPLE_HL7_DEFINITION: StructureDefinitionLite = {
  url: "http://hospital.example/StructureDefinition/hl7v2-adt-a08",
  name: "Hl7v2AdtA08",
  type: "ADT_A08",
  kind: "logical",
  elements: ["MSH-9", "PID-5.1", "PID-5.2", "PID-7", "PID-8"],
};

export const SAMPLE_PATIENT_DEFINITION: StructureDefinitionLite = {
  url: "http://hl7.org/fhir/StructureDefinition/Patient",
  name: "Patient",
  type: "Patient",
  kind: "resource",
  elements: ["Patient.name.family", "Patient.name.given", "Patient.birthDate", "Patient.gender", "Patient.meta.tag"],
};

export const SAMPLE_STRUCTURE_MAP: StructureMapResource = {
  resourceType: "StructureMap",
  url: "http://hospital.example/StructureMap/adt-a08-to-patient",
  name: "AdtA08ToPatient",
  structure: [
    { url: SAMPLE_HL7_DEFINITION.url, mode: "source", alias: "adt" },
    { url: SAMPLE_PATIENT_DEFINITION.url, mode: "target", alias: "pat" },
  ],
  group: [
    {
      name: "main",
      rule: [
        {
          name: "family",
          source: [{ context: "adt", element: "PID-5.1" }],
          target: [{ context: "pat", element: "name.family", transform: "copy" }],
        },
        {
          name: "given",
          source: [{ context: "adt", element: "PID-5" }],
          target: [{ context: "pat", element: "name" }],
          rule: [
            {
              name: "given-1",
              source: [{ context: "adt", element: "2" }],
              target: [{ context: "pat", element: "given", transform: "copy" }],
            },
          ],
        },
        {
          name: "birth",
          source: [{ context: "adt", element: "PID-7" }],
          target: [{ context: "pat", element: "birthDate", transform: "truncate" }],
        },
        {
          name: "sex-evaluated",
          source: [{ context: "adt", element: "PID-8" }],
          target: [{ context: "pat", element: "gender", transform: "evaluate", parameter: [{ valueString: "src.translate()" }] }],
        },
        {
          name: "unknown-field",
          source: [{ context: "adt", element: "PID-99" }],
          target: [{ context: "pat", element: "meta.tag", transform: "copy" }],
        },
      ],
    },
  ],
};
