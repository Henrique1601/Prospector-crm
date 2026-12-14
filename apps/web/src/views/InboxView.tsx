import { useMemo, useState } from "react";
import { CalendarPlus, ExternalLink, Inbox, MessageCircle, Send, UserCheck } from "lucide-react";
import { api } from "../api";
import type { Lead, Stage } from "../types";
import { buildLeadWhatsAppUrl } from "../whatsappUtils";

interface InboxViewProps {
  leads: Lead[];
  onSelectLead: (lead: Lead) => void;
  onChanged: (lead: Lead) => void;
}

export function InboxView({ leads, onSelectLead, onChanged }: InboxViewProps) {
  const repliedLeads = useMemo(() => {
    return leads
      .filter((l) => l.stage === "replied" || l.interactions?.some((i) => i.type === "reply"))
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  }, [leads]);

  const [activeLeadId, setActiveLeadId] = useState<string | null>(() => repliedLeads[0]?.id || null);
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const activeLead = useMemo(() => {
    return repliedLeads.find((l) => l.id === activeLeadId) || repliedLeads[0] || null;
  }, [repliedLeads, activeLeadId]);

  const handleSendEvolution = async () => {
    if (!activeLead || !replyText.trim()) return;
    setSending(true);
    setStatusNotice(null);
    try {
      const res = await api.sendWhatsapp(activeLead.id, replyText.trim(), "inbox_reply");
      onChanged(res.lead);
      setReplyText("");
      setStatusNotice({ type: "ok", text: "Resposta enviada pela Evolution API!" });
    } catch (err) {
      setStatusNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Erro ao enviar resposta pela Evolution API."
      });
    } finally {
      setSending(false);
    }
  };

  const handleMoveStage = async (leadId: string, stage: Stage) => {
    try {
      const updated = await api.stage(leadId, stage);
      onChanged(updated);
      setStatusNotice({ type: "ok", text: "Estágio atualizado com sucesso!" });
    } catch (err) {
      setStatusNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Erro ao atualizar estágio."
      });
    }
  };

  if (repliedLeads.length === 0) {
    return (
      <div className="view-container">
        <div className="inbox-empty-state double-bezel-inner">
          <Inbox size={36} className="text-teal" />
          <h3>Nenhuma resposta pendente na caixa</h3>
          <p>
            Quando um cliente responder no WhatsApp (pelo Workflow 02 ou pelo Radar de Respostas Workflow 06), ele aparecerá aqui para atendimento rápido.
          </p>
        </div>
      </div>
    );
  }

  const waUrl = activeLead ? buildLeadWhatsAppUrl(activeLead, replyText || undefined) : null;

  return (
    <div className="view-container inbox-page-view">
      <div className="inbox-split-grid">
        {/* Lista de Leads que Responderam */}
        <aside className="inbox-threads-list" aria-label="Conversas recebidas">
          <div className="inbox-list-header">
            <span className="eyebrow">Respostas Recebidas</span>
            <strong>{repliedLeads.length} conversa{repliedLeads.length > 1 ? "s" : ""}</strong>
          </div>
          <div className="inbox-threads-scroll">
            {repliedLeads.map((lead) => {
              const lastReply = lead.interactions?.find((i) => i.type === "reply") || lead.interactions?.[0];
              const isActive = activeLead?.id === lead.id;
              return (
                <button
                  key={lead.id}
                  type="button"
                  className={`inbox-thread-item ${isActive ? "active" : ""}`}
                  onClick={() => {
                    setActiveLeadId(lead.id);
                    setStatusNotice(null);
                  }}
                >
                  <div className="inbox-thread-top">
                    <strong>{lead.name}</strong>
                    <span className={`stage stage-${lead.stage}`}>{lead.stage === "replied" ? "Respondeu" : lead.stage}</span>
                  </div>
                  <small className="inbox-thread-meta">{lead.segment} · {lead.city}</small>
                  {lastReply && (
                    <p className="inbox-thread-preview">{lastReply.content}</p>
                  )}
                </button>
              );
            })}
          </div>
        </aside>

        {/* Painel da Conversa Selecionada */}
        {activeLead && (
          <section className="inbox-conversation-pane">
            <div className="inbox-pane-header">
              <div>
                <span className="eyebrow">{activeLead.segment} · {activeLead.city}/{activeLead.state}</span>
                <h2>{activeLead.name}</h2>
                <small>{activeLead.phone || "Sem telefone"}</small>
              </div>
              <div className="inbox-pane-actions">
                <button
                  type="button"
                  className="secondary btn-sm"
                  onClick={() => handleMoveStage(activeLead.id, "meeting")}
                >
                  <CalendarPlus size={14} />
                  <span>Agendar Reunião</span>
                </button>
                <button
                  type="button"
                  className="secondary btn-sm"
                  onClick={() => onSelectLead(activeLead)}
                >
                  <UserCheck size={14} />
                  <span>Abrir Ficha Completa</span>
                </button>
              </div>
            </div>

            <div className="inbox-messages-history">
              {activeLead.interactions.length === 0 ? (
                <p className="muted">Nenhuma interação registrada ainda.</p>
              ) : (
                activeLead.interactions.map((item) => (
                  <div key={item.id} className={`inbox-msg-bubble ${item.type === "reply" ? "incoming" : "outgoing"}`}>
                    <div className="inbox-msg-meta">
                      <strong>{item.type === "reply" ? activeLead.name : "Você / CRM"}</strong>
                      <span>{new Date(item.createdAt).toLocaleString("pt-BR")}</span>
                    </div>
                    <p>{item.content}</p>
                  </div>
                ))
              )}
            </div>

            <div className="inbox-composer">
              {statusNotice && (
                <div className={`evo-send-feedback ${statusNotice.type}`} style={{ marginBottom: "8px" }}>
                  {statusNotice.text}
                </div>
              )}
              <textarea
                rows={3}
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder={`Escreva uma resposta rápida para ${activeLead.name}…`}
              />
              <div className="inbox-composer-actions">
                {waUrl && (
                  <a href={waUrl} target="_blank" rel="noreferrer" className="secondary btn-sm">
                    <MessageCircle size={14} />
                    <span>Abrir no WhatsApp</span>
                    <ExternalLink size={12} />
                  </a>
                )}
                <button
                  type="button"
                  className="primary btn-sm"
                  disabled={sending || !replyText.trim()}
                  onClick={handleSendEvolution}
                >
                  <Send size={14} />
                  <span>{sending ? "Enviando…" : "Enviar via Evolution API"}</span>
                </button>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
