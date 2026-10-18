import { describe, expect, it } from "vitest";
import type { Lead } from "./types";
import { buildLeadWhatsAppUrl } from "./whatsappUtils";

const baseLead: Lead = {
  id: "lead-test-1",
  name: "Padaria Gonzaga Gourmet",
  segment: "Padaria",
  city: "Santos",
  state: "SP",
  address: "Av. Ana Costa, 400 - Gonzaga, Santos - SP",
  stage: "new",
  score: 85,
  priority: "high",
  siteStatus: "none",
  digitalPresence: "low",
  sources: [],
  interactions: [],
  createdAt: "2026-10-18T10:00:00.000Z",
  updatedAt: "2026-10-18T10:00:00.000Z"
};

describe("buildLeadWhatsAppUrl", () => {
  it("retorna undefined quando lead não tem telefone nem whatsappUrl", () => {
    const url = buildLeadWhatsAppUrl(baseLead);
    expect(url).toBeUndefined();
  });

  it("gera URL com DDI 55 e mensagem padrão de alto impacto", () => {
    const leadWithPhone: Lead = {
      ...baseLead,
      phone: "(13) 99123-4567",
      hasWhatsapp: true
    };
    const url = buildLeadWhatsAppUrl(leadWithPhone);
    expect(url).toBeDefined();
    expect(url).toContain("https://wa.me/5513991234567");
    expect(url).toContain("text=");
    expect(url).toContain(encodeURIComponent("Padaria Gonzaga Gourmet"));
  });

  it("prioriza mensagem de perda invisível (invisible_loss) quando disponível", () => {
    const leadWithMsgs: Lead = {
      ...baseLead,
      phone: "13988887777",
      suggestedMessages: {
        curiosity: "Curiosidade sobre padarias no Gonzaga",
        invisible_loss: "Você sabia que perde cerca de 40 pedidos por semana sem cardápio online?",
        portfolio: "Veja meu portfólio"
      }
    };
    const url = buildLeadWhatsAppUrl(leadWithMsgs);
    expect(url).toBeDefined();
    expect(url).toContain(encodeURIComponent("Você sabia que perde cerca de 40 pedidos por semana sem cardápio online?"));
  });

  it("aceita mensagem personalizada customizada", () => {
    const leadWithPhone: Lead = {
      ...baseLead,
      phone: "13999990000"
    };
    const customMsg = "Olá Henrique! Quero agendar uma demonstração.";
    const url = buildLeadWhatsAppUrl(leadWithPhone, customMsg);
    expect(url).toContain(encodeURIComponent(customMsg));
  });

  it("aproveita whatsappUrl existente quando o lead já possui link formatado", () => {
    const leadWithWaUrl: Lead = {
      ...baseLead,
      whatsappUrl: "https://wa.me/5513977776666"
    };
    const url = buildLeadWhatsAppUrl(leadWithWaUrl);
    expect(url).toBeDefined();
    expect(url).toContain("https://wa.me/5513977776666?text=");
  });
});
