"""
BigQuery Lineage Parser – Prerequisites & Permission Checks

Verifies that the required GCP services are enabled and that the current
credentials have the roles/permissions needed for:

1. Schema inference (bigquery.tables.get / metadataViewer)
2. Runtime query capture via INFORMATION_SCHEMA (jobs.list)
3. Optional GCS parameter loading (storage.objects.get)

Run this script before using DynamicSQLLineageParser.infer_schema_from_bigquery()
or process_runtime_queries() in a production environment.

Usage:
    python check_bq_lineage_prereqs.py --project YOUR_PROJECT [--dataset YOUR_DATASET]
"""

import argparse
import sys
from typing import List, Tuple

try:
    from google.cloud import bigquery
    from google.cloud import resourcemanager_v3
    from google.api_core.exceptions import Forbidden, NotFound, PermissionDenied
    _HAS_CLIENTS = True
except ImportError:
    _HAS_CLIENTS = False


# Required permissions (derived from common roles)
REQUIRED_PERMISSIONS = {
    "schema_inference": [
        "bigquery.tables.get",
        "bigquery.tables.list",
        "bigquery.datasets.get",
    ],
    "jobs_information_schema": [
        "bigquery.jobs.list",
        "bigquery.jobs.get",
    ],
    "gcs_params": [
        "storage.objects.get",
    ],
}

RECOMMENDED_ROLES = {
    "schema_inference": [
        "roles/bigquery.metadataViewer",   # preferred – schema only, no data
        "roles/bigquery.dataViewer",        # also works but grants data access
    ],
    "jobs_information_schema": [
        "roles/bigquery.jobUser",
        "roles/bigquery.user",
    ],
    "gcs_params": [
        "roles/storage.objectViewer",
    ],
}

REQUIRED_APIS = [
    "bigquery.googleapis.com",
    "storage.googleapis.com",          # only if using GCS params
]


def check_api_enabled(project_id: str, service: str) -> Tuple[bool, str]:
    """Best-effort check whether a service is enabled (requires Service Usage API access)."""
    if not _HAS_CLIENTS:
        return False, "google-cloud-bigquery / resource manager not installed"
    try:
        from google.cloud import service_usage_v1
        client = service_usage_v1.ServiceUsageClient()
        name = f"projects/{project_id}/services/{service}"
        request = service_usage_v1.GetServiceRequest(name=name)
        response = client.get_service(request=request)
        enabled = response.state == service_usage_v1.Service.State.ENABLED
        return enabled, "ENABLED" if enabled else "DISABLED"
    except Exception as e:
        return False, f"Could not check (need serviceusage.services.get): {e}"


def check_permissions(project_id: str, permissions: List[str]) -> List[Tuple[str, bool, str]]:
    """Test a list of permissions using the Resource Manager testIamPermissions API."""
    if not _HAS_CLIENTS:
        return [(p, False, "clients not installed") for p in permissions]

    results = []
    try:
        client = resourcemanager_v3.ProjectsClient()
        resource = f"projects/{project_id}"
        request = resourcemanager_v3.TestIamPermissionsRequest(
            resource=resource,
            permissions=permissions,
        )
        response = client.test_iam_permissions(request=request)
        granted = set(response.permissions)
        for p in permissions:
            results.append((p, p in granted, "granted" if p in granted else "missing"))
    except Exception as e:
        for p in permissions:
            results.append((p, False, f"test failed: {e}"))
    return results


def smoke_test_schema(project_id: str, dataset_id: str | None) -> Tuple[bool, str]:
    """Try to list a dataset and fetch one table schema."""
    if not _HAS_CLIENTS:
        return False, "bigquery client not available"
    try:
        client = bigquery.Client(project=project_id)
        if dataset_id:
            tables = list(client.list_tables(f"{project_id}.{dataset_id}", max_results=1))
            if not tables:
                return True, f"Dataset {dataset_id} accessible but empty"
            table = client.get_table(tables[0])
            cols = [f"{f.name}:{f.field_type}" for f in table.schema[:3]]
            return True, f"Fetched schema for {table.full_table_id} (sample: {cols})"
        else:
            ds = list(client.list_datasets(project=project_id, max_results=1))
            return True, f"Can list datasets ({len(ds)} shown)"
    except (Forbidden, PermissionDenied) as e:
        return False, f"Permission denied: {e}"
    except Exception as e:
        return False, f"Error: {e}"


def main():
    parser = argparse.ArgumentParser(description="Check prerequisites for BigQuery lineage parser")
    parser.add_argument("--project", required=True, help="GCP project ID")
    parser.add_argument("--dataset", help="Optional dataset to smoke-test schema fetch")
    parser.add_argument("--check-gcs", action="store_true", help="Also check GCS permissions")
    args = parser.parse_args()

    print(f"=== BigQuery Lineage Prerequisites Check ===")
    print(f"Project: {args.project}\n")

    if not _HAS_CLIENTS:
        print("❌ Required packages missing. Run:")
        print("   pip install google-cloud-bigquery google-cloud-resource-manager google-cloud-service-usage")
        sys.exit(1)

    # 1. APIs
    print("1. Service APIs")
    for api in REQUIRED_APIS:
        if api == "storage.googleapis.com" and not args.check_gcs:
            continue
        ok, msg = check_api_enabled(args.project, api)
        status = "✅" if ok else "⚠️"
        print(f"   {status} {api}: {msg}")

    # 2. Permissions
    print("\n2. IAM Permissions (testIamPermissions)")
    all_perms = REQUIRED_PERMISSIONS["schema_inference"] + REQUIRED_PERMISSIONS["jobs_information_schema"]
    if args.check_gcs:
        all_perms += REQUIRED_PERMISSIONS["gcs_params"]

    perm_results = check_permissions(args.project, all_perms)
    missing = []
    for perm, ok, msg in perm_results:
        status = "✅" if ok else "❌"
        print(f"   {status} {perm}: {msg}")
        if not ok:
            missing.append(perm)

    # 3. Smoke test
    print("\n3. Smoke test – schema fetch")
    ok, msg = smoke_test_schema(args.project, args.dataset)
    print(f"   {'✅' if ok else '❌'} {msg}")

    # 4. Role recommendations
    print("\n4. Recommended roles (grant the minimal set)")
    for purpose, roles in RECOMMENDED_ROLES.items():
        if purpose == "gcs_params" and not args.check_gcs:
            continue
        print(f"   • {purpose}:")
        for r in roles:
            print(f"       - {r}")

    print("\n=== Summary ===")
    if missing:
        print(f"❌ Missing permissions: {', '.join(missing)}")
        print("   Grant roles/bigquery.metadataViewer (schema) and roles/bigquery.jobUser (jobs).")
        sys.exit(1)
    else:
        print("✅ All checked permissions appear present. You can use schema inference and runtime capture.")
        sys.exit(0)


if __name__ == "__main__":
    main()
