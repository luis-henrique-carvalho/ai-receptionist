import { NextResponse } from "next/server";
import { z } from "zod";
import { handleStaffRouteError, parseJsonBody } from "@/modules/auth/http";
import { requireStaffOrganizationAccess } from "@/modules/auth/service";
import {
  createAndIndexKnowledgeDocument,
  deleteKnowledgeDocument,
  listKnowledgeDocuments,
  reindexOrganizationKnowledge,
  updateKnowledgeDocument,
} from "@/modules/knowledge/service";

const CreateKnowledgeBodySchema = z.object({
  organizationSlug: z.string().trim().min(1).optional(),
  title: z.string().trim().min(2).max(160),
  category: z.string().trim().min(1).max(60).optional().default("geral"),
  content: z.string().trim().min(10).max(20000),
  active: z.boolean().optional().default(true),
});

const PatchKnowledgeBodySchema = z.object({
  organizationSlug: z.string().trim().min(1).optional(),
  documentId: z.string().uuid(),
  title: z.string().trim().min(2).max(160).optional(),
  category: z.string().trim().min(1).max(60).optional(),
  content: z.string().trim().min(10).max(20000).optional(),
  active: z.boolean().optional(),
});

const DeleteKnowledgeBodySchema = z.object({
  organizationSlug: z.string().trim().min(1).optional(),
  documentId: z.string().uuid(),
});

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const organizationSlug = url.searchParams.get("organizationSlug") || undefined;
    const access = await requireStaffOrganizationAccess(request.headers, organizationSlug);
    const documents = await listKnowledgeDocuments(access.organization.organizationId);
    return NextResponse.json({ documents }, { status: 200 });
  } catch (error) {
    return handleStaffRouteError(error, "GET /api/staff/knowledge");
  }
}

export async function POST(request: Request) {
  try {
    const raw = await parseJsonBody(request);
    const body = CreateKnowledgeBodySchema.parse(raw);
    const access = await requireStaffOrganizationAccess(request.headers, body.organizationSlug);
    const document = await createAndIndexKnowledgeDocument({
      organizationId: access.organization.organizationId,
      title: body.title,
      category: body.category,
      content: body.content,
      active: body.active,
    });
    return NextResponse.json({ document }, { status: 201 });
  } catch (error) {
    return handleStaffRouteError(error, "POST /api/staff/knowledge");
  }
}

export async function PATCH(request: Request) {
  try {
    const raw = await parseJsonBody(request);
    const body = PatchKnowledgeBodySchema.parse(raw);
    const access = await requireStaffOrganizationAccess(request.headers, body.organizationSlug);
    const document = await updateKnowledgeDocument({
      organizationId: access.organization.organizationId,
      documentId: body.documentId,
      title: body.title,
      category: body.category,
      content: body.content,
      active: body.active,
    });
    return NextResponse.json({ document }, { status: 200 });
  } catch (error) {
    return handleStaffRouteError(error, "PATCH /api/staff/knowledge");
  }
}

export async function PUT(request: Request) {
  try {
    const raw = await parseJsonBody(request);
    const orgSlug =
      raw && typeof raw === "object" && "organizationSlug" in raw
        ? String((raw as { organizationSlug?: string }).organizationSlug || "") || undefined
        : undefined;
    const access = await requireStaffOrganizationAccess(request.headers, orgSlug);
    const result = await reindexOrganizationKnowledge(access.organization.organizationId);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return handleStaffRouteError(error, "PUT /api/staff/knowledge");
  }
}

export async function DELETE(request: Request) {
  try {
    const raw = await parseJsonBody(request);
    const body = DeleteKnowledgeBodySchema.parse(raw);
    const access = await requireStaffOrganizationAccess(request.headers, body.organizationSlug);
    await deleteKnowledgeDocument(access.organization.organizationId, body.documentId);
    return NextResponse.json({ deleted: true }, { status: 200 });
  } catch (error) {
    return handleStaffRouteError(error, "DELETE /api/staff/knowledge");
  }
}
