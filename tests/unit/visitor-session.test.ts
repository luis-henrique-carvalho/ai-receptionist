import { describe, expect, it } from "vitest";
import {
  createVisitorSessionToken,
  readVisitorSessionFromRequest,
  verifyVisitorSessionToken,
  VISITOR_SESSION_COOKIE_NAME,
} from "@/modules/conversations/visitor-session";

const TEST_SECRET = "unit-test-visitor-session-secret-minimum-32-chars!!";
const ORG_ID = "11111111-1111-4111-8111-111111111111";
const CONV_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

describe("conversations/visitor-session", () => {
  it("signs and verifies a valid visitor session token", () => {
    const issuedAt = 1_760_000_000_000;
    const token = createVisitorSessionToken(
      {
        organizationId: ORG_ID,
        conversationId: CONV_ID,
        issuedAt,
      },
      TEST_SECRET,
    );

    const verified = verifyVisitorSessionToken(token, {
      secret: TEST_SECRET,
      nowMs: issuedAt + 60_000,
    });

    expect(verified).toEqual({
      organizationId: ORG_ID,
      conversationId: CONV_ID,
      issuedAt,
    });
  });

  it("rejects tokens with tampered payload or tampered signature", () => {
    const issuedAt = 1_760_000_000_000;
    const token = createVisitorSessionToken(
      {
        organizationId: ORG_ID,
        conversationId: CONV_ID,
        issuedAt,
      },
      TEST_SECRET,
    );

    const [payloadPart, signaturePart] = token.split(".");
    expect(payloadPart).toBeTruthy();
    expect(signaturePart).toBeTruthy();

    const tamperedPayload = Buffer.from(
      JSON.stringify({
        organizationId: ORG_ID,
        conversationId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        issuedAt,
      }),
      "utf8",
    ).toString("base64url");

    expect(
      verifyVisitorSessionToken(`${tamperedPayload}.${signaturePart}`, {
        secret: TEST_SECRET,
        nowMs: issuedAt + 1000,
      }),
    ).toBeNull();

    const flippedChar = signaturePart!.startsWith("A") ? "B" : "A";
    const tamperedSignature = `${flippedChar}${signaturePart!.slice(1)}`;
    expect(
      verifyVisitorSessionToken(`${payloadPart}.${tamperedSignature}`, {
        secret: TEST_SECRET,
        nowMs: issuedAt + 1000,
      }),
    ).toBeNull();
  });

  it("rejects malformed tokens, wrong secrets, and expired tokens", () => {
    const issuedAt = 1_760_000_000_000;
    const token = createVisitorSessionToken(
      {
        organizationId: ORG_ID,
        conversationId: CONV_ID,
        issuedAt,
      },
      TEST_SECRET,
    );

    expect(verifyVisitorSessionToken(null, { secret: TEST_SECRET })).toBeNull();
    expect(verifyVisitorSessionToken("", { secret: TEST_SECRET })).toBeNull();
    expect(verifyVisitorSessionToken("invalid-token", { secret: TEST_SECRET })).toBeNull();
    expect(verifyVisitorSessionToken("a.b.c", { secret: TEST_SECRET })).toBeNull();

    expect(
      verifyVisitorSessionToken(token, {
        secret: "another-secret-with-at-least-32-characters-123",
        nowMs: issuedAt + 1000,
      }),
    ).toBeNull();

    expect(
      verifyVisitorSessionToken(token, {
        secret: TEST_SECRET,
        maxAgeSeconds: 60,
        nowMs: issuedAt + 61_000,
      }),
    ).toBeNull();
  });

  it("extracts and verifies the visitor session cookie from a Request header", () => {
    const token = createVisitorSessionToken({
      organizationId: ORG_ID,
      conversationId: CONV_ID,
    });

    const requestWithCookie = new Request("http://localhost:3005/api/chat", {
      headers: {
        cookie: `other_cookie=123; ${VISITOR_SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; another=abc`,
      },
    });

    const session = readVisitorSessionFromRequest(requestWithCookie);
    expect(session).not.toBeNull();
    expect(session?.organizationId).toBe(ORG_ID);
    expect(session?.conversationId).toBe(CONV_ID);

    const requestWithoutCookie = new Request("http://localhost:3005/api/chat");
    expect(readVisitorSessionFromRequest(requestWithoutCookie)).toBeNull();
  });
});
