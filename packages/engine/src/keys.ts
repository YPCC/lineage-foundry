import { DICTIONARY, PROFILES } from "./fixtures";
import type { Fragment, JoinEquality, KeyProposal } from "./types";

export function proposeKeys(fragments: Fragment[]): KeyProposal[] {
  const joins: JoinEquality[] = fragments.flatMap((f) => f.joins);
  const proposals = new Map<string, KeyProposal>();

  const put = (proposal: KeyProposal) => {
    const key = `${proposal.table}.${proposal.column}.${proposal.role}`;
    const existing = proposals.get(key);
    if (!existing) {
      proposals.set(key, proposal);
      return;
    }
    existing.evidence = [...new Set([...existing.evidence, ...proposal.evidence])];
    existing.confidence = Math.min(0.86, Math.max(existing.confidence, proposal.confidence));
  };

  for (const entry of DICTIONARY) {
    put({
      table: entry.table,
      column: entry.column,
      role: entry.role,
      references: "references" in entry ? entry.references : undefined,
      epicName: entry.epicName,
      evidence: [`Epic Clarity dictionary name ${entry.epicName}. Prior knowledge, still not certified for this estate.`],
      confidence: 0.74,
      reviewStatus: "proposed",
      certified: false,
    });
  }

  for (const profile of PROFILES) {
    const ratio = profile.distinct / profile.rows;
    if (ratio === 1 && profile.nulls === 0) {
      put({
        table: profile.table,
        column: profile.column,
        role: "primary",
        epicName: profile.column,
        evidence: [`Profile ${profile.distinct.toLocaleString("en-US")} distinct / ${profile.rows.toLocaleString("en-US")} rows, 0 nulls.`],
        confidence: 0.7,
        reviewStatus: "proposed",
        certified: false,
      });
    } else if (ratio < 0.2) {
      put({
        table: profile.table,
        column: profile.column,
        role: "foreign",
        epicName: profile.column,
        evidence: [`Profile distinct ratio ${ratio.toFixed(3)} looks like a foreign key, not a grain.`],
        confidence: 0.55,
        reviewStatus: "proposed",
        certified: false,
      });
    }
  }

  for (const join of joins) {
    put({
      table: join.left.table,
      column: join.left.column,
      role: "foreign",
      references: join.right,
      epicName: `${join.left.column} = ${join.right.table}.${join.right.column}`,
      evidence: [`Parsed join equality in encounter_fact SQL.`],
      confidence: 0.8,
      reviewStatus: "proposed",
      certified: false,
    });
  }

  return [...proposals.values()].map((proposal) => {
    const targetMissing = proposal.references && !fragments.some((f) => f.outputs.some((o) => o.endsWith(proposal.references?.table ?? "___")));
    if (targetMissing && proposal.references) {
      proposal.evidence = [...proposal.evidence, `Target ${proposal.references.table} was not observed in this run.`];
    }
    return proposal;
  });
}
