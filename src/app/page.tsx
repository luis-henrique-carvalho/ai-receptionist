import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ChatWorkbench } from "@/modules/conversations/components/chat-workbench";
import { loadChatStateBySlug } from "@/modules/conversations/chat-state";
import { readVisitorSessionFromCookies } from "@/modules/conversations/visitor-session";
import { OrganizationNotFoundError } from "@/modules/organizations/service";

export const dynamic = "force-dynamic";

const DEMO_ORGANIZATION_SLUG = "salao-ambar";

export default async function HomePage() {
  try {
    const session = await readVisitorSessionFromCookies();
    const initialState = await loadChatStateBySlug({
      organizationSlug: DEMO_ORGANIZATION_SLUG,
      session,
    });

    return <ChatWorkbench initialState={initialState} />;
  } catch (error) {
    const isMissingDemo = error instanceof OrganizationNotFoundError;
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-4 px-4 py-12">
        <Alert variant="destructive">
          <AlertTitle>
            {isMissingDemo
              ? "Estabelecimento de demonstração não encontrado"
              : "Banco de dados indisponível"}
          </AlertTitle>
          <AlertDescription>
            {isMissingDemo
              ? 'Execute "pnpm db:seed" para provisionar os dados fictícios do Salão Âmbar.'
              : 'Verifique a conexão com o PostgreSQL e execute "pnpm db:migrate && pnpm db:seed".'}
          </AlertDescription>
        </Alert>
      </main>
    );
  }
}
