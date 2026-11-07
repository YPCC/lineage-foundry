# Certification Report: {{target}}

**Goal:** {{goal}}  
**Readiness:** {{readiness}}  
**Generated:** {{generatedAt}}

## Schema & Ownership
- Tables: {{schemaOwnership.tables}}
- Columns: {{schemaOwnership.columns}}
- Owners: {{schemaOwnership.owners}}
- Description completeness: {{schemaOwnership.descriptionCompleteness}}
- Tool result: `{{schemaOwnership.toolResultId}}`

## Lineage
### Upstream
{{#each lineage.upstream}}
- `{{urn}}`{{#if column}} ({{column}}){{/if}} — tool `{{toolResultId}}`
{{/each}}

### Downstream
{{#each lineage.downstream}}
- `{{urn}}`{{#if column}} ({{column}}){{/if}} — tool `{{toolResultId}}`
{{/each}}

## Pipelines
{{#each pipelines}}
- **{{kind}}**: {{summary}} (tool `{{toolResultId}}`)
{{/each}}

## Dataplex (adapter zero)
- Imported: {{dataplex.imported}}
- Links found: {{dataplex.linksFound}}
- Tool result: `{{dataplex.toolResultId}}`

## Gaps
{{#each gaps}}
- **[{{severity}}] {{code}}**: {{description}}  
  Recommendation: {{recommendation}}
{{/each}}

## Notes
{{note}}

All edges reference a toolResultId. No invented lineage.
