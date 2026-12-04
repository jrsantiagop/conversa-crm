"use client";

import { useEffect, useState } from "react";
import { GripVertical, Plus, TrendingUp } from "lucide-react";
import type { Deal } from "@/lib/types";
import { cn } from "@/lib/utils";
import { EmptyState, Field, Modal, PageHead, StatusPill, Toast, useToast } from "@/components/ui";

const STAGES = [
  { id: "new", label: "Nuevo", tone: "slate" },
  { id: "contacted", label: "Contactado", tone: "blue" },
  { id: "interested", label: "Interesado", tone: "blue" },
  { id: "quote_sent", label: "Propuesta enviada", tone: "amber" },
  { id: "negotiation", label: "Negociación", tone: "amber" },
  { id: "won", label: "Ganado", tone: "green" },
  { id: "lost", label: "Perdido", tone: "red" },
] as const;

type StageId = (typeof STAGES)[number]["id"];

const STAGE_ALIASES: Record<string, StageId> = {
  nuevo: "new",
  contactado: "contacted",
  interesado: "interested",
  "propuesta enviada": "quote_sent",
  "en negociación": "negotiation",
  negociación: "negotiation",
  ganado: "won",
  perdido: "lost",
};

function stageOf(stage: string): StageId {
  return STAGE_ALIASES[stage.trim().toLowerCase()] ?? (STAGES.some((item) => item.id === stage) ? (stage as StageId) : "new");
}

export function PipelineClient({
  initialDeals,
  contacts,
}: {
  initialDeals: Deal[];
  contacts: Array<{ id: string; name: string }>;
}) {
  const { toast, notify } = useToast();
  const [deals, setDeals] = useState(initialDeals);
  const [formOpen, setFormOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<StageId | null>(null);
  const [title, setTitle] = useState("");
  const [value, setValue] = useState("");
  const [stage, setStage] = useState<StageId>("new");
  const [contactId, setContactId] = useState("");

  useEffect(() => {
    fetch("/api/crm?kind=deal")
      .then((response) => (response.ok ? response.json() : null))
      .then((data: Deal[] | { deals: Deal[] } | null) => {
        if (Array.isArray(data)) setDeals(data);
        else if (Array.isArray(data?.deals)) setDeals(data.deals);
      })
      .catch(() => undefined);
  }, []);

  async function move(id: string, nextStage: StageId) {
    const previous = deals.find((item) => item.id === id);
    if (!previous || stageOf(previous.stage) === nextStage) return;
    setDeals((current) => current.map((item) => (item.id === id ? { ...item, stage: nextStage } : item)));
    try {
      const response = await fetch("/api/crm", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind: "deal", id, stage: nextStage }),
      });
      if (!response.ok) throw new Error("No se pudo guardar el cambio");
      notify("Etapa actualizada", "success");
    } catch (error) {
      setDeals((current) => current.map((item) => (item.id === id ? previous : item)));
      notify(error instanceof Error ? error.message : "No se pudo mover el negocio", "error");
    }
  }

  async function create() {
    if (!title.trim() || busy) return;
    setBusy(true);
    try {
      const response = await fetch("/api/crm", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind: "deal",
          title: title.trim(),
          value: Number(value) || 0,
          currency: "EUR",
          stage,
          contactId,
        }),
      });
      const data = (await response.json()) as { deal?: Deal; error?: string } | Deal;
      if (!response.ok) throw new Error(("error" in data && data.error) || "No se pudo crear el negocio");
      const created = ("deal" in data && data.deal) || (data as Deal);
      setDeals((current) => [...current, created]);
      setFormOpen(false);
      setTitle("");
      setValue("");
      setContactId("");
      setStage("new");
      notify("Negocio creado", "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : "No se pudo crear el negocio", "error");
    } finally {
      setBusy(false);
    }
  }

  const total = deals.reduce((sum, deal) => sum + (Number(deal.value) || 0), 0);

  return (
    <div className="page">
      <PageHead
        title="Pipeline comercial"
        description="Arrastra un negocio entre etapas o usa el selector de cada tarjeta. Los cambios se guardan al instante."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setFormOpen(true)}>
            <Plus size={15} /> Nuevo negocio
          </button>
        }
      />

      <div className="row wrap" style={{ marginBottom: 16 }}>
        <span className="badge badge-blue"><TrendingUp size={13} /> {deals.length} negocios</span>
        <span className="badge">{total.toLocaleString("es-ES")} EUR en total</span>
      </div>

      {deals.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={TrendingUp}
            title="Pipeline vacío"
            description="Crea tu primer negocio para empezar a seguir las etapas comerciales."
            action={<button type="button" className="btn btn-primary btn-sm" onClick={() => setFormOpen(true)}><Plus size={14} /> Crear negocio</button>}
          />
        </div>
      ) : (
        <div className="board">
          {STAGES.map((item) => {
            const columnDeals = deals.filter((deal) => stageOf(deal.stage) === item.id);
            const sum = columnDeals.reduce((acc, deal) => acc + (Number(deal.value) || 0), 0);
            return (
              <div
                key={item.id}
                className={cn("board-col", dropTarget === item.id && "drop-active")}
                onDragOver={(event) => { event.preventDefault(); setDropTarget(item.id); }}
                onDragLeave={() => setDropTarget((current) => (current === item.id ? null : current))}
                onDrop={(event) => {
                  event.preventDefault();
                  const id = event.dataTransfer.getData("text/plain") || dragging;
                  if (id) void move(id, item.id);
                  setDragging(null);
                  setDropTarget(null);
                }}
              >
                <div className="board-col-head">
                  <div className="board-col-title">
                    <span>{item.label}</span>
                    <span className="board-col-count">{columnDeals.length}</span>
                  </div>
                  <div className="board-col-sum">{sum.toLocaleString("es-ES")} EUR</div>
                </div>
                <div className="board-body">
                  {columnDeals.length === 0 ? (
                    <div className="board-empty">Sin negocios en esta etapa</div>
                  ) : (
                    columnDeals.map((deal) => (
                      <div
                        key={deal.id}
                        className="deal-card"
                        draggable
                        onDragStart={(event) => {
                          event.dataTransfer.setData("text/plain", deal.id);
                          event.dataTransfer.effectAllowed = "move";
                          setDragging(deal.id);
                        }}
                        onDragEnd={() => { setDragging(null); setDropTarget(null); }}
                      >
                        <div className="row" style={{ alignItems: "flex-start" }}>
                          <GripVertical size={13} className="faint" style={{ marginTop: 2 }} />
                          <div className="deal-title" style={{ flex: 1 }}>{deal.title}</div>
                        </div>
                        <div className="deal-meta">
                          <span className="ellipsis">
                            {contacts.find((contact) => contact.id === deal.contactId)?.name ?? "Sin contacto"}
                          </span>
                          <span className="deal-value">{Number(deal.value).toLocaleString("es-ES")} {deal.currency || "EUR"}</span>
                        </div>
                        <select
                          className="select deal-select"
                          aria-label={`Mover ${deal.title} a otra etapa`}
                          value={stageOf(deal.stage)}
                          onChange={(event) => void move(deal.id, event.target.value as StageId)}
                        >
                          {STAGES.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
                        </select>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {formOpen ? (
        <Modal
          title="Nuevo negocio"
          description="Se añadirá al pipeline en la etapa seleccionada."
          onClose={() => setFormOpen(false)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setFormOpen(false)} disabled={busy}>Cancelar</button>
              <button type="button" className="btn btn-primary" onClick={() => void create()} disabled={busy || !title.trim()}>
                {busy ? <><span className="spinner" /> Creando…</> : "Crear negocio"}
              </button>
            </>
          }
        >
          <Field label="Título del negocio *">
            <input className="input" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Renovación anual" />
          </Field>
          <div className="field-row">
            <Field label="Valor (EUR)">
              <input className="input" type="number" min="0" value={value} onChange={(event) => setValue(event.target.value)} placeholder="1500" />
            </Field>
            <Field label="Etapa">
              <select className="select" value={stage} onChange={(event) => setStage(event.target.value as StageId)}>
                {STAGES.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Contacto">
            <select className="select" value={contactId} onChange={(event) => setContactId(event.target.value)}>
              <option value="">Sin contacto</option>
              {contacts.map((contact) => <option key={contact.id} value={contact.id}>{contact.name}</option>)}
            </select>
          </Field>
        </Modal>
      ) : null}

      <div className="row wrap" style={{ marginTop: 18, gap: 6 }}>
        {STAGES.map((item) => <StatusPill key={item.id} tone={item.tone}>{item.label}</StatusPill>)}
      </div>
      <Toast message={toast} />
    </div>
  );
}
