// Deploy as institution Form editor. Set Script Properties; see docs/final-stage-3.md.
function doPost(e) {
 var lock=LockService.getScriptLock(),locked=false,requestId='';
 function output(value){return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);}
 try{
  var body=JSON.parse(e.postData.contents),props=PropertiesService.getScriptProperties();
  requestId=body.requestId;
  if(!props.getProperty('BRIDGE_TOKEN')||props.getProperty('BRIDGE_TOKEN')!==body.token)throw new Error('AUTH_FAILED');
  if(!/^[a-f0-9]{24}$/i.test(requestId))throw new Error('REQUIRED_FIELD_MISSING');
  var allowed=JSON.parse(props.getProperty('FORM_URLS_JSON')||'[]');
  if(allowed.indexOf(body.formUrl)===-1)throw new Error('FORM_NOT_ALLOWED');
  lock.waitLock(20000);locked=true;
  var key='receipt:'+requestId,prior=props.getProperty(key);
  if(prior)return output({success:true,requestId:requestId,receipt:prior});
  var form=FormApp.openById(props.getProperty('FORM_ID'));
  var idItem=form.getItemById(Number(props.getProperty('REQUEST_ID_ITEM_ID'))).asTextItem();
  var responses=form.getResponses();
  // Recover a committed Google response even if the receipt property write was interrupted.
  for(var i=0;i<responses.length;i++){
   var answer=responses[i].getResponseForItem(idItem);
   if(answer&&answer.getResponse()===requestId){
    prior=responses[i].getId();props.setProperty(key,prior);
    return output({success:true,requestId:requestId,receipt:prior});
   }
  }
  var mapping=JSON.parse(props.getProperty('FIELD_MAP_JSON')||'{}');
  if(!Object.keys(mapping).length)throw new Error('MAPPING_MISSING');
  var response=form.createResponse().withItemResponse(idItem.createResponse(requestId)),answered={};
  answered[String(idItem.getId())]=true;
  Object.keys(mapping).forEach(function(id){
   if(id===String(idItem.getId()))throw new Error('MAPPING_MISSING');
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
  form.getItems().forEach(function(item){
   var concrete=answerableItem_(item);
   if(concrete&&concrete.isRequired()&&!answered[String(item.getId())])throw new Error('REQUIRED_FIELD_MISSING');
   if(!concrete&&[FormApp.ItemType.IMAGE,FormApp.ItemType.VIDEO,FormApp.ItemType.SECTION_HEADER,FormApp.ItemType.PAGE_BREAK].indexOf(item.getType())===-1)throw new Error('UNSUPPORTED_QUESTION');
  });
  var receipt=response.submit().getId();
  if(!receipt)throw new Error('DELIVERY_FAILED');
  props.setProperty(key,receipt);
  return output({success:true,requestId:requestId,receipt:receipt});
 }catch(error){
  var codes=['AUTH_FAILED','FORM_NOT_ALLOWED','MAPPING_MISSING','UNSUPPORTED_QUESTION','REQUIRED_FIELD_MISSING'];
  return output({success:false,requestId:requestId,code:codes.indexOf(error.message)>=0?error.message:'DELIVERY_FAILED'});
 }finally{if(locked)lock.releaseLock();}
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
