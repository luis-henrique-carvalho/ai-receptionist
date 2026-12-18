"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Plus, RefreshCw } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDurationMinutes, formatPriceCents } from "@/modules/services/rules";
import type { ServiceDTO } from "@/modules/services/schemas";

export function CatalogManager({ organizationSlug }: { organizationSlug: string }) {
  const [services, setServices] = useState<ServiceDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [priceReais, setPriceReais] = useState("60");
  const [durationMinutes, setDurationMinutes] = useState("45");

  async function loadServices() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/staff/services?organizationSlug=${encodeURIComponent(organizationSlug)}`,
      );
      const data = (await res.json()) as { services?: ServiceDTO[]; message?: string };
      if (!res.ok) {
        setError(data.message || "Erro ao carregar serviços.");
        return;
      }
      setServices(data.services ?? []);
    } catch {
      setError("Falha de conexão ao carregar serviços.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadServices();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [organizationSlug]);

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const priceCents = Math.round(Number(priceReais.replace(",", ".")) * 100);
      const res = await fetch("/api/staff/services", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationSlug,
          name,
          description,
          priceCents: Number.isFinite(priceCents) ? priceCents : 0,
          durationMinutes: Number(durationMinutes) || 30,
        }),
      });
      const data = (await res.json()) as { service?: ServiceDTO; message?: string };
      if (!res.ok) {
        setError(data.message || "Não foi possível criar o serviço.");
        return;
      }
      setName("");
      setDescription("");
      await loadServices();
    } catch {
      setError("Falha de conexão ao criar serviço.");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(service: ServiceDTO) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/staff/services", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationSlug,
          serviceId: service.id,
          active: !service.active,
        }),
      });
      if (!res.ok) {
        const data = (await res.json()) as { message?: string };
        setError(data.message || "Erro ao atualizar serviço.");
        return;
      }
      await loadServices();
    } catch {
      setError("Falha de conexão ao atualizar serviço.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Novo serviço</CardTitle>
          <CardDescription>
            Cadastre serviços com preço e duração oficiais usados pela IA e pela agenda.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="grid gap-3 sm:grid-cols-4">
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="svc-name">Nome</Label>
              <Input
                id="svc-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Design de Sobrancelhas"
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="svc-price">Preço (R$)</Label>
              <Input
                id="svc-price"
                value={priceReais}
                onChange={(e) => setPriceReais(e.target.value)}
                placeholder="60"
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="svc-duration">Duração (min)</Label>
              <Input
                id="svc-duration"
                type="number"
                min={5}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1 sm:col-span-3">
              <Label htmlFor="svc-desc">Descrição</Label>
              <Input
                id="svc-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Detalhes breves do atendimento"
              />
            </div>
            <div className="flex items-end">
              <Button type="submit" disabled={saving} className="w-full">
                <Plus className="size-4" aria-hidden="true" />
                {saving ? "Salvando..." : "Adicionar"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Catálogo ({services.length})</h2>
        <Button type="button" variant="outline" size="xs" onClick={() => void loadServices()}>
          <RefreshCw className="size-3.5" aria-hidden="true" />
          Atualizar
        </Button>
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground">Carregando serviços...</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {services.map((service) => (
            <Card key={service.id} size="sm">
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle className="text-sm font-semibold">{service.name}</CardTitle>
                    <CardDescription className="text-xs">{service.description}</CardDescription>
                  </div>
                  <Badge variant={service.active ? "secondary" : "outline"}>
                    {service.active ? "Ativo" : "Inativo"}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="flex items-center justify-between text-xs">
                <span className="font-medium">
                  {formatPriceCents(service.priceCents)} ·{" "}
                  {formatDurationMinutes(service.durationMinutes)}
                </span>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  disabled={saving}
                  onClick={() => void handleToggleActive(service)}
                >
                  {service.active ? "Desativar" : "Reativar"}
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
