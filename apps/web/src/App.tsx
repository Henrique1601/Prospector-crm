import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowRight,
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  BriefcaseBusiness,
  Calculator,
  CalendarClock,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  CircleGauge,
  Command,
  Compass,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  Flame,
  Globe,
  HelpCircle,
  Inbox,
  Layers,
  LayoutDashboard,
  ListFilter,
  Loader2,
  MapPin,
  MessageCircle,
  MessageSquareText,
  Mic,
  MicOff,
  Phone,
  Plug,
  Plus,
  Save,
  Search,
  Send,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Table as TableIcon,
  Target,
  TrendingUp,
  Users,
  X
} from "lucide-react";
import { api, setStoredCrmToken } from "./api";
import { CommandPalette } from "./CommandPalette";
import { PipelineView } from "./views/PipelineView";
import { ErrorBoundary } from "./components/ErrorBoundary";
import type { DashboardData, Lead, Stage } from "./types";

const BatchImportModal = lazy(() => import("./BatchImportModal").then((m) => ({ default: m.BatchImportModal })));
const ProposalModal = lazy(() => import("./ProposalModal").then((m) => ({ default: m.ProposalModal })));
const ApproachPlaybookModal = lazy(() => import("./ApproachPlaybookModal").then((m) => ({ default: m.ApproachPlaybookModal })));
const RoiCalculatorModal = lazy(() => import("./RoiCalculatorModal").then((m) => ({ default: m.RoiCalculatorModal })));
const LeadAuditModal = lazy(() => import("./LeadAuditModal").then((m) => ({ default: m.LeadAuditModal })));
const ColdAudioScriptModal = lazy(() => import("./ColdAudioScriptModal").then((m) => ({ default: m.ColdAudioScriptModal })));
const BeforeAfterCardModal = lazy(() => import("./BeforeAfterCardModal").then((m) => ({ default: m.BeforeAfterCardModal })));
const PublicProposalView = lazy(() => import("./PublicProposalView").then((m) => ({ default: m.PublicProposalView })));
const LeadDrawer = lazy(() => import("./LeadDrawer").then((m) => ({ default: m.LeadDrawer })));
const DailyRoutineView = lazy(() => import("./views/DailyRoutineView").then((m) => ({ default: m.DailyRoutineView })));
const AnalyticsView = lazy(() => import("./views/AnalyticsView").then((m) => ({ default: m.AnalyticsView })));
const PlaybookView = lazy(() => import("./views/PlaybookView").then((m) => ({ default: m.PlaybookView })));
const IntegrationsView = lazy(() => import("./views/IntegrationsView").then((m) => ({ default: m.IntegrationsView })));
const InboxView = lazy(() => import("./views/InboxView").then((m) => ({ default: m.InboxView })));
const AddLeadModal = lazy(() => import("./components/AddLeadModal").then((m) => ({ default: m.AddLeadModal })));

export type AppView = "pipeline" | "inbox" | "routine" | "analytics" | "playbook" | "integrations";

export function App() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [selected, setSelected] = useState<Lead | null>(null);
  const [activeView, setActiveView] = useState<AppView>("pipeline");
  const [pipelineViewMode, setPipelineViewMode] = useState<"table" | "kanban">("table");

  // Commercial Suite Modals
  const [proposalModalLead, setProposalModalLead] = useState<Lead | null>(null);
  const [playbookModalLead, setPlaybookModalLead] = useState<Lead | null>(null);
  const [approachPlaybookOpen, setApproachPlaybookOpen] = useState(false);

  const [roiModalLead, setRoiModalLead] = useState<Lead | null>(null);
  const [auditModalLead, setAuditModalLead] = useState<Lead | null>(null);
  const [audioModalLead, setAudioModalLead] = useState<Lead | null>(null);
  const [beforeAfterModalLead, setBeforeAfterModalLead] = useState<Lead | null>(null);
  const [publicProposalLeadId, setPublicProposalLeadId] = useState<string | null>(() => {
    if (typeof window !== "undefined") {
      return new URLSearchParams(window.location.search).get("proposta");
    }
    return null;
  });

  // Navigation & Productivity states
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    return localStorage.getItem("prospector_sidebar_collapsed") === "true";
  });
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [followupDropdownOpen, setFollowupDropdownOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  const [aiMode, setAiMode] = useState("local");
  const [storageMode, setStorageMode] = useState<"local-file" | "temporary" | "neon">("local-file");
  const [error, setError] = useState("");
  const [authRequired, setAuthRequired] = useState(false);
  const [authTokenInput, setAuthTokenInput] = useState("");
  const [authError, setAuthError] = useState("");
  const [toastMessage, setToastMessage] = useState("");
  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? "" : prev));
    }, 2600);
  };
  const [dismissScaleAlert, setDismissScaleAlert] = useState(() => {
    if (typeof window !== "undefined") {
      return window.localStorage.getItem("prospector_dismiss_500_leads_alert") === "1";
    }
    return false;
  });

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem("prospector_sidebar_collapsed", String(next));
      return next;
    });
  };

  const load = async () => {
    try {
      const [all, data, health] = await Promise.all([api.leads(), api.dashboard(), api.health()]);
      setLeads(all);
      setDashboard(data);
      setAiMode(health.mode);
      setStorageMode(health.storage);
    } catch (e) {
      setError(e instanceof Error ? e.message : "A API não respondeu");
    }
  };

  useEffect(() => {
    void load();
    const onUnauthorized = () => setAuthRequired(true);
    window.addEventListener("prospector:unauthorized", onUnauthorized);
    return () => window.removeEventListener("prospector:unauthorized", onUnauthorized);
  }, []);

  // Global Keyboard Shortcuts (Ctrl+K = Command Palette, Ctrl+B = Sidebar, Escape = Close Topmost Overlay)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        toggleSidebar();
        return;
      }
      if (e.key === "Escape") {
        if (isCommandPaletteOpen) { setIsCommandPaletteOpen(false); return; }
        if (roiModalLead) { setRoiModalLead(null); return; }
        if (auditModalLead) { setAuditModalLead(null); return; }
        if (audioModalLead) { setAudioModalLead(null); return; }
        if (beforeAfterModalLead) { setBeforeAfterModalLead(null); return; }
        if (proposalModalLead) { setProposalModalLead(null); return; }
        if (approachPlaybookOpen) { setApproachPlaybookOpen(false); return; }
        if (batchOpen) { setBatchOpen(false); return; }
        if (addOpen) { setAddOpen(false); return; }
        if (followupDropdownOpen) { setFollowupDropdownOpen(false); return; }
        if (selected) { setSelected(null); }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    isCommandPaletteOpen,
    roiModalLead,
    auditModalLead,
    audioModalLead,
    beforeAfterModalLead,
    proposalModalLead,
    approachPlaybookOpen,
    batchOpen,
    addOpen,
    followupDropdownOpen,
    selected
  ]);

  const todayIsoStr = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }, []);

  const todayFollowUps = useMemo(() => {
    return leads.filter((lead) => Boolean(lead.nextFollowUp && lead.nextFollowUp.slice(0, 10) <= todayIsoStr));
  }, [leads, todayIsoStr]);

  const changed = (lead: Lead) => {
    setLeads((items) => items.map((item) => (item.id === lead.id ? lead : item)));
    setSelected(lead);
    void load();
  };

  const handleUpdateStage = async (leadId: string, newStage: Stage) => {
    try {
      const updated = await api.stage(leadId, newStage);
      changed(updated);
      showToast(`Estágio de "${updated.name}" atualizado.`);
    } catch (err) {
      console.error("Falha ao atualizar estágio:", err);
    }
  };

  const analyzeNext = async () => {
    const lead = leads.find((item) => item.stage === "new");
    if (!lead) return;
    setSelected(lead);
    try {
      changed(await api.analyze(lead.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível analisar o próximo lead");
    }
  };

  const today = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "2-digit",
    month: "long"
  }).format(new Date());

  // Daily target calculation: leads contacted/moved today or with interactions logged today
  const dailyTargetCount = 10;
  const contactedTodayCount = useMemo(() => {
    return leads.filter((l) => {
      const movedToday = ["contacted", "replied", "meeting", "proposal", "won"].includes(l.stage) && l.updatedAt?.slice(0, 10) === todayIsoStr;
      const interactedToday = l.interactions?.some((i) => i.createdAt?.slice(0, 10) === todayIsoStr);
      return movedToday || interactedToday;
    }).length;
  }, [leads, todayIsoStr]);
  const dailyProgressPercent = Math.min(100, Math.round((contactedTodayCount / dailyTargetCount) * 100));

  if (publicProposalLeadId) {
    return (
      <ErrorBoundary fallbackTitle="Erro ao carregar a proposta pública">
        <Suspense fallback={<div className="panel" style={{ padding: "24px", margin: "24px auto", maxWidth: "720px" }}>Carregando proposta…</div>}>
          <PublicProposalView
            leadId={publicProposalLeadId}
            onBackToCrm={() => {
              if (typeof window !== "undefined") {
                window.history.pushState({}, "", window.location.pathname);
              }
              setPublicProposalLeadId(null);
            }}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  return (
    <div className={`shell ${sidebarCollapsed ? "shell-sidebar-collapsed" : ""}`}>
      {/* Sidebar Executiva com Páginas Dedicadas */}
      <aside className={`sidebar ${sidebarCollapsed ? "collapsed" : ""}`}>
        <div className="sidebar-top-row">
          <button
            type="button"
            className="brand-btn"
            onClick={() => setActiveView("pipeline")}
            aria-label="Prospector Home"
          >
            <span>
              <CircleGauge />
            </span>
            {!sidebarCollapsed && (
              <div className="brand-text">
                <strong>prospector</strong>
                <small>por Henrique</small>
              </div>
            )}
          </button>
          <button
            type="button"
            className="sidebar-collapse-toggle-btn"
            onClick={toggleSidebar}
            title={sidebarCollapsed ? "Expandir sidebar (Ctrl+B)" : "Recolher sidebar (Ctrl+B)"}
            aria-label={sidebarCollapsed ? "Expandir sidebar" : "Recolher sidebar"}
          >
            {sidebarCollapsed ? <ChevronsRight size={16} /> : <ChevronsLeft size={16} />}
          </button>
        </div>

        <nav aria-label="Menu lateral">
          <div className="sidebar-section">
            {!sidebarCollapsed && <span className="sidebar-section-title">Comercial</span>}
            <button
              type="button"
              className={`sidebar-nav-btn ${activeView === "pipeline" ? "active" : ""}`}
              onClick={() => setActiveView("pipeline")}
              title="Pipeline & Gestão de Leads"
            >
              <Users size={18} />
              {!sidebarCollapsed && <span>Pipeline & Leads</span>}
            </button>
            <button
              type="button"
              className={`sidebar-nav-btn ${activeView === "inbox" ? "active" : ""}`}
              onClick={() => setActiveView("inbox")}
              title="Caixa de Respostas WhatsApp"
            >
              <Inbox size={18} />
              {!sidebarCollapsed && <span>Respostas ({leads.filter((l) => l.stage === "replied").length})</span>}
            </button>
            <button
              type="button"
              className={`sidebar-nav-btn ${activeView === "routine" ? "active" : ""}`}
              onClick={() => setActiveView("routine")}
              title="Rotina Diária & Radar de Nichos"
            >
              <Compass size={18} />
              {!sidebarCollapsed && <span>Rotina Diária</span>}
            </button>
          </div>

          <div className="sidebar-section">
            {!sidebarCollapsed && <span className="sidebar-section-title">Inteligência</span>}
            <button
              type="button"
              className={`sidebar-nav-btn ${activeView === "playbook" ? "active" : ""}`}
              onClick={() => setActiveView("playbook")}
              title="Playbook de Abordagens & Objeções"
            >
              <BookOpen size={18} />
              {!sidebarCollapsed && <span>Playbook & Roteiros</span>}
            </button>
            <button
              type="button"
              className={`sidebar-nav-btn ${activeView === "analytics" ? "active" : ""}`}
              onClick={() => setActiveView("analytics")}
              title="Analytics de Conversão & Métricas"
            >
              <BarChart3 size={18} />
              {!sidebarCollapsed && <span>Analytics</span>}
            </button>
          </div>

          <div className="sidebar-section">
            {!sidebarCollapsed && <span className="sidebar-section-title">Automação & IA</span>}
            <button
              type="button"
              className={`sidebar-nav-btn ${activeView === "integrations" ? "active" : ""}`}
              onClick={() => setActiveView("integrations")}
              title="Central de Conexões MCP & Webhooks"
            >
              <Plug size={18} />
              {!sidebarCollapsed && <span>Integrações & MCP</span>}
            </button>
          </div>
        </nav>

        {!sidebarCollapsed ? (
          <div className="sidebar-footer">
            <div className="sidebar-health-badges">
              <div className="health-badge-row" title="Banco de dados Serverless Postgres">
                <span className="live-dot" />
                <small>Neon DB: {storageMode === "neon" ? "Conectado" : "Local"}</small>
              </div>
              <div className="health-badge-row" title="Módulo de Inteligência Artificial">
                <span className="live-dot ai" />
                <small>Gemini AI: {aiMode === "aisa" ? "Online" : "Local"}</small>
              </div>
            </div>

            <div className="profile" title="Henrique Bezerra - Desenvolvedor Web Full-Stack">
              <span>HB</span>
              <div className="profile-text">
                <strong>Henrique Bezerra</strong>
                <small>Desenvolvedor Full-Stack</small>
              </div>
            </div>
          </div>
        ) : (
          <div className="sidebar-collapsed-footer">
            <button
              type="button"
              className="sidebar-avatar-btn"
              title="Henrique Bezerra - Desenvolvedor Full-Stack"
            >
              HB
            </button>
          </div>
        )}
      </aside>

      {/* Conteúdo Principal com Topbar Limpa */}
      <main id="top">
        <header className="topbar">
          <div>
            <span className="eyebrow">{today}</span>
            <h1>
              {activeView === "pipeline" && "Seu radar comercial"}
              {activeView === "inbox" && "Caixa de respostas"}
              {activeView === "routine" && "Rotina diária de prospecção"}
              {activeView === "analytics" && "Inteligência de conversão"}
              {activeView === "playbook" && "Playbook de abordagens comerciais"}
              {activeView === "integrations" && "Central de conexões & agentes"}
            </h1>
            <p>
              {activeView === "pipeline" && "Veja os sinais mais promissores e decida o próximo movimento."}
              {activeView === "inbox" && "Atenda rapidamente os clientes que responderam no WhatsApp."}
              {activeView === "routine" && "Prospecção ativa nos 5 nichos principais da Baixada Santista com dados reais."}
              {activeView === "analytics" && "Acompanhe suas taxas de resposta, reuniões e fechamento por nicho."}
              {activeView === "playbook" && "Roteiros validados, perguntas de impacto e respostas a objeções no WhatsApp."}
              {activeView === "integrations" && "Conecte LLMs externos ao MCP Server e receba leads por Webhook."}
            </p>
          </div>

          <div className="topbar-actions">
            {/* Command Palette Trigger (Ctrl+K) */}
            <button
              type="button"
              className="topbar-command-trigger"
              onClick={() => setIsCommandPaletteOpen(true)}
              title="Abrir busca rápida e comandos (Ctrl+K)"
            >
              <Search size={14} />
              <span>Buscar ou comando…</span>
              <kbd>Ctrl K</kbd>
            </button>

            {/* Meta Diária Resumida (Navega para a Rotina Diária) */}
            <div
              className="topbar-gamified-goal"
              onClick={() => setActiveView("routine")}
              title="Meta diária de prospecção. Clique para abrir rotina completa."
            >
              <div className="goal-icon">
                <Target size={14} />
              </div>
              <div className="goal-info">
                <span>Meta Hoje</span>
                <strong>{contactedTodayCount}/{dailyTargetCount} contatos</strong>
              </div>
              <div className="goal-progress-bar">
                <div className="goal-progress-fill" style={{ width: `${dailyProgressPercent}%` }} />
              </div>
            </div>

            {/* Notificações de Follow-up de Hoje */}
            <div className="followup-bell-container">
              <button
                type="button"
                className={`topbar-alert-badge ${todayFollowUps.length > 0 ? "has-alert" : ""}`}
                onClick={() => setFollowupDropdownOpen(!followupDropdownOpen)}
                title="Ver follow-ups agendados para hoje"
              >
                <Bell size={15} />
                <span>{todayFollowUps.length} follow-up{todayFollowUps.length === 1 ? "" : "s"}</span>
              </button>

              {followupDropdownOpen && (
                <div className="followup-dropdown-popover">
                  <div className="popover-header">
                    <strong>Follow-ups para hoje ({todayFollowUps.length})</strong>
                    <button
                      type="button"
                      className="close-popover-btn"
                      onClick={() => setFollowupDropdownOpen(false)}
                      aria-label="Fechar"
                    >
                      <X size={13} />
                    </button>
                  </div>
                  <div className="popover-list">
                    {todayFollowUps.length > 0 ? (
                      todayFollowUps.map((lead) => (
                        <div
                          key={lead.id}
                          className="popover-lead-item"
                          onClick={() => {
                            setSelected(lead);
                            setFollowupDropdownOpen(false);
                          }}
                        >
                          <div className="popover-lead-info">
                            <strong>{lead.name}</strong>
                            <small>{lead.nextAction || `${lead.segment} · ${lead.city}`}</small>
                          </div>
                          {lead.hasWhatsapp && lead.whatsappUrl && (
                            <a
                              href={lead.whatsappUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="popover-wa-btn"
                              onClick={(e) => e.stopPropagation()}
                              title="Abrir WhatsApp"
                            >
                              <MessageCircle size={13} />
                            </a>
                          )}
                        </div>
                      ))
                    ) : (
                      <div className="popover-empty">Nenhum retorno agendado pendente para hoje! 🎉</div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Apenas 2 Botões Essenciais de Ação na Topbar */}
            <button className="secondary batch-button" onClick={() => setBatchOpen(true)}>
              <Layers size={16} />
              <span>Importar em massa</span>
            </button>
            <button className="primary" onClick={() => setAddOpen(true)}>
              <Plus size={16} />
              <span>Adicionar empresa</span>
            </button>
          </div>
        </header>

        {error && (
          <div className="error-banner">
            {error}. Execute <code>npm run dev</code> na raiz do projeto.
          </div>
        )}

        {leads.length >= 500 && !dismissScaleAlert && (
          <div
            className="panel"
            role="status"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
              padding: "12px 16px",
              borderColor: "rgba(234, 88, 12, 0.45)"
            }}
          >
            <span style={{ fontSize: "0.9rem" }}>
              <strong>Marco de 500+ leads atingido ({leads.length} leads):</strong> hora recomendada para migrar o banco JSONB para tabelas relacionais no Neon Postgres.
            </span>
            <button
              type="button"
              className="ghost"
              onClick={() => {
                setDismissScaleAlert(true);
                if (typeof window !== "undefined") {
                  window.localStorage.setItem("prospector_dismiss_500_leads_alert", "1");
                }
              }}
            >
              Dispensar
            </button>
          </div>
        )}

        {/* Renderização Condicional da Página Selecionada */}
        <ErrorBoundary fallbackTitle="Erro ao carregar esta visualização">
          <Suspense
            fallback={
              <div className="module-skeleton" aria-busy="true" aria-label="Carregando módulo">
                <div className="skeleton-bar" style={{ width: "36%", height: "22px" }} />
                <div className="skeleton-bar" style={{ width: "72%" }} />
                <div className="skeleton-bar" style={{ width: "100%", height: "120px" }} />
              </div>
            }
          >
            {activeView === "pipeline" && (
              <PipelineView
                leads={leads}
                dashboard={dashboard}
                viewMode={pipelineViewMode}
                onViewModeChange={setPipelineViewMode}
                onSelectLead={setSelected}
                onUpdateStage={handleUpdateStage}
                onBulkRefresh={() => {
                  void load();
                }}
                onAnalyzeNext={analyzeNext}
                onOpenAddModal={() => setAddOpen(true)}
                onOpenBatchModal={() => setBatchOpen(true)}
              />
            )}

            {activeView === "inbox" && (
              <InboxView
                leads={leads}
                onSelectLead={setSelected}
                onChanged={changed}
              />
            )}

            {activeView === "routine" && (
              <DailyRoutineView
                leads={leads}
                onSelectLead={setSelected}
                onOpenBatchImport={() => setBatchOpen(true)}
                onImportBatch={() => setBatchOpen(true)}
                onLeadsImported={(newLeads) => {
                  setLeads((items) => [...newLeads, ...items]);
                  void load();
                }}
              />
            )}

            {activeView === "analytics" && (
              <AnalyticsView
                leads={leads}
                dashboard={dashboard}
              />
            )}

            {activeView === "playbook" && (
              <PlaybookView
                leads={leads}
                selectedLead={selected}
                onSelectLead={setSelected}
                onLoggedInteraction={(leadId, note) => {
                  api.interaction(leadId, note).then(changed).catch(() => {});
                }}
              />
            )}

            {activeView === "integrations" && (
              <IntegrationsView
                onLeadSelect={(leadId) => {
                  const found = leads.find((l) => l.id === leadId);
                  if (found) setSelected(found);
                }}
                onLeadCreated={(newLead) => {
                  setLeads((items) => [newLead, ...items]);
                  setSelected(newLead);
                  void load();
                }}
              />
            )}
          </Suspense>
        </ErrorBoundary>

        <footer>
          <span>Prospector CRM · decisões humanas, inteligência assistida</span>
          <span>
            <Activity size={14} />{" "}
            {storageMode === "neon"
              ? "Dados persistidos com Neon"
              : storageMode === "temporary"
              ? "Dados temporários nesta demonstração"
              : "Dados salvos localmente"}
          </span>
        </footer>
      </main>

      {/* Navegação Mobile com as Telas Principais */}
      <nav className="mobile-nav" aria-label="Navegação principal">
        <button
          type="button"
          className={activeView === "pipeline" && !followupDropdownOpen ? "active" : ""}
          onClick={() => {
            setFollowupDropdownOpen(false);
            setActiveView("pipeline");
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          title="Visão geral do pipeline"
        >
          <LayoutDashboard />
          <span>Visão geral</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setFollowupDropdownOpen(false);
            setActiveView("pipeline");
            const el = document.getElementById("pipeline");
            el?.scrollIntoView({ behavior: "smooth" });
          }}
          title="Lista de Leads"
        >
          <Users />
          <span>Leads</span>
        </button>
        <button
          type="button"
          className={followupDropdownOpen ? "active" : ""}
          onClick={() => {
            setActiveView("pipeline");
            setFollowupDropdownOpen((prev) => !prev);
          }}
          title="Follow-ups agendados"
        >
          <CalendarClock />
          <span>Follow-ups</span>
          {todayFollowUps.length > 0 && <b>{todayFollowUps.length}</b>}
        </button>
        <button
          type="button"
          className={activeView === "routine" ? "active" : ""}
          onClick={() => setActiveView("routine")}
          title="Rotina Diária de Prospecção"
        >
          <Compass />
          <span>Rotina</span>
        </button>
        <button
          type="button"
          className={activeView === "playbook" ? "active" : ""}
          onClick={() => setActiveView("playbook")}
          title="Playbook de Abordagens"
        >
          <BookOpen />
          <span>Playbook</span>
        </button>
        <button
          type="button"
          className={activeView === "analytics" ? "active" : ""}
          onClick={() => setActiveView("analytics")}
          title="Analytics de Conversão"
        >
          <BarChart3 />
          <span>Analytics</span>
        </button>
        <button
          type="button"
          className={activeView === "integrations" ? "active" : ""}
          onClick={() => setActiveView("integrations")}
          title="Conexões MCP e Webhooks"
        >
          <Plug />
          <span>MCP</span>
        </button>
      </nav>

      {/* Ficha do Lead Renovada (720px, 4 Abas) */}
      <ErrorBoundary fallbackTitle="Erro ao abrir o painel ou modal">
        <Suspense fallback={null}>
          {selected && (
            <LeadDrawer
              lead={selected}
              onClose={() => setSelected(null)}
              onChanged={changed}
              onOpenProposal={(leadToPropose) => setProposalModalLead(leadToPropose)}
              onOpenPlaybook={(leadForPlaybook) => {
                setPlaybookModalLead(leadForPlaybook);
                setApproachPlaybookOpen(true);
              }}
              onOpenRoi={(l) => setRoiModalLead(l)}
              onOpenAudit={(l) => setAuditModalLead(l)}
              onOpenAudio={(l) => setAudioModalLead(l)}
              onOpenBeforeAfter={(l) => setBeforeAfterModalLead(l)}
              onOpenPublicProposal={(l) => {
                if (typeof window !== "undefined") {
                  window.history.pushState({}, "", `?proposta=${l.id}`);
                }
                setPublicProposalLeadId(l.id);
              }}
            />
          )}

          {/* Modais de Fechamento & Ferramentas Rápidas */}
          {roiModalLead && (
            <RoiCalculatorModal
              lead={roiModalLead}
              onClose={() => setRoiModalLead(null)}
              onLoggedInteraction={(note) => {
                api.interaction(roiModalLead.id, note).then(changed).catch(() => {});
              }}
            />
          )}

          {auditModalLead && (
            <LeadAuditModal
              lead={auditModalLead}
              onClose={() => setAuditModalLead(null)}
              onLoggedInteraction={(note) => {
                api.interaction(auditModalLead.id, note).then(changed).catch(() => {});
              }}
            />
          )}

          {audioModalLead && (
            <ColdAudioScriptModal
              lead={audioModalLead}
              onClose={() => setAudioModalLead(null)}
              onLoggedInteraction={(note) => {
                api.interaction(audioModalLead.id, note).then(changed).catch(() => {});
              }}
            />
          )}

          {beforeAfterModalLead && (
            <BeforeAfterCardModal
              lead={beforeAfterModalLead}
              onClose={() => setBeforeAfterModalLead(null)}
              onLoggedInteraction={(note) => {
                api.interaction(beforeAfterModalLead.id, note).then(changed).catch(() => {});
              }}
            />
          )}

          {proposalModalLead && (
            <ProposalModal
              lead={proposalModalLead}
              onClose={() => setProposalModalLead(null)}
              onLoggedInteraction={(note) => {
                api.interaction(proposalModalLead.id, note).then(changed).catch(() => {});
              }}
            />
          )}

          {approachPlaybookOpen && (
            <ApproachPlaybookModal
              leads={leads}
              currentLead={playbookModalLead || selected}
              onClose={() => setApproachPlaybookOpen(false)}
              onSelectLead={(l) => {
                setSelected(l);
                setPlaybookModalLead(l);
              }}
              onLoggedInteraction={(leadId, note) => {
                api.interaction(leadId, note).then(changed).catch(() => {});
              }}
            />
          )}

          {addOpen && (
            <AddLeadModal
              onClose={() => setAddOpen(false)}
              onCreated={(lead) => {
                setLeads((items) => [lead, ...items]);
                setAddOpen(false);
                setSelected(lead);
                void load();
              }}
            />
          )}

          {batchOpen && (
            <BatchImportModal
              onClose={() => setBatchOpen(false)}
              onImported={(newLeads) => {
                setLeads((items) => [...newLeads, ...items]);
                setBatchOpen(false);
                void load();
              }}
            />
          )}
        </Suspense>
      </ErrorBoundary>

      <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        leads={leads}
        onSelectLead={(lead) => {
          setSelected(lead);
          setIsCommandPaletteOpen(false);
        }}
        onOpenCreateModal={() => setAddOpen(true)}
        onOpenBatchModal={() => setBatchOpen(true)}
        onOpenPlaybook={() => setActiveView("playbook")}
        onOpenDaily={() => setActiveView("routine")}
        onOpenAnalytics={() => setActiveView("analytics")}
        onOpenInbox={() => setActiveView("inbox")}
        onRefreshData={() => {
          void load();
          showToast("Leads sincronizados com o servidor.");
        }}
        onOpenMcp={() => setActiveView("integrations")}
        onToggleViewMode={() => {
          setActiveView("pipeline");
          setPipelineViewMode((prev) => (prev === "table" ? "kanban" : "table"));
        }}
        viewMode={pipelineViewMode}
      />

      {authRequired && (
        <div className="modal-wrap" role="dialog" aria-modal="true" aria-label="Autenticação do CRM">
          <div className="drawer-scrim" />
          <form
            className="modal auth-lock-modal"
            onSubmit={async (e) => {
              e.preventDefault();
              setAuthError("");
              try {
                await api.verifyAuth(authTokenInput.trim());
                setStoredCrmToken(authTokenInput.trim());
                setAuthRequired(false);
                setError("");
                void load();
              } catch (err) {
                setAuthError(err instanceof Error ? err.message : "Chave inválida");
              }
            }}
          >
            <div className="section-title">
              <div>
                <span className="eyebrow">Acesso Protegido</span>
                <h2>Desbloquear Prospector CRM</h2>
              </div>
            </div>
            {authError && <div className="error-banner">{authError}</div>}
            <label className="field">
              <span>Chave de acesso (`CRM_ACCESS_TOKEN`)</span>
              <input
                type="password"
                required
                autoFocus
                value={authTokenInput}
                onChange={(e) => setAuthTokenInput(e.target.value)}
                placeholder="Digite sua chave de acesso…"
              />
            </label>
            <button type="submit" className="primary full">
              Entrar no CRM
            </button>
          </form>
        </div>
      )}
      {toastMessage && (
        <div className="crm-toast" role="status" aria-live="polite">
          <Check size={15} />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}
