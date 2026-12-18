import { Schema, model } from 'mongoose';
export const GoogleFormSubmission=model('GoogleFormSubmission',new Schema({
 application:{type:Schema.Types.ObjectId,ref:'InternshipApplication',required:true,unique:true},
 requestId:{type:String,required:true,unique:true},
 formUrl:{type:String,default:null},
 sourceVersion:{type:Number,required:true},
 testDelivery:{type:Boolean,default:false},
 payload:{type:Schema.Types.Mixed,required:true,select:false},
 status:{type:String,enum:['PENDING','SENDING','SUCCESS','FAILED','BLOCKED'],default:'PENDING',index:true},
 attempts:{type:Number,default:0},nextAttemptAt:{type:Date,default:Date.now,index:true},
 leaseUntil:{type:Date,default:null},leaseToken:String,
 receipt:String,driveFileId:String,driveFileUrl:String,driveFileSha256:String,lastError:String,lastAttemptAt:Date,submittedAt:Date
},{timestamps:true}));
