import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { isValidIntegrationToken } from "../integration.js";

export const authRouter = Router();

authRouter.get("/auth/status", (_req, res) => {
  res.json({ protected: Boolean(process.env.CRM_ACCESS_TOKEN) });
});

authRouter.post("/auth/verify", (req, res) => {
  const configuredToken = process.env.CRM_ACCESS_TOKEN;
  if (!configuredToken) return res.json({ ok: true, protected: false });
  const { token } = z.object({ token: z.string().min(1) }).parse(req.body || {});
  if (!isValidIntegrationToken(`Bearer ${token}`, configuredToken)) {
    return res.status(401).json({ ok: false, message: "Chave de acesso inválida" });
  }
  return res.json({ ok: true, protected: true });
});

export function requireCrmAuth(req: Request, res: Response, next: NextFunction) {
  const configuredToken = process.env.CRM_ACCESS_TOKEN;
  if (!configuredToken) return next();

  const publicPaths = ["/health", "/auth/status", "/auth/verify", "/mcp", "/integrations/leads", "/webhooks/lead"];
  if (publicPaths.some((p) => req.path === p) || /^\/proposals\/[^/]+\/(public|approve)$/.test(req.path)) {
    return next();
  }

  const headerToken = req.headers["x-crm-token"]
    ? `Bearer ${String(req.headers["x-crm-token"])}`
    : req.headers.authorization;

  if (!isValidIntegrationToken(headerToken, configuredToken)) {
    return res.status(401).json({ message: "Autenticação necessária para acessar o CRM." });
  }
  return next();
}
