import type { CorsOptions } from "cors";
import type { NextFunction, Request, Response } from "express";

const DEFAULT_ALLOWED_ORIGINS = [
  "https://web-sigma-seven-fczm4c576k.vercel.app",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4173",
  "http://127.0.0.1:4173"
];

export function getAllowedOrigins(): string[] {
  const custom = (process.env.CORS_ALLOWED_ORIGINS || "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  return Array.from(new Set([...DEFAULT_ALLOWED_ORIGINS, ...custom]));
}

export function isAllowedCorsOrigin(origin?: string): boolean {
  if (!origin) return true; // Server-to-server (n8n, webhooks, curl, Vitest)
  const allowed = getAllowedOrigins();
  if (allowed.includes(origin)) return true;
  if (/^https:\/\/web-[a-z0-9-]+-henriquebezerra[a-z0-9-]*\.vercel\.app$/i.test(origin)) {
    return true;
  }
  return false;
}

export function buildCorsOptions(): CorsOptions {
  return {
    origin(origin, callback) {
      if (isAllowedCorsOrigin(origin)) {
        return callback(null, true);
      }
      return callback(new Error("Origem não autorizada pelo CORS"));
    }
  };
}

export function securityHeaders(_req: Request, res: Response, next: NextFunction) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
}

interface RateLimitOptions {
  windowMs: number;
  max: number;
  keyPrefix: string;
}

export function createRateLimiter({ windowMs, max, keyPrefix }: RateLimitOptions) {
  const hits = new Map<string, { count: number; resetAt: number }>();

  return (req: Request, res: Response, next: NextFunction) => {
    if (process.env.VITEST && req.headers["x-test-rate-limit"] !== "1") {
      return next();
    }

    const now = Date.now();
    if (hits.size > 500) {
      for (const [k, entry] of hits.entries()) {
        if (entry.resetAt <= now) hits.delete(k);
      }
    }

    const ip = req.ip || req.socket.remoteAddress || "unknown";
    const key = `${keyPrefix}:${ip}`;
    const existing = hits.get(key);

    if (!existing || existing.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      res.setHeader("X-RateLimit-Remaining", String(Math.max(0, max - 1)));
      return next();
    }

    if (existing.count >= max) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      res.setHeader("X-RateLimit-Remaining", "0");
      return res.status(429).json({
        message: "Muitas requisições em sequência. Aguarde alguns segundos e tente novamente."
      });
    }

    existing.count += 1;
    res.setHeader("X-RateLimit-Remaining", String(Math.max(0, max - existing.count)));
    return next();
  };
}
