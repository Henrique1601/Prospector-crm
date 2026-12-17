import { attachDatabasePool } from "@vercel/functions";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Pool, type PoolClient } from "pg";
import { seedLeads } from "./seed.js";
import type { AutomationRunLog, Interaction, Lead, Store } from "./types.js";

const root = process.env.VERCEL
  ? path.join(process.env.TMPDIR || "/tmp", "prospector-crm")
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../data");
const file = path.join(root, "store.json");
const storeId = "default";

let databasePool: Pool | undefined;
let schemaReadyPromise: Promise<void> | undefined;
let writeQueue: Promise<void> = Promise.resolve();

const RELATIONAL_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS prospector_store (
  id text PRIMARY KEY,
  payload jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS leads (
  id text PRIMARY KEY,
  name text NOT NULL,
  segment text NOT NULL,
  city text NOT NULL,
  state text NOT NULL,
  address text,
  maps_url text,
  website text,
  phone text,
  whatsapp_url text,
  has_whatsapp boolean,
  stage text NOT NULL,
  score integer NOT NULL DEFAULT 0,
  priority text NOT NULL DEFAULT 'medium',
  site_status text NOT NULL DEFAULT 'unknown',
  digital_presence text NOT NULL DEFAULT 'unknown',
  opportunity text,
  reason text,
  suggested_message text,
  suggested_messages jsonb,
  next_action text,
  next_follow_up text,
  sources jsonb NOT NULL DEFAULT '[]'::jsonb,
  demo_brief text,
  demo_url text,
  demo_interest text,
  demo_status text,
  demo_project_type text,
  demo_primary_goal text,
  demo_information_confirmed boolean,
  demo_strategic_summary text,
  demo_prompt text,
  demo_platform text,
  demos jsonb,
  analyzed_at timestamptz,
  last_approach_type text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_leads_stage ON leads (stage);
CREATE INDEX IF NOT EXISTS idx_leads_city ON leads (city);
CREATE INDEX IF NOT EXISTS idx_leads_has_whatsapp ON leads (has_whatsapp);
CREATE INDEX IF NOT EXISTS idx_leads_phone ON leads (phone);
CREATE INDEX IF NOT EXISTS idx_leads_updated_at ON leads (updated_at DESC);

CREATE TABLE IF NOT EXISTS lead_interactions (
  id text PRIMARY KEY,
  lead_id text NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  type text NOT NULL,
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lead_interactions_lead_created ON lead_interactions (lead_id, created_at DESC);

CREATE TABLE IF NOT EXISTS automation_logs (
  id text PRIMARY KEY,
  source text NOT NULL,
  status text NOT NULL,
  niche text NOT NULL,
  city text NOT NULL,
  discovered integer NOT NULL DEFAULT 0,
  created integer NOT NULL DEFAULT 0,
  duplicates integer NOT NULL DEFAULT 0,
  analyzed integer NOT NULL DEFAULT 0,
  sent integer NOT NULL DEFAULT 0,
  summary text NOT NULL,
  details jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_automation_logs_created_at ON automation_logs (created_at DESC);
`;

function getDatabasePool() {
  if (!process.env.DATABASE_URL) return undefined;
  if (!databasePool) {
    const connectionUrl = new URL(process.env.DATABASE_URL);
    if (connectionUrl.searchParams.get("sslmode") === "require") {
      connectionUrl.searchParams.set("sslmode", "verify-full");
    }
    databasePool = new Pool({
      connectionString: connectionUrl.toString(),
      max: 3,
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 10_000
    });
    if (process.env.VERCEL) attachDatabasePool(databasePool);
  }
  return databasePool;
}

function serializeLeadRow(lead: Lead) {
  return {
    id: lead.id,
    name: lead.name,
    segment: lead.segment,
    city: lead.city,
    state: lead.state,
    address: lead.address ?? null,
    maps_url: lead.mapsUrl ?? null,
    website: lead.website ?? null,
    phone: lead.phone ?? null,
    whatsapp_url: lead.whatsappUrl ?? null,
    has_whatsapp: lead.hasWhatsapp ?? null,
    stage: lead.stage,
    score: Math.round(Number(lead.score) || 0),
    priority: lead.priority || "medium",
    site_status: lead.siteStatus || "unknown",
    digital_presence: lead.digitalPresence || "unknown",
    opportunity: lead.opportunity ?? null,
    reason: lead.reason ?? null,
    suggested_message: lead.suggestedMessage ?? null,
    suggested_messages: lead.suggestedMessages ?? null,
    next_action: lead.nextAction ?? null,
    next_follow_up: lead.nextFollowUp ?? null,
    sources: lead.sources || [],
    demo_brief: lead.demoBrief ?? null,
    demo_url: lead.demoUrl ?? null,
    demo_interest: lead.demoInterest ?? null,
    demo_status: lead.demoStatus ?? null,
    demo_project_type: lead.demoProjectType ?? null,
    demo_primary_goal: lead.demoPrimaryGoal ?? null,
    demo_information_confirmed: lead.demoInformationConfirmed ?? null,
    demo_strategic_summary: lead.demoStrategicSummary ?? null,
    demo_prompt: lead.demoPrompt ?? null,
    demo_platform: lead.demoPlatform ?? null,
    demos: lead.demos ?? null,
    analyzed_at: lead.analyzedAt ?? null,
    last_approach_type: lead.lastApproachType ?? null,
    created_at: lead.createdAt || new Date().toISOString(),
    updated_at: lead.updatedAt || new Date().toISOString()
  };
}

async function upsertRelationalStore(client: PoolClient, store: Store) {
  const leadRecords = store.leads.map(serializeLeadRow);
  const leadIds = store.leads.map((l) => l.id);

  if (leadRecords.length > 0) {
    await client.query(
      `INSERT INTO leads (
        id, name, segment, city, state, address, maps_url, website, phone, whatsapp_url, has_whatsapp,
        stage, score, priority, site_status, digital_presence, opportunity, reason, suggested_message,
        suggested_messages, next_action, next_follow_up, sources, demo_brief, demo_url, demo_interest,
        demo_status, demo_project_type, demo_primary_goal, demo_information_confirmed, demo_strategic_summary,
        demo_prompt, demo_platform, demos, analyzed_at, last_approach_type, created_at, updated_at
      )
      SELECT
        id, name, segment, city, state, address, maps_url, website, phone, whatsapp_url, has_whatsapp,
        stage, score, priority, site_status, digital_presence, opportunity, reason, suggested_message,
        suggested_messages, next_action, next_follow_up, sources, demo_brief, demo_url, demo_interest,
        demo_status, demo_project_type, demo_primary_goal, demo_information_confirmed, demo_strategic_summary,
        demo_prompt, demo_platform, demos, analyzed_at, last_approach_type, created_at, updated_at
      FROM jsonb_to_recordset($1::jsonb) AS r(
        id text, name text, segment text, city text, state text, address text, maps_url text,
        website text, phone text, whatsapp_url text, has_whatsapp boolean, stage text, score integer,
        priority text, site_status text, digital_presence text, opportunity text, reason text,
        suggested_message text, suggested_messages jsonb, next_action text, next_follow_up text,
        sources jsonb, demo_brief text, demo_url text, demo_interest text, demo_status text,
        demo_project_type text, demo_primary_goal text, demo_information_confirmed boolean,
        demo_strategic_summary text, demo_prompt text, demo_platform text, demos jsonb,
        analyzed_at timestamptz, last_approach_type text, created_at timestamptz, updated_at timestamptz
      )
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        segment = EXCLUDED.segment,
        city = EXCLUDED.city,
        state = EXCLUDED.state,
        address = EXCLUDED.address,
        maps_url = EXCLUDED.maps_url,
        website = EXCLUDED.website,
        phone = EXCLUDED.phone,
        whatsapp_url = EXCLUDED.whatsapp_url,
        has_whatsapp = EXCLUDED.has_whatsapp,
        stage = EXCLUDED.stage,
        score = EXCLUDED.score,
        priority = EXCLUDED.priority,
        site_status = EXCLUDED.site_status,
        digital_presence = EXCLUDED.digital_presence,
        opportunity = EXCLUDED.opportunity,
        reason = EXCLUDED.reason,
        suggested_message = EXCLUDED.suggested_message,
        suggested_messages = EXCLUDED.suggested_messages,
        next_action = EXCLUDED.next_action,
        next_follow_up = EXCLUDED.next_follow_up,
        sources = EXCLUDED.sources,
        demo_brief = EXCLUDED.demo_brief,
        demo_url = EXCLUDED.demo_url,
        demo_interest = EXCLUDED.demo_interest,
        demo_status = EXCLUDED.demo_status,
        demo_project_type = EXCLUDED.demo_project_type,
        demo_primary_goal = EXCLUDED.demo_primary_goal,
        demo_information_confirmed = EXCLUDED.demo_information_confirmed,
        demo_strategic_summary = EXCLUDED.demo_strategic_summary,
        demo_prompt = EXCLUDED.demo_prompt,
        demo_platform = EXCLUDED.demo_platform,
        demos = EXCLUDED.demos,
        analyzed_at = EXCLUDED.analyzed_at,
        last_approach_type = EXCLUDED.last_approach_type,
        updated_at = EXCLUDED.updated_at`,
      [JSON.stringify(leadRecords)]
    );
    await client.query("DELETE FROM leads WHERE NOT (id = ANY($1::text[]))", [leadIds]);
  } else {
    await client.query("DELETE FROM leads");
  }

  const interactions = store.leads.flatMap((lead) =>
    (lead.interactions || []).map((item) => ({
      id: item.id,
      lead_id: lead.id,
      type: item.type,
      content: item.content,
      created_at: item.createdAt || lead.updatedAt || new Date().toISOString()
    }))
  );

  if (interactions.length > 0) {
    await client.query(
      `INSERT INTO lead_interactions (id, lead_id, type, content, created_at)
       SELECT id, lead_id, type, content, created_at
       FROM jsonb_to_recordset($1::jsonb) AS r(
         id text, lead_id text, type text, content text, created_at timestamptz
       )
       ON CONFLICT (id) DO NOTHING`,
      [JSON.stringify(interactions)]
    );
  }

  const logs = (store.automationLogs || []).slice(0, 50).map((log) => ({
    id: log.id,
    source: log.source,
    status: log.status,
    niche: log.niche,
    city: log.city,
    discovered: log.discovered,
    created: log.created,
    duplicates: log.duplicates,
    analyzed: log.analyzed,
    sent: log.sent,
    summary: log.summary,
    details: log.details ?? null,
    created_at: log.createdAt || new Date().toISOString()
  }));

  if (logs.length > 0) {
    await client.query(
      `INSERT INTO automation_logs (
        id, source, status, niche, city, discovered, created, duplicates, analyzed, sent, summary, details, created_at
      )
      SELECT id, source, status, niche, city, discovered, created, duplicates, analyzed, sent, summary, details, created_at
      FROM jsonb_to_recordset($1::jsonb) AS r(
        id text, source text, status text, niche text, city text,
        discovered integer, created integer, duplicates integer, analyzed integer, sent integer,
        summary text, details jsonb, created_at timestamptz
      )
      ON CONFLICT (id) DO NOTHING`,
      [JSON.stringify(logs)]
    );
  }
}

async function ensureRelationalSchema(pool: Pool): Promise<void> {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      const client = await pool.connect();
      try {
        await client.query(RELATIONAL_SCHEMA_SQL);
        const countRes = await client.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM leads");
        if ((countRes.rows[0]?.count ?? 0) === 0) {
          const legacyRes = await client.query<{ payload: Store }>(
            "SELECT payload FROM prospector_store WHERE id = $1",
            [storeId]
          );
          const initial: Store = legacyRes.rows[0]?.payload || { leads: seedLeads(), automationLogs: [] };
          await client.query("BEGIN");
          await upsertRelationalStore(client, initial);
          await client.query("COMMIT");
        }
      } catch (err) {
        await client.query("ROLLBACK").catch(() => {});
        schemaReadyPromise = undefined;
        throw err;
      } finally {
        client.release();
      }
    })();
  }
  return schemaReadyPromise;
}

async function readDatabaseStore(pool: Pool): Promise<Store> {
  await ensureRelationalSchema(pool);

  const [leadsRes, interactionsRes, logsRes] = await Promise.all([
    pool.query("SELECT * FROM leads ORDER BY updated_at DESC"),
    pool.query("SELECT * FROM lead_interactions ORDER BY created_at DESC"),
    pool.query("SELECT * FROM automation_logs ORDER BY created_at DESC LIMIT 50")
  ]);

  const interactionsByLead = new Map<string, Interaction[]>();
  for (const row of interactionsRes.rows) {
    const list = interactionsByLead.get(row.lead_id) || [];
    list.push({
      id: row.id,
      type: row.type,
      content: row.content,
      createdAt: new Date(row.created_at).toISOString()
    });
    interactionsByLead.set(row.lead_id, list);
  }

  const leads: Lead[] = leadsRes.rows.map((row) => ({
    id: row.id,
    name: row.name,
    segment: row.segment,
    city: row.city,
    state: row.state,
    ...(row.address ? { address: row.address } : {}),
    ...(row.maps_url ? { mapsUrl: row.maps_url } : {}),
    ...(row.website ? { website: row.website } : {}),
    ...(row.phone ? { phone: row.phone } : {}),
    ...(row.whatsapp_url ? { whatsappUrl: row.whatsapp_url } : {}),
    ...(row.has_whatsapp !== null && row.has_whatsapp !== undefined ? { hasWhatsapp: row.has_whatsapp } : {}),
    stage: row.stage,
    score: row.score,
    priority: row.priority,
    siteStatus: row.site_status,
    digitalPresence: row.digital_presence,
    ...(row.opportunity ? { opportunity: row.opportunity } : {}),
    ...(row.reason ? { reason: row.reason } : {}),
    ...(row.suggested_message ? { suggestedMessage: row.suggested_message } : {}),
    ...(row.suggested_messages ? { suggestedMessages: row.suggested_messages } : {}),
    ...(row.next_action ? { nextAction: row.next_action } : {}),
    ...(row.next_follow_up ? { nextFollowUp: row.next_follow_up } : {}),
    sources: Array.isArray(row.sources) ? row.sources : [],
    interactions: interactionsByLead.get(row.id) || [],
    ...(row.demo_brief ? { demoBrief: row.demo_brief } : {}),
    ...(row.demo_url ? { demoUrl: row.demo_url } : {}),
    ...(row.demo_interest ? { demoInterest: row.demo_interest } : {}),
    ...(row.demo_status ? { demoStatus: row.demo_status } : {}),
    ...(row.demo_project_type ? { demoProjectType: row.demo_project_type } : {}),
    ...(row.demo_primary_goal ? { demoPrimaryGoal: row.demo_primary_goal } : {}),
    ...(row.demo_information_confirmed !== null && row.demo_information_confirmed !== undefined
      ? { demoInformationConfirmed: row.demo_information_confirmed }
      : {}),
    ...(row.demo_strategic_summary ? { demoStrategicSummary: row.demo_strategic_summary } : {}),
    ...(row.demo_prompt ? { demoPrompt: row.demo_prompt } : {}),
    ...(row.demo_platform ? { demoPlatform: row.demo_platform } : {}),
    ...(row.demos ? { demos: row.demos } : {}),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    ...(row.analyzed_at ? { analyzedAt: new Date(row.analyzed_at).toISOString() } : {}),
    ...(row.last_approach_type ? { lastApproachType: row.last_approach_type } : {})
  }));

  const automationLogs: AutomationRunLog[] = logsRes.rows.map((row) => ({
    id: row.id,
    source: row.source,
    status: row.status,
    niche: row.niche,
    city: row.city,
    discovered: row.discovered,
    created: row.created,
    duplicates: row.duplicates,
    analyzed: row.analyzed,
    sent: row.sent,
    summary: row.summary,
    ...(row.details ? { details: row.details } : {}),
    createdAt: new Date(row.created_at).toISOString()
  }));

  return { leads, automationLogs };
}

export async function readStore(): Promise<Store> {
  const pool = getDatabasePool();
  if (pool) return readDatabaseStore(pool);

  try { return JSON.parse(await readFile(file, "utf8")) as Store; }
  catch {
    const initial = { leads: seedLeads() };
    await writeStore(initial);
    return initial;
  }
}

export async function writeStore(store: Store) {
  const task = writeQueue.then(async () => {
    const pool = getDatabasePool();
    if (pool) {
      await ensureRelationalSchema(pool);
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await upsertRelationalStore(client, store);
        await client.query(
          "INSERT INTO prospector_store (id, payload, updated_at) VALUES ($1, $2::jsonb, now()) ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload, updated_at = now()",
          [storeId, JSON.stringify(store)]
        );
        await client.query("COMMIT");
      } catch (err) {
        await client.query("ROLLBACK").catch(() => {});
        throw err;
      } finally {
        client.release();
      }
      return;
    }

    await mkdir(root, { recursive: true });
    const tmpFile = `${file}.tmp`;
    await writeFile(tmpFile, JSON.stringify(store, null, 2), "utf8");
    await rename(tmpFile, file);
  });

  writeQueue = task.catch(() => {});
  return task;
}

export async function updateStore<T>(mutator: (store: Store) => Promise<T> | T): Promise<T> {
  const store = await readStore();
  const result = await mutator(store);
  await writeStore(store);
  return result;
}
