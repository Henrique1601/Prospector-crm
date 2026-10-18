import type { Lead } from "./types";

/**
 * Constrói o link oficial do WhatsApp (wa.me) com a mensagem personalizada pronta para envio humano.
 * Prioriza abordagem de 'invisible_loss' (perda invisível), depois 'curiosity', depois 'suggestedMessage'.
 */
export function buildLeadWhatsAppUrl(lead: Lead, customMessage?: string): string | undefined {
  const message =
    customMessage ||
    lead.suggestedMessages?.invisible_loss ||
    lead.suggestedMessages?.curiosity ||
    lead.suggestedMessage ||
    `Olá! Tudo bem? Vi a presença da ${lead.name} no Google e gostaria de apresentar uma oportunidade rápida de presença digital.`;

  const cleanDigits = (lead.phone || "").replace(/\D/g, "");
  if (cleanDigits) {
    const ddi = cleanDigits.length <= 11 ? "55" : "";
    return `https://wa.me/${ddi}${cleanDigits}?text=${encodeURIComponent(message)}`;
  }

  if (lead.whatsappUrl) {
    const separator = lead.whatsappUrl.includes("?") ? "&" : "?";
    return `${lead.whatsappUrl}${separator}text=${encodeURIComponent(message)}`;
  }

  return undefined;
}
