import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Foundry } from "./foundry";
import type { WorkbenchPayload } from "./types";
import "./styles.css";

function App() {
  const [payload, setPayload] = useState<WorkbenchPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/workbench")
      .then(async (response) => {
        if (!response.ok) throw new Error(await response.text());
        return response.json() as Promise<WorkbenchPayload>;
      })
      .then(setPayload)
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "The gateway did not answer."));
  }, []);

  if (error) {
    return (
      <main className="mx-auto max-w-xl px-4 py-10">
        <h1 className="text-xl font-medium">Gateway unavailable</h1>
        <p className="mt-2 text-sm text-muted">Start it with npm run dev from the repository root, then reload. {error}</p>
      </main>
    );
  }
  if (!payload) return <main className="px-4 py-10 text-sm text-muted">Loading the gateway…</main>;
  return <Foundry payload={payload} />;
}

const root = document.getElementById("root");
if (!root) throw new Error("missing root");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
