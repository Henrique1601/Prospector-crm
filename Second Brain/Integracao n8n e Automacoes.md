---
type: integration
project: Prospector CRM
status: active
updated: 2026-12-11
tags:
  - n8n
  - automacao
  - evolution-api
  - apify
  - whatsapp
---

# Integração n8n & Automações Comerciais

Esta nota documenta a arquitetura de automação assíncrona do **Prospector CRM** conectado ao **n8n**, à **Evolution API** (WhatsApp) e ao **Apify** (Google Maps).

---

## 🧭 Princípio Operacional Central

Conforme documentado em [[Agent And AI Guardrails]], a regra fundamental da operação comercial de Henrique é:
> **A IA e os robôs coletam, estruturam, diagnosticam e notificam; o humano decide, valida e envia.**

Nenhum robô no n8n dispara mensagens frias de venda ou propostas sem que Henrique abra a ficha do lead e clique explicitamente no WhatsApp.

---

## ⚡ Os 3 Workflows Estratégicos

### 1. Resumo Matinal no WhatsApp (08:30)
- **Arquivo:** `integrations/n8n/workflow-1-followup-digest.json`
- **Gatilho:** Cron de segunda a sexta às 08:30.
- **Funcionamento:**
  1. O n8n faz `GET /api/leads`.
  2. Filtra leads que possuem `nextFollowUp` marcado para a data de hoje.
  3. Identifica leads que responderam recentemente (`stage = 'replied'`) e oportunidades quentes.
  4. Envia mensagem formatada com links diretos no WhatsApp de Henrique `(13) 99138-3222`.

### 2. Auto-Atualização de Estágio ao Receber Resposta do Lead
- **Arquivo:** `integrations/n8n/workflow-2-whatsapp-replies.json`
- **Gatilho:** Webhook da Evolution API ouvindo evento `MESSAGES_UPSERT`.
- **Funcionamento:**
  1. Filtra para processar apenas mensagens de clientes (ignora grupos `@g.us` e mensagens enviadas por Henrique `fromMe: true`).
  2. Consulta a API do CRM (`GET /api/leads?phone=...`).
  3. Ao encontrar o lead:
     - Dispara `PATCH /api/leads/:id/stage` para mover o card para o estágio **"Respondeu"** (`replied`).
     - Dispara `POST /api/leads/:id/interactions` registrando a mensagem recebida no histórico.
     - Envia um alerta push com som no WhatsApp de Henrique com o nome da empresa, a mensagem e o link de 1 clique para abrir o CRM.

### 3. Scraper Periódico de Nichos no Google Maps (Apify)
- **Arquivo:** `integrations/n8n/workflow-3-apify-gmaps-prospector.json`
- **Gatilho:** Cron semanal (Segunda-feira 08:00) ou execução manual por nicho.
- **Funcionamento:**
  1. Define a busca local (ex: *"Clínica Odontológica em Santos SP"*, *"Oficina Mecânica em Santos"*).
  2. Roda o ator `compass/crawler-google-places` da Apify.
  3. Envia os resultados via loop para o webhook do CRM (`POST /api/webhooks/lead`).
  4. O CRM roda a **Gemini AI** automaticamente para:
     - Detectar presença de site e WhatsApp.
     - Calcular o **Score de Conversão (0-100)**.
     - Gerar as 3 variações de roteiro de abordagem.
  5. Notifica Henrique no WhatsApp com o total de novos leads prontos para abordagem.

### 4. Disparo Automático Seguro (10:00)
- **Arquivo:** `integrations/n8n/workflow-4-auto-outreach.json`
- **Funcionamento:** Busca leads em `analyzed` com WhatsApp validado e dispara com jitter anti-ban (`60s–115s`).

### 5. Piloto Automático Completo (09:00)
- **Arquivo:** `integrations/n8n/workflow-5-full-autopilot.json`
- **Funcionamento:** Aciona `/api/automation/autopilot`, monta fila deduplicada por últimos 8 dígitos, valida cada número na Evolution API (`/chat/whatsappNumbers`) antes de enviar e gera relatório executivo. Se o número falhar na validação, aciona o Sub-workflow `07`.

### 6. Radar de Respostas — Sim vs Não (11:30 e 17:30)
- **Arquivo:** `integrations/n8n/workflow-6-reply-checker.json`
- **Funcionamento:** Varre leads em `contacted` na Evolution API (`/chat/findMessages`), ordena `clientReplies` por `messageTimestamp` decrescente, move quem respondeu para `replied` e envia resumo consolidado.

### 7. Pesquisa Profunda WhatsApp — Google + Apify (Sub-workflow)
- **Arquivo:** `integrations/n8n/workflow-7-deep-whatsapp-enrichment.json` (`N8N_DEEP_ENRICH_WORKFLOW_ID`)
- **Funcionamento (3 camadas + Early Return):**
  1. **Google Maps (`compass~crawler-google-places`):** busca telefones alternativos e `website`.
  2. **Site Oficial:** extrai links `wa.me/`, `tel:`, telefones fixos e celulares e `@instagram`. Se já validar um WhatsApp na Evolution API, retorna imediatamente sem gastar créditos no Instagram.
  3. **Instagram (`apify~google-search-scraper` + `apify~instagram-profile-scraper` + Linktree/agregadores):** descobre o perfil, lê bio/links (fixos + celulares + `tel:`) e revalida candidatos na Evolution API.
  4. Salva descobertas (`phone`, `hasWhatsapp: true`, `whatsappUrl: "https://wa.me/..."`, `website`, `instagram`) via `PATCH /api/leads/:id`.

### 8. Piloto Automático Direto — Sem Trava de Número
- **Arquivo:** `integrations/n8n/workflow-8-autopilot-direct-send.json`
- **Funcionamento:** Variante do `05` (inativa por padrão para evitar conflito de cron) que envia sem a verificação prévia de número na Evolution API, com `retryOnFail` (3x) na API e `continueRegularOutput` no envio para registrar eventuais falhas sem parar o loop.

### 9. Repescagem de Leads Sem WhatsApp (Gerar Link `wa.me`)
- **Arquivo:** `integrations/n8n/workflow-9-reprocess-no-whatsapp.json`
- **Funcionamento:** Execução manual sob demanda que busca `GET /api/leads`, filtra leads sem WhatsApp/link (`!hasWhatsapp || !whatsappUrl`), aciona o Sub-workflow `07` em lote (até `REPROCESS_LIMIT`, padrão `25`) e envia no WhatsApp de Henrique o resumo dos links `https://wa.me/...` gerados.

### 10. Analisar Todos os Leads em Lote (IA)
- **Arquivo:** `integrations/n8n/workflow-10-batch-analyze-leads.json`
- **Funcionamento:** Execução manual sob demanda que busca leads pendentes (`stage=new`, até `BATCH_ANALYZE_LIMIT || 50`), dispara `POST /api/leads/:id/analyze` um a um com pausa de 1s e envia no WhatsApp de Henrique o ranking dos melhores scores.

### 11. Procurar Novos Clientes (Sem Disparar WhatsApp)
- **Arquivo:** `integrations/n8n/workflow-11-discover-clients-only.json`
- **Funcionamento:** Execução manual ou agendada (`08:00` seg–sex, inativa por padrão) que aciona `POST /api/automation/autopilot` com a mesma rotação de nichos/cidades do CRM para captar, deduplicar e analisar novos clientes com IA sem enviar nenhuma mensagem de WhatsApp.

---

## 🛡️ Padrões de Confiabilidade & Correções Aplicadas
- **Workflow `00` — Alerta Global de Erros (`integrations/n8n/workflow-0-global-error-handler.json`):** `Error Trigger` (`LoapTxUbu80BrqUo`) conectado em `settings.errorWorkflow` de todos os fluxos `01`–`09`.
- **Trava de Horário Comercial (`04`, `05`, `08`):** bloqueia disparos fora de seg–sex `08:00–18:59` (`America/Sao_Paulo`), com override opcional via `ALLOW_AFTER_HOURS=true`.
- **Economia de Apify no `07`:** testa variação de 9º dígito do número original e lê primeiro o `website` já salvo no CRM antes de acionar o Apify Google Maps.
- **Transcrição de Áudio no `02`:** quando chega `audioMessage` e `GEMINI_API_KEY` está configurada, baixa o áudio na Evolution API (`/chat/getBase64FromMediaMessage`) e transcreve via `gemini-2.5-flash` antes de salvar e alertar.
- **Cadência de 2º Toque no `06`:** destaca leads sem resposta há `3+` dias com sugestão pronta de *bump* no relatório.
- **Resiliência HTTP (`retryOnFail: true` 3x + `alwaysOutputData: true`):** aplicada em todos os workflows (`01` a `09`) contra *cold-starts* da API Vercel/Neon e retornos vazios do Apify.
- **Instância Padronizada:** fallback unificado para `EVOLUTION_INSTANCE || 'Principal'` em todos os fluxos.
- **Anti-Duplicidade & Opt-out (`workflow-2`, `workflow-3`, `workflow-4`):** deduplicação de `messageId` via static data no webhook (evita alertas repetidos em retries), detecção automática de opt-out (`parar`, `não tenho interesse` → estágio `lost`) e dedupe por últimos 8 dígitos.
- **Busca de Telefone Tolerante ao 9º Dígito (`GET /api/leads?phone=...` e `workflow-6`):** compara também pelos últimos 8 dígitos (`endsWith(last8Param)`) e calcula `altRemoteJid` no Radar de Respostas.
- **Webhook Evolution v2 (`workflow-2`):** suporte a payload em array, extração de número real em `@lid` via `remoteJidAlt` / `sender` e registro de áudios/mídias sem legenda (`[Áudio recebido no WhatsApp]`) para não perder nenhuma resposta.
- **Prevenção de Paradas Silenciosas:** `alwaysOutputData: true` nos nós HTTP do Sub-workflow `07` e guarda de `leadName` vazio.
- **Docker Compose (`integrations/n8n/docker-compose.evolution.yml`):** expõe `APIFY_API_TOKEN` e `N8N_DEEP_ENRICH_WORKFLOW_ID` para o container `prospector-n8n`.

---

## 🔗 Endpoints do CRM Consumidos pelo n8n

| Ação | Método | Rota | Descrição |
| :--- | :--- | :--- | :--- |
| **Buscar Leads** | `GET` | `/api/leads?phone={numero}` ou `?q={termo}` | Busca rápida por telefone normalizado ou nome |
| **Atualizar Estágio** | `PATCH` | `/api/leads/:id/stage` | Atualiza estágio (`replied`, `meeting`, `won`, etc.) |
| **Registrar Interação** | `POST` | `/api/leads/:id/interactions` | Insere notas e mensagens no histórico com timestamp |
| **Entrada de Lead** | `POST` | `/api/webhooks/lead` | Cria o lead e dispara qualificação imediata por Gemini AI |

---

## 📚 Notas Relacionadas

- [[Prospector CRM Index]] — Índice mestre do Second Brain
- [[Guia de Uso do CRM]] — Manual de operação diária
- [[Agent And AI Guardrails]] — Limites de atuação autônoma e aprovação humana
- [[Architecture Map]] — Diagrama de serviços e componentes
