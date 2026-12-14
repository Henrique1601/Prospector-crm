import { Router } from "express";
import { readStore, writeStore } from "../store.js";

export const proposalsRouter = Router();

proposalsRouter.get("/proposals/:id/public", async (req, res) => {
  const store = await readStore();
  const lead = store.leads.find((item) => item.id === req.params.id);
  if (!lead) return res.status(404).json({ message: "Lead não encontrado" });

  res.json({
    proposalId: `PROP-${lead.id.substring(0, 8).toUpperCase()}`,
    createdAt: new Date().toISOString(),
    developer: {
      name: "Henrique Bezerra dos Santos",
      role: "Desenvolvedor Web Full-Stack",
      portfolio: "https://bezerraportifolio.netlify.app/",
      whatsapp: "(13) 99138-3222",
      email: "henriquebs1601@gmail.com",
      linkedin: "www.linkedin.com/in/henriquebezerra-dev"
    },
    client: {
      name: lead.name,
      segment: lead.segment,
      city: lead.city,
      state: lead.state,
      phone: lead.phone,
      website: lead.website,
      digitalPresence: lead.digitalPresence,
      opportunity: lead.opportunity
    },
    scope: [
      "Landing Page Ultra-rápida (carregamento < 1.5s)",
      "Botão flutuante de WhatsApp com mensagem pré-formatada",
      "Otimização SEO Local para Google e Google Maps",
      "Design 100% responsivo para celulares e computadores",
      "Certificado de Segurança SSL (HTTPS)",
      "Hospedagem inclusa por 12 meses",
      "Treinamento e suporte direto com Henrique"
    ],
    pricing: {
      oneTimePrice: 1800,
      installments: "3x de R$ 600 sem juros ou 5% à vista (R$ 1.710)",
      deliveryTimeDays: 7
    },
    approvalWhatsappUrl: `https://wa.me/5513991383222?text=${encodeURIComponent(`Olá Henrique! Vi a proposta comercial online da ${lead.name} e gostaria de aprovar o projeto do site!`)}`
  });
});

proposalsRouter.post("/proposals/:id/approve", async (req, res) => {
  const store = await readStore();
  const lead = store.leads.find((item) => item.id === req.params.id);
  if (!lead) return res.status(404).json({ message: "Lead não encontrado" });

  if (["new", "analyzed", "contacted", "replied", "meeting"].includes(lead.stage)) {
    lead.stage = "proposal";
  }
  lead.interactions.unshift({
    id: crypto.randomUUID(),
    type: "reply",
    content: "Cliente clicou em Aprovar Proposta Comercial na página pública (?proposta=).",
    createdAt: new Date().toISOString()
  });
  lead.updatedAt = new Date().toISOString();
  await writeStore(store);

  res.json({
    success: true,
    proposalId: `PROP-${lead.id.substring(0, 8).toUpperCase()}`,
    stage: lead.stage
  });
});
