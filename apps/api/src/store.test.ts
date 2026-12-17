import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readStore, writeStore } from "./store.js";

describe("Store & Relational Migration", () => {
  it("contém a migration SQL relacional com tabelas leads, lead_interactions e automation_logs", () => {
    const sqlPath = path.resolve(process.cwd(), "migrations/002_create_relational_tables.sql");
    const sql = readFileSync(sqlPath, "utf8");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS leads");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS lead_interactions");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS automation_logs");
    expect(sql).toContain("idx_leads_stage");
    expect(sql).toContain("idx_leads_has_whatsapp");
  });

  it("lê e grava o store local de forma consistente", async () => {
    const store = await readStore();
    expect(Array.isArray(store.leads)).toBe(true);
    await writeStore(store);
    const reloaded = await readStore();
    expect(reloaded.leads.length).toBe(store.leads.length);
  });
});
