"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, Calendar, Clock, LogOut, RefreshCw, User } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";
import { getLocalPartsInTimezone } from "@/modules/scheduling/rules";
import type {
  AgendaAppointmentDTO,
  AgendaResponseDTO,
  AppointmentStatus,
} from "@/modules/scheduling/schemas";
import { formatDurationMinutes, formatPriceCents } from "@/modules/services/rules";
import { CustomersCrmPanel } from "@/modules/customers/components/customers-crm-panel";
import { KnowledgeManager } from "@/modules/knowledge/components/knowledge-manager";
import { AIConfigPanel } from "./ai-config-panel";
import { CatalogManager } from "./catalog-manager";
import { ProfessionalsManager } from "./professionals-manager";

type AgendaTab =
  "appointments" | "customers" | "services" | "professionals" | "knowledge" | "ai-config";

const AGENDA_TABS: Array<{ id: AgendaTab; label: string }> = [
  { id: "appointments", label: "Reservas" },
  { id: "customers", label: "Clientes (CRM 360°)" },
  { id: "services", label: "Serviços" },
  { id: "professionals", label: "Profissionais" },
  { id: "knowledge", label: "Conhecimento (RAG)" },
  { id: "ai-config", label: "Config. IA" },
];

type AgendaDashboardProps = {
  initialData: AgendaResponseDTO;
};

const PT_BR_WEEKDAYS_SHORT = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"] as const;

const APPOINTMENT_STATUS_CONFIG: Record<
  AppointmentStatus,
  { label: string; variant: "default" | "secondary" | "destructive" | "outline" }
> = {
  confirmed: { label: "Confirmada", variant: "secondary" },
  cancelled: { label: "Cancelada", variant: "destructive" },
};

function formatLocalAppointmentInterval(
  startsAtIso: string,
  endsAtIso: string,
  timezone: string,
): { dateLabel: string; timeRangeLabel: string } {
  const startParts = getLocalPartsInTimezone(new Date(startsAtIso), timezone);
  const endParts = getLocalPartsInTimezone(new Date(endsAtIso), timezone);
  const [, month, day] = startParts.localDate.split("-");
  const weekday = PT_BR_WEEKDAYS_SHORT[startParts.dayOfWeek] ?? "";

  return {
    dateLabel: `${weekday}, ${day}/${month}`,
    timeRangeLabel: `${startParts.localTime} – ${endParts.localTime}`,
  };
}

function AppointmentCard({
  appointment,
  timezone,
  cancelling,
  onCancel,
}: {
  appointment: AgendaAppointmentDTO;
  timezone: string;
  cancelling: boolean;
  onCancel: (appointmentId: string) => void;
}) {
  const { dateLabel, timeRangeLabel } = formatLocalAppointmentInterval(
    appointment.startsAt,
    appointment.endsAt,
    timezone,
  );
  const statusInfo = APPOINTMENT_STATUS_CONFIG[appointment.status];

  return (
    <Card size="sm">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="text-base font-semibold">{appointment.serviceName}</CardTitle>
            <CardDescription className="text-xs">
              Profissional: {appointment.professionalName}
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={statusInfo.variant}>{statusInfo.label}</Badge>
            {appointment.status === "confirmed" ? (
              <Button
                type="button"
                size="xs"
                variant="destructive"
                disabled={cancelling}
                onClick={() => onCancel(appointment.id)}
              >
                Cancelar
              </Button>
            ) : null}
          </div>
        </div>
      </CardHeader>

      <CardContent className="grid gap-2 text-xs text-muted-foreground sm:grid-cols-3">
        <div className="flex items-center gap-1.5 text-foreground">
          <Calendar className="size-3.5 text-muted-foreground" aria-hidden="true" />
          <span>
            {dateLabel} · {timeRangeLabel}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <User className="size-3.5 text-muted-foreground" aria-hidden="true" />
          <span>
            Cliente:{" "}
            <strong className="font-medium text-foreground">{appointment.customerName}</strong>
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 sm:justify-end">
          <span className="inline-flex items-center gap-1">
            <Clock className="size-3.5" aria-hidden="true" />
            {formatDurationMinutes(appointment.confirmedDurationMinutes)}
          </span>
          <span className="font-semibold text-foreground">
            {formatPriceCents(appointment.confirmedPriceCents)}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * Interactive staff dashboard showing confirmed/cancelled appointments scoped to the authorized organization.
 */
export function AgendaDashboard({ initialData }: AgendaDashboardProps) {
  const router = useRouter();
  const [agenda, setAgenda] = useState<AgendaResponseDTO>(initialData);
  const [activeTab, setActiveTab] = useState<AgendaTab>("appointments");
  const [selectedProfessionalId, setSelectedProfessionalId] = useState<string>("");
  const [selectedStatus, setSelectedStatus] = useState<AppointmentStatus>("confirmed");
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [isLoading, setIsLoading] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function fetchFilteredAgenda(filters: {
    professionalId: string;
    status: AppointmentStatus;
    date: string;
  }) {
    setErrorMessage(null);
    setIsLoading(true);

    try {
      const searchParams = new URLSearchParams({
        organizationSlug: agenda.organization.slug,
        status: filters.status,
      });

      if (filters.professionalId) {
        searchParams.set("professionalId", filters.professionalId);
      }
      if (filters.date) {
        searchParams.set("date", filters.date);
      }

      const response = await fetch(`/api/agenda?${searchParams.toString()}`);
      if (response.status === 401) {
        router.push("/login");
        router.refresh();
        return;
      }

      const payload = (await response.json()) as AgendaResponseDTO & { message?: string };
      if (!response.ok) {
        setErrorMessage(payload.message || "Não foi possível atualizar a agenda.");
        return;
      }

      setAgenda(payload);
    } catch {
      setErrorMessage("Falha de conexão ao carregar a agenda.");
    } finally {
      setIsLoading(false);
    }
  }

  function handleProfessionalChange(professionalId: string) {
    setSelectedProfessionalId(professionalId);
    void fetchFilteredAgenda({
      professionalId,
      status: selectedStatus,
      date: selectedDate,
    });
  }

  function handleStatusChange(status: AppointmentStatus) {
    setSelectedStatus(status);
    void fetchFilteredAgenda({
      professionalId: selectedProfessionalId,
      status,
      date: selectedDate,
    });
  }

  function handleDateChange(date: string) {
    setSelectedDate(date);
    void fetchFilteredAgenda({
      professionalId: selectedProfessionalId,
      status: selectedStatus,
      date,
    });
  }

  async function handleStaffCancel(appointmentId: string) {
    if (isCancelling) return;
    setIsCancelling(true);
    setErrorMessage(null);
    try {
      const response = await fetch(`/api/staff/appointments/${appointmentId}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organizationSlug: agenda.organization.slug }),
      });
      if (!response.ok) {
        const data = (await response.json()) as { message?: string };
        setErrorMessage(data.message || "Erro ao cancelar reserva.");
        return;
      }
      await fetchFilteredAgenda({
        professionalId: selectedProfessionalId,
        status: selectedStatus,
        date: selectedDate,
      });
    } catch {
      setErrorMessage("Falha de conexão ao cancelar reserva.");
    } finally {
      setIsCancelling(false);
    }
  }

  async function handleSignOut() {
    if (isSigningOut) {
      return;
    }

    setIsSigningOut(true);
    try {
      await authClient.signOut();
      router.push("/login");
      router.refresh();
    } catch {
      setErrorMessage("Não foi possível encerrar a sessão. Tente novamente.");
      setIsSigningOut(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col gap-6 px-4 py-6 md:py-8">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">Agenda da equipe</Badge>
            <Badge variant="outline">{agenda.organization.timezone}</Badge>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">
            {agenda.organization.name}
          </h1>
          <p className="text-sm text-muted-foreground">
            Sessão ativa:{" "}
            <strong className="font-medium text-foreground">{agenda.user.name}</strong> (
            {agenda.user.email})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/">
              <ArrowLeft className="size-4" aria-hidden="true" />
              Voltar ao chat
            </Link>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isLoading || isSigningOut}
            onClick={() =>
              void fetchFilteredAgenda({
                professionalId: selectedProfessionalId,
                status: selectedStatus,
                date: selectedDate,
              })
            }
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            Atualizar
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            disabled={isSigningOut}
            aria-busy={isSigningOut}
            onClick={() => void handleSignOut()}
          >
            <LogOut className="size-4" aria-hidden="true" />
            {isSigningOut ? "Saindo..." : "Sair"}
          </Button>
        </div>
      </header>

      {errorMessage ? (
        <Alert variant="destructive">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertTitle>Erro ao consultar agenda</AlertTitle>
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}

      <nav aria-label="Seções da gestão" className="flex flex-wrap gap-2 border-b pb-3">
        {AGENDA_TABS.map((tab) => (
          <Button
            key={tab.id}
            type="button"
            size="sm"
            variant={activeTab === tab.id ? "default" : "outline"}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </Button>
        ))}
      </nav>

      {activeTab === "customers" ? (
        <CustomersCrmPanel organizationSlug={agenda.organization.slug} />
      ) : activeTab === "services" ? (
        <CatalogManager organizationSlug={agenda.organization.slug} />
      ) : activeTab === "professionals" ? (
        <ProfessionalsManager organizationSlug={agenda.organization.slug} />
      ) : activeTab === "knowledge" ? (
        <KnowledgeManager organizationSlug={agenda.organization.slug} />
      ) : activeTab === "ai-config" ? (
        <AIConfigPanel organizationSlug={agenda.organization.slug} />
      ) : (
        <>
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Filtros da agenda</CardTitle>
              <CardDescription>
                Consulte as reservas registradas na agenda oficial por profissional, status ou data.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="filter-professional">Profissional</Label>
                <select
                  id="filter-professional"
                  value={selectedProfessionalId}
                  disabled={isLoading}
                  onChange={(event) => handleProfessionalChange(event.target.value)}
                  className="h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
                >
                  <option value="">Todas as profissionais</option>
                  {agenda.professionals.map((professional) => (
                    <option key={professional.id} value={professional.id}>
                      {professional.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="filter-status">Status</Label>
                <select
                  id="filter-status"
                  value={selectedStatus}
                  disabled={isLoading}
                  onChange={(event) => handleStatusChange(event.target.value as AppointmentStatus)}
                  className="h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
                >
                  <option value="confirmed">Confirmadas</option>
                  <option value="cancelled">Canceladas</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="filter-date">Data (opcional)</Label>
                <div className="flex gap-2">
                  <Input
                    id="filter-date"
                    type="date"
                    value={selectedDate}
                    disabled={isLoading}
                    onChange={(event) => handleDateChange(event.target.value)}
                  />
                  {selectedDate ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isLoading}
                      onClick={() => handleDateChange("")}
                    >
                      Limpar
                    </Button>
                  ) : null}
                </div>
              </div>
            </CardContent>
          </Card>

          <section aria-labelledby="appointments-heading" className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 id="appointments-heading" className="text-lg font-semibold">
                Reservas ({agenda.appointments.length})
              </h2>
              {isLoading ? (
                <span className="text-xs text-muted-foreground">Carregando reservas...</span>
              ) : null}
            </div>

            {agenda.appointments.length === 0 ? (
              <Card>
                <CardContent className="py-8 text-center text-sm text-muted-foreground">
                  Nenhuma reserva encontrada para os filtros selecionados.
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-3">
                {agenda.appointments.map((appointment) => (
                  <AppointmentCard
                    key={appointment.id}
                    appointment={appointment}
                    timezone={agenda.organization.timezone}
                    cancelling={isCancelling}
                    onCancel={(id) => void handleStaffCancel(id)}
                  />
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
