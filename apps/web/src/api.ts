import type { ConversionAnalytics, DashboardData, DemoPlatform, DemoPrimaryGoal, DemoProjectType, DemoStatus, DemoVersion, Lead, ResolvedPlacePreview, Stage } from "./types";

const productionApiUrl = "https://api-prospector-delta.vercel.app";
export const apiBaseUrl = (import.meta.env.VITE_API_URL || (import.meta.env.DEV ? "" : productionApiUrl)).replace(/\/$/, "");

export function getStoredCrmToken(): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem("prospector_crm_token") || "";
}

export function setStoredCrmToken(token: string) {
  if (typeof window === "undefined") return;
  if (token) localStorage.setItem("prospector_crm_token", token);
  else localStorage.removeItem("prospector_crm_token");
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const token = getStoredCrmToken();
  const baseHeaders: Record<string, string> = { "Content-Type": "application/json" };
  if (token) baseHeaders["x-crm-token"] = token;

  const response = await fetch(`${apiBaseUrl}${url}`, {
    ...options,
    headers: { ...baseHeaders, ...(options?.headers as Record<string, string> | undefined) }
  });
  const contentType = response.headers.get("content-type") || "";
  if (!response.ok) {
    let message = `Servidor da API indisponível (HTTP ${response.status})`;
    if (contentType.includes("application/json")) {
      try {
        const body = (await response.json()) as { message?: string };
        if (body?.message) message = body.message;
      } catch {
        // Ignore malformed JSON error payload
      }
    }
    if (response.status === 401 && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("prospector:unauthorized"));
    }
    throw new Error(message);
  }
  if (!contentType.includes("application/json")) {
    throw new Error("Resposta inválida do servidor da API.");
  }
  return response.json() as Promise<T>;
}

export const api = {
  leads: () => request<Lead[]>("/api/leads"),
  dashboard: () => request<DashboardData>("/api/dashboard"),
  conversionAnalytics: () => request<ConversionAnalytics>("/api/analytics/conversion"),
  health: () => request<{ ok: boolean; ai: boolean; mode: string; storage: "local-file" | "temporary" | "neon"; googleMaps?: boolean }>("/api/health"),
  analyze: (id: string) => request<Lead>(`/api/leads/${id}/analyze`, { method: "POST" }),
  demo: (id: string) => request<Lead>(`/api/leads/${id}/demo`, { method: "POST" }),
  demos: (id: string) => request<DemoVersion[]>(`/api/leads/${id}/demos`),
  offerDemo: (id: string) => request<Lead>(`/api/leads/${id}/demos/offer`, { method: "POST" }),
  generateDemo: (id: string, body: { projectType: DemoProjectType; primaryGoal: DemoPrimaryGoal; informationConfirmed: true }) =>
    request<Lead>(`/api/leads/${id}/demos/generate`, { method: "POST", body: JSON.stringify(body) }),
  updateDemo: (leadId: string, demoId: string, body: { status?: DemoStatus; previewUrl?: string; feedback?: string; nextStep?: string; followUpAt?: string; platform?: DemoPlatform }) =>
    request<Lead>(`/api/leads/${leadId}/demos/${demoId}`, { method: "PATCH", body: JSON.stringify(body) }),
  update: (id: string, body: Partial<Lead>) => request<Lead>(`/api/leads/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  add: (body: Partial<Lead>) => request<Lead>("/api/leads", { method: "POST", body: JSON.stringify(body) }),
  sendWebhookLead: (payload: Record<string, unknown>, token?: string) =>
    request<{ success: boolean; message: string; lead: Lead }>("/api/webhooks/lead", {
      method: "POST",
      headers: token ? { "Content-Type": "application/json", "x-webhook-token": token } : { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    }),
  discoverLeadsWithAi: (params: { segment: string; city: string; state?: string; count?: number }) =>
    request<{ leads: ResolvedPlacePreview[] }>("/api/prospecting/ai-discover", {
      method: "POST",
      body: JSON.stringify(params)
    }),
  resolveMaps: (urls: string[]) => request<ResolvedPlacePreview[]>("/api/leads/resolve-maps", { method: "POST", body: JSON.stringify({ urls }) }),
  previewCsv: (content: string) => request<ResolvedPlacePreview[]>("/api/leads/preview/csv", { method: "POST", body: JSON.stringify({ content }) }),
  previewNotion: (databaseId?: string, apiKey?: string) => request<ResolvedPlacePreview[]>("/api/leads/preview/notion", { method: "POST", body: JSON.stringify({ databaseId, apiKey }) }),
  previewScraper: (content: string) => request<ResolvedPlacePreview[]>("/api/scraper/preview", { method: "POST", body: JSON.stringify({ content }) }),
  generateScraperQueries: (niche: string, cities?: string[]) => request<import("./types").ScraperQueryResult>("/api/scraper/generate-queries", { method: "POST", body: JSON.stringify({ niche, cities }) }),
  liveScrape: (query: string, city?: string, count?: number) => request<ResolvedPlacePreview[]>("/api/scraper/live", { method: "POST", body: JSON.stringify({ query, city, count }) }),
  notionStatus: () => request<{ configured: boolean; hasKey: boolean; hasDatabaseId: boolean }>("/api/notion/status"),
  batchAdd: (leads: Partial<Lead>[], autoAnalyze?: boolean) => request<{ created: number; leads: Lead[] }>("/api/leads/batch", { method: "POST", body: JSON.stringify({ leads, autoAnalyze }) }),
  interaction: (id: string, content: string) => request<Lead>(`/api/leads/${id}/interactions`, { method: "POST", body: JSON.stringify({ type: "note", content }) }),
  stage: (id: string, stage: Stage) => request<Lead>(`/api/leads/${id}`, { method: "PATCH", body: JSON.stringify({ stage }) }),
  bulkStage: (ids: string[], stage: Stage) =>
    request<{ success: boolean; updatedCount: number; stage: Stage }>("/api/leads/bulk-stage", {
      method: "POST",
      body: JSON.stringify({ ids, stage })
    }),
  verifyWhatsapp: (id: string) =>
    request<{ success: boolean; exists: boolean; verifiedNumber: string; lead: Lead }>(`/api/leads/${id}/verify-whatsapp`, {
      method: "POST"
    }),
  auditLead: (id: string) => request<import("./types").LeadAuditResult>(`/api/leads/${id}/audit`, { method: "POST" }),
  getAudioScript: (id: string) => request<import("./types").AudioScriptResult>(`/api/leads/${id}/audio-script`, { method: "POST" }),
  getPublicProposal: (id: string) => request<import("./types").PublicProposalData>(`/api/proposals/${id}/public`),
  mcpStatus: () => request<import("./types").McpStatusResponse>("/api/mcp/status"),
  testMcpConnection: (token?: string) => request<import("./types").McpTestResponse>("/api/mcp/test-connection", { method: "POST", body: JSON.stringify({ token }) }),
  authStatus: () => request<{ protected: boolean }>("/api/auth/status"),
  verifyAuth: (token: string) => request<{ ok: boolean; protected: boolean }>("/api/auth/verify", { method: "POST", body: JSON.stringify({ token }) }),
  sendWhatsapp: (id: string, message: string, approachType?: string) =>
    request<{ success: boolean; lead: Lead }>(`/api/leads/${id}/send-whatsapp`, {
      method: "POST",
      body: JSON.stringify({ message, approachType })
    }),
  approvePublicProposal: (id: string) =>
    request<{ success: boolean; proposalId: string; stage: Stage }>(`/api/proposals/${id}/approve`, { method: "POST" }),
  automationLogs: () => request<import("./types").AutomationRunLog[]>("/api/automation/logs"),
  runAutopilot: (params?: { segment?: string; city?: string; count?: number }) =>
    request<{ success: boolean; runLog: import("./types").AutomationRunLog; readyToSendLeads: Lead[] }>("/api/automation/autopilot", {
      method: "POST",
      body: JSON.stringify(params || {})
    }),
  exportCsvUrl: () => `${apiBaseUrl}/api/leads/export/csv`
};
