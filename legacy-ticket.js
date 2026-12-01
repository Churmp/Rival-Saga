(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SagaLegacyTicket=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 function isTicket(item){
  if(!item||typeof item!=='object')return false;
  if(item.catalogId)return ['legacy-ticket','legacy-token'].includes(item.catalogId);
  if(item.definitionId)return ['legacy-ticket','legacy-token'].includes(item.definitionId);
  if(item.type&&!['TICKET','TOKEN'].includes(String(item.type).toUpperCase()))return false;
  return item.tokenType==='legacy'||/^legacy\s+(?:token|ticket)$/i.test(String(item.name||'').trim());
 }
 return {isTicket};
});
