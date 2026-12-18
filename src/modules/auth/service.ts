import "server-only";

import { auth } from "@/lib/auth";
import { findStaffMembershipsByUserId } from "./repository";
import type { AuthorizedStaffOrganizationContext, StaffSessionContextDTO } from "./schemas";

/**
 * Error thrown when a staff-only resource is requested without an active session.
 */
export class StaffUnauthorizedError extends Error {
  readonly code = "STAFF_UNAUTHORIZED" as const;
  readonly status = 401 as const;

  constructor(message = "Authentication is required to access this resource.") {
    super(message);
    this.name = "StaffUnauthorizedError";
  }
}

/**
 * Error thrown when an authenticated user lacks membership for the requested organization.
 */
export class StaffForbiddenError extends Error {
  readonly code = "STAFF_FORBIDDEN" as const;
  readonly status = 403 as const;

  constructor(message = "You do not have permission to access this organization.") {
    super(message);
    this.name = "StaffForbiddenError";
  }
}

/**
 * Resolves the authenticated Better Auth staff session along with organization memberships
 * from Better Auth `member` + `organization`, or returns null when no active session exists.
 */
export async function getStaffSessionContext(
  requestHeaders: Headers,
): Promise<StaffSessionContextDTO | null> {
  const sessionData = await auth.api.getSession({ headers: requestHeaders });
  if (!sessionData?.user || !sessionData?.session) {
    return null;
  }

  const memberships = await findStaffMembershipsByUserId(sessionData.user.id);
  const activeOrganizationId =
    (sessionData.session as { activeOrganizationId?: string | null }).activeOrganizationId ?? null;

  return {
    user: {
      id: sessionData.user.id,
      name: sessionData.user.name,
      email: sessionData.user.email,
    },
    session: {
      id: sessionData.session.id,
      expiresAt: new Date(sessionData.session.expiresAt),
      activeOrganizationId,
    },
    memberships,
  };
}

/**
 * Enforces an active staff session and verifies membership for the requested organization slug
 * (or defaults to the user's primary organization when no slug is specified).
 */
export async function requireStaffOrganizationAccess(
  requestHeaders: Headers,
  requestedOrganizationSlug?: string,
): Promise<AuthorizedStaffOrganizationContext> {
  const context = await getStaffSessionContext(requestHeaders);
  if (!context) {
    throw new StaffUnauthorizedError();
  }

  if (context.memberships.length === 0) {
    throw new StaffForbiddenError("No organization membership found for the authenticated user.");
  }

  const trimmedSlug = requestedOrganizationSlug?.trim();
  if (trimmedSlug) {
    const matched = context.memberships.find(
      (membership) => membership.organizationSlug === trimmedSlug,
    );
    if (!matched) {
      throw new StaffForbiddenError(
        `User is not authorized to access organization "${trimmedSlug}".`,
      );
    }

    return {
      ...context,
      organization: matched,
    };
  }

  const activeOrgMatch = context.session.activeOrganizationId
    ? context.memberships.find((m) => m.authOrganizationId === context.session.activeOrganizationId)
    : undefined;

  const primaryOrganization = activeOrgMatch ?? context.memberships[0];
  if (!primaryOrganization) {
    throw new StaffForbiddenError("No organization membership found for the authenticated user.");
  }

  return {
    ...context,
    organization: primaryOrganization,
  };
}
