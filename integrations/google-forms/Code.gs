// Deploy as institution Form editor. Set Script Properties; see docs/final-stage-3.md.
function doPost(e) {
 var lock=LockService.getScriptLock(),locked=false,requestId='',stage='DELIVERY_FAILED';
 function output(value){return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);}
 try{
  var body=JSON.parse(e.postData.contents),props=PropertiesService.getScriptProperties();
  requestId=body.requestId;
  if(!props.getProperty('BRIDGE_TOKEN')||props.getProperty('BRIDGE_TOKEN')!==body.token)throw new Error('AUTH_FAILED');
  if(body.operation==='response-access'){
   stage='FORM_RESPONSE_READ_FAILED';
   return output(responseAccess_(props));
  }
  if(body.operation==='document-capabilities'){
   if(!props.getProperty('DRIVE_FOLDER_ID')||!props.getProperty('DOCUMENT_LINK_ITEM_ID')||!props.getProperty('FORM_ID')||!props.getProperty('REQUEST_ID_ITEM_ID')||!props.getProperty('FIELD_MAP_JSON'))throw new Error('DOCUMENT_CONFIG_MISSING');
   stage='FORM_ACCESS_FAILED';
   var checkForm=FormApp.openById(props.getProperty('FORM_ID'));
   if(!checkForm.isAcceptingResponses())throw new Error('FORM_NOT_ACCEPTING');
   checkForm.getItemById(Number(props.getProperty('REQUEST_ID_ITEM_ID'))).asTextItem();
   checkForm.getItemById(Number(props.getProperty('DOCUMENT_LINK_ITEM_ID'))).getTitle();
   stage='DOCUMENT_UPLOAD_FAILED';
   DriveApp.getFolderById(props.getProperty('DRIVE_FOLDER_ID')).getName();
   return output({success:true,documentUpload:true});
  }
  if(!/^[a-f0-9]{24}$/i.test(requestId))throw new Error('REQUIRED_FIELD_MISSING');
  var allowed=JSON.parse(props.getProperty('FORM_URLS_JSON')||'[]');
  if(allowed.indexOf(body.formUrl)===-1)throw new Error('FORM_NOT_ALLOWED');
  lock.waitLock(20000);locked=true;
  var key='receipt:'+requestId,prior=props.getProperty(key);
  if(prior)return output(bridgeReceipt_(props,requestId,prior,body.document));
  stage='FORM_ACCESS_FAILED';
  var form=FormApp.openById(props.getProperty('FORM_ID'));
  var idQuestion=form.getItemById(Number(props.getProperty('REQUEST_ID_ITEM_ID')));
  var idItem=idQuestion.asTextItem();
  var documentLinkItem=null,linkQuestion=null;
  if(body.document){
   if(!props.getProperty('DRIVE_FOLDER_ID')||!props.getProperty('DOCUMENT_LINK_ITEM_ID'))throw new Error('DOCUMENT_CONFIG_MISSING');
   linkQuestion=form.getItemById(Number(props.getProperty('DOCUMENT_LINK_ITEM_ID')));
   if(!linkQuestion||linkQuestion.getId()===idItem.getId()||[FormApp.ItemType.TEXT,FormApp.ItemType.PARAGRAPH_TEXT].indexOf(linkQuestion.getType())===-1)throw new Error('DOCUMENT_CONFIG_MISSING');
   documentLinkItem=answerableItem_(linkQuestion);
  }
  stage='FORM_RESPONSE_READ_FAILED';
  var responses=form.getResponses();
  // Recover a committed Google response even if the receipt property write was interrupted.
  for(var i=0;i<responses.length;i++){
   var existingAnswers=responses[i].getItemResponses();
   var answer=answerById_(existingAnswers,idQuestion.getId());
   if(answer&&answer.getResponse()===requestId){
    prior=responses[i].getId();
    var recovered=bridgeReceipt_(props,requestId,prior,body.document);
    if(documentLinkItem){
     var documentAnswer=answerById_(existingAnswers,linkQuestion.getId());
     if(!documentAnswer||documentAnswer.getResponse()!==driveLink_(recovered.document.id))throw new Error('DOCUMENT_RECEIPT_MISSING');
    }
    props.setProperty(key,prior);
    return output(recovered);
   }
  }
  stage='FORM_MAPPING_FAILED';
  var mapping=JSON.parse(props.getProperty('FIELD_MAP_JSON')||'{}');
  if(!Object.keys(mapping).length)throw new Error('MAPPING_MISSING');
  stage='FORM_PREPARE_FAILED';
  var response=form.createResponse().withItemResponse(idItem.createResponse(requestId)),answered={};
  answered[String(idItem.getId())]=true;
  if(documentLinkItem)answered[String(documentLinkItem.getId())]=true;
  stage='FORM_MAPPING_FAILED';
  Object.keys(mapping).forEach(function(id){
   if(id===String(idItem.getId())||documentLinkItem&&id===String(documentLinkItem.getId()))throw new Error('MAPPING_MISSING');
   var spec=mapping[id],path=typeof spec==='string'?spec:spec&&spec.path;
   if(typeof path!=='string'||!/^data\.[A-Za-z][A-Za-z0-9]*$/.test(path))throw new Error('MAPPING_MISSING');
   var value=body.data&&body.data[path.slice(5)];
   if(value===undefined||value===null||value===''){
    if(typeof spec==='object'&&spec.optional===true)return;
    throw new Error('REQUIRED_FIELD_MISSING');
   }
   if(typeof value==='boolean'&&typeof spec==='object')value=value?spec.trueValue:spec.falseValue;
   if(value===undefined)throw new Error('MAPPING_MISSING');
   var item=form.getItemById(Number(id)),concrete=answerableItem_(item);
   if(!concrete)throw new Error('UNSUPPORTED_QUESTION');
   if(item.getType()===FormApp.ItemType.DATE){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(String(value)))throw new Error('REQUIRED_FIELD_MISSING');
    value=new Date(String(value)+'T12:00:00Z');
   }else if(item.getType()===FormApp.ItemType.CHECKBOX){
    if(!Array.isArray(value))throw new Error('REQUIRED_FIELD_MISSING');
    value=value.map(String);
   }else value=String(value);
   response.withItemResponse(concrete.createResponse(value));answered[id]=true;
  });
  stage='FORM_VALIDATE_FAILED';
  form.getItems().forEach(function(item){
   var concrete=answerableItem_(item);
   if(concrete&&concrete.isRequired()&&!answered[String(item.getId())])throw new Error('REQUIRED_FIELD_MISSING');
   // The configured file-upload question is answered through a separate Drive-link item.
   if(body.document&&item.getType()===FormApp.ItemType.FILE_UPLOAD&&String(item.getId())===props.getProperty('DOCUMENT_FILE_UPLOAD_ITEM_ID'))return;
   if(!concrete&&[FormApp.ItemType.IMAGE,FormApp.ItemType.VIDEO,FormApp.ItemType.SECTION_HEADER,FormApp.ItemType.PAGE_BREAK].indexOf(item.getType())===-1)throw new Error('UNSUPPORTED_QUESTION');
  });
  if(documentLinkItem){
   stage='DOCUMENT_UPLOAD_FAILED';
   var uploaded=uploadDocument_(props,requestId,body.document);
   stage='FORM_PREPARE_FAILED';
   response.withItemResponse(documentLinkItem.createResponse(driveLink_(uploaded.id)));
  }
  stage='FORM_SUBMIT_FAILED';
  var receipt=response.submit().getId();
  if(!receipt)throw new Error('DELIVERY_FAILED');
  stage='DELIVERY_FAILED';
  props.setProperty(key,receipt);
  return output(bridgeReceipt_(props,requestId,receipt,body.document));
 }catch(error){
  var codes=['AUTH_FAILED','FORM_NOT_ALLOWED','MAPPING_MISSING','UNSUPPORTED_QUESTION','REQUIRED_FIELD_MISSING','DOCUMENT_CONFIG_MISSING','DOCUMENT_INVALID','DOCUMENT_CONFLICT','DOCUMENT_SOURCE_CHANGED','DOCUMENT_UPLOAD_FAILED','DOCUMENT_RECEIPT_MISSING','FORM_NOT_ACCEPTING','DELIVERY_FAILED'];
  var code=codes.indexOf(error.message)>=0?error.message:stage;
  if(/authorization|permission|access denied|yetkilendirme|izin/i.test(String(error.message)))code='GOOGLE_PERMISSION_REQUIRED';
  return output({success:false,requestId:requestId,code:code});
 }finally{if(locked)lock.releaseLock();}
}

// Run from the editor to verify existing-response access without submitting or exposing answers.
function checkBridgeResponseAccess() {
 console.log(JSON.stringify(responseAccess_(PropertiesService.getScriptProperties())));
}

function responseAccess_(props) {
 var form=FormApp.openById(props.getProperty('FORM_ID'));
 var question=form.getItemById(Number(props.getProperty('REQUEST_ID_ITEM_ID')));
 question.asTextItem();
 var responses=form.getResponses();
 var linkId=props.getProperty('DOCUMENT_LINK_ITEM_ID');
 var linkQuestion=linkId?form.getItemById(Number(linkId)):null;
 for(var i=0;i<responses.length;i++){
  var answers=responses[i].getItemResponses();
  answerById_(answers,question.getId());
  if(linkQuestion)answerById_(answers,linkQuestion.getId());
 }
 return {responseAccess:true,responseCount:responses.length,bridgeVersion:'response-scan-v2'};
}

function answerById_(answers,itemId) {
 for(var i=0;i<answers.length;i++){
  if(String(answers[i].getItem().getId())===String(itemId))return answers[i];
 }
 return null;
}

function driveLink_(id) {
 return 'https://drive.google.com/file/d/'+id+'/view';
}
function bridgeReceipt_(props,requestId,receipt,document) {
 var result={success:true,requestId:requestId,receipt:receipt};
 if(document){
  var saved=JSON.parse(props.getProperty('document:'+requestId)||'null');
  if(!saved||!saved.id)throw new Error('DOCUMENT_RECEIPT_MISSING');
  if(saved.sha256!==document.sha256)throw new Error('DOCUMENT_SOURCE_CHANGED');
  result.document=saved;
 }
 return result;
}
function documentDigest_(bytes) {
 return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,bytes).map(function(byte){
  return ('0'+(byte&255).toString(16)).slice(-2);
 }).join('');
}
function uploadDocument_(props,requestId,document) {
 var mimeTypes=['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','image/jpeg','image/png'];
 if(typeof document.name!=='string'||!document.name||mimeTypes.indexOf(document.mime)===-1||!Number.isInteger(document.size)||document.size<=0||document.size>20*1024*1024||!(/^[a-f0-9]{64}$/).test(document.sha256)||typeof document.base64!=='string'||document.base64.length>Math.ceil(20*1024*1024/3)*4)throw new Error('DOCUMENT_INVALID');
 var bytes;
 try{bytes=Utilities.base64Decode(document.base64);}catch(error){throw new Error('DOCUMENT_INVALID');}
 if(bytes.length!==document.size||documentDigest_(bytes)!==document.sha256)throw new Error('DOCUMENT_INVALID');
 var key='document:'+requestId;
 var saved=JSON.parse(props.getProperty(key)||'null');
 if(saved&&saved.sha256!==document.sha256)throw new Error('DOCUMENT_SOURCE_CHANGED');
 var name='Ek16-'+requestId+'-'+document.sha256+'-'+document.name.replace(/[\\/\x00-\x1f]/g,'_').slice(0,120);
 try{
  var folder=DriveApp.getFolderById(props.getProperty('DRIVE_FOLDER_ID'));
  var file;
  if(saved){
   file=DriveApp.getFileById(saved.id);
  }else{
   var existing=folder.getFilesByName(name);
   if(existing.hasNext()){
    file=existing.next();
    if(existing.hasNext())throw new Error('DOCUMENT_CONFLICT');
   }else{
    file=folder.createFile(Utilities.newBlob(bytes,document.mime,name));
   }
  }
  if(file.isTrashed()||file.getName()!==name||file.getSize()!==document.size||documentDigest_(file.getBlob().getBytes())!==document.sha256)throw new Error('DOCUMENT_CONFLICT');
  var metadata={id:file.getId(),sha256:document.sha256};
  props.setProperty(key,JSON.stringify(metadata));
  return metadata;
 }catch(error){
  if(error.message==='DOCUMENT_CONFLICT')throw error;
  throw new Error('DOCUMENT_UPLOAD_FAILED');
 }
}
function answerableItem_(item){
 switch(item.getType()){
 case FormApp.ItemType.TEXT:return item.asTextItem();
 case FormApp.ItemType.PARAGRAPH_TEXT:return item.asParagraphTextItem();
 case FormApp.ItemType.MULTIPLE_CHOICE:return item.asMultipleChoiceItem();
 case FormApp.ItemType.LIST:return item.asListItem();
 case FormApp.ItemType.CHECKBOX:return item.asCheckboxItem();
 case FormApp.ItemType.DATE:return item.asDateItem();
 default:return null;
 }
}

// Run once from the Apps Script editor to prepare the request ID and list question IDs.
function prepareBridgeMapping() {
 var props = PropertiesService.getScriptProperties();
 var formId = props.getProperty('FORM_ID');
 if (!formId) throw new Error('FORM_ID özelliğini girin.');
 var form = FormApp.openById(formId);
 var requestItem = null;
 var savedId = props.getProperty('REQUEST_ID_ITEM_ID');
 if (savedId) {
  try {
   var savedItem = form.getItemById(Number(savedId));
   if (savedItem.getType() === FormApp.ItemType.TEXT) requestItem = savedItem.asTextItem();
  } catch (error) {
   // An obsolete question ID may have been saved before the form was edited.
  }
 }
 if (!requestItem) {
  var matches = form.getItems(FormApp.ItemType.TEXT).filter(function(item) {
   return item.getTitle().trim().toLocaleLowerCase('tr-TR') === 'başvuru kimliği';
  });
  if (matches.length > 1) throw new Error('Birden fazla Başvuru Kimliği sorusu bulundu.');
  requestItem = matches.length ? matches[0].asTextItem() : form.addTextItem().setTitle('Başvuru Kimliği').setRequired(false);
 }
 props.setProperty('REQUEST_ID_ITEM_ID', String(requestItem.getId()));

 var items = form.getItems().map(function(item) {
  var type = item.getType();
  var concrete = answerableItem_(item);
  var info = {id: item.getId(), title: item.getTitle(), type: String(type), required: concrete ? concrete.isRequired() : null};
  if ([FormApp.ItemType.MULTIPLE_CHOICE, FormApp.ItemType.LIST, FormApp.ItemType.CHECKBOX].indexOf(type) !== -1) {
   info.choices = concrete.getChoices().map(function(choice) { return choice.getValue(); });
  }
  return info;
 });
 console.log(JSON.stringify({requestIdItemId: requestItem.getId(), items: items}, null, 2));
}

// Run once in the editor. The existing upload question stays available for manual respondents.
function prepareBridgeDocumentUpload() {
 var props=PropertiesService.getScriptProperties();
 var form=FormApp.openById(props.getProperty('FORM_ID'));
 var uploads=form.getItems(FormApp.ItemType.FILE_UPLOAD);
 if(uploads.length>1&&!props.getProperty('DOCUMENT_FILE_UPLOAD_ITEM_ID'))throw new Error('Birden fazla dosya sorusu var. DOCUMENT_FILE_UPLOAD_ITEM_ID değerini seçin.');
 if(uploads.length===1)props.setProperty('DOCUMENT_FILE_UPLOAD_ITEM_ID',String(uploads[0].getId()));
 var links=form.getItems(FormApp.ItemType.TEXT).filter(function(item){
  return item.getTitle().trim().toLocaleLowerCase('tr-TR')==='ek-16 belge bağlantısı';
 });
 if(links.length>1)throw new Error('Birden fazla Ek-16 belge bağlantısı sorusu bulundu.');
 var link=links.length?links[0].asTextItem():form.addTextItem().setTitle('Ek-16 belge bağlantısı').setRequired(false);
 props.setProperty('DOCUMENT_LINK_ITEM_ID',String(link.getId()));
 var folderId=props.getProperty('DRIVE_FOLDER_ID');
 var folder=folderId?DriveApp.getFolderById(folderId):DriveApp.createFolder('KOÜ Staj Ek-16 Belgeleri');
 props.setProperty('DRIVE_FOLDER_ID',folder.getId());
 console.log(JSON.stringify({folderUrl:folder.getUrl(),folderId:folder.getId(),documentLinkItemId:link.getId(),fileUploadItemId:props.getProperty('DOCUMENT_FILE_UPLOAD_ITEM_ID')}));
}
