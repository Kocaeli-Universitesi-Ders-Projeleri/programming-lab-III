import { createHash } from 'node:crypto';
import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
const message = { message: 'Çok fazla istek gönderildi. Lütfen biraz bekleyip tekrar deneyin.' };
export const generalLimit = rateLimit({ windowMs: 60000, limit: 10000, standardHeaders: 'draft-7', legacyHeaders: false, message });
export const loginIpLimit = rateLimit({ windowMs: 15 * 60000, limit: 1000, standardHeaders: 'draft-7', legacyHeaders: false, message });
export const loginAccountLimit = rateLimit({ windowMs: 15 * 60000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false, message, keyGenerator: req => createHash('sha256').update(typeof req.body?.identifier === 'string' ? req.body.identifier.trim().toLowerCase() : 'invalid').digest('hex') });
export const registrationIpLimit = rateLimit({ windowMs: 60 * 60000, limit: 1000, standardHeaders: 'draft-7', legacyHeaders: false, message });
export const registrationIdentityLimit = rateLimit({ windowMs: 60 * 60000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false, message,
  keyGenerator: req => createHash('sha256').update(typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : 'invalid').digest('hex') });
export function anonymousWorkAdmission(maxTotal = 2) {
  let running = 0;
  return (_req: Request, res: Response, next: NextFunction) => {
    if (running >= maxTotal) { res.setHeader('Retry-After', '5'); res.status(429).json(message); return; }
    running++; let released = false;
    const release = () => { if (!released) { released = true; running--; } };
    res.locals.releaseHeavyWork = release;
    res.once('finish', release); res.once('close', () => { if (!res.locals.heavyProcessing) release(); });
    next();
  };
}
export function userLimit(limit: number, windowMs: number) { return rateLimit({ limit, windowMs, message, standardHeaders: 'draft-7', legacyHeaders: false, keyGenerator: req => req.authUser?.id ?? 'unauthenticated' }); }
export const uploadLimit = userLimit(10, 15 * 60000);
export const adminWriteLimit = userLimit(60, 60000);
export function heavyWorkAdmission(maxTotal = 2, exclusive = (_req: Request) => false) {
  let running = 0, exclusiveRunning = false; const users = new Set<string>();
  return (req: Request, res: Response, next: NextFunction) => {
    const user = req.authUser?.id;
    if (!user) { res.status(401).json({ message: 'Oturum gerekli.' }); return; }
    const requiresExclusiveSlot = exclusive(req);
    if (running >= maxTotal || users.has(user) || (requiresExclusiveSlot && exclusiveRunning)) { res.setHeader('Retry-After', '5'); res.status(429).json({ message: 'Dosya işlemi sürüyor. Birkaç saniye sonra yeniden deneyin.' }); return; }
    running++; users.add(user); let released = false;
    if (requiresExclusiveSlot) exclusiveRunning = true;
    const release = () => { if (released) return; released = true; running--; users.delete(user); if (requiresExclusiveSlot) exclusiveRunning = false; };
    res.once('finish', release);
    res.once('close', () => { if (!res.locals.heavyProcessing) release(); });
    res.locals.releaseHeavyWork = release;
    next();
  };
}
const ocrRoutes = new Set(['/applications', '/applications/extract', '/applications/:id/documents', '/admin/applications/:id']);
export const admitHeavyWork = heavyWorkAdmission(2, req => Boolean(env.OCR_SPACE_API_KEY) && ocrRoutes.has(req.route?.path));
export function withHeavyWork(handler: RequestHandler): RequestHandler {
  return async (req, res, next) => { res.locals.heavyProcessing = true; try { await handler(req, res, next); } catch (error) { next(error); } finally { res.locals.releaseHeavyWork?.(); } };
}
