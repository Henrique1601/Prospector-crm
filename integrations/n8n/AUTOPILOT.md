# 🤖 Guia Completo do Piloto Automático — Prospector CRM

Este documento explica **exatamente o que o sistema faz sozinho**, em qual ordem, e onde você acompanha cada passo para nunca ficar no escuro.

---

## 🔄 Fluxo Ponta a Ponta (Workflow 5)

Arquivo: [`workflow-5-full-autopilot.json`](workflow-5-full-autopilot.json)

```mermaid
flowchart LR
    Cron["⏰ 09:00 Seg-Sex<br/>(ou Manual)"] --> Auto["1. POST /api/automation/autopilot<br/>(Busca + Deduplica + Analisa IA)"]
    Auto --> Queue["2. Fila Segura<br/>(Max DAILY_OUTREACH_LIMIT=10<br/>Jitter 60s-115s)"]
    Queue --> Evo["3. Evolution API<br/>(Envia WhatsApp)"]
    Evo --> Stage["4. PATCH /stage -> contacted<br/>POST /interactions (Histórico)"]
    Stage --> Log["5. POST /api/automation/logs<br/>(Timeline no CRM)"]
    Log --> Notify["6. WhatsApp para Henrique<br/>(Relatório Executivo)"]
```

---

## 📋 O que acontece em cada etapa

1. **Procura novos clientes (`POST /api/automation/autopilot`):**
   - Faz rodízio automático entre os 5 nichos principais (`Odontologia`, `Estética`, `Imobiliárias`, `Auto Centers`, `Restaurantes`) e cidades da Baixada Santista (`Santos`, `Praia Grande`, `São Vicente`, `Guarujá`).
   - Remove duplicatas automaticamente (por link do Maps, telefone ou nome + cidade).
2. **Analisa com IA:**
   - Calcula `score` (0–100), `priority`, `opportunity` e gera as 6 variações de mensagem personalizada (`curiosity`, `invisible_loss`, `short`, etc.).
   - Move os novos leads de `new` para `analyzed` e registra na timeline do lead.
3. **Dispara no WhatsApp com Proteção Anti-Ban:**
   - Pega até `DAILY_OUTREACH_LIMIT` leads (padrão `10/dia`) com WhatsApp válido.
   - Aguarda um intervalo aleatório entre **60 e 115 segundos** entre cada envio.
   - Envia pela **Evolution API** (`POST /message/sendText/{instancia}`).
4. **Atualiza & Documenta Tudo:**
   - Cada lead abordado muda para `contacted` e recebe no histórico o texto exato que foi enviado.
   - Um registro consolidado é salvo em `GET /api/automation/logs` e aparece na aba **Integrações & MCP → Piloto Automático & Logs**.
   - Você recebe um **Relatório no seu WhatsApp (`5513991383222`)** com o resumo da rodada.
5. **Captura de Respostas (Workflow 2):**
   - Quando o cliente responde no WhatsApp, o [`workflow-2-whatsapp-replies.json`](workflow-2-whatsapp-replies.json) move o lead para `replied`, salva a resposta no histórico e te avisa na hora.

---

## 👀 Como acompanhar tudo (Zero Caixa-Preta)

- **No CRM Web:** Abra **Integrações & MCP → Piloto Automático & Logs** para ver cada rodada (data/hora, nicho, cidade, quantos descobertos, quantos analisados, quantos enviados e lista de empresas). Você também pode clicar em **Rodar Busca + Análise Agora** para testar na hora.
- **No WhatsApp:** Ao fim de cada rodada automática do Workflow 5, você recebe o resumo direto no seu número.
- **No n8n (`http://localhost:5678`):** A aba **Executions** mostra passo a passo cada nó executado com verde/vermelho.
