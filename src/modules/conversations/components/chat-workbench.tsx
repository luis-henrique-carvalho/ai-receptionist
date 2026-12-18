"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  RefreshCw,
  Send,
  Sparkles,
  Wrench,
} from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import type {
  ChatStateDTO,
  ConversationPreferences,
  SerializedAppointmentDTO,
  SerializedMessageDTO,
  SerializedTimeSlotOfferDTO,
} from "@/modules/conversations/schemas";
import { getLocalPartsInTimezone } from "@/modules/scheduling/rules";
import type { TimeSlotOfferStatus } from "@/modules/scheduling/schemas";
import { formatDurationMinutes, formatPriceCents } from "@/modules/services/rules";

type ChatWorkbenchProps = {
  initialState: ChatStateDTO;
};

const QUICK_PROMPTS = [
  "Quero fazer as unhas na sexta de tarde, até R$ 80",
  "Prefiro Manicure em Gel com a Camila",
  "Quero fazer as unhas até R$ 30",
  "Quero esse, pode confirmar",
] as const;

const PT_BR_WEEKDAYS_SHORT = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"] as const;

const PERIOD_LABELS_PT: Record<NonNullable<ConversationPreferences["period"]>, string> = {
  morning: "Manhã",
  afternoon: "Tarde",
  evening: "Noite",
  any: "Qualquer período",
};

const OFFER_STATUS_CONFIG: Record<
  TimeSlotOfferStatus,
  {
    label: string;
    variant: "default" | "secondary" | "destructive" | "outline";
  }
> = {
  active: { label: "Ativa", variant: "default" },
  confirmed: { label: "Confirmada", variant: "secondary" },
  invalidated: { label: "Invalidada", variant: "outline" },
  expired: { label: "Expirada", variant: "destructive" },
};

const INVALIDATION_REASON_LABELS: Record<string, string> = {
  service_changed: "Substituída após alteração de serviço",
  professional_changed: "Substituída após alteração de profissional",
  budget_exceeded: "Substituída após alteração de orçamento",
  date_changed: "Substituída após alteração de data",
  period_changed: "Substituída após alteração de período",
  conversation_version_superseded: "Substituída por uma atualização do pedido",
  service_outdated: "Preço ou duração do serviço foi atualizado",
  slot_expired: "Horário expirado",
  service_unavailable: "Serviço indisponível",
  professional_unavailable: "Profissional indisponível",
};

const RESERVATION_EFFECT_LABELS: Record<string, string> = {
  gravou: "gravou",
  reutilizou: "reutilizou",
  rejeitou: "rejeitou",
  nenhum: "nenhum",
};

function formatLocalDateTimeLabel(isoDate: string, timezone: string): string {
  const parts = getLocalPartsInTimezone(new Date(isoDate), timezone);
  const [, month, day] = parts.localDate.split("-");
  const weekday = PT_BR_WEEKDAYS_SHORT[parts.dayOfWeek] ?? "";
  return `${weekday}, ${day}/${month} às ${parts.localTime}`;
}

function OfferCard({
  offer,
  timezone,
  confirmingOfferId,
  reschedulingAppointmentId,
  disabled,
  onConfirm,
  onRescheduleConfirm,
}: {
  offer: SerializedTimeSlotOfferDTO;
  timezone: string;
  confirmingOfferId: string | null;
  reschedulingAppointmentId: string | null;
  disabled: boolean;
  onConfirm: (offerId: string) => void;
  onRescheduleConfirm: (offerId: string) => void;
}) {
  const statusInfo = OFFER_STATUS_CONFIG[offer.status];
  const isConfirming = confirmingOfferId === offer.id;
  const canConfirm = offer.status === "active" && !disabled;
  const isRescheduleMode = reschedulingAppointmentId !== null;

  return (
    <Card size="sm" className="border-border/80 bg-background">
      <CardHeader className="pb-1">
        <div className="flex items-start justify-between gap-2">
          <div>
            <CardTitle className="text-sm font-semibold">{offer.serviceName}</CardTitle>
            <CardDescription className="text-xs">
              Profissional: {offer.professionalName}
            </CardDescription>
          </div>
          <Badge variant={statusInfo.variant}>{statusInfo.label}</Badge>
        </div>
      </CardHeader>

      <CardContent className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1 text-foreground">
            <Calendar className="size-3.5" aria-hidden="true" />
            {formatLocalDateTimeLabel(offer.startsAt, timezone)}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="size-3.5" aria-hidden="true" />
            {formatDurationMinutes(offer.presentedDurationMinutes)}
          </span>
        </div>
        <span className="font-semibold text-foreground">
          {formatPriceCents(offer.presentedPriceCents)}
        </span>
      </CardContent>

      {offer.invalidationReason ? (
        <CardContent className="pt-0 text-xs text-muted-foreground">
          {INVALIDATION_REASON_LABELS[offer.invalidationReason] ?? offer.invalidationReason}
        </CardContent>
      ) : null}

      <CardFooter className="justify-between gap-2 py-2">
        <span className="text-[11px] text-muted-foreground">
          Versão {offer.conversationVersion}
        </span>
        <Button
          type="button"
          size="sm"
          disabled={!canConfirm}
          aria-busy={isConfirming}
          onClick={() => (isRescheduleMode ? onRescheduleConfirm(offer.id) : onConfirm(offer.id))}
        >
          {isConfirming
            ? isRescheduleMode
              ? "Remarcando..."
              : "Confirmando..."
            : isRescheduleMode
              ? "Remarcar para este horário"
              : "Confirmar horário"}
        </Button>
      </CardFooter>
    </Card>
  );
}

function TurnTraceInspector({ message }: { message: SerializedMessageDTO }) {
  const trace = message.trace;
  if (!trace) {
    return null;
  }

  const effectLabel = trace.efeitoReserva
    ? (RESERVATION_EFFECT_LABELS[trace.efeitoReserva] ?? trace.efeitoReserva)
    : "nenhum";

  return (
    <details className="mt-2 rounded-lg border border-border/70 bg-muted/40 px-3 py-2 text-xs">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-medium text-muted-foreground select-none hover:text-foreground">
        <span className="inline-flex items-center gap-1.5">
          <Wrench className="size-3.5" aria-hidden="true" />
          Rastro do turno ({trace.ferramentas.length}{" "}
          {trace.ferramentas.length === 1 ? "ferramenta" : "ferramentas"})
        </span>
        <span className="flex items-center gap-2">
          <Badge variant="outline" className="text-[10px]">
            {trace.provedor} / {trace.modelo}
          </Badge>
          <span>{trace.latenciaMs} ms</span>
        </span>
      </summary>

      <div className="mt-2 space-y-2 border-t border-border/60 pt-2">
        <div className="flex flex-wrap gap-3 text-[11px] text-muted-foreground">
          <span>Turno: {trace.turnoId.slice(0, 8)}</span>
          <span>Efeito na reserva: {effectLabel}</span>
          {trace.tokensEntrada !== undefined || trace.tokensSaida !== undefined ? (
            <span>
              Tokens: {trace.tokensEntrada ?? 0} entrada / {trace.tokensSaida ?? 0} saída
            </span>
          ) : null}
          {trace.custoEstimadoUsd !== undefined ? (
            <span>Custo est.: US$ {trace.custoEstimadoUsd.toFixed(6)}</span>
          ) : null}
        </div>

        {trace.ferramentas.length === 0 ? (
          <p className="text-[11px] text-muted-foreground">
            Nenhuma ferramenta executada neste turno.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {trace.ferramentas.map((toolCall, idx) => (
              <li
                key={`${trace.turnoId}-tool-${idx}`}
                className="rounded-md border border-border/60 bg-background p-2 font-mono text-[11px]"
              >
                <div className="font-semibold text-foreground">{toolCall.nome}</div>
                <div className="mt-0.5 text-muted-foreground">
                  Args: {JSON.stringify(toolCall.argumentos)}
                </div>
                <div className="mt-0.5 text-muted-foreground">
                  Retorno: {JSON.stringify(toolCall.resumoRetorno)}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}

function ConfirmedAppointmentItem({
  appointment,
  timezone,
  busy,
  isRescheduling,
  onCancel,
  onStartReschedule,
}: {
  appointment: SerializedAppointmentDTO;
  timezone: string;
  busy: boolean;
  isRescheduling: boolean;
  onCancel: (appointmentId: string) => void;
  onStartReschedule: (appointmentId: string) => void;
}) {
  const isConfirmed = appointment.status === "confirmed";
  return (
    <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-foreground">{appointment.serviceName}</span>
        <Badge variant={isConfirmed ? "secondary" : "outline"}>
          {isConfirmed ? "Confirmada" : "Cancelada"}
        </Badge>
      </div>
      <div className="mt-1 space-y-0.5 text-muted-foreground">
        <p>Profissional: {appointment.professionalName}</p>
        <p>Horário: {formatLocalDateTimeLabel(appointment.startsAt, timezone)}</p>
        <p>
          Valor: {formatPriceCents(appointment.confirmedPriceCents)} ·{" "}
          {formatDurationMinutes(appointment.confirmedDurationMinutes)}
        </p>
        <p>Cliente: {appointment.customerName}</p>
      </div>
      {isConfirmed ? (
        <div className="mt-2 flex gap-2">
          <Button
            type="button"
            size="xs"
            variant={isRescheduling ? "default" : "outline"}
            disabled={busy}
            onClick={() => onStartReschedule(appointment.id)}
          >
            {isRescheduling ? "Selecionando horário..." : "Remarcar"}
          </Button>
          <Button
            type="button"
            size="xs"
            variant="destructive"
            disabled={busy}
            onClick={() => onCancel(appointment.id)}
          >
            Cancelar
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Interactive local chat workbench for the AI receptionist.
 */
export function ChatWorkbench({ initialState }: ChatWorkbenchProps) {
  const [chatState, setChatState] = useState<ChatStateDTO>(initialState);
  const [messageInput, setMessageInput] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [streamingReply, setStreamingReply] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [confirmingOfferId, setConfirmingOfferId] = useState<string | null>(null);
  const [reschedulingAppointmentId, setReschedulingAppointmentId] = useState<string | null>(null);
  const [isResetting, setIsResetting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const offersById = new Map<string, SerializedTimeSlotOfferDTO>();
  for (const offer of chatState.offers) {
    offersById.set(offer.id, offer);
  }

  const isBusy = isSending || confirmingOfferId !== null || isResetting;

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || isBusy) {
      return;
    }

    setErrorMessage(null);
    setIsSending(true);
    setStreamingReply("");

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify({
          message: trimmed,
          organizationSlug: chatState.organization.slug,
          stream: true,
          customerName: customerName.trim() || undefined,
          customerPhone: customerPhone.trim() || undefined,
        }),
      });

      const contentType = response.headers.get("content-type") ?? "";
      if (!response.ok || !contentType.includes("text/event-stream") || !response.body) {
        const payload = (await response.json()) as ChatStateDTO & { message?: string };
        if (!response.ok) {
          setErrorMessage(payload.message || "Não foi possível enviar a mensagem.");
          return;
        }
        setChatState(payload);
        setMessageInput("");
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let accumulated = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";

        for (const rawEvent of events) {
          const line = rawEvent.split("\n").find((l) => l.startsWith("data: "));
          if (!line) {
            continue;
          }
          const parsed = JSON.parse(line.slice(6)) as
            | { type: "delta"; delta: string }
            | { type: "state"; state: ChatStateDTO }
            | { type: "error"; message: string };

          if (parsed.type === "delta") {
            accumulated += parsed.delta;
            setStreamingReply(accumulated);
          } else if (parsed.type === "state") {
            setChatState(parsed.state);
            setMessageInput("");
            setStreamingReply(null);
          } else if (parsed.type === "error") {
            setErrorMessage(parsed.message);
          }
        }
      }
    } catch {
      setErrorMessage("Falha de conexão ao enviar mensagem. Tente novamente.");
    } finally {
      setStreamingReply(null);
      setIsSending(false);
    }
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage(messageInput);
  }

  async function handleConfirmOffer(offerId: string) {
    if (isBusy) {
      return;
    }

    setErrorMessage(null);
    setConfirmingOfferId(offerId);

    try {
      const response = await fetch("/api/chat/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          offerId,
          customerName: customerName.trim() || undefined,
        }),
      });

      const payload = (await response.json()) as {
        message?: string;
        state?: ChatStateDTO;
      };

      if (payload.state) {
        setChatState(payload.state);
      }

      if (!response.ok) {
        setErrorMessage(payload.message || "Não foi possível confirmar esta opção de horário.");
      }
    } catch {
      setErrorMessage("Falha de conexão ao confirmar horário. Tente novamente.");
    } finally {
      setConfirmingOfferId(null);
    }
  }

  async function handleCancelAppointment(appointmentId: string) {
    if (isBusy) {
      return;
    }
    setErrorMessage(null);
    setIsSending(true);
    try {
      const response = await fetch("/api/chat/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ appointmentId }),
      });
      const payload = (await response.json()) as { message?: string; state?: ChatStateDTO };
      if (payload.state) {
        setChatState(payload.state);
      }
      if (!response.ok) {
        setErrorMessage(payload.message || "Não foi possível cancelar esta reserva.");
      }
    } catch {
      setErrorMessage("Falha de conexão ao cancelar reserva.");
    } finally {
      setIsSending(false);
    }
  }

  async function handleRescheduleToOffer(targetOfferId: string) {
    if (!reschedulingAppointmentId || isBusy) {
      return;
    }
    setErrorMessage(null);
    setConfirmingOfferId(targetOfferId);
    try {
      const response = await fetch("/api/chat/reschedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appointmentId: reschedulingAppointmentId,
          targetOfferId,
        }),
      });
      const payload = (await response.json()) as { message?: string; state?: ChatStateDTO };
      if (payload.state) {
        setChatState(payload.state);
      }
      if (!response.ok) {
        setErrorMessage(payload.message || "Não foi possível remarcar esta reserva.");
      } else {
        setReschedulingAppointmentId(null);
      }
    } catch {
      setErrorMessage("Falha de conexão ao remarcar reserva.");
    } finally {
      setConfirmingOfferId(null);
    }
  }

  async function handleResetConversation() {
    if (isBusy) {
      return;
    }

    setErrorMessage(null);
    setIsResetting(true);

    try {
      await fetch("/api/chat/reset", { method: "POST" });
      const freshResponse = await fetch(
        `/api/chat?organizationSlug=${encodeURIComponent(chatState.organization.slug)}`,
      );
      if (freshResponse.ok) {
        const freshState = (await freshResponse.json()) as ChatStateDTO;
        setChatState(freshState);
      } else {
        setChatState((prev) => ({
          ...prev,
          conversation: null,
          messages: [],
          offers: [],
          appointments: [],
        }));
      }
      setMessageInput("");
    } catch {
      setErrorMessage("Não foi possível reiniciar a conversa.");
    } finally {
      setIsResetting(false);
    }
  }

  const preferences = chatState.conversation?.preferences ?? {};

  return (
    <div className="mx-auto flex min-h-screen max-w-6xl flex-col gap-6 px-4 py-6 md:py-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">Chat local de demonstração</Badge>
            <Badge variant="outline">{chatState.organization.timezone}</Badge>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">
            {chatState.organization.name}
          </h1>
          <p className="text-sm text-muted-foreground">
            Atendimento em português com consulta real ao catálogo e confirmação explícita na
            agenda.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="ghost" size="sm">
            <Link href="/agenda">Área da equipe</Link>
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={isBusy}
            onClick={() => void handleResetConversation()}
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            Nova conversa
          </Button>
        </div>
      </header>

      {errorMessage ? (
        <Alert variant="destructive">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertTitle>Atenção</AlertTitle>
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <Card className="flex min-h-[560px] flex-col">
          <CardHeader className="border-b">
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle>Atendimento virtual</CardTitle>
                <CardDescription>
                  Descreva o serviço, dia, período e orçamento desejado.
                </CardDescription>
              </div>
              {chatState.conversation ? (
                <Badge variant="outline">Conversa v{chatState.conversation.version}</Badge>
              ) : null}
            </div>
          </CardHeader>

          <CardContent className="flex flex-1 flex-col gap-4 overflow-y-auto py-4">
            {chatState.messages.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-4 py-8 text-center">
                <div className="rounded-full bg-muted p-3 text-muted-foreground">
                  <Sparkles className="size-6" aria-hidden="true" />
                </div>
                <div className="max-w-md space-y-1">
                  <p className="font-medium text-foreground">Comece uma conversa com o salão</p>
                  <p className="text-sm text-muted-foreground">
                    Você pode digitar livremente ou testar um dos pedidos abaixo para ver catálogo,
                    disponibilidade real e confirmação protegida no PostgreSQL.
                  </p>
                </div>
                <div className="flex max-w-lg flex-wrap justify-center gap-2">
                  {QUICK_PROMPTS.slice(0, 3).map((prompt) => (
                    <Button
                      key={prompt}
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => void sendMessage(prompt)}
                    >
                      {prompt}
                    </Button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {chatState.messages.map((msg) => {
                  const isCustomer = msg.role === "customer";
                  const attachedOffers =
                    !isCustomer &&
                    msg.trace?.provedor !== "backend" &&
                    msg.offerIds &&
                    msg.offerIds.length > 0
                      ? msg.offerIds
                          .map((id) => offersById.get(id))
                          .filter((item): item is SerializedTimeSlotOfferDTO => Boolean(item))
                      : [];

                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isCustomer ? "items-end" : "items-start"}`}
                    >
                      <div
                        className={`max-w-[90%] rounded-xl px-4 py-3 text-sm whitespace-pre-line ${
                          isCustomer
                            ? "bg-primary text-primary-foreground"
                            : "border border-border bg-muted/40 text-foreground"
                        }`}
                      >
                        <div className="mb-1 text-[11px] font-medium opacity-75">
                          {isCustomer ? "Você" : "Atendente"}
                        </div>
                        <p>{msg.content}</p>
                      </div>

                      {attachedOffers.length > 0 ? (
                        <div className="mt-2 grid w-full max-w-[92%] gap-2 sm:grid-cols-2">
                          {attachedOffers.map((offer) => (
                            <OfferCard
                              key={offer.id}
                              offer={offer}
                              timezone={chatState.organization.timezone}
                              confirmingOfferId={confirmingOfferId}
                              reschedulingAppointmentId={reschedulingAppointmentId}
                              disabled={isBusy}
                              onConfirm={(offerId) => void handleConfirmOffer(offerId)}
                              onRescheduleConfirm={(offerId) =>
                                void handleRescheduleToOffer(offerId)
                              }
                            />
                          ))}
                        </div>
                      ) : null}

                      {!isCustomer ? (
                        <div className="w-full max-w-[92%]">
                          <TurnTraceInspector message={msg} />
                        </div>
                      ) : null}
                    </div>
                  );
                })}
                {streamingReply !== null ? (
                  <div className="flex flex-col items-start">
                    <div className="max-w-[90%] rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm whitespace-pre-line text-foreground">
                      <div className="mb-1 text-[11px] font-medium opacity-75">Atendente</div>
                      <p>{streamingReply || "Digitando..."}</p>
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </CardContent>

          <Separator />

          <CardFooter className="flex-col items-stretch gap-3 bg-transparent p-4">
            {chatState.messages.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {QUICK_PROMPTS.map((prompt) => (
                  <Button
                    key={prompt}
                    type="button"
                    variant="ghost"
                    size="xs"
                    disabled={isBusy}
                    onClick={() => void sendMessage(prompt)}
                  >
                    {prompt}
                  </Button>
                ))}
              </div>
            ) : null}

            <form onSubmit={handleFormSubmit} className="flex flex-col gap-2 sm:flex-row">
              <div className="flex-1">
                <Label htmlFor="chat-message-input" className="sr-only">
                  Mensagem para o atendimento
                </Label>
                <Input
                  id="chat-message-input"
                  value={messageInput}
                  onChange={(event) => setMessageInput(event.target.value)}
                  placeholder="Ex.: Quero fazer as unhas na sexta de tarde, até R$ 80"
                  disabled={isBusy}
                  autoComplete="off"
                />
              </div>
              <Button
                type="submit"
                disabled={isBusy || messageInput.trim().length === 0}
                aria-busy={isSending}
              >
                <Send className="size-4" aria-hidden="true" />
                {isSending ? "Enviando..." : "Enviar"}
              </Button>
            </form>
          </CardFooter>
        </Card>

        <aside className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Dados da cliente</CardTitle>
              <CardDescription>
                Nome e telefone opcionais para vincular seu cadastro no CRM e confirmar reservas.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="customer-name">Nome para a reserva</Label>
                <Input
                  id="customer-name"
                  value={customerName}
                  onChange={(event) => setCustomerName(event.target.value)}
                  placeholder="Ex.: Maria Silva"
                  disabled={isBusy}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="customer-phone">Telefone / WhatsApp (opcional)</Label>
                <Input
                  id="customer-phone"
                  value={customerPhone}
                  onChange={(event) => setCustomerPhone(event.target.value)}
                  placeholder="Ex.: (11) 99999-1111"
                  disabled={isBusy}
                />
              </div>
            </CardContent>
          </Card>

          {chatState.conversation?.attendanceStatus === "aguardando_humano" ||
          chatState.conversation?.attendanceStatus === "humano_ativo" ? (
            <Alert>
              <AlertCircle className="size-4" aria-hidden="true" />
              <AlertTitle className="text-xs">Atendimento humano acionado</AlertTitle>
              <AlertDescription className="text-xs">
                Sua conversa foi encaminhada para a equipe do estabelecimento.
              </AlertDescription>
            </Alert>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Reservas confirmadas</CardTitle>
              <CardDescription>
                Gravadas na agenda oficial somente após clique explícito.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {chatState.appointments.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Nenhuma reserva confirmada nesta conversa ainda.
                </p>
              ) : (
                <div className="space-y-2">
                  {chatState.appointments.map((appointment) => (
                    <ConfirmedAppointmentItem
                      key={appointment.id}
                      appointment={appointment}
                      timezone={chatState.organization.timezone}
                      busy={isBusy}
                      isRescheduling={reschedulingAppointmentId === appointment.id}
                      onCancel={(id) => void handleCancelAppointment(id)}
                      onStartReschedule={(id) =>
                        setReschedulingAppointmentId((prev) => (prev === id ? null : id))
                      }
                    />
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Preferências atuais</CardTitle>
              <CardDescription>Estado controlado no servidor com versionamento.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-1.5 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Serviço:</span>
                <span className="font-medium text-foreground">
                  {preferences.serviceName ?? "Qualquer"}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Profissional:</span>
                <span className="font-medium text-foreground">
                  {preferences.professionalName ?? "Qualquer"}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Orçamento máx.:</span>
                <span className="font-medium text-foreground">
                  {preferences.maxBudgetCents !== undefined
                    ? formatPriceCents(preferences.maxBudgetCents)
                    : "Sem limite"}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Data:</span>
                <span className="font-medium text-foreground">
                  {preferences.date ?? "Próximos dias"}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Período:</span>
                <span className="font-medium text-foreground">
                  {preferences.period ? PERIOD_LABELS_PT[preferences.period] : "Qualquer"}
                </span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Catálogo do estabelecimento</CardTitle>
              <CardDescription>
                Preços e durações oficiais consultados no PostgreSQL.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {chatState.catalogSummary.map((service) => (
                <div key={service.id} className="flex items-start justify-between gap-2 text-xs">
                  <div>
                    <p className="font-medium text-foreground">{service.name}</p>
                    <p className="text-muted-foreground">
                      {formatDurationMinutes(service.durationMinutes)}
                    </p>
                  </div>
                  <Badge variant="outline">{formatPriceCents(service.priceCents)}</Badge>
                </div>
              ))}
            </CardContent>
          </Card>

          <Alert>
            <CheckCircle2 className="size-4" aria-hidden="true" />
            <AlertTitle className="text-xs">Confirmação segura</AlertTitle>
            <AlertDescription className="text-xs">
              Ofertas não bloqueiam a agenda até o clique em &ldquo;Confirmar horário&rdquo;.
            </AlertDescription>
          </Alert>
        </aside>
      </div>
    </div>
  );
}
