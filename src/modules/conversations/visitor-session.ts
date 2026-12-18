import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { z } from "zod";
import { getServerEnv } from "@/lib/env";

export const VISITOR_SESSION_COOKIE_NAME = "ai_receptionist_visitor";
export const VISITOR_SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days

const VisitorSessionPayloadSchema = z.object({
  organizationId: z.string().uuid(),
  conversationId: z.string().uuid(),
  issuedAt: z.number().int().positive(),
});

export type VisitorSessionPayload = z.infer<typeof VisitorSessionPayloadSchema>;

function signEncodedPayload(encodedPayload: string, secret: string): Buffer {
  return createHmac("sha256", secret).update(encodedPayload).digest();
}

/**
 * Signs a visitor session payload using HMAC-SHA256.
 */
export function createVisitorSessionToken(
  payload: {
    organizationId: string;
    conversationId: string;
    issuedAt?: number;
  },
  secret: string = getServerEnv().VISITOR_SESSION_SECRET,
): string {
  const validated = VisitorSessionPayloadSchema.parse({
    organizationId: payload.organizationId,
    conversationId: payload.conversationId,
    issuedAt: payload.issuedAt ?? Date.now(),
  });

  const encodedPayload = Buffer.from(JSON.stringify(validated), "utf8").toString("base64url");
  const signature = signEncodedPayload(encodedPayload, secret).toString("base64url");
  return `${encodedPayload}.${signature}`;
}

/**
 * Verifies an HMAC-SHA256 signed visitor session token using constant-time comparison.
 */
export function verifyVisitorSessionToken(
  token: string | null | undefined,
  options?: {
    secret?: string;
    maxAgeSeconds?: number;
    nowMs?: number;
  },
): VisitorSessionPayload | null {
  if (!token || typeof token !== "string") {
    return null;
  }

  const parts = token.split(".");
  if (parts.length !== 2) {
    return null;
  }

  const encodedPayload = parts[0];
  const providedSignature = parts[1];
  if (!encodedPayload || !providedSignature) {
    return null;
  }

  const secret = options?.secret ?? getServerEnv().VISITOR_SESSION_SECRET;
  const expectedDigest = signEncodedPayload(encodedPayload, secret);

  let providedDigest: Buffer;
  try {
    providedDigest = Buffer.from(providedSignature, "base64url");
  } catch {
    return null;
  }

  if (providedDigest.length !== expectedDigest.length) {
    return null;
  }

  if (!timingSafeEqual(providedDigest, expectedDigest)) {
    return null;
  }

  let rawJson: unknown;
  try {
    const decoded = Buffer.from(encodedPayload, "base64url").toString("utf8");
    rawJson = JSON.parse(decoded);
  } catch {
    return null;
  }

  const parsed = VisitorSessionPayloadSchema.safeParse(rawJson);
  if (!parsed.success) {
    return null;
  }

  const maxAgeSeconds = options?.maxAgeSeconds ?? VISITOR_SESSION_MAX_AGE_SECONDS;
  const nowMs = options?.nowMs ?? Date.now();
  const ageMs = nowMs - parsed.data.issuedAt;

  if (ageMs > maxAgeSeconds * 1000 || parsed.data.issuedAt > nowMs + 60_000) {
    return null;
  }

  return parsed.data;
}

/**
 * Parses a raw Cookie header and extracts the named cookie value.
 */
function extractCookieFromHeader(cookieHeader: string | null, cookieName: string): string | null {
  if (!cookieHeader) {
    return null;
  }

  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
    const eqIndex = pair.indexOf("=");
    if (eqIndex <= 0) {
      continue;
    }

    const name = pair.slice(0, eqIndex).trim();
    if (name !== cookieName) {
      continue;
    }

    const rawValue = pair.slice(eqIndex + 1).trim();
    try {
      return decodeURIComponent(rawValue);
    } catch {
      return rawValue;
    }
  }

  return null;
}

/**
 * Reads and verifies the visitor session cookie from an incoming HTTP Request.
 */
export function readVisitorSessionFromRequest(request: Request): VisitorSessionPayload | null {
  const token = extractCookieFromHeader(request.headers.get("cookie"), VISITOR_SESSION_COOKIE_NAME);
  return verifyVisitorSessionToken(token);
}

/**
 * Reads and verifies the visitor session cookie using Next.js App Router server cookies().
 */
export async function readVisitorSessionFromCookies(): Promise<VisitorSessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(VISITOR_SESSION_COOKIE_NAME)?.value;
  return verifyVisitorSessionToken(token);
}

/**
 * Attaches an HTTP-only signed visitor session cookie to a NextResponse.
 */
export function attachVisitorSessionCookie(
  response: NextResponse,
  payload: {
    organizationId: string;
    conversationId: string;
    issuedAt?: number;
  },
): NextResponse {
  const token = createVisitorSessionToken(payload);

  response.cookies.set(VISITOR_SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: VISITOR_SESSION_MAX_AGE_SECONDS,
  });

  return response;
}

/**
 * Clears the visitor session cookie from a NextResponse.
 */
export function clearVisitorSessionCookie(response: NextResponse): NextResponse {
  response.cookies.set(VISITOR_SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 0,
  });

  return response;
}
