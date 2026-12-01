(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.SagaTokenValue=api;
})(globalThis,function(){
  const key=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
  function listedValue(token,catalog){
    if(!token)return 0;
    const definition=catalog.find(entry=>[token.catalogId,token.effectContractId,token.id].filter(Boolean).includes(entry.id))
      || catalog.find(entry=>[entry.name,...(entry.legacyNames||[])].some(name=>key(name)===key(token.name)));
    const value=Number(definition?.price ?? token.originalPrice ?? token.tokenValue ?? token.price ?? 0);
    return Number.isFinite(value)&&value>0?value:0;
  }
  return {listedValue};
});
