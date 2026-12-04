"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Tags, Trash2 } from "lucide-react";
import type { Tag as TagRecord } from "@/lib/types";
import { cn, timeAgo } from "@/lib/utils";
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Loading,
  PageHead,
  StatusPill,
  Toast,
  useToast,
} from "@/components/ui";

const COLORS = [
  "#0866FF",
  "#0052CC",
  "#14233C",
  "#64748B",
  "#D92D40",
  "#067647",
  "#B54708",
  "#7F56D9",
  "#0E9384",
  "#1570EF",
];

export function EtiquetasClient({
  conversationLabels,
  contactTags,
}: {
  conversationLabels: string[];
  contactTags: string[];
}) {
  const { toast, notify } = useToast();
  const [tags, setTags] = useState<TagRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [color, setColor] = useState(COLORS[0]);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<TagRecord | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError("");
    fetch("/api/tags")
      .then(async (response) => {
        if (!response.ok) throw new Error("No se pudieron cargar las etiquetas");
        return response.json() as Promise<TagRecord[] | { tags: TagRecord[] }>;
      })
      .then((data) => setTags(Array.isArray(data) ? data : Array.isArray(data?.tags) ? data.tags : []))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Error al cargar etiquetas"))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => load(), [load]);

  const usage = useMemo(() => {
    const counts = new Map<string, number>();
    for (const label of [...conversationLabels, ...contactTags]) {
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    return counts;
  }, [conversationLabels, contactTags]);

  async function create() {
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      const response = await fetch("/api/tags", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: name.trim(), color }),
      });
      const data = (await response.json()) as { tag?: TagRecord; error?: string } | TagRecord;
      if (!response.ok) throw new Error(("error" in data && data.error) || "No se pudo crear la etiqueta");
      const created = ("tag" in data && data.tag) || (data as TagRecord);
      setTags((current) => [...current, created]);
      setName("");
      setColor(COLORS[0]);
      notify("Etiqueta creada", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "No se pudo crear la etiqueta", "error");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirm || busy) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/tags/${confirm.id}`, { method: "DELETE" });
      if (!response.ok) throw new Error("No se pudo eliminar la etiqueta");
      setTags((current) => current.filter((tag) => tag.id !== confirm.id));
      setConfirm(null);
      notify("Etiqueta eliminada", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "No se pudo eliminar la etiqueta", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <PageHead
        title="Etiquetas"
        description="Clasifica conversaciones y contactos con etiquetas compartidas por todo el equipo."
      />

      <div className="grid" style={{ gridTemplateColumns: "minmax(0, 1fr) 300px", alignItems: "start" }}>
        <div className="card">
          <div className="card-head">
            <div>
              <h2 className="card-title">Etiquetas del espacio</h2>
              <p className="card-desc">{tags.length} etiquetas disponibles</p>
            </div>
          </div>
          {error ? <div style={{ padding: "14px 16px 0" }}><ErrorState message={error} onRetry={load} /></div> : null}
          {loading ? (
            <Loading label="Cargando etiquetas…" />
          ) : tags.length === 0 ? (
            <EmptyState
              icon={Tags}
              title="Sin etiquetas"
              description="Crea etiquetas para organizar mejor tus conversaciones y contactos."
            />
          ) : (
            <div className="tag-list">
              {tags.map((tag) => (
                <div className="tag-row" key={tag.id}>
                  <span className="swatch" style={{ background: tag.color }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="strong">{tag.name}</div>
                    <div className="tiny faint">Creada {timeAgo(tag.createdAt)}</div>
                  </div>
                  <StatusPill tone="slate">{usage.get(tag.name) ?? 0} usos</StatusPill>
                  <button type="button" className="btn btn-sm btn-ghost btn-danger" onClick={() => setConfirm(tag)} aria-label={`Eliminar ${tag.name}`}>
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <form
          className="card pad"
          onSubmit={(event) => { event.preventDefault(); void create(); }}
        >
          <h2 className="card-title" style={{ marginBottom: 12 }}>Nueva etiqueta</h2>
          <div className="field">
            <label className="label" htmlFor="tag-name">Nombre</label>
            <input id="tag-name" className="input" value={name} onChange={(event) => setName(event.target.value)} placeholder="prioritario" />
          </div>
          <div className="field">
            <span className="label">Color</span>
            <div className="swatch-picker">
              {COLORS.map((option) => (
                <button
                  key={option}
                  type="button"
                  className={cn("swatch-btn", color === option && "selected")}
                  style={{ background: option }}
                  onClick={() => setColor(option)}
                  aria-label={`Color ${option}`}
                />
              ))}
            </div>
          </div>
          <button type="submit" className="btn btn-primary btn-block" disabled={busy || !name.trim()}>
            <Plus size={15} /> {busy ? "Creando…" : "Crear etiqueta"}
          </button>
        </form>
      </div>

      {confirm ? (
        <ConfirmDialog
          title="Eliminar etiqueta"
          message={`¿Eliminar la etiqueta ${confirm.name}? Dejará de estar disponible para conversaciones y contactos.`}
          busy={busy}
          onConfirm={() => void remove()}
          onCancel={() => setConfirm(null)}
        />
      ) : null}
      <Toast message={toast} />
    </div>
  );
}
