"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Save, X } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CustomerDossier360DTO, CustomerStage } from "@/modules/customers/schemas";
import { formatPriceCents } from "@/modules/services/rules";

const STAGE_LABELS: Record<CustomerStage, string> = {
  novo: "Novo",
  em_atendimento: "Em atendimento",
  agendada: "Agendada",
  recorrente: "Recorrente",
  inativa: "Inativa",
};

export function CustomerDossierSheet({
  organizationSlug,
  customerId,
  onClose,
  onUpdated,
}: {
  organizationSlug: string;
  customerId: string;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const [dossier, setDossier] = useState<CustomerDossier360DTO | null>(null);
  const [stage, setStage] = useState<CustomerStage>("novo");
  const [tagsText, setTagsText] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch(
          `/api/staff/customers/${customerId}?organizationSlug=${encodeURIComponent(organizationSlug)}`,
        );
        const data = (await res.json()) as CustomerDossier360DTO & { message?: string };
        if (!res.ok) {
          setError(data.message || "Erro ao carregar ficha 360°.");
          return;
        }
        setDossier(data);
        setStage(data.customer.stage);
        setTagsText(data.customer.tags.join(", "));
        setNotes(data.customer.notes);
      } catch {
        setError("Falha de conexão ao carregar ficha da cliente.");
      }
    })();
  }, [customerId, organizationSlug]);

  async function handleSaveCrm(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const tags = tagsText
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);

      const res = await fetch(`/api/staff/customers/${customerId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationSlug,
          stage,
          tags,
          notes,
        }),
      });
      if (!res.ok) {
        const data = (await res.json()) as { message?: string };
        setError(data.message || "Erro ao salvar CRM.");
        return;
      }
      onUpdated();
    } catch {
      setError("Falha de conexão ao atualizar CRM.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="border-primary/30">
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <div>
            <CardTitle className="text-base">
              Ficha 360° — {dossier?.customer.name ?? "Carregando..."}
            </CardTitle>
            <CardDescription className="text-xs">
              {dossier?.customer.phoneE164 ?? "Sem telefone"} · Origem:{" "}
              {dossier?.customer.origin ?? "-"}
            </CardDescription>
          </div>
          <Button type="button" size="xs" variant="ghost" onClick={onClose}>
            <X className="size-4" aria-hidden="true" />
            Fechar
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        {dossier ? (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-border p-3 text-xs">
                <p className="text-muted-foreground">Reservas confirmadas</p>
                <p className="text-lg font-semibold">{dossier.customer.confirmedAppointments}</p>
              </div>
              <div className="rounded-lg border border-border p-3 text-xs">
                <p className="text-muted-foreground">Total gasto</p>
                <p className="text-lg font-semibold">
                  {formatPriceCents(dossier.customer.totalSpentCents)}
                </p>
              </div>
              <div className="rounded-lg border border-border p-3 text-xs">
                <p className="text-muted-foreground">Conversas</p>
                <p className="text-lg font-semibold">{dossier.conversations.length}</p>
              </div>
            </div>

            <form onSubmit={handleSaveCrm} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="crm-stage">Estágio CRM</Label>
                  <select
                    id="crm-stage"
                    value={stage}
                    onChange={(e) => setStage(e.target.value as CustomerStage)}
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    {(Object.keys(STAGE_LABELS) as CustomerStage[]).map((key) => (
                      <option key={key} value={key}>
                        {STAGE_LABELS[key]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="crm-tags">Tags (separadas por vírgula)</Label>
                  <Input
                    id="crm-tags"
                    value={tagsText}
                    onChange={(e) => setTagsText(e.target.value)}
                    placeholder="vip, gel, recorrente"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="crm-notes">Notas internas da equipe</Label>
                <textarea
                  id="crm-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
              <Button type="submit" size="sm" disabled={saving}>
                <Save className="size-4" aria-hidden="true" />
                {saving ? "Salvando..." : "Salvar CRM"}
              </Button>
            </form>

            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Histórico de reservas ({dossier.appointments.length})
              </h3>
              {dossier.appointments.length === 0 ? (
                <p className="text-xs text-muted-foreground">Nenhuma reserva vinculada ainda.</p>
              ) : (
                <div className="space-y-1.5">
                  {dossier.appointments.map((appt) => (
                    <div
                      key={appt.id}
                      className="flex items-center justify-between rounded border border-border px-3 py-2 text-xs"
                    >
                      <span>
                        {appt.serviceName} · {appt.professionalName}
                      </span>
                      <div className="flex items-center gap-2">
                        <span>{formatPriceCents(appt.priceCents)}</span>
                        <Badge variant={appt.status === "confirmada" ? "secondary" : "outline"}>
                          {appt.status}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
