import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertCircle, ArrowLeft } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  getStaffSessionContext,
  requireStaffOrganizationAccess,
  StaffForbiddenError,
  StaffUnauthorizedError,
} from "@/modules/auth/service";
import { AgendaDashboard } from "@/modules/scheduling/components/agenda-dashboard";
import { getOrganizationAgenda } from "@/modules/scheduling/service";

export const dynamic = "force-dynamic";

type AgendaPageProps = {
  searchParams?: Promise<{ organizationSlug?: string }>;
};

export default async function AgendaPage({ searchParams }: AgendaPageProps) {
  const requestHeaders = await headers();
  const sessionContext = await getStaffSessionContext(requestHeaders);

  if (!sessionContext) {
    redirect("/login");
  }

  const resolvedParams = searchParams ? await searchParams : undefined;
  const requestedOrganizationSlug = resolvedParams?.organizationSlug;

  try {
    const access = await requireStaffOrganizationAccess(requestHeaders, requestedOrganizationSlug);
    const initialData = await getOrganizationAgenda({
      organization: access.organization,
      user: access.user,
    });

    return <AgendaDashboard initialData={initialData} />;
  } catch (error) {
    if (error instanceof StaffUnauthorizedError) {
      redirect("/login");
    }

    if (error instanceof StaffForbiddenError) {
      return (
        <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-4 px-4 py-12">
          <Alert variant="destructive">
            <AlertCircle className="size-4" aria-hidden="true" />
            <AlertTitle>Acesso negado</AlertTitle>
            <AlertDescription>
              A conta autenticada ({sessionContext.user.email}) não possui vínculo autorizado para
              acessar a agenda deste estabelecimento.
            </AlertDescription>
          </Alert>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link href="/agenda">Ir para meu estabelecimento</Link>
            </Button>
            <Button asChild variant="ghost">
              <Link href="/">
                <ArrowLeft className="size-4" aria-hidden="true" />
                Voltar ao chat
              </Link>
            </Button>
          </div>
        </main>
      );
    }

    throw error;
  }
}
