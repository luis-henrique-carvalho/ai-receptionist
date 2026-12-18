import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center gap-6 px-4 py-12">
      <div className="flex flex-col gap-2">
        <Badge variant="secondary" className="w-fit">
          Base configurada
        </Badge>
        <h1 className="text-3xl font-semibold tracking-tight">AI Receptionist</h1>
        <p className="text-muted-foreground">
          Ambiente base de atendimento e agendamento pronto para o desenvolvimento do Marco 1.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Estrutura do projeto</CardTitle>
          <CardDescription>
            Next.js App Router, Tailwind CSS, shadcn/ui, Better Auth, Drizzle e PostgreSQL configurados.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <Button asChild variant="outline">
            <Link href="/api/health">Verificar healthcheck</Link>
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}
