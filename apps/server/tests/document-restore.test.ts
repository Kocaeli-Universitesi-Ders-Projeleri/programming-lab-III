import express from 'express';
import request from 'supertest';
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
vi.mock('../src/middleware/auth.js', async original => ({ ...await original<any>(), authenticate: (req: any, _res: any, next: any) => { req.authUser = { id: '0123456789abcdef01234567', role: 'ROLE_STUDENT' }; next(); } }));
vi.mock('../src/services/privateStorage.js', () => ({ savePrivateFile: vi.fn(), readPrivateFile: vi.fn(), removePrivateFile: vi.fn(), privateStorageBackend: () => 'mongodb' }));
import { applicationRoutes } from '../src/routes/applications.js';
import { Application, Document } from '../src/models/application.js';
import { GoogleFormSubmission } from '../src/models/GoogleFormSubmission.js';
import { AuditLog } from '../src/models/auth.js';
import { savePrivateFile, readPrivateFile } from '../src/services/privateStorage.js';

const id = '0123456789abcdef01234568';
const application = '0123456789abcdef01234569';
const bytes = Buffer.from('synthetic original document');
const digest = createHash('sha256').update(bytes).digest('hex');
const mongoKey = 'mongo:0123456789abcdef01234570.pdf';
const server = express();
server.use(applicationRoutes);
server.use((error: any, _req: any, res: any, _next: any) => res.status(error.status || 500).json({ message: error.message }));
let document: any;
let session: any;
beforeEach(() => {
  document = { _id: id, application, storageKey: 'abcdef.pdf', size: bytes.length, sha256: digest };
  session = { withTransaction: async (callback: any) => callback(), endSession: vi.fn() };
  vi.spyOn(mongoose, 'startSession').mockResolvedValue(session);
  vi.spyOn(Document, 'findOne').mockReturnValue({ select: async () => document } as any);
  vi.spyOn(Application, 'findOne').mockReturnValue({ select: () => ({ then: (resolve: any) => resolve({ _id: application, formVersion: 3 }), session: async () => ({ _id: application, formVersion: 3 }) }) } as any);
  vi.spyOn(Document, 'updateOne').mockResolvedValue({ matchedCount: 1, modifiedCount: 1 } as any);
  vi.spyOn(GoogleFormSubmission, 'updateOne').mockResolvedValue({ modifiedCount: 1 } as any);
  vi.spyOn(AuditLog, 'create').mockResolvedValue([] as any);
  vi.mocked(savePrivateFile).mockResolvedValue(mongoKey);
  vi.mocked(readPrivateFile).mockRejectedValue(new Error('missing'));
});
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); });

const upload = (file: Buffer) => request(server).post(`/documents/${id}/restore`).attach('file', file, 'original.pdf');

it('restores only identical original bytes and requeues an existing missing-document delivery', async () => {
  expect((await upload(Buffer.from('different'))).status).toBe(409);
  expect(savePrivateFile).not.toHaveBeenCalled();
  expect((await upload(bytes)).status).toBe(200);
  expect(savePrivateFile).toHaveBeenCalledWith(bytes, 'pdf');
  expect(Document.updateOne).toHaveBeenCalledWith({ _id: id, storageKey: 'abcdef.pdf', owner: '0123456789abcdef01234567' }, { $set: { storageKey: mongoKey } }, { session });
  expect(GoogleFormSubmission.updateOne).toHaveBeenCalledWith({ application, sourceVersion: 3, status: { $in: ['PENDING', 'FAILED'] }, lastError: 'DOCUMENT_UNAVAILABLE' }, { $set: { status: 'PENDING', nextAttemptAt: expect.any(Date), lastError: null } }, { session });
  expect(Application.findOne).toHaveBeenCalledWith({ _id: application, document: id, deletedAt: null, student: '0123456789abcdef01234567' });
});

it('rejects inaccessible documents and does not duplicate an already restored file', async () => {
  document = null;
  expect((await upload(bytes)).status).toBe(404);
  expect(savePrivateFile).not.toHaveBeenCalled();
  document = { _id: id, application, storageKey: mongoKey, size: bytes.length, sha256: digest };
  vi.mocked(readPrivateFile).mockResolvedValue(bytes);
  expect((await upload(bytes)).status).toBe(200);
  expect(savePrivateFile).not.toHaveBeenCalled();
});
