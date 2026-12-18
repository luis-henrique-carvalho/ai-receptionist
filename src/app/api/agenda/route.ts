import { NextResponse } from "next/server";
import {
  requireStaffOrganizationAccess,
  StaffForbiddenError,
  StaffUnauthorizedError,
} from "@/modules/auth/service";
import { AgendaQuerySchema } from "@/modules/scheduling/schemas";
import { getOrganizationAgenda } from "@/modules/scheduling/service";

/**
 * Staff-only endpoint returning appointments, professionals, and services for the authorized organization.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const rawQuery = {
    organizationSlug: url.searchParams.get("organizationSlug") || undefined,
    professionalId: url.searchParams.get("professionalId") || undefined,
    status: url.searchParams.get("status") || undefined,
    date: url.searchParams.get("date") || undefined,
  };

  const parsedQuery = AgendaQuerySchema.safeParse(rawQuery);
  if (!parsedQuery.success) {
    return NextResponse.json(
      {
        errorCode: "VALIDATION_ERROR",
        message: "Parâmetros de filtro inválidos.",
        issues: parsedQuery.error.flatten(),
      },
      { status: 400 },
    );
  }

  try {
    const access = await requireStaffOrganizationAccess(
      request.headers,
      parsedQuery.data.organizationSlug,
    );

    const agenda = await getOrganizationAgenda({
      organization: access.organization,
      user: access.user,
      filters: {
        professionalId: parsedQuery.data.professionalId,
        status: parsedQuery.data.status,
        date: parsedQuery.data.date,
      },
    });

    return NextResponse.json(agenda, { status: 200 });
  } catch (error) {
    if (error instanceof StaffUnauthorizedError) {
      return NextResponse.json(
        {
          errorCode: error.code,
          message: "Autenticação necessária para consultar a agenda.",
        },
        { status: 401 },
      );
    }

    if (error instanceof StaffForbiddenError) {
      return NextResponse.json(
        {
          errorCode: error.code,
          message: "Você não tem permissão para acessar este estabelecimento.",
        },
        { status: 403 },
      );
    }

    console.error("[GET /api/agenda] Unexpected error:", error);
    return NextResponse.json(
      {
        errorCode: "INTERNAL_ERROR",
        message: "Erro ao carregar a agenda do estabelecimento.",
      },
      { status: 500 },
    );
  }
}
