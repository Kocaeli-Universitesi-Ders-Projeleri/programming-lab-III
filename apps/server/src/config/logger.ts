import pino from 'pino';
import type { Request, Response } from 'express';
import type { Options } from 'pino-http';

export const httpLogOptions: Options<Request, Response> = {
  wrapSerializers: false,
  serializers: {
    req: (req: Request) => ({ id: req.id, method: req.method }),
    res: (res: Response) => ({ statusCode: res.statusCode }),
  },
  customErrorObject: (_req, res, _error, log) => {
    if (!res.locals.databaseUnavailable) return log;
    return { res: log.res, responseTime: log.responseTime, code: 'DATABASE_UNAVAILABLE' };
  },
  customErrorMessage: (_req, res) => res.locals.databaseUnavailable ? 'Veritabanına ulaşılamıyor.' : 'request errored',
};
export const logger = pino({ redact: ['req.headers.authorization', 'req.headers.cookie', 'req.headers["x-csrf-token"]', 'res.headers["set-cookie"]', 'password', 'MONGODB_URI'] });
