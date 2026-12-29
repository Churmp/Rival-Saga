'use strict';

// Server/tooling index only. Loading this file never opens a save, evaluates a
// player's options, registers gameplay handlers or authorizes a command.
const bindings = require('./effect-matrix-bindings');
const schemaVersion = 1;
const modes = ['manual','automatic','passive','response','optional-trigger','required-choice','replacement'];
const surfaces = ['events','actions','routes','referee','team-builder','battle','victory-road','shop','sheet','agenda'];
const phases = ['preGym','gymStart','action','teamBuild','teamLock','sabotage','teamPreview',
  'rivalBattles','gymPayout','victoryRoad','shopping','marketWatcher','endGym'];
const facets = ['eligibility','usage','targets','cost','response','protection','resolution','lifecycle','delivery','undo'];
const visibility = {
  // Apply only AFTER existing source/reveal permission. Never serialize a
  // definition, binding, Class instance or inventory record as a public card.
  publicAfterReveal:['name','description','requirements','remainingCharges','maximumCharges','used','resetTiming'],
  ownerOnly:['available','reason','targets','responseOptions','selections','hiddenRewards','opportunities'],
  inventory:'existing-inventory-policy'
};

function sources() {
  return {
    classes:Object.values(require('./class-copy-registry')),
    perks:require('./team-access-context').perkDefinitions,
    tokens:require('./token-notion-catalog').entries,
    exclusions:require('./token-notion-catalog').exclusions,
    declarations:require('./token-effect-contract').list,
    events:require('./event-catalog.json').entries,
    modifiers:require('./modifier-catalog.json').entries,
    gates:require('./victory-road-catalog').gates,
    rewards:require('./effect-protection-matrix').rows,
    presence:require('./presence-source-audit').rows,
    locations:require('./modifier-action-rules').locations,
    temporary:Object.values(require('./temporary-action-runtime').catalogue)
  };
}

function indexBy(rows,key,label) {
  const result=new Map();
  for (const row of rows) {
    const id=key(row);
    if (!id || result.has(id)) throw Error('Invalid or duplicate '+label+' '+id);
    result.set(id,row);
  }
  return result;
}

function validateBinding(key,binding) {
  const fail=field=>{throw Error('Invalid '+key+' '+field);};
  const list=(field,allowed,required=true)=>{
    const values=binding[field];
    if (!Array.isArray(values) || (required && !values.length) || new Set(values).size!==values.length ||
        values.some(v=>typeof v!=='string' || !v.trim() || (allowed && !allowed.includes(v)))) fail(field);
  };
  list('modes',modes);
  list('phases',phases,false);
  list('operations');
  list('surfaces',surfaces,false);
  list('tests',null,false);
  if (typeof binding.trigger!=='string' || !binding.trigger.trim()) fail('trigger');
  if (binding.tests.some(test=>!/^scripts\/test-[\w-]+\.js$/.test(test))) fail('tests');
  if (!binding.links?.resolution) fail('resolution');
  for (const [field,ref] of Object.entries(binding.links)) {
    if (!facets.includes(field) || typeof ref!=='string' ||
        !/^[a-z0-9-]+\.js#[A-Za-z_$][\w$]*$/.test(ref)) fail(field);
  }
  for (const field of Object.keys(binding)) {
    if (!['modes','phases','trigger','operations','surfaces','links','tests'].includes(field)) fail(field);
  }
}

function build(data=sources(),reviews=bindings) {
  const entries=new Map(), aliases=new Map();
  const excluded=indexBy(data.exclusions,r=>r.id,'exclusion');
  const contracts=indexBy(data.declarations,r=>r.id,'Token declaration');
  const protection=indexBy(data.rewards,r=>r.gateId+'/'+r.effectId,'Gate boundary');
  const presence=indexBy(data.presence,r=>r.source+':'+r.effectId,'Presence boundary');
  const add=(kind,id,name,origin,fields={})=>{
    const key=kind+':'+id;
    if (!id || !name?.trim() || entries.has(key)) throw Error('Invalid or duplicate effect '+key);
    const boundary=kind==='victory-road'?protection.get(id):
      ['perk','event','modifier'].includes(kind)?presence.get(key):null;
    const review=reviews[key];
    if (review) validateBinding(key,review);
    entries.set(key,{key,kind,id,name,origin,...fields,
      // The award policy says nothing about whether a later granted ability
      // can protect a recipient. Do not infer immunity from a missing row.
      presenceBoundary:boundary ? {status:boundary.presence,scope:boundary.boundary,
        adapter:boundary.adapter,delegatedAdapter:boundary.delegatedAdapter || null} : null,
      binding:review || null});
  };
  for (const r of data.classes) add('class',r.id,r.name,'class-copy-registry.js',{
    className:r.className,copy:{eligible:r.copyEligible,mode:r.copyMode,performable:r.performable,
      integrationPending:r.integrationPending}});
  for (const r of data.perks) add('perk',r.id,r.name,'team-access-context.js',{
    description:r.description,tier:r.tier,declaredUses:r.uses,consumable:r.isConsumable});
  for (const r of data.tokens) {
    const id=r.legacyId || r.id;
    const contract=contracts.get(id);
    if (!contract || excluded.has(r.id) || excluded.has(id)) throw Error('Missing or excluded Token contract '+r.id);
    for (const value of new Set([r.id,id])) {
      if (aliases.has(value)) throw Error('Ambiguous Token identity '+value);
      aliases.set(value,'token:'+r.id);
    }
    add('token',r.id,r.name,'token-notion-catalog.js',{description:r.rules,price:r.price,
      declaration:{id,origin:'token-effect-contract.js',rewardOnly:contract.rewardOnly,
        timingWindows:contract.timingWindows,activation:contract.activationType,targetScope:contract.targetScope,
        responseWindow:contract.opensResponseWindow,resolver:contract.resolverId,
        reportedStatus:contract.runtimeImplementationStatus}});
  }
  for (const r of data.events) add('event',r.id,r.name,'event-catalog.json',{
    description:r.description,timing:r.timing,responsePolicy:r.responsePolicy});
  for (const r of data.modifiers) add('modifier',r.id,r.name,'modifier-catalog.json',{
    description:r.displayEffect,duration:r.duration,handlers:{eligibility:r.eligibilityHandler,
      apply:r.applyHandler,expire:r.expireHandler}});
  for (const gate of data.gates) for (const r of gate.slices) {
    add('victory-road',gate.id+'/'+r.id,r.name,'victory-road-catalog.js',{
      gateId:gate.id,description:r.description,ruleSource:gate.source});
  }
  // Locations are containers. A visit is not a single ability or a single
  // protection boundary. Legacy is an additional entry under Routes.
  add('action','routes','Routes','route-action-commands.js');
  for (const [id,name] of Object.entries(data.locations)) add('action',id,name,'modifier-action-rules.js');
  for (const r of data.temporary) add('temporary-action',r.id,r.label,'temporary-action-runtime.js');
  for (const key of Object.keys(reviews)) if (!entries.has(key)) throw Error('Orphan binding '+key);
  for (const id of protection.keys()) if (!entries.has('victory-road:'+id)) throw Error('Orphan Gate boundary '+id);
  const groups=[];
  for (const [key,row] of presence) {
    if (['action','class','lifecycle'].includes(row.source)) groups.push(row);
    else if (!entries.has(key)) throw Error('Orphan Presence boundary '+key);
  }
  const rows=[...entries.values()].sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0);
  return {schemaVersion,rows,groups,visibility,tokenAliases:Object.fromEntries(aliases),
    excludedTokens:[...excluded.keys()],unmappedDeclarations:[...contracts.keys()].filter(k=>!aliases.has(k)&&!excluded.has(k))};
}

module.exports={schemaVersion,modes,phases,surfaces,facets,visibility,sources,build,validateBinding};
