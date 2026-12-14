import "dotenv/config";
import cors from "cors";
import express from "express";
import { z } from "zod";
import { analyzeWithAi, demoBrief, generateDemoPackage, localAnalysis } from "./ai.js";
import { fetchNotionDatabase, parseCsvToLeads } from "./importers.js";
import { isValidIntegrationToken } from "./integration.js";
import { ingestLeads, ingestLeadsInput } from "./lead-ingestion.js";
import { classifyWebsite, detectWhatsappAndPhone, resolveLeadWhatsapp, resolveMultipleMapsLinks } from "./maps.js";
import { handleMcpRequest } from "./mcp.js";
import { discoverProspectingLeads } from "./prospecting.js";
import { generateScraperQueries, liveScrapeGoogleMaps, parseGoogleMapsScraperInput } from "./scraper.js";
import { readStore, writeStore } from "./store.js";
import { stages, type ApproachConversionStats, type AutomationRunLog, type CityConversionStats, type ConversionAnalytics, type DemoVersion, type Lead, type SegmentConversionStats } from "./types.js";

const app = express();
app.use(cors());

app.all("/api/mcp", async (req, res) => {
  const configuredKey = process.env.INTEGRATION_API_KEY;
  if (!configuredKey) {
    return res.status(503).json({ message: "Integração MCP não configurada" });
  }
  if (!isValidIntegrationToken(req.headers.authorization, configuredKey)) {
    return res.status(401).json({ message: "Bearer token inválido ou ausente" });
  }
  return handleMcpRequest(req, res);
});

app.use(express.json({ limit: "5mb" }));

app.get("/api/auth/status", (_req, res) => {
  res.json({ protected: Boolean(process.env.CRM_ACCESS_TOKEN) });
});

app.post("/api/auth/verify", (req, res) => {
  const configuredToken = process.env.CRM_ACCESS_TOKEN;
  if (!configuredToken) return res.json({ ok: true, protected: false });
  const { token } = z.object({ token: z.string().min(1) }).parse(req.body || {});
  if (!isValidIntegrationToken(`Bearer ${token}`, configuredToken)) {
    return res.status(401).json({ ok: false, message: "Chave de acesso inválida" });
  }
  return res.json({ ok: true, protected: true });
});

app.use("/api", (req, res, next) => {
  const configuredToken = process.env.CRM_ACCESS_TOKEN;
  if (!configuredToken) return next();

  const publicPaths = ["/health", "/auth/status", "/auth/verify", "/mcp", "/integrations/leads", "/webhooks/lead"];
  if (publicPaths.some((p) => req.path === p) || /^\/proposals\/[^/]+\/(public|approve)$/.test(req.path)) {
    return next();
  }

  const headerToken = req.headers["x-crm-token"]
    ? `Bearer ${String(req.headers["x-crm-token"])}`
    : req.headers.authorization;

  if (!isValidIntegrationToken(headerToken, configuredToken)) {
    return res.status(401).json({ message: "Autenticação necessária para acessar o CRM." });
  }
  return next();
});

app.get("/api/health", (_req, res) => res.json({
  ok: true,
  ai: Boolean(process.env.AISA_API_KEY),
  mode: process.env.AISA_API_KEY ? "aisa" : "local",
  storage: process.env.DATABASE_URL ? "neon" : process.env.VERCEL ? "temporary" : "local-file",
  googleMaps: Boolean(process.env.GOOGLE_MAPS_API_KEY),
  notion: Boolean(process.env.NOTION_API_KEY && process.env.NOTION_DATABASE_ID)
}));

app.get("/api/notion/status", (_req, res) => {
  res.json({
    configured: Boolean(process.env.NOTION_API_KEY && process.env.NOTION_DATABASE_ID),
    hasKey: Boolean(process.env.NOTION_API_KEY),
    hasDatabaseId: Boolean(process.env.NOTION_DATABASE_ID)
  });
});

app.get("/api/mcp/status", async (_req, res) => {
  const configuredKey = process.env.INTEGRATION_API_KEY;
  const store = await readStore();
  const mcpLeads = store.leads.filter((l) =>
    l.sources?.some((s) => s.toLowerCase().includes("mcp") || s.toLowerCase().includes("integração") || s.toLowerCase().includes("integracao")) ||
    l.interactions?.some((i) => i.content.toLowerCase().includes("mcp") || i.content.toLowerCase().includes("integração") || i.content.toLowerCase().includes("integracao"))
  );

  res.json({
    configured: Boolean(configuredKey),
    keyPrefix: configuredKey ? `${configuredKey.slice(0, 4)}...${configuredKey.slice(-4)}` : null,
    serverName: "prospector-crm",
    version: "1.0.0",
    transport: "Streamable HTTP (JSON-RPC 2.0)",
    endpoint: "/api/mcp",
    ingestionEndpoint: "/api/integrations/leads",
    tools: [
      {
        name: "list_leads",
        title: "Listar leads do CRM",
        description: "Consulta leads já cadastrados para acompanhar o funil e evitar duplicidades.",
        readOnly: true,
        parameters: ["query (opcional)", "stage (opcional)", "limit (padrão: 25)"]
      },
      {
        name: "create_leads",
        title: "Cadastrar leads no CRM",
        description: "Cadastra de 1 a 25 leads e ignora duplicidades por Maps, telefone ou nome e cidade.",
        readOnly: false,
        parameters: ["leads (array de 1 a 25 leads)", "autoAnalyze (booleano, padrão: false)"]
      }
    ],
    stats: {
      totalLeads: store.leads.length,
      mcpLeadsCount: mcpLeads.length,
      recentMcpLeads: mcpLeads.slice(0, 10).map((l) => ({
        id: l.id,
        name: l.name,
        segment: l.segment,
        city: l.city,
        stage: l.stage,
        createdAt: l.createdAt
      }))
    }
  });
});

app.post("/api/mcp/test-connection", async (req, res) => {
  const start = performance.now();
  const configuredKey = process.env.INTEGRATION_API_KEY;
  const schema = z.object({ token: z.string().optional() });
  const { token } = schema.parse(req.body || {});

  if (!configuredKey) {
    return res.status(503).json({
      ok: false,
      message: "INTEGRATION_API_KEY não configurada nas variáveis de ambiente do servidor.",
      latencyMs: Math.round(performance.now() - start)
    });
  }

  if (token) {
    const authHeader = token.startsWith("Bearer ") ? token : `Bearer ${token}`;
    if (!isValidIntegrationToken(authHeader, configuredKey)) {
      return res.status(401).json({
        ok: false,
        message: "O token fornecido não confere com a INTEGRATION_API_KEY do servidor.",
        latencyMs: Math.round(performance.now() - start)
      });
    }
  }

  const latencyMs = Math.max(1, Math.round(performance.now() - start));
  res.json({
    ok: true,
    serverName: "prospector-crm",
    version: "1.0.0",
    transport: "Streamable HTTP (JSON-RPC 2.0)",
    endpoint: "/api/mcp",
    latencyMs,
    toolsAvailable: ["list_leads", "create_leads"],
    message: "Conexão MCP operacional e autenticada com sucesso."
  });
});

const AUTOPILOT_ROTATION = [
  { segment: "clinica odontologica", city: "Santos" },
  { segment: "clinica estetica harmonizacao", city: "Santos" },
  { segment: "imobiliaria", city: "Praia Grande" },
  { segment: "oficina mecanica auto center", city: "São Vicente" },
  { segment: "restaurante bistrot", city: "Guarujá" }
];

app.get("/api/automation/logs", async (_req, res) => {
  const store = await readStore();
  res.json(store.automationLogs || []);
});

app.post("/api/automation/logs", async (req, res) => {
  const schema = z.object({
    source: z.enum(["n8n-autopilot", "crm-manual", "n8n-outreach"]).default("n8n-autopilot"),
    status: z.enum(["success", "partial", "error"]).default("success"),
    niche: z.string().default("Geral"),
    city: z.string().default("Baixada Santista"),
    discovered: z.number().int().min(0).default(0),
    created: z.number().int().min(0).default(0),
    duplicates: z.number().int().min(0).default(0),
    analyzed: z.number().int().min(0).default(0),
    sent: z.number().int().min(0).default(0),
    summary: z.string().min(1),
    details: z.array(z.string()).optional()
  });
  const parsed = schema.parse(req.body || {});
  const store = await readStore();
  const entry: AutomationRunLog = {
    id: crypto.randomUUID(),
    ...parsed,
    createdAt: new Date().toISOString()
  };
  store.automationLogs = [entry, ...(store.automationLogs || [])].slice(0, 50);
  await writeStore(store);
  res.status(201).json(entry);
});

app.post("/api/automation/autopilot", async (req, res) => {
  const schema = z.object({
    segment: z.string().optional(),
    city: z.string().optional(),
    count: z.number().int().min(1).max(15).default(5),
    source: z.enum(["n8n-autopilot", "crm-manual"]).default("crm-manual")
  });
  const input = schema.parse(req.body || {});
  const storeInitial = await readStore();

  const rotationIndex = (storeInitial.automationLogs?.length || 0) % AUTOPILOT_ROTATION.length;
  const fallbackTarget = AUTOPILOT_ROTATION[rotationIndex] ?? { segment: "clinica odontologica", city: "Santos" };
  const segment = input.segment?.trim() || fallbackTarget.segment;
  const city = input.city?.trim() || fallbackTarget.city;

  const discoveredList = await discoverProspectingLeads({
    segment,
    city,
    state: "SP",
    count: input.count
  });

  const nonDuplicatePayloads = discoveredList
    .filter((d) => !d.isDuplicate)
    .map((d) => ({
      name: d.name,
      segment: d.segment,
      city: d.city,
      state: d.state,
      address: d.address,
      mapsUrl: d.mapsUrl,
      website: d.website,
      phone: d.phone,
      whatsappUrl: d.whatsappUrl,
      hasWhatsapp: d.hasWhatsapp,
      siteStatus: d.siteStatus,
      digitalPresence: d.digitalPresence,
      opportunity: d.opportunity,
      suggestedMessage: d.suggestedMessage,
      sources: [`Piloto Automático (${input.source})`]
    }));

  const ingestion = nonDuplicatePayloads.length > 0
    ? await ingestLeads({ leads: nonDuplicatePayloads, autoAnalyze: true })
    : { success: true as const, created: 0, skipped: 0, leads: [] as Lead[], duplicates: [] as Array<{ name: string; duplicateId: string; reason: string }> };

  const store = await readStore();

  // Analisa eventuais leads "new" pendentes além dos recém-criados (até 10 por rodada)
  const extraNew = store.leads.filter((l) => l.stage === "new").slice(0, 10);
  const details: string[] = ingestion.leads.map(
    (l) => `Criado & Analisado: ${l.name} (${l.city}) · Score ${l.score}/100`
  );
  for (const lead of extraNew) {
    const analysis = await analyzeWithAi(lead);
    Object.assign(lead, analysis);
    lead.stage = "analyzed";
    lead.analyzedAt = new Date().toISOString();
    lead.updatedAt = new Date().toISOString();
    lead.interactions.unshift({
      id: crypto.randomUUID(),
      type: "note",
      content: `[Piloto Automático] Lead analisado com IA (Score ${lead.score}/100).`,
      createdAt: new Date().toISOString()
    });
    details.push(`Analisado: ${lead.name} (${lead.city}) · Score ${lead.score}/100`);
  }

  const contactedPhones = new Set<string>();
  for (const l of store.leads) {
    const wasContacted = !["new", "analyzed"].includes(l.stage) || l.interactions?.some((i) => i.type === "whatsapp");
    if (wasContacted) {
      const d = (l.phone || l.whatsappUrl || "").replace(/\D/g, "").slice(-8);
      if (d.length >= 8) contactedPhones.add(d);
    }
  }

  const seenQueuePhones = new Set<string>();
  const readyToSendLeads = store.leads
    .filter((l) => {
      if (l.stage !== "analyzed" || !l.hasWhatsapp || !(l.phone || l.whatsappUrl)) return false;
      const hasOptOut = l.interactions?.some((i) =>
        /não tenho interesse|nao tenho interesse|parar|remover|opt-out/i.test(i.content)
      );
      const alreadyMessaged = l.interactions?.some((i) => i.type === "whatsapp");
      const last8 = (l.phone || l.whatsappUrl || "").replace(/\D/g, "").slice(-8);
      if (!last8 || contactedPhones.has(last8) || seenQueuePhones.has(last8)) return false;
      seenQueuePhones.add(last8);
      return !hasOptOut && !alreadyMessaged;
    })
    .slice(0, 15);

  const duplicatesCount = discoveredList.filter((d) => d.isDuplicate).length + ingestion.skipped;
  const analyzedCount = ingestion.leads.length + extraNew.length;
  const runLog: AutomationRunLog = {
    id: crypto.randomUUID(),
    source: input.source,
    status: "success",
    niche: segment,
    city,
    discovered: discoveredList.length,
    created: ingestion.created,
    duplicates: duplicatesCount,
    analyzed: analyzedCount,
    sent: 0,
    summary: `Busca em ${city} (${segment}): ${discoveredList.length} encontradas, ${ingestion.created} novas salvas, ${analyzedCount} analisadas pela IA e ${readyToSendLeads.length} prontas para WhatsApp.`,
    details,
    createdAt: new Date().toISOString()
  };

  store.automationLogs = [runLog, ...(store.automationLogs || [])].slice(0, 50);
  await writeStore(store);

  res.json({
    success: true,
    runLog,
    readyToSendLeads
  });
});

app.get("/api/leads", async (req, res) => {
  const store = await readStore();
  const query = String(req.query.q || req.query.query || "").toLowerCase();
  const phoneParam = req.query.phone ? String(req.query.phone).replace(/\D/g, "") : "";
  const stage = String(req.query.stage || "all");
  const leads = store.leads.filter((lead) => {
    const matchesStage = stage === "all" || lead.stage === stage;
    if (!matchesStage) return false;

    if (phoneParam) {
      const cleanLeadPhone = (lead.phone || "").replace(/\D/g, "");
      const cleanWaUrl = (lead.whatsappUrl || "").replace(/\D/g, "");
      const last8Param = phoneParam.length >= 8 ? phoneParam.slice(-8) : "";
      const matchesPhone =
        (cleanLeadPhone &&
          (cleanLeadPhone.includes(phoneParam) ||
            phoneParam.includes(cleanLeadPhone) ||
            (last8Param && cleanLeadPhone.endsWith(last8Param)))) ||
        (cleanWaUrl &&
          (cleanWaUrl.includes(phoneParam) ||
            phoneParam.includes(cleanWaUrl) ||
            (last8Param && cleanWaUrl.endsWith(last8Param))));
      if (matchesPhone) return true;
    }

    if (!query) return !phoneParam;

    const searchable = `${lead.name} ${lead.segment} ${lead.city} ${lead.phone || ""}`.toLowerCase();
    const cleanNumbersQuery = query.replace(/\D/g, "");
    if (cleanNumbersQuery.length >= 8) {
      const cleanLeadPhone = (lead.phone || "").replace(/\D/g, "");
      const cleanWaUrl = (lead.whatsappUrl || "").replace(/\D/g, "");
      if (
        (cleanLeadPhone && cleanLeadPhone.includes(cleanNumbersQuery)) ||
        (cleanWaUrl && cleanWaUrl.includes(cleanNumbersQuery))
      ) {
        return true;
      }
    }
    return searchable.includes(query);
  });
  res.json(leads.sort((a, b) => b.score - a.score));
});

app.patch("/api/leads/:id/stage", async (req, res) => {
  const schema = z.object({ stage: z.enum(stages) });
  const { stage } = schema.parse(req.body);
  const store = await readStore();
  const lead = store.leads.find((item) => item.id === req.params.id);
  if (!lead) return res.status(404).json({ message: "Lead não encontrado" });
  lead.stage = stage;
  lead.updatedAt = new Date().toISOString();
  await writeStore(store);
  res.json(lead);
});

app.post("/api/leads/bulk-stage", async (req, res) => {
  const schema = z.object({
    ids: z.array(z.string().min(1)).min(1).max(100),
    stage: z.enum(stages)
  });
  const { ids, stage } = schema.parse(req.body);
  const store = await readStore();
  const idSet = new Set(ids);
  const now = new Date().toISOString();
  let updatedCount = 0;

  for (const lead of store.leads) {
    if (idSet.has(lead.id)) {
      lead.stage = stage;
      lead.updatedAt = now;
      updatedCount++;
    }
  }

  await writeStore(store);
  res.json({ success: true, updatedCount, stage });
});

app.get("/api/leads/export/csv", async (_req, res) => {
  const store = await readStore();
  const headers = [
    "Nome",
    "Segmento",
    "Cidade",
    "UF",
    "Endereço",
    "Telefone",
    "WhatsApp",
    "Tem WhatsApp",
    "Site",
    "Status do Site",
    "Estágio",
    "Score",
    "Prioridade",
    "Próxima Ação",
    "Próximo Follow-up",
    "URL Demonstração",
    "Criado Em"
  ];

  const escapeCsv = (val: unknown) => {
    if (val === null || val === undefined) return "";
    const str = String(val);
    if (str.includes(";") || str.includes('"') || str.includes("\n") || str.includes("\r")) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = store.leads.map((l) => [
    l.name,
    l.segment,
    l.city,
    l.state,
    l.address || "",
    l.phone || "",
    l.whatsappUrl || "",
    l.hasWhatsapp ? "Sim" : "Não",
    l.website || "",
    l.siteStatus,
    l.stage,
    l.score,
    l.priority,
    l.nextAction || "",
    l.nextFollowUp || "",
    l.demoUrl || "",
    l.createdAt ? new Date(l.createdAt).toLocaleDateString("pt-BR") : ""
  ]);

  const csvContent = "\uFEFF" + [
    headers.map(escapeCsv).join(";"),
    ...rows.map((row) => row.map(escapeCsv).join(";"))
  ].join("\r\n");

  res.setHeader("Content-Disposition", 'attachment; filename="prospector-leads.csv"');
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.send(csvContent);
});

app.get("/api/dashboard", async (_req, res) => {
  const { leads } = await readStore();
  const count = (stage: Lead["stage"]) => leads.filter((lead) => lead.stage === stage).length;
  const contacted = leads.filter((lead) => !["new", "analyzed"].includes(lead.stage)).length;
  const replies = leads.filter((lead) => ["replied", "meeting", "proposal", "won"].includes(lead.stage)).length;
  res.json({ total: leads.length, highPriority: leads.filter((lead) => ["high", "urgent"].includes(lead.priority)).length, contacted, replies, won: count("won"), responseRate: contacted ? Math.round((replies / contacted) * 100) : 0, stages: Object.fromEntries(stages.map((item) => [item, count(item)])) });
});

app.get("/api/analytics/conversion", async (_req, res) => {
  const { leads } = await readStore();
  const totalLeads = leads.length;
  const contactedLeads = leads.filter((l) => !["new", "analyzed"].includes(l.stage)).length;
  const repliesCount = leads.filter((l) => ["replied", "meeting", "proposal", "won"].includes(l.stage)).length;
  const proposalsCount = leads.filter((l) => ["proposal", "won"].includes(l.stage)).length;
  const wonCount = leads.filter((l) => l.stage === "won").length;
  const lostCount = leads.filter((l) => l.stage === "lost").length;

  const overallWinRate = totalLeads > 0 ? Math.round((wonCount / totalLeads) * 100) : 0;
  const contactToReplyRate = contactedLeads > 0 ? Math.round((repliesCount / contactedLeads) * 100) : 0;
  const replyToProposalRate = repliesCount > 0 ? Math.round((proposalsCount / repliesCount) * 100) : 0;
  const proposalToWonRate = proposalsCount > 0 ? Math.round((wonCount / proposalsCount) * 100) : 0;

  // Breakdown por Cidade
  const cityMap = new Map<string, Lead[]>();
  for (const lead of leads) {
    const city = lead.city || "Outra";
    if (!cityMap.has(city)) cityMap.set(city, []);
    cityMap.get(city)!.push(lead);
  }

  const cities: CityConversionStats[] = Array.from(cityMap.entries()).map(([city, list]) => {
    const total = list.length;
    const contacted = list.filter((l) => !["new", "analyzed"].includes(l.stage)).length;
    const replies = list.filter((l) => ["replied", "meeting", "proposal", "won"].includes(l.stage)).length;
    const won = list.filter((l) => l.stage === "won").length;
    return {
      city,
      total,
      contacted,
      replies,
      won,
      responseRate: contacted > 0 ? Math.round((replies / contacted) * 100) : 0,
      winRate: total > 0 ? Math.round((won / total) * 100) : 0
    };
  }).sort((a, b) => b.total - a.total);

  // Breakdown por Segmento
  const segmentMap = new Map<string, Lead[]>();
  for (const lead of leads) {
    const segment = lead.segment || "Geral";
    if (!segmentMap.has(segment)) segmentMap.set(segment, []);
    segmentMap.get(segment)!.push(lead);
  }

  const segments: SegmentConversionStats[] = Array.from(segmentMap.entries()).map(([segment, list]) => {
    const total = list.length;
    const contacted = list.filter((l) => !["new", "analyzed"].includes(l.stage)).length;
    const replies = list.filter((l) => ["replied", "meeting", "proposal", "won"].includes(l.stage)).length;
    const won = list.filter((l) => l.stage === "won").length;
    return {
      segment,
      total,
      contacted,
      replies,
      won,
      responseRate: contacted > 0 ? Math.round((replies / contacted) * 100) : 0,
      winRate: total > 0 ? Math.round((won / total) * 100) : 0
    };
  }).sort((a, b) => b.total - a.total);

  // Breakdown por Tipo de Abordagem (Teste A/B)
  const approachMap = new Map<string, Lead[]>();
  for (const lead of leads) {
    if (["new", "analyzed"].includes(lead.stage) && !lead.lastApproachType) continue;
    const approach = lead.lastApproachType || "direct";
    if (!approachMap.has(approach)) approachMap.set(approach, []);
    approachMap.get(approach)!.push(lead);
  }

  const approachStats: ApproachConversionStats[] = Array.from(approachMap.entries()).map(([approach, list]) => {
    const total = list.length;
    const replies = list.filter((l) => ["replied", "meeting", "proposal", "won"].includes(l.stage)).length;
    const won = list.filter((l) => l.stage === "won").length;
    return {
      approach,
      total,
      replies,
      won,
      responseRate: total > 0 ? Math.round((replies / total) * 100) : 0
    };
  }).sort((a, b) => b.responseRate - a.responseRate || b.total - a.total);

  const analytics: ConversionAnalytics = {
    totalLeads,
    contactedLeads,
    repliesCount,
    proposalsCount,
    wonCount,
    lostCount,
    overallWinRate,
    contactToReplyRate,
    replyToProposalRate,
    proposalToWonRate,
    cities,
    segments,
    approachStats
  };

  res.json(analytics);
});

app.post("/api/leads/resolve-maps", async (req, res) => {
  const schema = z.object({
    urls: z.array(z.string()).optional(),
    url: z.string().optional()
  });
  const input = schema.parse(req.body);
  const rawUrls = input.urls || (input.url ? [input.url] : []);
  if (!rawUrls.length) return res.status(400).json({ message: "Nenhum link fornecido" });

  const store = await readStore();
  const results = await resolveMultipleMapsLinks(rawUrls, store.leads);
  res.json(results);
});

app.post("/api/leads/preview/csv", async (req, res) => {
  const schema = z.object({ content: z.string().min(1) });
  const { content } = schema.parse(req.body);
  const store = await readStore();
  const results = parseCsvToLeads(content, store.leads);
  res.json(results);
});

app.post("/api/leads/preview/notion", async (req, res) => {
  const schema = z.object({
    apiKey: z.string().optional(),
    databaseId: z.string().optional()
  });
  const { apiKey, databaseId } = schema.parse(req.body);
  const store = await readStore();
  const results = await fetchNotionDatabase(apiKey, databaseId, store.leads);
  res.json(results);
});

app.post("/api/scraper/preview", async (req, res) => {
  const schema = z.object({ content: z.string().min(1) });
  const { content } = schema.parse(req.body);
  const store = await readStore();
  const results = parseGoogleMapsScraperInput(content, store.leads);
  res.json(results);
});

app.post("/api/scraper/generate-queries", (req, res) => {
  const schema = z.object({
    niche: z.string().default("clinica odontologica"),
    cities: z.array(z.string()).optional()
  });
  const { niche, cities } = schema.parse(req.body);
  const results = generateScraperQueries(niche, cities);
  res.json(results);
});

app.post("/api/scraper/live", async (req, res) => {
  const schema = z.object({
    query: z.string().min(2),
    city: z.string().default("Santos"),
    count: z.number().int().min(1).max(20).default(10)
  });
  const { query, city, count } = schema.parse(req.body);
  const store = await readStore();
  const results = await liveScrapeGoogleMaps(query, city, count, store.leads);
  res.json(results);
});

app.post("/api/prospecting/ai-discover", async (req, res) => {
  const schema = z.object({
    segment: z.string().min(2),
    city: z.string().min(2),
    state: z.string().default("SP"),
    count: z.number().int().min(1).max(20).default(5)
  });
  const { segment, city, state, count } = schema.parse(req.body);
  const store = await readStore();
  const leads = await discoverProspectingLeads({
    segment,
    city,
    state,
    count,
    existingLeads: store.leads
  });
  res.json({ leads });
});

const leadInput = z.object({
  name: z.string().min(2),
  segment: z.string().min(2),
  city: z.string().min(2),
  state: z.string().default("SP"),
  address: z.string().optional(),
  mapsUrl: z.string().optional(),
  website: z.string().optional(),
  phone: z.string().optional(),
  whatsappUrl: z.string().optional(),
  hasWhatsapp: z.boolean().optional(),
  demoUrl: z.string().optional(),
  siteStatus: z.enum(["unknown", "none", "weak", "good"]).optional(),
  digitalPresence: z.enum(["unknown", "low", "medium", "high"]).optional()
});

app.post("/api/integrations/leads", async (req, res) => {
  const configuredKey = process.env.INTEGRATION_API_KEY;
  if (!configuredKey) {
    return res.status(503).json({ message: "Integração externa não configurada" });
  }
  if (!isValidIntegrationToken(req.headers.authorization, configuredKey)) {
    return res.status(401).json({ message: "Bearer token inválido ou ausente" });
  }

  const input = ingestLeadsInput.parse(req.body);
  const result = await ingestLeads(input);
  return res.status(result.created ? 201 : 200).json(result);
});

app.post("/api/leads", async (req, res) => {
  const input = leadInput.parse(req.body);
  const store = await readStore();
  const now = new Date().toISOString();

  const waResolution = resolveLeadWhatsapp({
    phone: input.phone,
    website: input.website,
    whatsappUrl: input.whatsappUrl,
    hasWhatsapp: input.hasWhatsapp
  });
  const siteInfo = classifyWebsite(input.website);

  const phone = waResolution.phone;
  const whatsappUrl = waResolution.whatsappUrl;
  const hasWhatsapp = waResolution.hasWhatsapp;
  const website = siteInfo.isWhatsappOnly ? undefined : input.website;

  const lead: Lead = {
    id: crypto.randomUUID(),
    name: input.name,
    segment: input.segment,
    city: input.city,
    state: input.state,
    address: input.address,
    mapsUrl: input.mapsUrl,
    website,
    phone,
    whatsappUrl,
    hasWhatsapp,
    stage: "new",
    score: 0,
    priority: "low",
    siteStatus: input.siteStatus || (website ? "good" : "unknown"),
    digitalPresence: input.digitalPresence || (website ? "medium" : "unknown"),
    nextAction: "Pesquisar presença digital",
    sources: input.mapsUrl ? [input.mapsUrl] : [],
    interactions: [],
    demoUrl: input.demoUrl,
    createdAt: now,
    updatedAt: now
  };
  store.leads.push(lead);
  await writeStore(store);
  res.status(201).json(lead);
});

const webhookInput = z.object({
  name: z.string().min(1).optional(),
  empresa: z.string().min(1).optional(),
  nome: z.string().min(1).optional(),
  segment: z.string().optional(),
  segmento: z.string().optional(),
  city: z.string().optional(),
  cidade: z.string().optional(),
  state: z.string().optional(),
  uf: z.string().optional(),
  phone: z.string().optional(),
  telefone: z.string().optional(),
  whatsapp: z.string().optional(),
  website: z.string().optional(),
  site: z.string().optional(),
  message: z.string().optional(),
  mensagem: z.string().optional(),
  source: z.string().optional(),
  origem: z.string().optional()
});

app.post("/api/webhooks/lead", async (req, res) => {
  const configuredToken = process.env.WEBHOOK_TOKEN;
  if (configuredToken) {
    const providedToken = req.headers["x-webhook-token"] || req.query.token;
    if (providedToken !== configuredToken) {
      return res.status(401).json({ message: "Token de webhook inválido ou ausente" });
    }
  }

  const parsed = webhookInput.parse(req.body);
  const name = parsed.name || parsed.empresa || parsed.nome || "Novo Lead Web";
  const segment = parsed.segment || parsed.segmento || "Interessado Geral";
  const city = parsed.city || parsed.cidade || "Santos";
  const state = parsed.state || parsed.uf || "SP";
  const rawPhone = parsed.phone || parsed.telefone || parsed.whatsapp;
  const rawWebsite = parsed.website || parsed.site;
  const message = parsed.message || parsed.mensagem;
  const source = parsed.source || parsed.origem || "Webhook Externo";

  const phoneDetection = detectWhatsappAndPhone(rawPhone, rawWebsite);
  const siteInfo = classifyWebsite(rawWebsite);

  const phone = rawPhone || phoneDetection.phone;
  const whatsappUrl = phoneDetection.whatsappUrl;
  const hasWhatsapp = phoneDetection.hasWhatsapp;
  const website = siteInfo.isWhatsappOnly ? undefined : rawWebsite;

  const now = new Date().toISOString();
  let lead: Lead = {
    id: crypto.randomUUID(),
    name,
    segment,
    city,
    state,
    website,
    phone,
    whatsappUrl,
    hasWhatsapp,
    stage: "new",
    score: 75,
    priority: "high",
    siteStatus: website ? "good" : "none",
    digitalPresence: website ? "medium" : "low",
    nextAction: "Responder lead recebido via webhook",
    sources: [source],
    interactions: message
      ? [{ id: crypto.randomUUID(), type: "note", content: `Mensagem recebida via webhook (${source}): "${message}"`, createdAt: now }]
      : [{ id: crypto.randomUUID(), type: "note", content: `Lead capturado automaticamente via webhook (${source})`, createdAt: now }],
    createdAt: now,
    updatedAt: now
  };

  const aiResult = (await analyzeWithAi(lead)) || localAnalysis(lead);
  lead = {
    ...lead,
    ...aiResult,
    stage: "analyzed",
    analyzedAt: now,
    updatedAt: now
  };

  const store = await readStore();
  store.leads.unshift(lead);
  await writeStore(store);

  res.status(201).json({
    success: true,
    message: "Lead recebido e qualificado com sucesso",
    lead
  });
});

app.post("/api/leads/batch", async (req, res) => {
  const schema = z.object({
    leads: z.array(leadInput.extend({ autoAnalyze: z.boolean().optional() })).min(1),
    autoAnalyze: z.boolean().optional()
  });
  const input = schema.parse(req.body);
  const store = await readStore();
  const now = new Date().toISOString();
  const createdLeads: Lead[] = [];

  for (const item of input.leads) {
    const shouldAnalyze = input.autoAnalyze !== undefined ? input.autoAnalyze : (item.autoAnalyze !== undefined ? item.autoAnalyze : true);
    const waResolution = resolveLeadWhatsapp({
      phone: item.phone,
      website: item.website,
      whatsappUrl: item.whatsappUrl,
      hasWhatsapp: item.hasWhatsapp
    });
    const siteInfo = classifyWebsite(item.website);

    const phone = waResolution.phone;
    const whatsappUrl = waResolution.whatsappUrl;
    const hasWhatsapp = waResolution.hasWhatsapp;
    const website = siteInfo.isWhatsappOnly ? undefined : item.website;

    let lead: Lead = {
      id: crypto.randomUUID(),
      name: item.name,
      segment: item.segment,
      city: item.city,
      state: item.state || "SP",
      address: item.address,
      mapsUrl: item.mapsUrl,
      website,
      phone,
      whatsappUrl,
      hasWhatsapp,
      stage: "new",
      score: 0,
      priority: "low",
      siteStatus: item.siteStatus || (website ? "good" : "unknown"),
      digitalPresence: item.digitalPresence || (website ? "medium" : "unknown"),
      nextAction: "Pesquisar presença digital",
      sources: item.mapsUrl ? [item.mapsUrl] : [],
      interactions: [],
      demoUrl: item.demoUrl,
      createdAt: now,
      updatedAt: now
    };

    if (shouldAnalyze) {
      const result = (await analyzeWithAi(lead)) || localAnalysis(lead);
      lead = {
        ...lead,
        ...result,
        stage: "analyzed",
        analyzedAt: now,
        updatedAt: now
      };
    }

    store.leads.push(lead);
    createdLeads.push(lead);
  }

  await writeStore(store);
  res.status(201).json({ created: createdLeads.length, leads: createdLeads });
});

app.patch("/api/leads/:id", async (req, res) => {
  const store = await readStore();
  const lead = store.leads.find((item) => item.id === req.params.id);
  if (!lead) return res.status(404).json({ message: "Lead não encontrado" });

  const phoneToTest = req.body.phone !== undefined ? req.body.phone : lead.phone;
  const websiteToTest = req.body.website !== undefined ? req.body.website : lead.website;
  const phoneDetection = detectWhatsappAndPhone(phoneToTest, websiteToTest);

  const updates = { ...req.body };
  if (req.body.hasWhatsapp === undefined && phoneDetection.hasWhatsapp) {
    updates.hasWhatsapp = true;
  }
  if (!req.body.whatsappUrl && phoneDetection.whatsappUrl) {
    updates.whatsappUrl = phoneDetection.whatsappUrl;
  }
  if (!req.body.phone && phoneDetection.phone && !lead.phone) {
    updates.phone = phoneDetection.phone;
  }

  Object.assign(lead, updates, { id: lead.id, updatedAt: new Date().toISOString() });
  await writeStore(store);
  res.json(lead);
});

app.post("/api/leads/:id/analyze", async (req, res) => {
  const store = await readStore();
  const lead = store.leads.find((item) => item.id === req.params.id);
  if (!lead) return res.status(404).json({ message: "Lead não encontrado" });
  const result = (await analyzeWithAi(lead)) || localAnalysis(lead);
  Object.assign(lead, result, { stage: "analyzed", analyzedAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
  await writeStore(store);
  res.json(lead);
});

app.post("/api/leads/:id/demo", async (req, res) => {
  const store = await readStore();
  const lead = store.leads.find((item) => item.id === req.params.id);
  if (!lead) return res.status(404).json({ message: "Lead não encontrado" });
  lead.demoBrief = demoBrief(lead);
  lead.updatedAt = new Date().toISOString();
  await writeStore(store);
  res.json(lead);
});

const demoProjectTypeSchema = z.enum(["landing_page", "institutional_site", "catalog", "ecommerce"]);
const demoPrimaryGoalSchema = z.enum(["quotes", "orders", "reservations", "appointments"]);
const demoStatusSchema = z.enum(["briefing", "generating", "review", "ready", "sent", "approved"]);
const demoPlatformSchema = z.enum(["lovable", "v0", "codex", "antigravity_mcp", "anima", "webild", "emergent"]);

app.get("/api/leads/:id/demos", async (req, res) => {
  const store = await readStore();
  const lead = store.leads.find((item) => item.id === req.params.id);
  if (!lead) return res.status(404).json({ message: "Lead não encontrado" });
  res.json(lead.demos || []);
});

app.post("/api/leads/:id/demos/offer", async (req, res) => {
  const store = await readStore();
  const lead = store.leads.find((item) => item.id === req.params.id);
  if (!lead) return res.status(404).json({ message: "Lead não encontrado" });

  lead.demoInterest = "offered";
  lead.demoStatus = "briefing";
  lead.nextAction = "Confirmar interesse na demonstração";
  lead.updatedAt = new Date().toISOString();
  await writeStore(store);
  res.json(lead);
});

app.post("/api/leads/:id/demos/generate", async (req, res) => {
  const schema = z.object({
    projectType: demoProjectTypeSchema,
    primaryGoal: demoPrimaryGoalSchema,
    informationConfirmed: z.literal(true)
  });
  const input = schema.parse(req.body);
  const store = await readStore();
  const lead = store.leads.find((item) => item.id === req.params.id);
  if (!lead) return res.status(404).json({ message: "Lead não encontrado" });
  if (lead.demoInterest !== "accepted") {
    return res.status(409).json({ message: "Registre o aceite do cliente antes de gerar a demonstração" });
  }

  const generated = await generateDemoPackage(lead, input.projectType, input.primaryGoal);
  const now = new Date().toISOString();
  const demos = lead.demos || [];
  const demo: DemoVersion = {
    id: crypto.randomUUID(),
    version: Math.max(0, ...demos.map((item) => item.version)) + 1,
    status: "review",
    projectType: input.projectType,
    primaryGoal: input.primaryGoal,
    informationConfirmed: true,
    strategicSummary: generated.strategicSummary,
    prompt: generated.prompt,
    nextStep: generated.nextStep,
    createdAt: now,
    updatedAt: now
  };

  lead.demos = [demo, ...demos];
  lead.demoProjectType = input.projectType;
  lead.demoPrimaryGoal = input.primaryGoal;
  lead.demoInformationConfirmed = true;
  lead.demoStrategicSummary = generated.strategicSummary;
  lead.demoPrompt = generated.prompt;
  lead.demoBrief = generated.strategicSummary;
  lead.demoStatus = "review";
  lead.suggestedMessages = { ...lead.suggestedMessages, direct: generated.offerMessage };
  lead.nextAction = generated.nextStep;
  lead.updatedAt = now;

  await writeStore(store);
  res.status(201).json(lead);
});

app.patch("/api/leads/:id/demos/:demoId", async (req, res) => {
  const schema = z.object({
    status: demoStatusSchema.optional(),
    previewUrl: z.string().url().or(z.literal("")).optional(),
    platform: demoPlatformSchema.optional(),
    feedback: z.string().max(5000).optional(),
    nextStep: z.string().max(1000).optional(),
    followUpAt: z.string().datetime().optional()
  });
  const input = schema.parse(req.body);
  const store = await readStore();
  const lead = store.leads.find((item) => item.id === req.params.id);
  if (!lead) return res.status(404).json({ message: "Lead não encontrado" });
  const demo = lead.demos?.find((item) => item.id === req.params.demoId);
  if (!demo) return res.status(404).json({ message: "Demonstração não encontrada" });

  Object.assign(demo, input, { updatedAt: new Date().toISOString() });
  lead.demoStatus = demo.status;
  lead.demoUrl = demo.previewUrl || lead.demoUrl;
  if (demo.platform) lead.demoPlatform = demo.platform;
  lead.nextAction = demo.nextStep || lead.nextAction;
  lead.nextFollowUp = demo.followUpAt || lead.nextFollowUp;
  lead.updatedAt = new Date().toISOString();

  await writeStore(store);
  res.json(lead);
});

app.post("/api/leads/:id/audit", async (req, res) => {
  const store = await readStore();
  const lead = store.leads.find((item) => item.id === req.params.id);
  if (!lead) return res.status(404).json({ message: "Lead não encontrado" });

  const hasWebsite = Boolean(lead.website && !lead.website.includes("wa.me"));
  const isWeak = lead.siteStatus === "weak";
  let mobileSpeedScore = !hasWebsite ? 0 : isWeak ? 34 : 78;
  let loadTimeEstimate = !hasWebsite ? "Inexistente" : isWeak ? "4.2s no celular" : "2.1s";
  let hasFloatingWhatsapp = Boolean(lead.hasWhatsapp && hasWebsite && lead.digitalPresence === "high");
  let hasLocalSeo = lead.siteStatus === "good";
  let hasSsl = Boolean(lead.website && lead.website.startsWith("https://"));

  const criticalIssues: string[] = [];
  if (!hasWebsite) {
    criticalIssues.push("Ausência de site próprio: perde clientes qualificados que buscam no Google");
    criticalIssues.push("Dependência de algoritmos de terceiros (Instagram/Facebook)");
    criticalIssues.push("Sem botão flutuante de WhatsApp para contato em 1 clique");
  } else {
    // Verificação HTTP real com timeout curto
    try {
      const targetUrl = lead.website!.startsWith("http") ? lead.website! : `https://${lead.website!}`;
      const started = performance.now();
      const siteRes = await fetch(targetUrl, { signal: AbortSignal.timeout(3500), redirect: "follow" });
      const elapsedMs = Math.round(performance.now() - started);
      hasSsl = siteRes.url.startsWith("https://");
      const html = (await siteRes.text()).slice(0, 80_000).toLowerCase();
      const hasViewport = html.includes("name=\"viewport\"") || html.includes("name='viewport'");
      const hasWaLink = html.includes("wa.me") || html.includes("api.whatsapp.com");
      const hasTitle = /<title>[^<]{3,}<\/title>/.test(html);

      loadTimeEstimate = `${(elapsedMs / 1000).toFixed(1)}s (medido agora)`;
      hasFloatingWhatsapp = hasWaLink;
      hasLocalSeo = hasTitle && hasViewport;
      let computedScore = 92;
      if (!hasSsl) computedScore -= 18;
      if (!hasViewport) computedScore -= 22;
      if (!hasWaLink) computedScore -= 15;
      if (!hasTitle) computedScore -= 10;
      if (elapsedMs > 2500) computedScore -= 20;
      else if (elapsedMs > 1200) computedScore -= 8;
      mobileSpeedScore = Math.max(15, Math.min(98, computedScore));

      if (!hasSsl) criticalIssues.push("Site sem certificado SSL (HTTPS) válido — navegador exibe alerta de insegurança");
      if (!hasViewport) criticalIssues.push("Sem tag viewport responsiva — layout quebra ou fica minúsculo no celular");
      if (!hasWaLink) criticalIssues.push("Nenhum link/botão direto de WhatsApp encontrado no HTML do site");
      if (elapsedMs > 1500) criticalIssues.push(`Tempo de resposta lento (${(elapsedMs / 1000).toFixed(1)}s) — ideal abaixo de 1.5s`);
      if (criticalIssues.length === 0) {
        criticalIssues.push("Site ativo, porém com espaço para melhorar CTA e funil de conversão no WhatsApp");
      }
    } catch {
      if (isWeak) {
        criticalIssues.push("Velocidade no celular lenta (mais de 4 segundos para abrir)");
        criticalIssues.push("Falta de botão flutuante de WhatsApp fixo no rodapé");
        criticalIssues.push("SEO Local fraco: não ranqueia nas buscas principais da Baixada Santista");
      } else {
        criticalIssues.push("Site não respondeu ao teste automático rápido — verificar estabilidade/SSL");
        criticalIssues.push("Oportunidade de landing page ultra-rápida integrada ao WhatsApp");
      }
    }
  }

  const trafficLossEstimate = !hasWebsite
    ? "100% das buscas na internet em Santos/Região vão direto para concorrentes"
    : mobileSpeedScore < 60
    ? "53% dos visitantes no celular abandonam antes do carregamento"
    : "Conversão pode dobrar com CTA direto para WhatsApp e SEO local";

  const cleanFirstName = lead.name.split(" ")[0];
  const auditMessage = !hasWebsite
    ? `Fala ${cleanFirstName}, tudo bem? Analisei a presença online da ${lead.name} em ${lead.city} e notei que vocês ainda não possuem site próprio no Google Maps. Hoje, mais de 80% das pessoas pesquisam no celular antes de contratar ${lead.segment.toLowerCase()}. Sem site com botão direto de WhatsApp, esses clientes acabam fechando com quem já aparece no topo. Montei uma demonstração rápida de como ficaria a presença digital de vocês: leva menos de 1 minuto para ver. Posso te enviar o link?`
    : `Fala ${cleanFirstName}, tudo bem? Fiz um raio-x técnico rápido do site da ${lead.name} e notei que no celular ele leva cerca de ${loadTimeEstimate} para carregar${!hasFloatingWhatsapp ? ", além de não ter botão direto para o WhatsApp" : ""}. Hoje mais de 53% dos clientes em ${lead.city} desistem se o site demorar mais de 3 segundos. Desenvolvo sites ultra-rápidos (abrem em menos de 1.5s) que dobram os contatos no WhatsApp. Posso te mostrar uma demonstração sem compromisso?`;

  res.json({
    leadId: lead.id,
    leadName: lead.name,
    hasWebsite,
    mobileSpeedScore,
    loadTimeEstimate,
    hasFloatingWhatsapp,
    hasLocalSeo,
    hasSsl,
    trafficLossEstimate,
    criticalIssues,
    auditMessage
  });
});

app.post("/api/leads/:id/audio-script", async (req, res) => {
  const store = await readStore();
  const lead = store.leads.find((item) => item.id === req.params.id);
  if (!lead) return res.status(404).json({ message: "Lead não encontrado" });

  const cleanFirstName = lead.name.split(" ")[0];
  const hasSite = Boolean(lead.website && !lead.website.includes("wa.me"));

  const script = hasSite
    ? `[Tom natural e informal, ritmo amigável]
"Fala ${cleanFirstName}, tudo bem? Aqui é o Henrique, desenvolvedor web aqui de Santos.
[Pausa de 1 segundo]
Estava navegando no Google pesquisando sobre ${lead.segment.toLowerCase()} aqui na Baixada Santista e encontrei a ${lead.name}. Achei o trabalho de vocês muito bacana!
[Pausa de 1 segundo]
Só chamo atenção para um detalhe rápido: quando abri o site de vocês pelo celular, ele demorou um pouquinho pra carregar e não vi um botão direto pro WhatsApp. Hoje quase todo mundo desiste se demorar mais de 3 segundos, né?
[Pausa de 1 segundo]
Eu já estruturei um modelo inicial pensado especialmente para vocês, super leve e com botão direto pro seu WhatsApp. Leva menos de 30 segundos pra dar uma olhada. Posso te mandar o link por aqui?"`
    : `[Tom natural e informal, ritmo amigável]
"Fala ${cleanFirstName}, tudo bem? Aqui é o Henrique, desenvolvedor web aqui da Baixada Santista.
[Pausa de 1 segundo]
Estava pesquisando sobre ${lead.segment.toLowerCase()} aqui em ${lead.city} e vi que a ${lead.name} tem uma reputação ótima, mas percebi que vocês ainda não têm um site próprio vinculado no Google Maps.
[Pausa de 1 segundo]
Hoje a grande maioria das pessoas pesquisa direto no celular antes de contratar ou ir até o local, e sem o site elas acabam caindo no concorrente que já tem botão de WhatsApp.
[Pausa de 1 segundo]
Eu já montei uma prévia visual pensada especialmente pra empresa de vocês, leva menos de 30 segundos pra dar uma olhada no celular. Posso te enviar o link sem compromisso?"`;

  res.json({
    leadId: lead.id,
    leadName: lead.name,
    durationSeconds: 28,
    wordsCount: 110,
    hook: "Conexão local + elogio sincero",
    corePitch: "Perda invisível no celular e Google Maps",
    cta: "Permissão para enviar demonstração de 30 segundos",
    script
  });
});

app.get("/api/proposals/:id/public", async (req, res) => {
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

app.post("/api/proposals/:id/approve", async (req, res) => {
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

async function verifyEvolutionWhatsappNumber(rawPhone: string): Promise<{
  configured: boolean;
  exists: boolean;
  verifiedNumber: string;
  jid?: string;
}> {
  const evoUrl = (process.env.EVOLUTION_API_URL || "").replace(/\/$/, "");
  const evoKey = process.env.EVOLUTION_API_KEY || "";
  const evoInstance = process.env.EVOLUTION_INSTANCE || "principal";
  const cleanDigits = rawPhone.replace(/\D/g, "");
  const formatted = cleanDigits.startsWith("55") ? cleanDigits : `55${cleanDigits}`;

  if (!evoUrl || !evoKey) {
    return { configured: false, exists: false, verifiedNumber: formatted };
  }

  const res = await fetch(`${evoUrl}/chat/whatsappNumbers/${encodeURIComponent(evoInstance)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: evoKey },
    body: JSON.stringify({ numbers: [formatted] }),
    signal: AbortSignal.timeout(8000)
  });

  if (!res.ok) {
    return { configured: true, exists: false, verifiedNumber: formatted };
  }

  const data = (await res.json()) as Array<{ exists?: boolean; jid?: string; number?: string }>;
  const first = Array.isArray(data) ? data[0] : undefined;
  const jidDigits = first?.jid ? first.jid.split("@")[0]?.replace(/\D/g, "") : "";
  return {
    configured: true,
    exists: Boolean(first?.exists),
    verifiedNumber: jidDigits || first?.number || formatted,
    jid: first?.jid
  };
}

app.post("/api/leads/:id/verify-whatsapp", async (req, res) => {
  const store = await readStore();
  const lead = store.leads.find((item) => item.id === req.params.id);
  if (!lead) return res.status(404).json({ message: "Lead não encontrado" });

  const rawDigits = (lead.phone || lead.whatsappUrl || "").replace(/\D/g, "");
  if (rawDigits.length < 10) {
    return res.status(400).json({ message: "Lead sem telefone válido para verificar no WhatsApp." });
  }

  const check = await verifyEvolutionWhatsappNumber(rawDigits);
  if (!check.configured) {
    return res.status(503).json({
      message: "Evolution API não configurada no servidor (defina EVOLUTION_API_URL e EVOLUTION_API_KEY)."
    });
  }

  lead.hasWhatsapp = check.exists;
  if (check.exists) {
    lead.whatsappUrl = `https://wa.me/${check.verifiedNumber}`;
  } else {
    lead.interactions.unshift({
      id: crypto.randomUUID(),
      type: "note",
      content: "[Segurança] Número do Google Maps verificado na Evolution API e NÃO possui WhatsApp ativo.",
      createdAt: new Date().toISOString()
    });
  }
  lead.updatedAt = new Date().toISOString();
  await writeStore(store);

  return res.json({
    success: true,
    exists: check.exists,
    verifiedNumber: check.verifiedNumber,
    jid: check.jid,
    lead
  });
});

app.post("/api/leads/:id/send-whatsapp", async (req, res) => {
  const schema = z.object({
    message: z.string().min(1),
    approachType: z.string().optional()
  });
  const { message, approachType } = schema.parse(req.body || {});
  const store = await readStore();
  const lead = store.leads.find((item) => item.id === req.params.id);
  if (!lead) return res.status(404).json({ message: "Lead não encontrado" });

  const hasOptOut = lead.interactions?.some((i) =>
    /não tenho interesse|nao tenho interesse|parar|remover|opt-out/i.test(i.content)
  );
  if (hasOptOut) {
    return res.status(409).json({
      message: "Envio bloqueado por segurança: este lead solicitou opt-out no histórico."
    });
  }

  const recentWhatsapp = lead.interactions?.some(
    (i) => i.type === "whatsapp" && Date.now() - Date.parse(i.createdAt) < 24 * 60 * 60 * 1000
  );
  if (recentWhatsapp) {
    return res.status(409).json({
      message: "Envio bloqueado por segurança: este lead já recebeu uma mensagem nas últimas 24 horas."
    });
  }

  const evoUrl = (process.env.EVOLUTION_API_URL || "").replace(/\/$/, "");
  const evoKey = process.env.EVOLUTION_API_KEY || "";
  const evoInstance = process.env.EVOLUTION_INSTANCE || "principal";
  if (!evoUrl || !evoKey) {
    return res.status(503).json({
      message: "Evolution API não configurada no servidor (defina EVOLUTION_API_URL e EVOLUTION_API_KEY no .env)."
    });
  }

  const rawDigits = (lead.phone || lead.whatsappUrl || "").replace(/\D/g, "");
  if (rawDigits.length < 10) {
    return res.status(400).json({ message: "Este lead não possui telefone/WhatsApp válido para envio." });
  }

  // Verificação real do número no WhatsApp antes do disparo (resolve 9º dígito e evita número inexistente)
  const check = await verifyEvolutionWhatsappNumber(rawDigits);
  if (!check.exists) {
    lead.hasWhatsapp = false;
    lead.interactions.unshift({
      id: crypto.randomUUID(),
      type: "note",
      content: "[Segurança] Envio cancelado: número do Google Maps não possui WhatsApp ativo.",
      createdAt: new Date().toISOString()
    });
    lead.updatedAt = new Date().toISOString();
    await writeStore(store);
    return res.status(422).json({
      message: "Número do Google Maps verificado e NÃO possui WhatsApp ativo. Envio cancelado por segurança."
    });
  }

  const evoRes = await fetch(`${evoUrl}/message/sendText/${encodeURIComponent(evoInstance)}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: evoKey
    },
    body: JSON.stringify({ number: check.verifiedNumber, text: message }),
    signal: AbortSignal.timeout(10000)
  });

  if (!evoRes.ok) {
    const errText = await evoRes.text().catch(() => "");
    return res.status(502).json({
      message: `Falha ao enviar pela Evolution API (HTTP ${evoRes.status}). ${errText.slice(0, 120)}`
    });
  }

  if (lead.stage === "new" || lead.stage === "analyzed") {
    lead.stage = "contacted";
  }
  lead.hasWhatsapp = true;
  lead.whatsappUrl = `https://wa.me/${check.verifiedNumber}`;
  if (approachType) {
    lead.lastApproachType = approachType;
  }
  lead.interactions.unshift({
    id: crypto.randomUUID(),
    type: "whatsapp",
    content: `[Evolution API${approachType ? ` · ${approachType}` : ""}] Mensagem enviada para ${check.verifiedNumber}: ${message}`,
    createdAt: new Date().toISOString()
  });
  lead.updatedAt = new Date().toISOString();
  await writeStore(store);

  res.json({ success: true, verifiedNumber: check.verifiedNumber, lead });
});

app.post("/api/leads/:id/interactions", async (req, res) => {
  const schema = z.object({ type: z.enum(["note", "whatsapp", "email", "call", "meeting", "reply"]), content: z.string().min(1) });
  const input = schema.parse(req.body);
  const store = await readStore();
  const lead = store.leads.find((item) => item.id === req.params.id);
  if (!lead) return res.status(404).json({ message: "Lead não encontrado" });
  lead.interactions.unshift({ id: crypto.randomUUID(), ...input, createdAt: new Date().toISOString() });
  lead.updatedAt = new Date().toISOString();
  await writeStore(store);
  res.status(201).json(lead);
});

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const message = error instanceof Error ? error.message : "Erro inesperado";
  res.status(400).json({ message });
});

const port = Number(process.env.PORT || 3333);
if (!process.env.VERCEL) {
  app.listen(port, () => console.log(`Prospector API em http://localhost:${port}`));
}

export default app;
