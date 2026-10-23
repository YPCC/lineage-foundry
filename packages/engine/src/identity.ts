/** Canonical names. Adapters emit these. Sinks map them. Collibra ids stay in the sink. */

export function tableName(raw: string): string {
  return raw.replace(/[`"'[\]]/g, "").trim().replace(/\s+/g, "").toLowerCase();
}

export function bqUrn(raw: string): string {
  return `bigquery://${tableName(raw)}`;
}

export function isThreePart(name: string): boolean {
  return name.split(".").length === 3 && name.split(".").every((p) => p.length > 0);
}

export function projectOf(urn: string): string | undefined {
  const body = urn.startsWith("bigquery://") ? urn.slice("bigquery://".length) : "";
  const project = body.split(".")[0];
  return project || undefined;
}

export function datasetOf(urn: string): string {
  const body = urn.startsWith("bigquery://") ? urn.slice("bigquery://".length) : urn;
  const parts = body.split(".");
  return parts.length >= 2 ? parts[1] : "";
}

export function stableId(parts: string[]): string {
  const s = parts.join("|");
  let a = 0x811c9dc5;
  let b = 0x01000193;
  let c = 0x811c9dc5 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    a ^= code;
    a = Math.imul(a, 0x01000193);
    b ^= code + i;
    b = Math.imul(b, 0x01000193);
    c ^= code << (i % 7);
    c = Math.imul(c, 0x01000193);
  }
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, "0");
  const raw = `${hex(a)}${hex(b)}${hex(c)}${hex(a ^ b ^ c)}`;
  return `${raw.slice(0, 8)}-${raw.slice(8, 12)}-4${raw.slice(13, 16)}-a${raw.slice(17, 20)}-${raw.slice(20, 32)}`;
}

export function splitDatasetRef(urn: string): { namespace: string; name: string } {
  if (urn.startsWith("bigquery://")) return { namespace: "bigquery", name: urn.slice("bigquery://".length) };
  if (urn.startsWith("gcs://")) return { namespace: "gcs", name: urn.slice("gcs://".length) };
  if (urn.startsWith("external://")) return { namespace: "external", name: urn.slice("external://".length) };
  if (urn.startsWith("hl7://")) return { namespace: "hl7", name: urn.slice("hl7://".length) };
  if (urn.startsWith("fhir://")) return { namespace: "fhir", name: urn.slice("fhir://".length) };
  if (urn.startsWith("fhir-map://")) return { namespace: "fhir-map", name: urn.slice("fhir-map://".length) };
  if (urn.startsWith("fhirstore://")) return { namespace: "fhirstore", name: urn.slice("fhirstore://".length) };
  return { namespace: "custom", name: urn };
}
