import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import app from "./index.js";

describe("Novas funcionalidades de segurança, proposta e disparo", () => {
  const originalToken = process.env.CRM_ACCESS_TOKEN;

  afterEach(() => {
    if (originalToken === undefined) delete process.env.CRM_ACCESS_TOKEN;
    else process.env.CRM_ACCESS_TOKEN = originalToken;
  });

  it("retorna status de autenticação e protege /api/leads quando CRM_ACCESS_TOKEN está ativo", async () => {
    process.env.CRM_ACCESS_TOKEN = "segredo-crm-teste";

    const statusRes = await request(app).get("/api/auth/status");
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.protected).toBe(true);

    const unauthRes = await request(app).get("/api/leads");
    expect(unauthRes.status).toBe(401);

    const verifyBad = await request(app).post("/api/auth/verify").send({ token: "errado" });
    expect(verifyBad.status).toBe(401);

    const verifyOk = await request(app).post("/api/auth/verify").send({ token: "segredo-crm-teste" });
    expect(verifyOk.status).toBe(200);
    expect(verifyOk.body.ok).toBe(true);

    const authLeads = await request(app).get("/api/leads").set("x-crm-token", "segredo-crm-teste");
    expect(authLeads.status).toBe(200);
    expect(Array.isArray(authLeads.body)).toBe(true);
  });

  it("retorna approachStats em /api/analytics/conversion", async () => {
    const res = await request(app).get("/api/analytics/conversion");
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.approachStats)).toBe(true);
  });

  it("retorna 503 amigável em /api/leads/:id/send-whatsapp quando Evolution API não configurada", async () => {
    const leadsRes = await request(app).get("/api/leads");
    const cleanLead = leadsRes.body.find(
      (l: { interactions?: Array<{ content: string }> }) =>
        !l.interactions?.some((i) => /não tenho interesse|parar|remover/i.test(i.content))
    );
    expect(cleanLead?.id).toBeTruthy();

    const res = await request(app)
      .post(`/api/leads/${cleanLead.id}/send-whatsapp`)
      .send({ message: "Olá, teste!", approachType: "curiosity" });

    expect(res.status).toBe(503);
    expect(res.body.message).toMatch(/Evolution API não configurada/i);
  });

  it("registra aprovação da proposta pública em /api/proposals/:id/approve", async () => {
    const leadsRes = await request(app).get("/api/leads");
    const firstId = leadsRes.body[0]?.id;
    expect(firstId).toBeTruthy();

    const res = await request(app).post(`/api/proposals/${firstId}/approve`);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.proposalId).toMatch(/^PROP-/);
  });

  it("executa o Piloto Automático (busca + análise IA + log auditável) em /api/automation/autopilot", async () => {
    const autoRes = await request(app)
      .post("/api/automation/autopilot")
      .send({ segment: "clinica odontologica", city: "Santos", count: 3, source: "crm-manual" });

    expect(autoRes.status).toBe(200);
    expect(autoRes.body.success).toBe(true);
    expect(autoRes.body.runLog).toBeTruthy();
    expect(autoRes.body.runLog.niche).toBe("clinica odontologica");
    expect(autoRes.body.runLog.city).toBe("Santos");

    const logsRes = await request(app).get("/api/automation/logs");
    expect(logsRes.status).toBe(200);
    expect(Array.isArray(logsRes.body)).toBe(true);
    expect(logsRes.body.length).toBeGreaterThan(0);
  });

  it("retorna 503 em /api/leads/:id/verify-whatsapp quando Evolution API não está configurada e bloqueia opt-out em send-whatsapp", async () => {
    const createdRes = await request(app)
      .post("/api/leads")
      .send({ name: "Lead Teste OptOut", segment: "Teste", city: "Santos", state: "SP", phone: "13991112233" });
    const testId = createdRes.body.id;
    expect(testId).toBeTruthy();

    const verifyRes = await request(app).post(`/api/leads/${testId}/verify-whatsapp`);
    expect([400, 503]).toContain(verifyRes.status);

    await request(app)
      .post(`/api/leads/${testId}/interactions`)
      .send({ type: "reply", content: "Não tenho interesse, favor parar." });

    const blockedRes = await request(app)
      .post(`/api/leads/${testId}/send-whatsapp`)
      .send({ message: "Oi de novo" });

    expect(blockedRes.status).toBe(409);
    expect(blockedRes.body.message).toMatch(/opt-out/i);
  });

  it("atualiza estágio de múltiplos leads em lote em /api/leads/bulk-stage", async () => {
    const l1 = await request(app).post("/api/leads").send({ name: "Lote A", segment: "Teste", city: "Santos", state: "SP" });
    const l2 = await request(app).post("/api/leads").send({ name: "Lote B", segment: "Teste", city: "Santos", state: "SP" });

    const bulkRes = await request(app)
      .post("/api/leads/bulk-stage")
      .send({ ids: [l1.body.id, l2.body.id], stage: "lost" });

    expect(bulkRes.status).toBe(200);
    expect(bulkRes.body.success).toBe(true);
    expect(bulkRes.body.updatedCount).toBe(2);
    expect(bulkRes.body.stage).toBe("lost");
  });
});
