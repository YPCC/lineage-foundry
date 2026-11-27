/**
 * GcpAuthGuard — fail-early check for Application Default Credentials and least-privilege roles.
 *
 * The harness itself never loads keys. It only verifies that the environment
 * the gateway / parsers will use is correctly configured.
 *
 * Checks (in order):
 * 1. GOOGLE_CLOUD_PROJECT or GCLOUD_PROJECT is set
 * 2. ADC is available (GOOGLE_APPLICATION_CREDENTIALS file, or metadata server hint)
 * 3. Optional: shell out to services/parser-sqlglot/check_bq_lineage_prereqs.py when present
 *
 * On failure the run is marked failed and no tool calls that need GCP are made.
 */

import { existsSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { RunState } from "./types";

const execFileAsync = promisify(execFile);

export interface GcpAuthResult {
  ok: boolean;
  project?: string;
  principal?: string;
  adcSource?: "key-file" | "metadata" | "user-adc" | "unknown";
  missing: string[];
  message: string;
}

export async function checkGcpAuth(): Promise<GcpAuthResult> {
  if (process.env.LINEAGE_GCP_AUTH === "skip") {
    return {
      ok: true,
      project: process.env.GOOGLE_CLOUD_PROJECT,
      adcSource: "unknown",
      missing: [],
      message: "GCP auth skipped by LINEAGE_GCP_AUTH=skip. This is not a credential check.",
    };
  }

  const project = process.env.GOOGLE_CLOUD_PROJECT || process.env.GCLOUD_PROJECT;
  const keyFile = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  const missing: string[] = [];

  if (!project) missing.push("GOOGLE_CLOUD_PROJECT or GCLOUD_PROJECT");

  let adcSource: GcpAuthResult["adcSource"] = "unknown";
  if (keyFile) {
    if (existsSync(keyFile)) {
      adcSource = "key-file";
    } else {
      missing.push(`GOOGLE_APPLICATION_CREDENTIALS file not found: ${keyFile}`);
    }
  } else if (process.env.GCE_METADATA_HOST || process.env.K_SERVICE || process.env.FUNCTION_TARGET) {
    adcSource = "metadata";
  } else {
    // User ADC or nothing — we cannot be sure without a live call
    adcSource = "user-adc";
  }

  // Optional deeper check via the existing Python prereq script
  let prereqOk = true;
  let prereqMessage = "";
  if (project && missing.length === 0) {
    try {
      const script = "services/parser-sqlglot/check_bq_lineage_prereqs.py";
      if (existsSync(script)) {
        const { stdout, stderr } = await execFileAsync("python3", [script, "--project", project], {
          timeout: 30_000,
          env: process.env,
        });
        prereqMessage = (stdout || stderr || "").slice(0, 500);
        if (prereqMessage.includes("Missing permissions") || prereqMessage.includes("❌")) {
          prereqOk = false;
          missing.push("required IAM permissions (see check_bq_lineage_prereqs.py)");
        }
      }
    } catch (err: any) {
      // Script missing or python unavailable — non-fatal for the guard, but noted
      prereqMessage = `prereq script skipped: ${err.message ?? err}`;
    }
  }

  const ok = missing.length === 0 && prereqOk;
  const principal = keyFile ? `sa:${keyFile}` : adcSource === "metadata" ? "metadata-server" : "adc-default";

  return {
    ok,
    project,
    principal,
    adcSource,
    missing,
    message: ok
      ? `GCP auth OK (project=${project}, principal=${principal}, source=${adcSource})`
      : `GCP auth failed: ${missing.join("; ")}${prereqMessage ? ` | ${prereqMessage}` : ""}`,
  };
}

/** Graph node that runs the guard and fails the run on error. */
export async function gcpAuthGuardNode(state: RunState): Promise<RunState> {
  const result = await checkGcpAuth();
  (state as any).gcpAuth = result;

  if (!result.ok) {
    state.status = "failed";
    state.steps.push({
      name: "gcp_auth_guard",
      status: "failed",
      error: result.message,
      evidence: `missing=${result.missing.join(",")}`,
    });
    return state;
  }

  state.steps.push({
    name: "gcp_auth_guard",
    status: "success",
    evidence: result.message,
  });
  return state;
}
