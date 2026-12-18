"use client";

import { useEffect, useState, type FormEvent } from "react";
import { BookOpen, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { KnowledgeDocumentDTO } from "@/modules/knowledge/schemas";

export function KnowledgeManager({ organizationSlug }: { organizationSlug: string }) {
  const [documents, setDocuments] = useState<KnowledgeDocumentDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("politicas");
  const [content, setContent] = useState("");

  async function loadDocs() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/staff/knowledge?organizationSlug=${encodeURIComponent(organizationSlug)}`,
      );
      const data = (await res.json()) as { documents?: KnowledgeDocumentDTO[]; message?: string };
      if (!res.ok) {
        setError(data.message || "Erro ao carregar base de conhecimento.");
        return;
      }
      setDocuments(data.documents ?? []);
    } catch {
      setError("Falha de conexão ao carregar base de conhecimento.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDocs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [organizationSlug]);

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/staff/knowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organizationSlug, title, category, content }),
      });
      const data = (await res.json()) as { message?: string };
      if (!res.ok) {
        setError(data.message || "Erro ao indexar documento.");
        return;
      }
      setTitle("");
      setContent("");
      await loadDocs();
    } catch {
      setError("Falha de conexão ao salvar documento.");
    } finally {
      setSaving(false);
    }
  }

  async function handleReindexAll() {
    setSaving(true);
    setError(null);
    try {
      await fetch("/api/staff/knowledge", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organizationSlug }),
      });
      await loadDocs();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(documentId: string) {
    setSaving(true);
    try {
      await fetch("/api/staff/knowledge", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organizationSlug, documentId }),
      });
      await loadDocs();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Novo documento de conhecimento (RAG)</CardTitle>
          <CardDescription>
            Políticas, cuidados pré/pós-procedimento e FAQs indexados com pgvector para consultas da
            IA.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="kb-title">Título</Label>
                <Input
                  id="kb-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex.: Cuidados pós-manicure em gel"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="kb-category">Categoria</Label>
                <select
                  id="kb-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="politicas">Políticas</option>
                  <option value="cuidados">Cuidados</option>
                  <option value="faq">FAQ</option>
                  <option value="horario_local">Horário e Local</option>
                  <option value="geral">Geral</option>
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="kb-content">Conteúdo</Label>
              <textarea
                id="kb-content"
                value={content}
                onChange={(e) => setContent(e.target.value)}
                rows={4}
                placeholder="Descreva as orientações oficiais..."
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                required
              />
            </div>
            <Button type="submit" disabled={saving}>
              <Plus className="size-4" aria-hidden="true" />
              {saving ? "Indexando..." : "Salvar e indexar"}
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
        <h2 className="text-sm font-semibold">Documentos ({documents.length})</h2>
        <Button
          type="button"
          variant="outline"
          size="xs"
          disabled={saving}
          onClick={() => void handleReindexAll()}
        >
          <RefreshCw className="size-3.5" aria-hidden="true" />
          Reindexar tudo
        </Button>
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground">Carregando documentos...</p>
      ) : (
        <div className="space-y-3">
          {documents.map((doc) => (
            <Card key={doc.id} size="sm">
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <BookOpen className="size-4 text-muted-foreground" aria-hidden="true" />
                    <div>
                      <CardTitle className="text-sm font-semibold">{doc.title}</CardTitle>
                      <CardDescription className="text-xs">
                        Categoria: {doc.category} · {doc.chunkCount} chunk(s) ·{" "}
                        {doc.embeddingModel ?? "pendente"}
                      </CardDescription>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={doc.indexingStatus === "indexado" ? "secondary" : "destructive"}
                    >
                      {doc.indexingStatus}
                    </Badge>
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      disabled={saving}
                      onClick={() => void handleDelete(doc.id)}
                      aria-label={`Excluir ${doc.title}`}
                    >
                      <Trash2 className="size-3.5 text-destructive" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-xs whitespace-pre-line text-muted-foreground">{doc.content}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
