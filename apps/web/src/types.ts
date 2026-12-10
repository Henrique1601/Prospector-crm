export type Stage = "new" | "analyzed" | "contacted" | "replied" | "meeting" | "proposal" | "won" | "lost";
export type Priority = "low" | "medium" | "high" | "urgent";
export type DemoInterest = "not_offered" | "offered" | "accepted" | "declined";
export type DemoStatus = "briefing" | "generating" | "review" | "ready" | "sent" | "approved";
export type DemoProjectType = "landing_page" | "institutional_site" | "catalog" | "ecommerce";
export type DemoPrimaryGoal = "quotes" | "orders" | "reservations" | "appointments";
export type DemoPlatform = "lovable" | "v0" | "codex" | "antigravity_mcp" | "anima" | "webild" | "emergent";

export interface DemoVersion {
  id: string;
  version: number;
  status: DemoStatus;
  projectType: DemoProjectType;
  primaryGoal: DemoPrimaryGoal;
  platform?: DemoPlatform;
  informationConfirmed: boolean;
  strategicSummary: string;
  prompt: string;
  previewUrl?: string;
  feedback?: string;
  nextStep?: string;
  followUpAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Interaction {
  id: string;
  type: string;
  content: string;
  createdAt: string;
}

export interface SuggestedMessages {
  portfolio?: string;
  short?: string;
  direct?: string;
  curiosity?: string;
  invisible_loss?: string;
  ready_question?: string;
}

export interface Lead {
  id: string;
  name: string;
  segment: string;
  city: string;
  state: string;
  address?: string;
  mapsUrl?: string;
  website?: string;
  phone?: string;
  whatsappUrl?: string;
  hasWhatsapp?: boolean;
  stage: Stage;
  score: number;
  priority: "low" | "medium" | "high" | "urgent";
  siteStatus: "unknown" | "none" | "weak" | "good";
  digitalPresence: string;
  opportunity?: string;
  reason?: string;
  suggestedMessage?: string;
  suggestedMessages?: SuggestedMessages;
  nextAction?: string;
  nextFollowUp?: string;
  sources: string[];
  interactions: Interaction[];
  demoBrief?: string;
  demoUrl?: string;
  demoInterest?: DemoInterest;
  demoStatus?: DemoStatus;
  demoProjectType?: DemoProjectType;
  demoPrimaryGoal?: DemoPrimaryGoal;
  demoInformationConfirmed?: boolean;
  demoStrategicSummary?: string;
  demoPrompt?: string;
  demoPlatform?: DemoPlatform;
  demos?: DemoVersion[];
  createdAt: string;
  updatedAt: string;
  analyzedAt?: string;
  lastApproachType?: string;
}

export interface ResolvedPlacePreview {
  sourceUrl: string;
  name: string;
  segment: string;
  city: string;
  state: string;
  address?: string;
  mapsUrl: string;
  website?: string;
  phone?: string;
  hasWhatsapp?: boolean;
  whatsappUrl?: string;
  demoUrl?: string;
  siteStatus: "unknown" | "none" | "weak" | "good";
  digitalPresence: string;
  isDuplicate?: boolean;
  duplicateReason?: string;
  error?: string;
  opportunity?: string;
  score?: number;
  priority?: Priority;
  suggestedMessage?: string;
  rating?: number;
  reviewsCount?: number;
  emails?: string;
}

export interface DashboardData {
  total: number;
  highPriority: number;
  contacted: number;
  replies: number;
  won: number;
  responseRate: number;
  stages: Record<Stage, number>;
}

export interface CityConversionStats {
  city: string;
  total: number;
  contacted: number;
  replies: number;
  won: number;
  responseRate: number;
  winRate: number;
}

export interface SegmentConversionStats {
  segment: string;
  total: number;
  contacted: number;
  replies: number;
  won: number;
  responseRate: number;
  winRate: number;
}

export interface AutomationRunLog {
  id: string;
  source: "n8n-autopilot" | "crm-manual" | "n8n-outreach";
  status: "success" | "partial" | "error";
  niche: string;
  city: string;
  discovered: number;
  created: number;
  duplicates: number;
  analyzed: number;
  sent: number;
  summary: string;
  details?: string[];
  createdAt: string;
}

export interface ApproachConversionStats {
  approach: string;
  total: number;
  replies: number;
  won: number;
  responseRate: number;
}

export interface ConversionAnalytics {
  totalLeads: number;
  contactedLeads: number;
  repliesCount: number;
  proposalsCount: number;
  wonCount: number;
  lostCount: number;
  overallWinRate: number;
  contactToReplyRate: number;
  replyToProposalRate: number;
  proposalToWonRate: number;
  cities: CityConversionStats[];
  segments: SegmentConversionStats[];
  approachStats?: ApproachConversionStats[];
}

export interface LeadAuditResult {
  leadId: string;
  leadName: string;
  hasWebsite: boolean;
  mobileSpeedScore: number;
  loadTimeEstimate: string;
  hasFloatingWhatsapp: boolean;
  hasLocalSeo: boolean;
  hasSsl: boolean;
  trafficLossEstimate: string;
  criticalIssues: string[];
  auditMessage: string;
}

export interface AudioScriptResult {
  leadId: string;
  leadName: string;
  durationSeconds: number;
  wordsCount: number;
  hook: string;
  corePitch: string;
  cta: string;
  script: string;
}

export interface PublicProposalData {
  proposalId: string;
  createdAt: string;
  developer: {
    name: string;
    role: string;
    portfolio: string;
    whatsapp: string;
    email: string;
    linkedin: string;
  };
  client: {
    name: string;
    segment: string;
    city: string;
    state: string;
    phone?: string;
    website?: string;
    digitalPresence: string;
    opportunity?: string;
  };
  scope: string[];
  pricing: {
    oneTimePrice: number;
    installments: string;
    deliveryTimeDays: number;
  };
  approvalWhatsappUrl: string;
}

export interface ScraperQueryResult {
  queries: string[];
  queriesText: string;
  dockerCommand: string;
  suggestedFileName: string;
}

export interface McpToolInfo {
  name: string;
  title: string;
  description: string;
  readOnly: boolean;
  parameters: string[];
}

export interface McpStatusResponse {
  configured: boolean;
  keyPrefix: string | null;
  serverName: string;
  version: string;
  transport: string;
  endpoint: string;
  ingestionEndpoint: string;
  tools: McpToolInfo[];
  stats: {
    totalLeads: number;
    mcpLeadsCount: number;
    recentMcpLeads: Array<{
      id: string;
      name: string;
      segment: string;
      city: string;
      stage: Stage;
      createdAt: string;
    }>;
  };
}

export interface McpTestResponse {
  ok: boolean;
  serverName?: string;
  version?: string;
  transport?: string;
  endpoint?: string;
  latencyMs: number;
  toolsAvailable?: string[];
  message: string;
}
