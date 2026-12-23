import { describe, expect, it } from "vitest";
import { evaluateEnv, summarize, type Env, type Target } from "@/scripts/preflight/checks";

const GOOD_SECRET = "Zk3pQ9vXn2LmT7wRb5YhC8dJfA1sUeG4oPiNq6xVtMy=";
const goodProd: Env = {
  DATABASE_URL: "postgresql://u:p@ep-cool-123-pooler.ap-southeast-1.aws.neon.tech/db?sslmode=require",
  DIRECT_URL: "postgresql://u:p@ep-cool-123.ap-southeast-1.aws.neon.tech/db?sslmode=require",
  SESSION_SECRET: GOOD_SECRET,
  STORAGE_PROVIDER: "r2",
  R2_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
  R2_ACCESS_KEY_ID: "key",
  R2_SECRET_ACCESS_KEY: "secret",
  R2_BUCKET: "memory-trip-photos",
  NEXT_PUBLIC_APP_URL: "https://keepmemoryiceandjapan.vercel.app",
  CRON_SECRET: GOOD_SECRET,
  LINE_CHANNEL_ID: "1234567890",
  LINE_LIFF_ID: "1234567890-AbcdEfgh",
};

const run = (env: Env, target: Target = "production", node = "v22.1.0") => evaluateEnv(env, target, node);
const level = (rs: ReturnType<typeof run>, id: string) => rs.find((x) => x.id === id)?.level;

describe("a correct production environment", () => {
  it("passes every check", () => {
    expect(run(goodProd).filter((x) => x.level !== "pass")).toEqual([]);
  });
});

describe("catches the mistakes that break or endanger a deployment", () => {
  it("missing DATABASE_URL, wrong scheme, or a localhost database on Vercel", () => {
    expect(level(run({ ...goodProd, DATABASE_URL: undefined }), "database-url")).toBe("fail");
    expect(level(run({ ...goodProd, DATABASE_URL: "mysql://u:p@h/db" }), "database-url")).toBe("fail");
    expect(level(run({ ...goodProd, DATABASE_URL: "postgresql://u:p@localhost:5432/db" }), "database-url")).toBe("fail");
    expect(level(run({ ...goodProd, DATABASE_URL: "postgresql://u:p@localhost:5432/db" }, "local"), "database-url")).toBe("pass");
  });
  it("warns when the daily clean-up cannot run, only on production", () => {
    expect(level(run({ ...goodProd, CRON_SECRET: undefined }), "cron-secret")).toBe("warn");
    expect(level(run({ ...goodProd, CRON_SECRET: "short" }), "cron-secret")).toBe("warn");
    expect(level(run({ ...goodProd, CRON_SECRET: undefined }, "preview"), "cron-secret")).toBeUndefined();
  });
  it("warns about missing SSL or a non-pooled app URL, fails a pooled DIRECT_URL", () => {
    const noSsl = { ...goodProd, DATABASE_URL: "postgresql://u:p@ep-1-pooler.neon.tech/db" };
    expect(level(run(noSsl), "database-ssl")).toBe("warn");
    expect(level(run({ ...goodProd, DATABASE_URL: goodProd.DIRECT_URL }), "database-pooled")).toBe("warn");
    expect(level(run({ ...goodProd, DIRECT_URL: goodProd.DATABASE_URL }), "direct-url")).toBe("fail");
  });
  it("rejects weak, short, example and CI session secrets", () => {
    for (const bad of [undefined, "short", "x".repeat(40), "ci-only-secret-ci-only-secret-ci-only-secret", "change-me-change-me-change-me-change-me", "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaab"]) {
      expect(["fail", "warn"]).toContain(level(run({ ...goodProd, SESSION_SECRET: bad }), "session-secret"));
    }
    expect(level(run({ ...goodProd, SESSION_SECRET: "x".repeat(40) }), "session-secret")).not.toBe("pass");
  });
  it("requires r2 storage and all R2 variables on Vercel", () => {
    expect(level(run({ ...goodProd, STORAGE_PROVIDER: "local" }), "storage-provider")).toBe("fail");
    expect(level(run({ ...goodProd, STORAGE_PROVIDER: undefined }), "storage-provider")).toBe("fail");
    expect(level(run({ ...goodProd, R2_BUCKET: "" }), "r2-vars")).toBe("fail");
    expect(level(run({ ...goodProd, R2_ACCOUNT_ID: "nope" }), "r2-account-id")).toBe("warn");
    expect(level(run({ SESSION_SECRET: GOOD_SECRET, DATABASE_URL: "postgresql://u:p@localhost/db" }, "local"), "storage-provider")).toBe("pass");
  });
  it("never lets the mock login be set in Production, and warns on Preview", () => {
    expect(level(run({ ...goodProd, ALLOW_DEV_LOGIN: "true" }), "dev-login")).toBe("fail");
    expect(level(run({ ...goodProd, ALLOW_DEV_LOGIN: "true" }, "preview"), "dev-login")).toBe("warn");
    expect(level(run(goodProd, "preview"), "dev-login")).toBe("pass");
  });
  it("needs an https public URL in Production", () => {
    for (const bad of [undefined, "http://keep.vercel.app", "https://localhost:3000"]) {
      expect(level(run({ ...goodProd, NEXT_PUBLIC_APP_URL: bad }), "app-url")).toBe("fail");
    }
  });
  it("fails when a secret would be shipped to the browser", () => {
    const rs = run({ ...goodProd, NEXT_PUBLIC_API_KEY: "abc", NEXT_PUBLIC_SESSION_SECRET: "x" });
    expect(level(rs, "public-secrets")).toBe("fail");
    expect(rs.find((x) => x.id === "public-secrets")?.message).toContain("NEXT_PUBLIC_API_KEY");
    expect(level(run({ ...goodProd, NEXT_PUBLIC_APP_URL: goodProd.NEXT_PUBLIC_APP_URL }), "public-secrets")).toBe("pass");
  });
  it("fails on an old Node", () => {
    expect(level(run(goodProd, "production", "v20.11.0"), "node")).toBe("fail");
  });
  it("fails on a real AI without a key or a model, and on an unknown one", () => {
    const real = { ...goodProd, AI_PROVIDER: "anthropic" };
    expect(level(run(real), "ai")).toBe("fail");
    expect(level(run({ ...real, AI_API_KEY: "k" }), "ai")).toBe("fail");
    expect(level(run({ ...real, AI_API_KEY: "k", AI_MODEL: "m" }), "ai")).toBe("pass");
    expect(level(run({ ...goodProd, AI_PROVIDER: "typo", AI_API_KEY: "k", AI_MODEL: "m" }), "ai")).toBe("fail");
    expect(level(run({ ...goodProd, AI_PROVIDER: "mock" }), "ai")).toBeUndefined();
  });
  it("needs LINE sign-in in Production, and no half-finished LINE setup anywhere", () => {
    const none = { ...goodProd, LINE_CHANNEL_ID: "", LINE_LIFF_ID: undefined };
    expect(level(run(none), "line-login")).toBe("fail");
    expect(level(run(none, "preview"), "line-login")).toBeUndefined();
    expect(level(run({ ...goodProd, LINE_LIFF_ID: "" }, "preview"), "line-login")).toBe("fail");
    expect(level(run({ ...goodProd, LINE_LIFF_ID: "9876543210-AbcdEfgh" }), "line-login")).toBe("fail"); // of another channel
    expect(level(run(goodProd), "line-bot")).toBeUndefined();
    expect(level(run({ ...goodProd, LINE_CHANNEL_SECRET: "s" }), "line-bot")).toBe("fail");
    expect(level(run({ ...goodProd, LINE_CHANNEL_SECRET: "s", LINE_CHANNEL_ACCESS_TOKEN: "t" }), "line-bot")).toBe("pass");
  });
});

describe("output safety", () => {
  it("never repeats a secret value in any message or hint", () => {
    const env = { ...goodProd, NEXT_PUBLIC_TOKEN: "super-secret-token-value", SESSION_SECRET: "short-secret-value-123" };
    const text = JSON.stringify(run(env));
    for (const secret of ["super-secret-token-value", "short-secret-value-123", "u:p@"]) {
      expect(text).not.toContain(secret);
    }
  });
  it("summarize counts levels", () => {
    expect(summarize(run(goodProd))).toMatchObject({ fail: 0, warn: 0 });
    expect(summarize(run({ ...goodProd, ALLOW_DEV_LOGIN: "true" }, "preview"))).toMatchObject({ fail: 0, warn: 1 });
  });
});
