import "server-only";

import { findOrganizationById, findOrganizationBySlug } from "./repository";
import {
  GetOrganizationByIdInputSchema,
  GetOrganizationBySlugInputSchema,
  type OrganizationDTO,
} from "./schemas";

/**
 * Typed domain error thrown when an organization cannot be found.
 */
export class OrganizationNotFoundError extends Error {
  readonly code = "ORGANIZATION_NOT_FOUND" as const;

  constructor(identifier: string) {
    super(`Organization not found: ${identifier}`);
    this.name = "OrganizationNotFoundError";
  }
}

/**
 * Retrieves an organization by slug or throws OrganizationNotFoundError.
 */
export async function getOrganizationBySlug(slug: string): Promise<OrganizationDTO> {
  const parsed = GetOrganizationBySlugInputSchema.parse({ slug });
  const organization = await findOrganizationBySlug(parsed.slug);

  if (!organization) {
    throw new OrganizationNotFoundError(parsed.slug);
  }

  return organization;
}

/**
 * Retrieves an organization by ID or throws OrganizationNotFoundError.
 */
export async function getOrganizationById(id: string): Promise<OrganizationDTO> {
  const parsed = GetOrganizationByIdInputSchema.parse({ id });
  const organization = await findOrganizationById(parsed.id);

  if (!organization) {
    throw new OrganizationNotFoundError(parsed.id);
  }

  return organization;
}
