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
