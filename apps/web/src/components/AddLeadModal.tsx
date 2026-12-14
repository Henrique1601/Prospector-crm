import { useState } from "react";
import { Loader2, MapPin, X } from "lucide-react";
import { api } from "../api";
import type { Lead } from "../types";

interface AddLeadModalProps {
  onClose: () => void;
  onCreated: (lead: Lead) => void;
}

export function AddLeadModal({ onClose, onCreated }: AddLeadModalProps) {
  const [form, setForm] = useState<Partial<Lead>>({ city: "Santos", state: "SP" });
  const [mapsLink, setMapsLink] = useState("");
  const [resolving, setResolving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");

  const handleResolveMaps = async () => {
    if (!mapsLink.trim()) return;
    setResolving(true);
    setFormError("");
    try {
      const results = await api.resolveMaps([mapsLink.trim()]);
      if (results && results[0] && !results[0].error) {
        const found = results[0];
        const rawDigits = (found.phone || "").replace(/\D/g, "");
        let cleanDigits = rawDigits.startsWith("55") && rawDigits.length >= 12 ? rawDigits.slice(2) : rawDigits;
        if (cleanDigits.length === 8 || cleanDigits.length === 9) {
          cleanDigits = `13${cleanDigits}`;
        }
        const hasWaUrl = Boolean(
          found.whatsappUrl ||
          (found.website || "").includes("wa.me") ||
          (found.website || "").includes("whatsapp")
        );
        const hasWhatsapp = found.hasWhatsapp || Boolean(found.phone && cleanDigits.length >= 10) || hasWaUrl;
        const whatsappUrl = found.whatsappUrl || (hasWhatsapp && cleanDigits.length >= 10 ? `https://wa.me/55${cleanDigits}` : undefined);

        setForm((prev) => ({
          ...prev,
          name: found.name || prev.name,
          segment: found.segment || prev.segment,
          city: found.city || prev.city,
          state: found.state || prev.state,
          address: found.address || prev.address,
          mapsUrl: found.mapsUrl || mapsLink.trim(),
          website: found.website || prev.website,
          phone: found.phone || prev.phone,
          whatsappUrl,
          hasWhatsapp,
          siteStatus: found.siteStatus,
          digitalPresence: found.digitalPresence
        }));
      } else if (results?.[0]?.error) {
        setFormError(results[0].error);
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Não foi possível ler o link do Google Maps.");
    } finally {
      setResolving(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFormError("");
    try {
      const rawDigits = (form.phone || "").replace(/\D/g, "");
      let cleanDigits = rawDigits.startsWith("55") && rawDigits.length >= 12 ? rawDigits.slice(2) : rawDigits;
      if (cleanDigits.length === 8 || cleanDigits.length === 9) {
        cleanDigits = `13${cleanDigits}`;
      }
      const hasWaUrl = Boolean(
        form.whatsappUrl ||
        (form.website || "").includes("wa.me") ||
        (form.website || "").includes("whatsapp") ||
        (form.phone || "").includes("wa.me") ||
        (form.phone || "").includes("whatsapp")
      );
      const hasWhatsapp = Boolean(form.hasWhatsapp || hasWaUrl || cleanDigits.length >= 10);
      const whatsappUrl = form.whatsappUrl || (hasWhatsapp && cleanDigits.length >= 10 ? `https://wa.me/55${cleanDigits}` : undefined);

      const created = await api.add({
        ...form,
        hasWhatsapp,
        whatsappUrl
      });
      onCreated(created);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Não foi possível adicionar a empresa.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-wrap">
      <button type="button" className="drawer-scrim" onClick={onClose} aria-label="Fechar" />
      <form className="modal" onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="add-lead-title">
        <div className="section-title">
          <div>
            <span className="eyebrow">Nova oportunidade</span>
            <h2 id="add-lead-title">Adicionar empresa</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Fechar">
            <X />
          </button>
        </div>

        {formError && (
          <div className="error-banner" role="alert">
            {formError}
          </div>
        )}

        <div className="maps-autofill-box">
          <label className="field">
            <span>Link do Google Maps (opcional — preenche sozinho)</span>
            <div className="input-action-row">
              <input
                type="url"
                value={mapsLink}
                onChange={(e) => setMapsLink(e.target.value)}
                placeholder="Cole o link do Google Maps aqui…"
              />
              <button
                type="button"
                className="secondary"
                disabled={resolving || !mapsLink.trim()}
                onClick={handleResolveMaps}
              >
                {resolving ? <Loader2 size={15} className="spin" /> : <MapPin size={15} />}
                Preencher
              </button>
            </div>
          </label>
        </div>

        <label className="field">
          <span>Nome da empresa</span>
          <input
            required
            value={form.name || ""}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Ex.: Oficina Mecânica Silva"
          />
        </label>
        <label className="field">
          <span>Segmento</span>
          <input
            required
            value={form.segment || ""}
            onChange={(e) => setForm({ ...form, segment: e.target.value })}
            placeholder="Ex.: Oficina mecânica"
          />
        </label>
        <div className="form-grid">
          <label className="field">
            <span>Cidade</span>
            <input
              required
              value={form.city || ""}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
            />
          </label>
          <label className="field">
            <span>UF</span>
            <input
              required
              maxLength={2}
              value={form.state || ""}
              onChange={(e) => setForm({ ...form, state: e.target.value.toUpperCase() })}
            />
          </label>
        </div>
        <div className="form-grid">
          <label className="field">
            <span>Telefone / WhatsApp</span>
            <input
              value={form.phone || ""}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="(13) 99999-9999"
            />
          </label>
          <label className="field">
            <span>Website</span>
            <input
              value={form.website || ""}
              onChange={(e) => setForm({ ...form, website: e.target.value })}
              placeholder="https://exemplo.com.br"
            />
          </label>
        </div>
        <button className="primary full" disabled={busy}>
          {busy ? "Adicionando…" : "Adicionar ao pipeline"}
        </button>
      </form>
    </div>
  );
}
