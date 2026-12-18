"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, ArrowLeft, LockKeyhole, LogIn } from "lucide-react";
import { useForm } from "react-hook-form";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import { LoginFormSchema, type LoginFormValues } from "@/modules/auth/schemas";

/**
 * Accessible staff login form backed by Better Auth email/password authentication.
 */
export function LoginForm() {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(LoginFormSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  async function onSubmit(values: LoginFormValues) {
    setServerError(null);

    try {
      const response = await authClient.signIn.email({
        email: values.email,
        password: values.password,
      });

      if (response.error) {
        setServerError("E-mail ou senha inválidos. Verifique os dados e tente novamente.");
        return;
      }

      router.push("/agenda");
      router.refresh();
    } catch {
      setServerError("Não foi possível concluir o acesso agora. Tente novamente em instantes.");
    }
  }

  function handleFillDemoAccount() {
    setValue("email", "responsavel@salao-ambar.demo", { shouldValidate: true });
    setValue("password", "SenhaDemo!2026", { shouldValidate: true });
    setServerError(null);
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 px-4 py-10">
      <div className="flex items-center justify-between gap-2">
        <Button asChild variant="ghost" size="sm">
          <Link href="/">
            <ArrowLeft className="size-4" aria-hidden="true" />
            Voltar ao chat
          </Link>
        </Button>
        <Badge variant="secondary">Área da equipe</Badge>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <LockKeyhole className="size-4 text-muted-foreground" aria-hidden="true" />
            <CardTitle>
              <h1 className="text-xl font-semibold tracking-tight">Entrar na agenda</h1>
            </CardTitle>
          </div>
          <CardDescription>
            Acesse com a conta da equipe para consultar as reservas confirmadas do seu
            estabelecimento.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {serverError ? (
            <Alert variant="destructive">
              <AlertCircle className="size-4" aria-hidden="true" />
              <AlertTitle>Falha na autenticação</AlertTitle>
              <AlertDescription>{serverError}</AlertDescription>
            </Alert>
          ) : null}

          <form id="staff-login-form" onSubmit={handleSubmit(onSubmit)} noValidate>
            <FieldGroup>
              <Field data-invalid={Boolean(errors.email)}>
                <FieldLabel htmlFor="staff-email">E-mail</FieldLabel>
                <Input
                  id="staff-email"
                  type="email"
                  autoComplete="email"
                  placeholder="responsavel@salao-ambar.demo"
                  aria-invalid={Boolean(errors.email)}
                  disabled={isSubmitting}
                  {...register("email")}
                />
                <FieldError errors={errors.email ? [errors.email] : undefined} />
              </Field>

              <Field data-invalid={Boolean(errors.password)}>
                <FieldLabel htmlFor="staff-password">Senha</FieldLabel>
                <Input
                  id="staff-password"
                  type="password"
                  autoComplete="current-password"
                  placeholder="Digite sua senha"
                  aria-invalid={Boolean(errors.password)}
                  disabled={isSubmitting}
                  {...register("password")}
                />
                <FieldError errors={errors.password ? [errors.password] : undefined} />
              </Field>

              <Button
                type="submit"
                className="w-full"
                disabled={isSubmitting}
                aria-busy={isSubmitting}
              >
                <LogIn className="size-4" aria-hidden="true" />
                {isSubmitting ? "Entrando..." : "Entrar"}
              </Button>
            </FieldGroup>
          </form>
        </CardContent>

        <CardFooter className="flex-col items-start gap-2 border-t pt-4 text-xs text-muted-foreground">
          <div className="flex w-full items-center justify-between gap-2">
            <span className="font-medium text-foreground">Conta de demonstração (fictícia)</span>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              disabled={isSubmitting}
              onClick={handleFillDemoAccount}
            >
              Preencher conta demo
            </Button>
          </div>
          <p>
            E-mail: <code className="font-mono text-foreground">responsavel@salao-ambar.demo</code>
          </p>
          <p>
            Senha: <code className="font-mono text-foreground">SenhaDemo!2026</code>
          </p>
        </CardFooter>
      </Card>
    </main>
  );
}
