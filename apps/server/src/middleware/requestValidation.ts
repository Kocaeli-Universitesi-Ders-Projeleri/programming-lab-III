import {adminListQuery,validDateRanges} from '../services/adminApplicationFilters.js';
import { z } from 'zod';
import type { Request, Response, NextFunction } from 'express';
const empty = z.object({}).strict();
const list = z.object({ status: z.enum(['UPLOADED','UNDER_REVIEW','INVALID','APPROVED','COMPLETED']).optional(), page: z.string().regex(/^[1-9]\d{0,5}$/).optional() }).strict();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const adminList = adminListQuery;
const students = z.object({ q: z.string().max(100).optional(), department: z.string().max(100).optional(), page: z.string().regex(/^[1-9]\d{0,5}$/).optional() }).strict();
export const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i);
export function validateQuery(req: Request, res: Response, next: NextFunction) {
  const schema = req.path==='/admin/reports/applications'?adminList.omit({page:true}): /^\/admin\/applications\/[a-f\d]{24}\/audit$/i.test(req.path) ? list.pick({ page: true }) : req.path === '/admin/students' ? students : req.path === '/admin/student-references' ? students.omit({ department: true }) : ['/admin/applications', '/admin/applications/completed'].includes(req.path) ? adminList : req.path === '/students/me/applications' ? list : empty;
  const parsed=schema.safeParse(req.query);
  if (!parsed.success || ['/admin/applications','/admin/applications/completed','/admin/reports/applications'].includes(req.path)&&!validDateRanges(parsed.data as any)) { res.status(400).json({ message: 'Sorgu alanları veya değerleri geçersiz.' }); return; }
  next();
}
