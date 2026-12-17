import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createRateLimiter, isAllowedCorsOrigin } from "./middleware/security.js";

describe("Security middleware", () => {
  it("permite origens oficiais e bloqueia origens desconhecidas", () => {
    expect(isAllowedCorsOrigin(undefined)).toBe(true);
    expect(isAllowedCorsOrigin("https://web-sigma-seven-fczm4c576k.vercel.app")).toBe(true);
    expect(isAllowedCorsOrigin("http://localhost:5173")).toBe(true);
    expect(isAllowedCorsOrigin("https://evil-site.example.com")).toBe(false);
  });

  it("bloqueia após exceder o limite de requisições por janela", async () => {
    const app = express();
    app.use("/test", createRateLimiter({ windowMs: 60_000, max: 2, keyPrefix: "test" }), (_req, res) => {
      res.json({ ok: true });
    });

    const r1 = await request(app).get("/test").set("x-test-rate-limit", "1");
    const r2 = await request(app).get("/test").set("x-test-rate-limit", "1");
    const r3 = await request(app).get("/test").set("x-test-rate-limit", "1");

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(429);
  });
});
