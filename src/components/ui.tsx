"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, X } from "lucide-react";
import { cn } from "@/lib/utils";

/** Toast ligero: un solo mensaje, se oculta automáticamente. */
export function useToast(duration = 3200) {
  const [toast, setToast] = useState<{ text: string; tone: "default" | "success" | "error" } | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), duration);
    return () => window.clearTimeout(timer);
  }, [toast, duration]);

  function notify(text: string, tone: "default" | "success" | "error" = "default") {
    setToast({ text, tone });
  }

  return { toast, notify };
}

export function Toast({ message }: { message: { text: string; tone: "default" | "success" | "error" } | null }) {
  if (!message) return null;
  return (
    <div className={cn("toast", message.tone !== "default" && message.tone)} role="status">
      {message.tone === "success" ? <CheckCircle2 size={15} /> : null}
      {message.tone === "error" ? <AlertCircle size={15} /> : null}
      <span>{message.text}</span>
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon?: React.ComponentType<{ size?: number }>;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="empty-state">
      {Icon ? (
        <div className="empty-icon">
          <Icon size={19} />
        </div>
      ) : null}
      <div className="empty-title">{title}</div>
      {description ? <p className="empty-desc">{description}</p> : null}
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="error-banner" role="alert">
      <AlertCircle size={16} />
      <span style={{ flex: 1 }}>{message}</span>
      {onRetry ? (
        <button type="button" className="btn btn-sm" onClick={onRetry}>
          Reintentar
        </button>
      ) : null}
    </div>
  );
}

export function Loading({ label = "Cargando…" }: { label?: string }) {
  return (
    <div className="loading">
      <span className="spinner dark" />
      {label}
    </div>
  );
}

export function PageHead({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="page-head">
      <div>
        <h1 className="page-title">{title}</h1>
        {description ? <p className="page-desc">{description}</p> : null}
      </div>
      {actions ? <div className="page-actions">{actions}</div> : null}
    </div>
  );
}

export function Modal({
  title,
  description,
  onClose,
  children,
  footer,
  maxWidth = 480,
}: {
  title: string;
  description?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: number;
}) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} style={{ maxWidth }}>
        <div className="modal-head">
          <div className="meta">
            <h2 className="modal-title">{title}</h2>
            {description ? <p className="modal-desc">{description}</p> : null}
          </div>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Cerrar">
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-foot">{footer}</div> : null}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel = "Eliminar",
  busy = false,
  onConfirm,
  onCancel,
}: {
  title: string;
  message: string;
  confirmLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal
      title={title}
      onClose={onCancel}
      maxWidth={420}
      footer={
        <>
          <button type="button" className="btn" onClick={onCancel} disabled={busy}>Cancelar</button>
          <button type="button" className="btn btn-danger" onClick={onConfirm} disabled={busy}>
            {busy ? <Loader2 size={14} className="spin" /> : null}
            {confirmLabel}
          </button>
        </>
      }
    >
      <p className="small muted" style={{ margin: 0, lineHeight: 1.6 }}>{message}</p>
    </Modal>
  );
}

export function StatusPill({
  tone,
  children,
  dot = false,
}: {
  tone: "neutral" | "blue" | "green" | "amber" | "red" | "slate";
  children: React.ReactNode;
  dot?: boolean;
}) {
  return (
    <span className={cn("badge", tone !== "neutral" && `badge-${tone}`)}>
      {dot ? <span className="dot" /> : null}
      {children}
    </span>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="field">
      <label className="label">{label}</label>
      {children}
      {hint ? <div className="help">{hint}</div> : null}
    </div>
  );
}
