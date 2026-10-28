"""
Dynamic SQL / Stored Procedure Lineage Parser for BigQuery

Supports:
- Multi-statement scripts and stored procedures
- Temporary tables (CREATE TEMP / TEMPORARY) with multi-hop resolution via sqlglot sources
- Tighter schema inference from live BigQuery table metadata (column names + types)
- Parameters substituted from a dict or GCS JSON file (@param style)
- Table-level lineage (sources → targets, temps bypassed)
- Column-level lineage with transformation expressions and root sources
- Bare SELECT results and INSERT/CREATE/MERGE targets
- Both static analysis of procedure body and processing of runtime-captured queries

Limitations:
- Fully dynamic EXECUTE IMMEDIATE with non-literal strings cannot be resolved statically.
  Capture the evaluated SQL from INFORMATION_SCHEMA.JOBS_BY_PROJECT (parent_job_id) and pass via process_runtime_queries().
- Complex control flow (IF/LOOP) is best-effort; sqlglot may fall back on some procedural constructs.
"""

import json
from typing import Dict, List, Any, Optional, Set, Tuple
from dataclasses import dataclass, field, asdict

import sqlglot
from sqlglot import exp
from sqlglot.lineage import lineage

# Optional BigQuery client for tighter schema inference
try:
    from google.cloud import bigquery
    _HAS_BQ = True
except ImportError:
    _HAS_BQ = False


@dataclass
class ColumnLineage:
    target_table: Optional[str]
    target_column: str
    expression: str
    upstream_sources: List[Dict[str, str]]


@dataclass
class LineageResult:
    source_tables: List[str] = field(default_factory=list)
    target_tables: List[str] = field(default_factory=list)
    temp_tables: List[str] = field(default_factory=list)
    table_edges: List[Dict[str, str]] = field(default_factory=list)
    column_lineage: List[ColumnLineage] = field(default_factory=list)
    parameters_used: Dict[str, Any] = field(default_factory=dict)
    statements_processed: int = 0
    warnings: List[str] = field(default_factory=list)

    def to_dict(self) -> dict:
        d = asdict(self)
        d["column_lineage"] = [asdict(c) for c in self.column_lineage]
        return d


class DynamicSQLLineageParser:
    """Parser that tracks dynamic state (temp tables + parameters) and extracts multi-hop lineage."""

    def __init__(self, dialect: str = "bigquery"):
        self.dialect = dialect

    # -------------------------------------------------------------------------
    # Parameter handling
    # -------------------------------------------------------------------------
    def load_params_from_gcs(self, bucket_name: str, file_path: str) -> Dict[str, Any]:
        """Load JSON parameters from a GCS object. Falls back to empty dict on error."""
        try:
            from google.cloud import storage
            client = storage.Client()
            bucket = client.bucket(bucket_name)
            blob = bucket.blob(file_path)
            return json.loads(blob.download_as_text())
        except Exception as e:
            print(f"⚠️ GCS load failed ({e}), using empty params")
            return {}

    def substitute_params(self, sql: str, params: Dict[str, Any]) -> str:
        """Replace @param_name placeholders with literal values."""
        result = sql
        for key, value in params.items():
            placeholder = f"@{key}"
            if isinstance(value, str):
                result = result.replace(placeholder, f"'{value}'")
            else:
                result = result.replace(placeholder, str(value))
        return result

    # -------------------------------------------------------------------------
    # Tighter schema inference from BigQuery metadata
    # -------------------------------------------------------------------------
    def infer_schema_from_bigquery(
        self,
        project_id: str,
        dataset_ids: Optional[List[str]] = None,
        table_names: Optional[List[str]] = None,
        location: Optional[str] = None,
    ) -> Dict[str, Dict[str, str]]:
        """
        Pull actual column types from BigQuery table metadata.

        Args:
            project_id: GCP project
            dataset_ids: optional list of datasets to scan (if None, lists all accessible)
            table_names: optional fully-qualified or dataset.table names to fetch specifically
            location: optional region (e.g. "US") for INFORMATION_SCHEMA queries

        Returns:
            schema dict compatible with the parser: {"project.dataset.table": {"col": "TYPE", ...}}
        """
        if not _HAS_BQ:
            raise ImportError("google-cloud-bigquery is required for schema inference. pip install google-cloud-bigquery")

        client = bigquery.Client(project=project_id, location=location)
        schema: Dict[str, Dict[str, str]] = {}

        # Specific tables take precedence
        if table_names:
            for tname in table_names:
                full = tname if tname.count(".") >= 2 else f"{project_id}.{tname}"
                try:
                    table = client.get_table(full)
                    schema[full] = {f.name: f.field_type for f in table.schema}
                except Exception as e:
                    print(f"⚠️ Could not fetch schema for {full}: {e}")
            return schema

        # Otherwise scan datasets
        datasets = dataset_ids or [d.dataset_id for d in client.list_datasets(project=project_id)]
        for ds in datasets:
            try:
                tables = client.list_tables(f"{project_id}.{ds}")
                for tbl in tables:
                    full = f"{project_id}.{ds}.{tbl.table_id}"
                    try:
                        table = client.get_table(full)
                        schema[full] = {f.name: f.field_type for f in table.schema}
                    except Exception:
                        continue  # skip views/materialized views that may need extra perms or be unsupported
            except Exception as e:
                print(f"⚠️ Skipping dataset {ds}: {e}")

        return schema

    def enrich_schema(
        self,
        base_schema: Dict[str, Dict[str, str]],
        project_id: str,
        extra_tables: Optional[List[str]] = None,
        location: Optional[str] = None,
    ) -> Dict[str, Dict[str, str]]:
        """Merge a caller-provided schema with live BigQuery metadata for any missing tables."""
        inferred = self.infer_schema_from_bigquery(
            project_id=project_id,
            table_names=extra_tables,
            location=location,
        )
        merged = base_schema.copy()
        merged.update(inferred)
        return merged

    # -------------------------------------------------------------------------
    # Helpers
    # -------------------------------------------------------------------------
    def _normalize_table_name(self, table_node: exp.Table) -> str:
        parts = [p.name for p in table_node.parts]
        return ".".join(parts)

    def _is_temp_create(self, create_node: exp.Create) -> bool:
        text = str(create_node).upper()
        return "TEMP" in text or "TEMPORARY" in text

    def _extract_select_expression(self, stmt: exp.Expression) -> Optional[exp.Select]:
        if isinstance(stmt, exp.Create) and stmt.expression and isinstance(stmt.expression, exp.Select):
            return stmt.expression
        if isinstance(stmt, (exp.Insert, exp.Merge)) and stmt.expression and isinstance(stmt.expression, exp.Select):
            return stmt.expression
        if isinstance(stmt, exp.Select):
            return stmt
        return None

    def _get_output_columns(self, select_expr: exp.Select) -> List[str]:
        return [ex.alias_or_name for ex in select_expr.expressions if ex.alias_or_name]

    def _extract_statements(self, sql_text: str) -> List[exp.Expression]:
        """Parse SQL with handling for procedure wrappers and fallback splitting."""
        # Prefer robust semicolon splitting for procedures and multi-statement scripts
        parts = [p.strip() for p in sql_text.split(";") if p.strip()]
        result = []
        for part in parts:
            # Skip pure procedure header if present
            if part.upper().startswith("CREATE") and "PROCEDURE" in part.upper() and "BEGIN" in part.upper():
                # Extract after BEGIN
                begin_idx = part.upper().find("BEGIN")
                if begin_idx != -1:
                    part = part[begin_idx + 5:].strip()
                    if not part:
                        continue
            try:
                parsed = sqlglot.parse_one(part, read=self.dialect)
                if parsed and not (isinstance(parsed, exp.Create) and "PROCEDURE" in str(parsed).upper()):
                    result.append(parsed)
            except Exception:
                continue
        if result:
            return result

        # Fallback to full parse
        try:
            statements = sqlglot.parse(sql_text, read=self.dialect)
            return [s for s in statements if s]
        except Exception:
            return []

    # -------------------------------------------------------------------------
    # Core processing
    # -------------------------------------------------------------------------
    def process_sql(
        self,
        sql_text: str,
        base_schema: Dict[str, Dict[str, str]],
        params: Optional[Dict[str, Any]] = None,
    ) -> LineageResult:
        """
        Process a full SQL script or stored procedure.

        Substitutes parameters, tracks CREATE TEMP tables (registers their SELECT for multi-hop),
        and extracts table + column lineage for subsequent statements.
        """
        params = params or {}
        result = LineageResult(parameters_used=params.copy())

        sql_text = self.substitute_params(sql_text, params)
        statements = self._extract_statements(sql_text)
        if not statements:
            result.warnings.append("No statements could be parsed")
            return result

        # Runtime state
        active_schema = base_schema.copy()
        temp_sources: Dict[str, str] = {}
        all_sources: Set[str] = set()
        all_targets: Set[str] = set()
        temp_names: Set[str] = set()

        for stmt in statements:
            if not stmt:
                continue
            result.statements_processed += 1

            # ---- CREATE TEMP ----
            if isinstance(stmt, exp.Create) and self._is_temp_create(stmt):
                table_node = stmt.find(exp.Table)
                if not table_node:
                    continue
                temp_name = self._normalize_table_name(table_node)
                temp_names.add(temp_name)
                result.temp_tables.append(temp_name)

                select_expr = self._extract_select_expression(stmt)
                if select_expr:
                    temp_sources[temp_name] = select_expr.sql(dialect=self.dialect)
                    cols = {col: "UNKNOWN" for col in self._get_output_columns(select_expr)}
                    active_schema[temp_name] = cols
                continue

            # ---- Mutations or bare SELECT ----
            target_table = None
            select_expr = None
            is_result_select = False

            if isinstance(stmt, exp.Insert):
                target_node = stmt.this
                if isinstance(target_node, exp.Table):
                    target_table = self._normalize_table_name(target_node)
                select_expr = self._extract_select_expression(stmt)

            elif isinstance(stmt, exp.Create) and not self._is_temp_create(stmt):
                table_node = stmt.find(exp.Table)
                if table_node:
                    target_table = self._normalize_table_name(table_node)
                select_expr = self._extract_select_expression(stmt)

            elif isinstance(stmt, exp.Merge):
                target_node = stmt.this
                if isinstance(target_node, exp.Table):
                    target_table = self._normalize_table_name(target_node)
                select_expr = self._extract_select_expression(stmt)

            elif isinstance(stmt, exp.Select):
                select_expr = stmt
                is_result_select = True
                target_table = "__query_result__"

            if not select_expr:
                continue

            if target_table and target_table not in temp_names and not is_result_select:
                all_targets.add(target_table)

            # Column lineage (multi-hop via temp_sources)
            for col in self._get_output_columns(select_expr):
                try:
                    node = lineage(
                        column=col,
                        sql=select_expr,
                        schema=active_schema,
                        sources=temp_sources,
                        dialect=self.dialect,
                    )
                    expression_sql = node.expression.sql(dialect=self.dialect)

                    upstream = []
                    for leaf in node.walk():
                        if len(leaf.downstream) == 0 and leaf.name:
                            parts = leaf.name.split(".")
                            if len(parts) >= 2:
                                src_col = parts[-1]
                                src_table = ".".join(parts[:-1]).replace("`", "")
                                upstream.append({"table": src_table, "column": src_col})
                                if src_table not in temp_names and not src_table.startswith("__"):
                                    all_sources.add(src_table)

                    result.column_lineage.append(
                        ColumnLineage(
                            target_table=target_table,
                            target_column=col,
                            expression=expression_sql,
                            upstream_sources=upstream,
                        )
                    )
                except Exception as e:
                    result.warnings.append(f"Lineage failed for column '{col}': {e}")

            # Table edges
            for table_node in select_expr.find_all(exp.Table):
                src = self._normalize_table_name(table_node)
                if src != target_table and src not in temp_names:
                    all_sources.add(src)
                    if target_table and not is_result_select:
                        result.table_edges.append({"source": src, "target": target_table})

        result.source_tables = sorted(all_sources)
        result.target_tables = sorted(all_targets)
        # Dedup edges
        seen = set()
        unique = []
        for e in result.table_edges:
            key = (e["source"], e["target"])
            if key not in seen:
                seen.add(key)
                unique.append(e)
        result.table_edges = unique
        return result

    def process_runtime_queries(
        self,
        queries: List[str],
        base_schema: Dict[str, Dict[str, str]],
        params: Optional[Dict[str, Any]] = None,
    ) -> LineageResult:
        """Process queries captured at runtime (e.g. from INFORMATION_SCHEMA child jobs)."""
        combined = ";\n".join(q.strip().rstrip(";") for q in queries)
        return self.process_sql(combined, base_schema, params)


# -------------------------------------------------------------------------
# Example / Demo
# -------------------------------------------------------------------------
if __name__ == "__main__":
    parser = DynamicSQLLineageParser()

    base_schema = {
        "my_project.crm.user_profiles": {"id": "INT64", "country": "STRING"},
        "my_project.raw_data.web_logs": {
            "user_id": "INT64",
            "session_id": "STRING",
            "event_date": "DATE",
        },
    }

    gcs_params = {"traffic_weight": 100, "region_filter": "US"}

    script = """
    CREATE OR REPLACE TEMP TABLE stage_traffic AS
    SELECT 
      user_id,
      COUNT(session_id) AS raw_clicks
    FROM `my_project.raw_data.web_logs`
    GROUP BY user_id;

    SELECT 
      st.user_id AS client_account,
      UPPER(prof.country) AS country_code,
      st.raw_clicks + @traffic_weight AS adjusted_score
    FROM stage_traffic st
    JOIN `my_project.crm.user_profiles` prof ON st.user_id = prof.id;
    """

    print("=" * 70)
    print("EXAMPLE 1: Script with TEMP table + parameter substitution")
    print("=" * 70)
    result1 = parser.process_sql(script, base_schema, gcs_params)
    print(json.dumps(result1.to_dict(), indent=2))

    procedure = """
    CREATE OR REPLACE PROCEDURE `my_project.analytics.generate_user_summary`(target_date DATE)
    BEGIN
      CREATE OR REPLACE TEMP TABLE aggregated_traffic AS
      SELECT 
        user_id,
        COUNT(session_id) as total_sessions
      FROM `my_project.raw_data.web_logs`
      WHERE event_date = target_date
      GROUP BY user_id;

      INSERT INTO `my_project.analytics.user_summary_monthly` (user_id, total_sessions, country)
      SELECT 
        t.user_id,
        t.total_sessions,
        p.country
      FROM aggregated_traffic t
      JOIN `my_project.crm.user_profiles` p ON t.user_id = p.id;
    END;
    """

    print("\n" + "=" * 70)
    print("EXAMPLE 2: Stored Procedure with TEMP + INSERT")
    print("=" * 70)
    result2 = parser.process_sql(procedure, base_schema)
    print(json.dumps(result2.to_dict(), indent=2))
