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

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function passwordMatches(input: string, expected: string): boolean {
  const a = createHash("sha256").update(input, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b);
}

function hashMatches(input: string, expectedHashHex: string): boolean {
  const a = createHash("sha256").update(input, "utf8").digest();
  const b = Buffer.from(expectedHashHex, "hex");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

let dynamicSitePasswordHash: string | null = null;
const dynamicOperatorHashes = new Map<string, string>();

async function getLatestStoredHash(entity: string, entityId: string): Promise<string | null> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("audit_log")
      .select("detail")
      .eq("action", "password_set")
      .eq("entity", entity)
      .eq("entity_id", entityId)
      .order("created_at", { ascending: false })
      .limit(1);
    const hash = (data?.[0]?.detail as Record<string, unknown> | null)?.["hash"];
    if (typeof hash === "string" && hash.length === 64) return hash;
  } catch {
    // ignore
  }
  return null;
}

export async function getExpectedPassword(): Promise<string> {
  return process.env["SITE_PASSWORD"]?.trim().replace(/^["']|["']$/g, "") || "SSLD123";
}

export function getDefaultStaffPassword(): string {
  return process.env["STAFF_PASSWORD"]?.trim().replace(/^["']|["']$/g, "") || "SSLD";
}

export async function setDynamicPassword(newPass: string): Promise<void> {
  const hash = sha256Hex(newPass.trim());
  dynamicSitePasswordHash = hash;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("audit_log").insert({
      action: "password_set",
      entity: "system",
      entity_id: "site_password",
      detail: { hash } as never,
    });
  } catch {
    // ignore
  }
}

export async function setOperatorPassword(operatorId: string, newPass: string): Promise<void> {
  const hash = sha256Hex(newPass.trim());
  dynamicOperatorHashes.set(operatorId, hash);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin.from("audit_log").insert({
    action: "password_set",
    entity: "operator",
    entity_id: operatorId,
    detail: { hash } as never,
  });
  if (error) throw new Error(error.message);
}

export async function verifyOperatorPassword(
  operatorId: string,
  role: string,
  inputPassword: string,
): Promise<boolean> {
  if (!inputPassword) return false;

  // 1. Check per-operator custom password (memory -> audit_log)
  let opHash = dynamicOperatorHashes.get(operatorId) ?? null;
  if (!opHash) {
    opHash = await getLatestStoredHash("operator", operatorId);
    if (opHash) dynamicOperatorHashes.set(operatorId, opHash);
  }
  if (opHash) {
    return hashMatches(inputPassword, opHash);
  }

  // 2. Role-based password: Admin uses master site password (default SSLD123), Staff uses staff password (default SSLD)
  const isAdmin = role.trim().toLowerCase() === "admin";
  if (isAdmin) {
    if (!dynamicSitePasswordHash) {
      dynamicSitePasswordHash = await getLatestStoredHash("system", "site_password");
    }
    if (dynamicSitePasswordHash) {
      return hashMatches(inputPassword, dynamicSitePasswordHash);
    }
    return passwordMatches(inputPassword, await getExpectedPassword());
  }

  return passwordMatches(inputPassword, getDefaultStaffPassword());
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
