"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Plus, RefreshCw, Search, UserCheck } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CustomerStage, CustomerSummaryDTO } from "@/modules/customers/schemas";
import { formatPriceCents } from "@/modules/services/rules";
import { CustomerDossierSheet } from "./customer-dossier-sheet";

export function CustomersCrmPanel({ organizationSlug }: { organizationSlug: string }) {
  const [customers, setCustomers] = useState<CustomerSummaryDTO[]>([]);
  const [search, setSearch] = useState("");
  const [stageFilter, setStageFilter] = useState<string>("");
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");

  async function loadCustomers() {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ organizationSlug });
      if (search.trim()) params.set("search", search.trim());
      if (stageFilter) params.set("stage", stageFilter);
      const res = await fetch(`/api/staff/customers?${params.toString()}`);
      const data = (await res.json()) as { customers?: CustomerSummaryDTO[]; message?: string };
      if (!res.ok) {
        setError(data.message || "Erro ao carregar clientes.");
        return;
      }
      setCustomers(data.customers ?? []);
    } catch {
      setError("Falha de conexão ao carregar clientes.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadCustomers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [organizationSlug, stageFilter]);

  async function handleCreateManual(event: FormEvent) {
    event.preventDefault();
    if (!newName.trim() || !newPhone.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/staff/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationSlug,
          name: newName.trim(),
          phone: newPhone.trim(),
        }),
      });
      const data = (await res.json()) as { message?: string };
      if (!res.ok) {
        setError(data.message || "Não foi possível cadastrar cliente.");
        return;
      }
      setNewName("");
      setNewPhone("");
      await loadCustomers();
    } catch {
      setError("Falha de conexão ao cadastrar cliente.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Cadastrar cliente manualmente</CardTitle>
          <CardDescription>
            Normalização automática de telefone brasileiro (DDD + 9º dígito) para evitar duplicidade
            com WhatsApp.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreateManual} className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="cust-name">Nome</Label>
              <Input
                id="cust-name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Nome completo"
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="cust-phone">Telefone / WhatsApp</Label>
              <Input
                id="cust-phone"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="(11) 99999-1111"
                required
              />
            </div>
            <div className="flex items-end">
              <Button type="submit" disabled={saving} className="w-full">
                <Plus className="size-4" aria-hidden="true" />
                {saving ? "Salvando..." : "Adicionar cliente"}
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

      {selectedCustomerId ? (
        <CustomerDossierSheet
          organizationSlug={organizationSlug}
          customerId={selectedCustomerId}
          onClose={() => setSelectedCustomerId(null)}
          onUpdated={() => void loadCustomers()}
        />
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar nome ou telefone..."
              className="w-56"
            />
          </div>
          <select
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value as CustomerStage | "")}
            className="h-9 rounded-md border border-input bg-background px-3 text-sm"
            aria-label="Filtrar por estágio"
          >
            <option value="">Todos os estágios</option>
            <option value="novo">Novo</option>
            <option value="em_atendimento">Em atendimento</option>
            <option value="agendada">Agendada</option>
            <option value="recorrente">Recorrente</option>
            <option value="inativa">Inativa</option>
          </select>
          <Button type="button" variant="outline" size="sm" onClick={() => void loadCustomers()}>
            <Search className="size-4" aria-hidden="true" />
            Buscar
          </Button>
        </div>
        <Button type="button" variant="outline" size="xs" onClick={() => void loadCustomers()}>
          <RefreshCw className="size-3.5" aria-hidden="true" />
          Atualizar
        </Button>
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground">Carregando clientes...</p>
      ) : customers.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhum cliente encontrado.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {customers.map((customer) => (
            <Card key={customer.id} size="sm">
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle className="text-sm font-semibold">{customer.name}</CardTitle>
                    <CardDescription className="text-xs">
                      {customer.phoneE164 ?? "Sem telefone"}
                    </CardDescription>
                  </div>
                  <Badge variant="secondary">{customer.stage}</Badge>
                </div>
              </CardHeader>
              <CardContent className="flex items-center justify-between gap-2 text-xs">
                <div className="text-muted-foreground">
                  {customer.confirmedAppointments} reserva(s) ·{" "}
                  {formatPriceCents(customer.totalSpentCents)}
                </div>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => setSelectedCustomerId(customer.id)}
                >
                  <UserCheck className="size-3.5" aria-hidden="true" />
                  Ficha 360°
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
