import { createHash } from 'node:crypto';
import type { ValidationOptions } from '../config/validation.js';
import { ENGINE_VERSION } from '../validators/ValidationEngine.js';
export function validationConfigHash(options: ValidationOptions): string {
  const periods=Object.fromEntries(Object.entries(options.academicPeriods).sort(([a],[b])=>a.localeCompare(b)).map(([key,value])=>[key,{start:value.start,end:value.end}]));
  return createHash('sha256').update(JSON.stringify({policy:options.policy ?? 'FINAL',validateTcChecksum:options.validateTcChecksum,academicPeriods:periods})).digest('hex');
}
export function isReportPolicyStale(report: {policy?: string | null;engineVersion?: string | null;engineComplete?: boolean | null;validationConfigHash?: string | null} | null | undefined, options:ValidationOptions): boolean {
  return !report || report.policy !== (options.policy ?? 'FINAL') || report.engineVersion !== ENGINE_VERSION || !report.engineComplete || report.validationConfigHash !== validationConfigHash(options);
}
export function canDeliverTestGoogleForm(enabled: boolean, environment: string): boolean {
  return enabled && environment !== 'production';
}
