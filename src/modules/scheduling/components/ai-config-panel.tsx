"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Save } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AIConfigurationDTO } from "@/modules/organizations/schemas";

export function AIConfigPanel({ organizationSlug }: { organizationSlug: string }) {
  const [config, setConfig] = useState<AIConfigurationDTO | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch(
          `/api/staff/ai-config?organizationSlug=${encodeURIComponent(organizationSlug)}`,
        );
        const data = (await res.json()) as { config?: AIConfigurationDTO; message?: string };
        if (!res.ok) {
          setError(data.message || "Erro ao carregar configurações de IA.");
          return;
        }
        if (data.config) setConfig(data.config);
      } catch {
        setError("Falha de conexão ao carregar configurações de IA.");
      }
    })();
  }, [organizationSlug]);

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    if (!config || saving) return;
    setSaving(true);
    setError(null);
    setSavedMessage(null);
    try {
      const res = await fetch("/api/staff/ai-config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationSlug,
          toneOfVoice: config.toneOfVoice,
          extraInstructions: config.extraInstructions,
          minCancelNoticeHours: config.minCancelNoticeHours,
          minRescheduleNoticeHours: config.minRescheduleNoticeHours,
          humanPauseHours: config.humanPauseHours,
          debounceSeconds: config.debounceSeconds,
          allowAiCancellation: config.allowAiCancellation,
          allowAiReschedule: config.allowAiReschedule,
        }),
      });
      const data = (await res.json()) as { config?: AIConfigurationDTO; message?: string };
      if (!res.ok) {
        setError(data.message || "Erro ao salvar configurações.");
        return;
      }
      if (data.config) setConfig(data.config);
      setSavedMessage("Configurações salvas com sucesso.");
    } catch {
      setError("Falha de conexão ao salvar configurações.");
    } finally {
      setSaving(false);
    }
  }

  if (!config) {
    return <p className="text-sm text-muted-foreground">Carregando configurações da IA...</p>;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Configurações da Atendente & Políticas</CardTitle>
        <CardDescription>
          Personalize o tom de voz, instruções extras e janelas mínimas de cancelamento e
          reagendamento.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSave} className="space-y-4">
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
          {savedMessage ? (
            <Alert>
              <AlertDescription>{savedMessage}</AlertDescription>
            </Alert>
          ) : null}

          <div className="space-y-1">
            <Label htmlFor="ai-tone">Tom de voz</Label>
            <Input
              id="ai-tone"
              value={config.toneOfVoice}
              onChange={(e) => setConfig({ ...config, toneOfVoice: e.target.value })}
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="ai-instructions">Instruções extras</Label>
            <textarea
              id="ai-instructions"
              rows={3}
              value={config.extraInstructions}
              onChange={(e) => setConfig({ ...config, extraInstructions: e.target.value })}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <div className="space-y-1">
              <Label htmlFor="ai-cancel-hours">Antecedência cancelamento (h)</Label>
              <Input
                id="ai-cancel-hours"
                type="number"
                min={0}
                value={config.minCancelNoticeHours}
                onChange={(e) =>
                  setConfig({ ...config, minCancelNoticeHours: Number(e.target.value) || 0 })
                }
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ai-resched-hours">Antecedência reagendamento (h)</Label>
              <Input
                id="ai-resched-hours"
                type="number"
                min={0}
                value={config.minRescheduleNoticeHours}
                onChange={(e) =>
                  setConfig({ ...config, minRescheduleNoticeHours: Number(e.target.value) || 0 })
                }
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ai-pause-hours">Pausa humana (h)</Label>
              <Input
                id="ai-pause-hours"
                type="number"
                min={1}
                value={config.humanPauseHours}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    humanPauseHours: Math.max(1, Number(e.target.value) || 12),
                  })
                }
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ai-debounce">Debounce rajada (s)</Label>
              <Input
                id="ai-debounce"
                type="number"
                min={0}
                value={config.debounceSeconds}
                onChange={(e) =>
                  setConfig({ ...config, debounceSeconds: Number(e.target.value) || 0 })
                }
              />
            </div>
          </div>

          <Button type="submit" disabled={saving}>
            <Save className="size-4" aria-hidden="true" />
            {saving ? "Salvando..." : "Salvar configurações"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
