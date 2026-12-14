# Integração Prospector CRM + n8n + WhatsApp (Evolution API)

Guia definitivo de automação comercial e prospecção ativa para **Henrique Bezerra dos Santos**.

---

## 🧭 Visão Geral da Arquitetura

O ecossistema combina a velocidade do **n8n** (orquestrador de gatilhos, cron e webhooks) com a inteligência do **Prospector CRM** (qualificação com Gemini AI, cálculo de Score e Playbook de Vendas) e a **Evolution API** (mensageria de WhatsApp open-source).

```mermaid
flowchart LR
    subgraph n8n [n8n Automation Engine]
        W1[Workflow 1: Resumo Matinal]
        W2[Workflow 2: Lead Respondeu]
        W3[Workflow 3: Scraper Nichos]
    end

    subgraph CRM [Prospector CRM]
        API_GET["GET /api/leads"]
        API_STAGE["PATCH /api/leads/:id/stage"]
        API_INTERACTION["POST /api/leads/:id/interactions"]
        API_WEBHOOK["POST /api/webhooks/lead\n(Gemini AI + Score)"]
    end

    subgraph Messaging [Evolution API / WhatsApp]
        EvoWebhook["Webhook MESSAGES_UPSERT"]
        EvoSend["POST /message/sendText"]
        HenriqueWA["WhatsApp Henrique\n(13) 99138-3222"]
    end

    subgraph Scraper [Apify / Google Maps]
        GPlaces["Compass Google Places Actor"]
    end

    W1 -->|08:30 Seg-Sex| API_GET
    API_GET --> W1
    W1 -->|Digest do Dia| EvoSend --> HenriqueWA

    EvoWebhook -->|Lead enviou msg| W2
    W2 -->|Busca por telefone| API_GET
    W2 -->|Muda para 'replied'| API_STAGE
    W2 -->|Salva conversa| API_INTERACTION
    W2 -->|Alerta instantâneo| EvoSend --> HenriqueWA

    W3 -->|Segunda 08:00| GPlaces
    GPlaces --> W3
    W3 -->|Envia cada lead| API_WEBHOOK
    API_WEBHOOK -->|IA Qualifica| CRM
    W3 -->|Resumo lote| EvoSend --> HenriqueWA
```

---

## 📦 Workflows Disponíveis (Prontos para Importação)

| Arquivo | Nome | Gatilho | Ação Principal |
| :--- | :--- | :--- | :--- |
| [`workflow-1-followup-digest.json`](file:///c:/Users/henri/Programacao/Projetos/Prospector-crm/integrations/n8n/workflow-1-followup-digest.json) | **Resumo Matinal de Follow-ups** | Cron Seg-Sex 08:30 | Envia resumo formatado no seu WhatsApp com follow-ups do dia, leads que responderam e meta diária. |
| [`workflow-2-whatsapp-replies.json`](file:///c:/Users/henri/Programacao/Projetos/Prospector-crm/integrations/n8n/workflow-2-whatsapp-replies.json) | **Lead Respondeu no WhatsApp** | Webhook Evolution API | Identifica o lead por telefone, move para `Respondeu`, registra a conversa no histórico e envia alerta push para você. |
| [`workflow-3-apify-gmaps-prospector.json`](workflow-3-apify-gmaps-prospector.json) | **Scraper Google Maps (Apify)** | Cron Semanal / Manual | Raspa nichos da Baixada Santista e envia em lote para o Webhook do CRM, onde a Gemini AI analisa cada empresa. |
| [`workflow-4-auto-outreach.json`](workflow-4-auto-outreach.json) | **Disparo Automático Seguro (Outreach)** | Cron Seg-Sex 10:00 / Manual | Puxa leads `analyzed` com WhatsApp, aplica fila anti-ban (60-115s, máx. 10/dia), envia via Evolution API, move para `contacted` e registra no histórico. |
| [`workflow-5-full-autopilot.json`](workflow-5-full-autopilot.json) | **Piloto Automático Completo** | Cron Seg-Sex 09:00 / Manual | Busca novos clientes, analisa com IA (`POST /api/automation/autopilot`), dispara via Evolution API com jitter anti-ban, grava log no CRM e envia relatório no WhatsApp do Henrique. Veja [AUTOPILOT.md](AUTOPILOT.md). |
| [`workflow-6-reply-checker.json`](workflow-6-reply-checker.json) | **Radar de Respostas (Sim vs. Não)** | Cron 11:30 e 17:30 Seg-Sex / Manual | Lê as conversas dos leads `contacted` na Evolution API, move quem respondeu para `replied`, lista quem ainda não respondeu e envia resumo no seu WhatsApp. |

---

## ⚙️ Variáveis de Ambiente no n8n

Para que os workflows funcionem sem você precisar alterar nós individualmente, configure as variáveis de ambiente no seu container do n8n (no `.env` do Docker ou nas **Variables** do n8n em `Settings > Variables`):

```bash
# URLs do Prospector CRM
PROSPECTOR_API_URL=https://api-prospector-delta.vercel.app
PROSPECTOR_WEB_URL=https://web-sigma-seven-fczm4c576k.vercel.app

# WhatsApp de Henrique para Alertas
HENRIQUE_WHATSAPP_NUMBER=5513991383222

# Evolution API (WhatsApp)
EVOLUTION_API_URL=https://sua-evolution-api.com
EVOLUTION_API_KEY=sua_chave_global_ou_da_instancia
EVOLUTION_INSTANCE=principal

# Apify (Workflow 3 - Google Maps Scraper)
APIFY_API_TOKEN=apify_api_token_aqui

# Limite diário anti-ban (Workflow 4 - Disparo Automático)
DAILY_OUTREACH_LIMIT=10
```

> [!TIP]
> Se você estiver rodando o CRM localmente em desenvolvimento, basta alterar `PROSPECTOR_API_URL=http://localhost:3333` ou usar uma URL de túnel como o Ngrok / Localtunnel.
>
> Para rodar o **n8n local** já com todas as variáveis carregadas, execute na raiz: `pwsh -File scripts/start-n8n.ps1` (usando `.env.n8n` copiado de `integrations/n8n/.env.n8n.example`).
>
> Para subir a **Evolution API v2 local** via Docker Desktop:
> `docker compose -f integrations/n8n/docker-compose.evolution.yml up -d`

---

## 🚀 Como Importar no seu n8n (Passo a Passo)

1. Abra o seu **n8n**.
2. Clique no menu superior direito do painel de workflows: **`...` (More options) > `Import from File`** (ou pressione `Ctrl + V` na tela colando o conteúdo do arquivo JSON).
3. Selecione o arquivo desejado:
   * `workflow-1-followup-digest.json`
   * `workflow-2-whatsapp-replies.json`
   * `workflow-3-apify-gmaps-prospector.json`
4. Clique em **Save** e ative a chave **Active** (se já configurou as variáveis de ambiente).

---

## 📲 Configuração do Webhook na Evolution API (Para o Workflow 2)

Na sua instância da Evolution API, você deve apontar o webhook para o n8n:

1. Acesse o painel da Evolution API ou faça uma requisição `POST /webhook/set/{sua-instancia}`:
```json
{
  "enabled": true,
  "url": "https://seu-n8n.com/webhook/evolution-messages-upsert",
  "webhook_by_events": false,
  "events": [
    "MESSAGES_UPSERT"
  ]
}
```
2. No n8n, quando um cliente responder ao seu WhatsApp comercial, o evento cairá instantaneamente no Workflow 2.
3. O n8n filtra mensagens de grupos (`@g.us`), ignora mensagens que você mesmo enviou (`fromMe: true`) e processa apenas clientes reais.

---

## 🛡️ Princípio Human-in-the-Loop (`AGENTS.md`)

Conforme a regra inviolável do repositório:
> **A automação coleta, organiza, qualifica e avisa. O humano revisa, decide e envia.**

* O n8n **nunca** enviará uma proposta ou abordagem de venda fria para o cliente sem o seu clique no CRM.
* Os envios automáticos para o WhatsApp são restritos a **você mesmo** (notificações matinais e alertas push de novos leads respondendo).
