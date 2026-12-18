import "server-only";

import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { CustomerNotFoundError, InvalidCustomerPhoneError } from "@/modules/customers/service";
import { KnowledgeDocumentNotFoundError } from "@/modules/knowledge/service";
import { ProfessionalNotFoundError } from "@/modules/professionals/service";
import { SchedulingDomainError } from "@/modules/scheduling/errors";
import { ServiceNotFoundError } from "@/modules/services/service";
import { StaffForbiddenError, StaffUnauthorizedError } from "./service";

export async function parseJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export function handleStaffRouteError(error: unknown, routeLabel: string) {
  if (error instanceof StaffUnauthorizedError) {
    return NextResponse.json(
      { errorCode: error.code, message: "Autenticação necessária para acessar este recurso." },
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
  if (error instanceof ZodError) {
    return NextResponse.json(
      { errorCode: "VALIDATION_ERROR", message: "Dados inválidos.", issues: error.flatten() },
      { status: 400 },
    );
  }
  if (
    error instanceof ServiceNotFoundError ||
    error instanceof ProfessionalNotFoundError ||
    error instanceof CustomerNotFoundError ||
    error instanceof KnowledgeDocumentNotFoundError
  ) {
    return NextResponse.json(
      { errorCode: error.code, message: error.message },
      { status: error.status },
    );
  }
  if (error instanceof InvalidCustomerPhoneError) {
    return NextResponse.json(
      { errorCode: error.code, message: error.message },
      { status: error.status },
    );
  }
  if (error instanceof SchedulingDomainError) {
    const status =
      error.code === "SLOT_OCCUPIED"
        ? 409
        : error.code === "APPOINTMENT_NOT_FOUND" || error.code === "OFFER_NOT_FOUND"
          ? 404
          : 400;
    return NextResponse.json({ errorCode: error.code, message: error.message }, { status });
  }

  console.error(`[${routeLabel}] Unexpected error:`, error);
  return NextResponse.json(
    { errorCode: "INTERNAL_ERROR", message: "Erro interno ao processar requisição." },
    { status: 500 },
  );
}
