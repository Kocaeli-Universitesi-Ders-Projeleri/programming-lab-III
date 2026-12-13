import type {ClientSession} from 'mongoose';
import {applicationSchema} from '@kou/shared';
import {Application,ValidationReport} from '../models/application.js';
import {loadValidationOptions} from '../config/validation.js';
import {isReportPolicyStale} from './validationPolicy.js';
import {requireCurrentComparison} from './comparisonReports.js';
import {buildApplicationReport} from './buildApplicationReport.js';
import {verifyEk17Row,type Ek17Row} from './ek17Workbook.js';
import {HttpError} from '../utils/httpError.js';
export interface Ek17Selection {id:string;version:number;givenName:string;familyName:string}
export async function loadEk17Rows(selections:Ek17Selection[],session:ClientSession):Promise<Ek17Row[]> {
  const options=await loadValidationOptions();
  if(options.policy!=='FINAL')throw new HttpError(409,'Ek-17 yalnız FINAL doğrulaması ile üretilebilir.');
  const rows:Ek17Row[]=[];
  for(const selected of selections){
    const record=await Application.findOne({_id:selected.id,deletedAt:null}).session(session).lean();
    if(!record)throw new HttpError(404,'Seçilen başvurulardan biri bulunamadı.');
    if(record.status!=='COMPLETED'||record.version!==selected.version)throw new HttpError(409,'Seçilen başvuru tamamlanmamış veya sürümü değişmiş. Listeyi yenileyin.');
    const saved=await ValidationReport.findOne({application:record._id}).session(session).lean();
    if(isReportPolicyStale(saved,options)||!saved?.readyForApproval)throw new HttpError(409,'Seçilen başvurunun FINAL raporu güncel ve onaya hazır olmalıdır.');
    const parsed=applicationSchema.safeParse(record.data);
    if(!parsed.success)throw new HttpError(409,'Seçilen başvurunun zorunlu bilgileri eksik veya geçersiz.');
    await requireCurrentComparison(String(record._id),session);
    const fresh=await buildApplicationReport(parsed.data,String(record.student),record.manualChecks,session);
    if(isReportPolicyStale(fresh,options)||!fresh.readyForApproval||fresh.calculatedDays===null)throw new HttpError(409,'Seçilen başvurunun güncel doğrulaması Ek-17 üretimine izin vermiyor.');
    const row={id:selected.id,data:parsed.data,calculatedDays:fresh.calculatedDays,givenName:selected.givenName,familyName:selected.familyName};
    verifyEk17Row(row);rows.push(row);
  }
  return rows;
}
