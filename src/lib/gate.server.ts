import { getCookie, setCookie, deleteCookie } from "@tanstack/react-start/server";
import { LOCKED } from "./gated";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export type GateSession = { unlocked?: boolean; operatorId?: string; operatorName?: string; operatorRole?: string };

const COOKIE_NAME = "studio-ledger-gate";

function getSecret() {
  const secret = process.env["SESSION_SECRET"]?.trim() || "";
  if (secret.length < 32) {
    throw new Error("Server configuration error: SESSION_SECRET is missing or insufficiently strong.");
  }
  return secret;
}

function sign(payload: string, secret: string) {
  const hmac = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${hmac}`;
}

function verify(token: string, secret: string): string | null {
  const lastDot = token.lastIndexOf(".");
  if (lastDot === -1) return null;
  const payload = token.slice(0, lastDot);
  const sig = token.slice(lastDot + 1);
  const expectedSig = createHmac("sha256", secret).update(payload).digest("base64url");
  if (sig.length !== expectedSig.length) return null;
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (!timingSafeEqual(a, b)) return null;
  return payload;
}

export async function getGateSession() {
  const secret = getSecret();
  let sessionData: GateSession = {};
  const rawCookie = getCookie(COOKIE_NAME);
  if (rawCookie) {
    const verified = verify(rawCookie, secret);
    if (verified) {
      try {
        sessionData = JSON.parse(Buffer.from(verified, "base64url").toString("utf8"));
      } catch {
        sessionData = {};
      }
    }
  }

  return {
    data: sessionData,
    async update(patch: Partial<GateSession>) {
      sessionData = { ...sessionData, ...patch };
      const serialized = Buffer.from(JSON.stringify(sessionData)).toString("base64url");
      const signed = sign(serialized, secret);
      setCookie(COOKIE_NAME, signed, {
        httpOnly: true,
        secure: process.env["NODE_ENV"] === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 30,
      });
    },
    async clear() {
      sessionData = {};
      deleteCookie(COOKIE_NAME, { path: "/" });
    },
  };
}

export function passwordMatches(input: string, expected: string): boolean {
  const a = createHash("sha256").update(input, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b);
}

let dynamicSitePassword: string | null = null;

export async function getExpectedPassword(): Promise<string> {
  if (dynamicSitePassword) return dynamicSitePassword;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("app_settings" as any)
      .select("value")
      .eq("key", "site_password")
      .limit(1);
    if (data && (data as any)[0]?.value) {
      dynamicSitePassword = String((data as any)[0].value).trim();
      return dynamicSitePassword;
    }
  } catch {
    // fallback if table does not exist
  }
  return process.env["SITE_PASSWORD"]?.trim().replace(/^["']|["']$/g, "") || "SSLD123";
}

export async function getOperatorPassword(operatorId: string): Promise<string | null> {
  if (!operatorId) return null;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("app_settings" as any)
      .select("value")
      .eq("key", `operator_password_${operatorId}`)
      .limit(1);
    if (data && (data as any)[0]?.value) {
      return String((data as any)[0].value).trim();
    }
  } catch {
    // ignore if table/row missing
  }
  return null;
}

export async function setDynamicPassword(newPass: string): Promise<void> {
  dynamicSitePassword = newPass.trim();
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin
      .from("app_settings" as any)
      .upsert({ key: "site_password", value: dynamicSitePassword } as any);
  } catch {
    // ignore
  }
}

export async function requireUnlocked() {
  const session = await getGateSession();
  if (!session.data.unlocked) throw new Error(LOCKED);
  return session;
}

export async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}
