"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Plus, RefreshCw } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ProfessionalWithDetailsDTO } from "@/modules/professionals/schemas";
import type { ServiceDTO } from "@/modules/services/schemas";

const WEEKDAY_NAMES = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"] as const;

export function ProfessionalsManager({ organizationSlug }: { organizationSlug: string }) {
  const [professionals, setProfessionals] = useState<ProfessionalWithDetailsDTO[]>([]);
  const [services, setServices] = useState<ServiceDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newName, setNewName] = useState("");

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const [profsRes, svcsRes] = await Promise.all([
        fetch(`/api/staff/professionals?organizationSlug=${encodeURIComponent(organizationSlug)}`),
        fetch(`/api/staff/services?organizationSlug=${encodeURIComponent(organizationSlug)}`),
      ]);
      const profsData = (await profsRes.json()) as {
        professionals?: ProfessionalWithDetailsDTO[];
        message?: string;
      };
      const svcsData = (await svcsRes.json()) as { services?: ServiceDTO[] };
      if (!profsRes.ok) {
        setError(profsData.message || "Erro ao carregar profissionais.");
        return;
      }
      setProfessionals(profsData.professionals ?? []);
      setServices(svcsData.services ?? []);
    } catch {
      setError("Falha de conexão ao carregar profissionais.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [organizationSlug]);

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    if (!newName.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/staff/professionals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationSlug,
          name: newName.trim(),
          serviceIds: services.filter((s) => s.active).map((s) => s.id),
        }),
      });
      if (!res.ok) {
        const data = (await res.json()) as { message?: string };
        setError(data.message || "Erro ao cadastrar profissional.");
        return;
      }
      setNewName("");
      await loadAll();
    } catch {
      setError("Falha de conexão ao cadastrar profissional.");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(prof: ProfessionalWithDetailsDTO) {
    setSaving(true);
    try {
      await fetch("/api/staff/professionals", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationSlug,
          professionalId: prof.id,
          active: !prof.active,
        }),
      });
      await loadAll();
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleService(prof: ProfessionalWithDetailsDTO, serviceId: string) {
    const nextIds = prof.serviceIds.includes(serviceId)
      ? prof.serviceIds.filter((id) => id !== serviceId)
      : [...prof.serviceIds, serviceId];

    setSaving(true);
    try {
      await fetch("/api/staff/professionals", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationSlug,
          professionalId: prof.id,
          serviceIds: nextIds,
        }),
      });
      await loadAll();
    } finally {
      setSaving(false);
    }
  }

  async function handleApplyDefaultWeekdays(prof: ProfessionalWithDetailsDTO) {
    setSaving(true);
    try {
      await fetch("/api/staff/professionals", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationSlug,
          professionalId: prof.id,
          weeklyAvailability: [1, 2, 3, 4, 5].map((dayOfWeek) => ({
            dayOfWeek,
            startTime: "09:00",
            endTime: "18:00",
          })),
        }),
      });
      await loadAll();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Nova profissional</CardTitle>
          <CardDescription>
            Cadastre profissionais, serviços habilitados e grade semanal de atendimento.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="flex flex-col gap-2 sm:flex-row">
            <div className="flex-1 space-y-1">
              <Label htmlFor="prof-name" className="sr-only">
                Nome da profissional
              </Label>
              <Input
                id="prof-name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Nome completo da profissional"
                required
              />
            </div>
            <Button type="submit" disabled={saving}>
              <Plus className="size-4" aria-hidden="true" />
              Adicionar
            </Button>
          </form>
        </CardContent>
      </Card>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Profissionais ({professionals.length})</h2>
        <Button type="button" variant="outline" size="xs" onClick={() => void loadAll()}>
          <RefreshCw className="size-3.5" aria-hidden="true" />
          Atualizar
        </Button>
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground">Carregando profissionais...</p>
      ) : (
        <div className="space-y-3">
          {professionals.map((prof) => (
            <Card key={prof.id} size="sm">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-sm font-semibold">{prof.name}</CardTitle>
                  <div className="flex items-center gap-2">
                    <Badge variant={prof.active ? "secondary" : "outline"}>
                      {prof.active ? "Ativa" : "Inativa"}
                    </Badge>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      disabled={saving}
                      onClick={() => void handleToggleActive(prof)}
                    >
                      {prof.active ? "Desativar" : "Reativar"}
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div>
                  <p className="mb-1.5 font-medium text-muted-foreground">Serviços habilitados:</p>
                  <div className="flex flex-wrap gap-1.5">
                    {services.map((svc) => {
                      const enabled = prof.serviceIds.includes(svc.id);
                      return (
                        <Button
                          key={svc.id}
                          type="button"
                          size="xs"
                          variant={enabled ? "default" : "outline"}
                          disabled={saving}
                          onClick={() => void handleToggleService(prof, svc.id)}
                        >
                          {svc.name}
                        </Button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {prof.weeklyAvailability.length === 0 ? (
                      <span className="text-muted-foreground">Sem grade configurada.</span>
                    ) : (
                      prof.weeklyAvailability.map((slot) => (
                        <Badge key={slot.id} variant="outline">
                          {WEEKDAY_NAMES[slot.dayOfWeek]} {slot.startTime}–{slot.endTime}
                        </Badge>
                      ))
                    )}
                  </div>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    disabled={saving}
                    onClick={() => void handleApplyDefaultWeekdays(prof)}
                  >
                    Aplicar Seg–Sex 09:00–18:00
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
