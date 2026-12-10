---
type: guide
status: active
updated: 2026-12-10
tags:
  - automation
  - n8n
  - autopilot
---

# Guia do Piloto Automático (Busca → Análise → WhatsApp → Relatório)

O **Prospector CRM** possui modo **Piloto Automático Ponta a Ponta** orquestrado via **n8n + Evolution API**, mantendo visibilidade e auditoria completa de cada execução.

## Onde tudo é registrado
1. **Timeline do Lead (`interactions[]`):** toda análise automática e toda mensagem enviada/recebida fica salva dentro da ficha do lead.
2. **Diário do Piloto Automático (`GET /api/automation/logs`):** disponível na aba **Integrações & MCP → Piloto Automático & Logs** do CRM.
3. **Relatório no WhatsApp:** ao concluir o lote, o Workflow 5 envia um resumo executivo para `(13) 99138-3222`.

## Endpoints principais
- `POST /api/automation/autopilot` — descobre leads no rodízio regional, deduplica, analisa com IA e grava log.
- `GET /api/automation/logs` e `POST /api/automation/logs` — consulta e registro dos logs de execução.
- `POST /api/leads/:id/send-whatsapp` — disparo em 1 clique direto do `LeadDrawer` via Evolution API.

Relacionadas: [[Integracao n8n e Automacoes]] · [[Operating System]] · [[Roadmap]]
