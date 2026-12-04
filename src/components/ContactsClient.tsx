"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Pencil,
  Plus,
  Search,
  StickyNote,
  Trash2,
  Users,
} from "lucide-react";
import type { Contact, Tag as TagRecord } from "@/lib/types";
import { cn, initials, timeAgo } from "@/lib/utils";
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  Loading,
  Modal,
  PageHead,
  StatusPill,
  Toast,
  useToast,
} from "@/components/ui";

interface ContactForm {
  id: string | null;
  name: string;
  email: string;
  phone: string;
  tags: string[];
  notes: string;
  attributes: Array<{ key: string; value: string }>;
}

const blankForm = (tags: string[] = []): ContactForm => ({
  id: null,
  name: "",
  email: "",
  phone: "",
  tags,
  notes: "",
  attributes: [],
});

function readTags(contact: Contact): string[] {
  const raw = contact.attributes?.tags;
  const value = typeof raw === "string" ? raw : "";
  const topLevel = (contact as Contact & { tags?: string[] }).tags;
  return Array.isArray(topLevel) ? topLevel : value.split(",").map((item) => item.trim()).filter(Boolean);
}

function readNotes(contact: Contact): string {
  const value = contact.attributes?.notes;
  return typeof value === "string" ? value : "";
}

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

function normalizePhone(value: string): string {
  return value.replace(/[^\d]/g, "");
}

export function ContactsClient({
  initialContacts,
  initialTags,
}: {
  initialContacts: Contact[];
  initialTags: TagRecord[];
}) {
  const { toast, notify } = useToast();
  const [contacts, setContacts] = useState(initialContacts);
  const [tags, setTags] = useState(initialTags);
  const [search, setSearch] = useState("");
  const [tagFilter, setTagFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [form, setForm] = useState<ContactForm | null>(null);
  const [confirm, setConfirm] = useState<Contact | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    setError("");
    Promise.all([
      fetch("/api/contacts").then(async (response) => {
        if (!response.ok) throw new Error("No se pudieron cargar los contactos");
        return response.json() as Promise<Contact[] | { contacts: Contact[] }>;
      }),
      fetch("/api/tags").then(async (response) => {
        if (!response.ok) return [] as TagRecord[];
        return response.json() as Promise<TagRecord[] | { tags: TagRecord[] }>;
      }),
    ])
      .then(([contactData, tagData]) => {
        setContacts(Array.isArray(contactData) ? contactData : Array.isArray(contactData?.contacts) ? contactData.contacts : []);
        setTags(Array.isArray(tagData) ? tagData : Array.isArray(tagData?.tags) ? tagData.tags : []);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Error al cargar");
        setContacts(initialContacts);
      })
      .finally(() => setLoading(false));
  }, [initialContacts]);

  useEffect(() => load(), [load]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return contacts.filter((contact) => {
      if (tagFilter !== "all" && !readTags(contact).includes(tagFilter)) return false;
      if (!query) return true;
      return [contact.name, contact.email ?? "", contact.phone ?? "", readNotes(contact)]
        .some((value) => value.toLowerCase().includes(query));
    });
  }, [contacts, search, tagFilter]);

  const duplicate = useMemo(() => {
    if (!form) return null;
    const email = normalizeEmail(form.email);
    const phone = normalizePhone(form.phone);
    if (!email && !phone) return null;
    return contacts.find((contact) => {
      if (contact.id === form.id) return false;
      return (
        (Boolean(email) && normalizeEmail(contact.email ?? "") === email) ||
        (Boolean(phone) && normalizePhone(contact.phone ?? "") === phone)
      );
    }) ?? null;
  }, [contacts, form]);

  async function save() {
    if (!form || !form.name.trim() || busy) return;
    setBusy(true);
    try {
      const attributes: Record<string, string> = { tags: form.tags.join(","), notes: form.notes };
      for (const attribute of form.attributes) {
        if (attribute.key.trim()) attributes[attribute.key.trim()] = attribute.value;
      }
      const payload = {
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        attributes,
      };
      const response = await fetch(form.id ? `/api/contacts/${form.id}` : "/api/contacts", {
        method: form.id ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await response.json()) as { contact?: Contact; error?: string } | Contact;
      if (!response.ok) throw new Error(("error" in data && data.error) || "No se pudo guardar el contacto");
      const saved = ("contact" in data && data.contact) || (data as Contact);
      setContacts((current) =>
        form.id
          ? current.map((item) => (item.id === saved.id ? { ...item, ...saved } : item))
          : [saved, ...current],
      );
      setForm(null);
      notify(form.id ? "Contacto actualizado" : "Contacto creado", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "No se pudo guardar el contacto", "error");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirm || busy) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/contacts/${confirm.id}`, { method: "DELETE" });
      if (!response.ok) throw new Error("No se pudo eliminar el contacto");
      setContacts((current) => current.filter((item) => item.id !== confirm.id));
      setConfirm(null);
      notify("Contacto eliminado", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "No se pudo eliminar el contacto", "error");
    } finally {
      setBusy(false);
    }
  }

  function openEdit(contact: Contact) {
    setForm({
      id: contact.id,
      name: contact.name,
      email: contact.email ?? "",
      phone: contact.phone ?? "",
      tags: readTags(contact),
      notes: readNotes(contact),
      attributes: Object.entries(contact.attributes ?? {})
        .filter(([key]) => !["tags", "notes"].includes(key))
        .map(([key, value]) => ({ key, value: String(value ?? "") })),
    });
  }

  return (
    <div className="page">
      <PageHead
        title="Contactos"
        description="Personas y empresas con las que conversa tu equipo."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setForm(blankForm())}>
            <Plus size={15} /> Nuevo contacto
          </button>
        }
      />

      <div className="card">
        <div className="card-head" style={{ flexWrap: "wrap" }}>
          <div className="search-wrap" style={{ maxWidth: 320 }}>
            <Search size={14} className="search-icon" />
            <input className="input" placeholder="Buscar por nombre, email, teléfono o nota…" value={search} onChange={(event) => setSearch(event.target.value)} />
          </div>
          <div className="row wrap">
            <button type="button" className={cn("filter", tagFilter === "all" && "active")} onClick={() => setTagFilter("all")}>
              Todas las etiquetas
            </button>
            {tags.map((tag) => (
              <button key={tag.id} type="button" className={cn("filter", tagFilter === tag.name && "active")} onClick={() => setTagFilter(tag.name)}>
                {tag.name}
              </button>
            ))}
          </div>
        </div>

        {error ? <div style={{ padding: "14px 16px 0" }}><ErrorState message={error} onRetry={load} /></div> : null}
        {loading ? (
          <Loading label="Cargando contactos…" />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Users}
            title={contacts.length === 0 ? "Sin contactos" : "Sin resultados"}
            description={contacts.length === 0 ? "Crea el primer contacto para empezar a organizar tus conversaciones." : "Prueba con otra búsqueda o etiqueta."}
            action={contacts.length === 0 ? (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setForm(blankForm())}>
                <Plus size={14} /> Crear contacto
              </button>
            ) : undefined}
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Contacto</th>
                  <th>Teléfono</th>
                  <th>Etiquetas</th>
                  <th>Notas</th>
                  <th>Actualizado</th>
                  <th className="actions">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((contact) => (
                  <tr key={contact.id}>
                    <td>
                      <div className="row">
                        <div className="avatar sm">{initials(contact.name)}</div>
                        <div style={{ minWidth: 0 }}>
                          <div className="strong ellipsis">{contact.name}</div>
                          <div className="small muted ellipsis">{contact.email || "Sin email"}</div>
                        </div>
                      </div>
                    </td>
                    <td className="small muted">{contact.phone || "—"}</td>
                    <td>
                      <div className="row wrap" style={{ gap: 4 }}>
                        {readTags(contact).length === 0 ? <span className="muted">—</span> : (
                          readTags(contact).map((tag) => <StatusPill key={tag} tone="blue">{tag}</StatusPill>)
                        )}
                      </div>
                    </td>
                    <td>
                      {readNotes(contact) ? <StickyNote size={14} className="muted" aria-label="Tiene notas" /> : <span className="muted">—</span>}
                    </td>
                    <td className="small muted">{timeAgo(contact.updatedAt)}</td>
                    <td className="actions">
                      <div className="row" style={{ justifyContent: "flex-end" }}>
                        <button type="button" className="btn btn-sm btn-ghost" onClick={() => openEdit(contact)} title="Editar">
                          <Pencil size={14} /> Editar
                        </button>
                        <button type="button" className="btn btn-sm btn-ghost btn-danger" onClick={() => setConfirm(contact)} title="Eliminar">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {form ? (
        <Modal
          title={form.id ? "Editar contacto" : "Nuevo contacto"}
          description="Los cambios se guardan en tu espacio de trabajo."
          onClose={() => setForm(null)}
          maxWidth={540}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setForm(null)} disabled={busy}>Cancelar</button>
              <button type="button" className="btn btn-primary" onClick={() => void save()} disabled={busy || !form.name.trim()}>
                {busy ? <><span className="spinner" /> Guardando…</> : "Guardar contacto"}
              </button>
            </>
          }
        >
          {duplicate ? (
            <div className="error-banner" style={{ marginBottom: 14 }}>
              <AlertTriangle size={16} style={{ flex: "0 0 16px" }} />
              <span style={{ flex: 1 }}>
                Posible duplicado: <strong>{duplicate.name}</strong> ya tiene {duplicate.email === form.email && form.email ? "este email" : "este teléfono"}.
              </span>
              <button type="button" className="btn btn-sm" onClick={() => openEdit(duplicate)}>Ver contacto</button>
            </div>
          ) : null}

          <div className="form-grid">
            <Field label="Nombre *">
              <input className="input" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Nombre completo" />
            </Field>
            <Field label="Email">
              <input className="input" type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} placeholder="nombre@empresa.com" />
            </Field>
            <Field label="Teléfono">
              <input className="input" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} placeholder="+34 600 000 000" />
            </Field>
            <Field label="Etiquetas" hint="Separa varias etiquetas con comas">
              <input
                className="input"
                value={form.tags.join(", ")}
                onChange={(event) => setForm({ ...form, tags: event.target.value.split(",").map((item) => item.trim()).filter(Boolean) })}
                placeholder="vip, cliente"
              />
            </Field>
          </div>

          {tags.length ? (
            <div style={{ marginBottom: 12 }}>
              <div className="section-title">Etiquetas existentes</div>
              <div className="row wrap" style={{ gap: 5 }}>
                {tags.map((tag) => (
                  <button
                    key={tag.id}
                    type="button"
                    className={cn("tag-chip", form.tags.includes(tag.name) && "active")}
                    onClick={() => setForm({
                      ...form,
                      tags: form.tags.includes(tag.name) ? form.tags.filter((item) => item !== tag.name) : [...form.tags, tag.name],
                    })}
                  >
                    <span className="dot" style={{ color: tag.color }} /> {tag.name}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <Field label="Notas internas" hint="Solo para tu equipo; nunca se envían al contacto">
            <textarea className="textarea" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder="Contexto útil sobre este contacto…" />
          </Field>

          <div style={{ marginTop: 4 }}>
            <div className="section-title">Atributos personalizados</div>
            {form.attributes.map((attribute, index) => (
              <div className="row" key={index} style={{ marginBottom: 6 }}>
                <input
                  className="input"
                  placeholder="Clave"
                  value={attribute.key}
                  onChange={(event) => setForm({
                    ...form,
                    attributes: form.attributes.map((item, i) => i === index ? { ...item, key: event.target.value } : item),
                  })}
                />
                <input
                  className="input"
                  placeholder="Valor"
                  value={attribute.value}
                  onChange={(event) => setForm({
                    ...form,
                    attributes: form.attributes.map((item, i) => i === index ? { ...item, value: event.target.value } : item),
                  })}
                />
                <button
                  type="button"
                  className="btn btn-ghost btn-icon btn-danger"
                  aria-label="Quitar atributo"
                  onClick={() => setForm({ ...form, attributes: form.attributes.filter((_, i) => i !== index) })}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setForm({ ...form, attributes: [...form.attributes, { key: "", value: "" }] })}
            >
              <Plus size={14} /> Añadir atributo
            </button>
          </div>
        </Modal>
      ) : null}

      {confirm ? (
        <ConfirmDialog
          title="Eliminar contacto"
          message={`¿Eliminar a ${confirm.name}? Se borrará del espacio de trabajo. Esta acción no se puede deshacer.`}
          busy={busy}
          onConfirm={() => void remove()}
          onCancel={() => setConfirm(null)}
        />
      ) : null}
      <Toast message={toast} />
    </div>
  );
}
