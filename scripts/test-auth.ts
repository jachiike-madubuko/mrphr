import { requireIdentity } from "../cursor/identity";
import { requireViewer } from "../src/lib/auth";

const KEYS = ["CURSOR_APP_ID", "VERCEL", "OWNER_MODE"] as const;

function saveEnv(): Record<(typeof KEYS)[number], string | undefined> {
  return {
    CURSOR_APP_ID: process.env.CURSOR_APP_ID,
    VERCEL: process.env.VERCEL,
    OWNER_MODE: process.env.OWNER_MODE,
  };
}

function restoreEnv(saved: Record<(typeof KEYS)[number], string | undefined>) {
  for (const key of KEYS) {
    const value = saved[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

function setEnv(next: Partial<Record<(typeof KEYS)[number], string | undefined>>) {
  for (const key of KEYS) {
    const value = next[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

async function statusOf(result: unknown): Promise<number | "viewer"> {
  if (result instanceof Response) return result.status;
  return "viewer";
}

async function main() {
  const saved = saveEnv();
  const request = new Request("http://127.0.0.1/api/state");
  try {
    setEnv({ VERCEL: "1", OWNER_MODE: "single" });
    const owner = await requireIdentity(request);
    if (owner instanceof Response || owner.name !== "Jah" || owner.kind !== "person" || !owner.simulated) {
      throw new Error("Vercel single-owner mode should return Jah");
    }
    const viewer = await requireViewer(request);
    if (viewer instanceof Response || viewer.name !== "Jah") {
      throw new Error("requireViewer should return the same owner on Vercel");
    }

    setEnv({ VERCEL: "1" });
    if ((await statusOf(await requireIdentity(request))) !== 401) {
      throw new Error("Vercel without OWNER_MODE=single should stay 401");
    }

    setEnv({ CURSOR_APP_ID: "app_test", VERCEL: "1", OWNER_MODE: "single" });
    if ((await statusOf(await requireIdentity(request))) !== 401) {
      throw new Error("CURSOR_APP_ID must keep the Grok Build identity path");
    }
    if ((await statusOf(await requireViewer(request))) !== 401) {
      throw new Error("requireViewer must keep the Grok Build identity path");
    }

    setEnv({});
    const local = await requireIdentity(request);
    if (local instanceof Response || local.name !== "Dev Viewer") {
      throw new Error("local dev should still use the simulated viewer");
    }

    console.log("auth: ok");
  } finally {
    restoreEnv(saved);
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
