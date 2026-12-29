'use strict';

// Server-owned selection rules. IDs here are wire IDs (including legacy Token
// IDs). Origin, timing, candidate eligibility and response windows remain with
// each command. Never accept a contract or candidate pool from the client.
const tokens = new Map();
function register(ids, shape, base, extra = {}) {
  for (const id of ids) {
    if (tokens.has(id)) throw Error('Duplicate declaration contract '+id);
    tokens.set(id, Object.freeze({shape,base,...extra}));
  }
}
register(['embargo','cold-wave','infestation','rebrand','taunt'],'trainer',1,{pairedScope:'players'});
register(['common-candy','clear-smog','steal-token','wicked-blow'],'pokemon',1,{pairedScope:'roster'});
register(['arena-trap'],'pokemon',1,{pairedScope:'roster',owners:'different'});
register(['knock-off-curse'],'pokemon',1,{pairedScope:'resolvedRoster'});
register(['restrict-token','extra-ban-token'],'catalogSpecies',1);
register(['devolve-token','silencing-curse','imprison-curse','toxic-curse','iron-ball-curse','flame-curse','inverse-candy'],'rosterSpecies',1);
register(['haze-curse'],'rosterSpecies',2);
register(['foresight-curse'],'activeRoster',5);
register(['surging-strikes'],'participants',2);
register(['revenge'],'participants',2,{owners:'same'});
const web = Object.freeze({shape:'spiderWeb',base:2,owners:'different',pairedScope:'roster'});
function token(id,choiceKind) {
  return id==='arena-trap' && choiceKind==='spider-web' ? web : tokens.get(id);
}

// A field tuple binds a pick to one exact, current server candidate. The
// distinct fields must each differ across picks (e.g. two visitors AND items).
const classes = Object.freeze({
  'mechanic.scrap-metal':{fields:['pokemonId'],distinct:['pokemonId'],owner:'trainerId'},
  'rocket-grunt.stick-up':{fields:['ownerId','inventoryId'],distinct:['ownerId','inventoryId'],owner:'ownerId'}
});
function contract(id) {
  if (!Object.hasOwn(classes,id)) throw Error('Unregistered Class selection '+id);
  return classes[id];
}
function exactIds(ids,count) {
  return Array.isArray(ids) && ids.length===count && new Set(ids).size===count &&
    ids.every(id=>typeof id==='string' && id.trim().length>0);
}
function validatePicks(id,picks,paired) {
  const {fields,distinct}=contract(id);
  const count=paired?2:1;
  return typeof paired==='boolean' && Array.isArray(picks) && picks.length===count &&
    fields.every(key=>picks.every(p=>typeof p?.[key]==='string' && p[key].trim())) &&
    distinct.every(key=>exactIds(picks.map(p=>p[key]),count));
}
function select(id,candidates,picks,paired) {
  const {fields,owner}=contract(id);
  if (!validatePicks(id,picks,paired)) return null;
  const rows=[];
  for (const pick of picks) {
    const matches=candidates.filter(row=>fields.every(field=>row[field]===pick[field]));
    if (matches.length!==1 || !matches[0][owner]) return null;
    rows.push(matches[0]);
  }
  return {rows,owners:[...new Set(rows.map(row=>row[owner]))]};
}

// Quote only. Commit through class-rival-infamy on the caller's transaction
// after all source costs and targeting checks. Keep its original undo shape.
function payment(state,playerId,{dirtyTricks=false,trashTalk=false}) {
  if (!dirtyTricks && !trashTalk) return null;
  const rival=require('./class-rival-infamy');
  if (trashTalk && dirtyTricks && !rival.payment(state,playerId,'trash-talk',1)) return null;
  return rival.payment(state,playerId,dirtyTricks?'dirty-tricks':'trash-talk',
    (dirtyTricks?2:0)+(trashTalk?1:0)) || null;
}
function canExtend(state,playerId,id,candidates) {
  const {fields,distinct,owner}=contract(id);
  if (candidates.length<2 || !payment(state,playerId,{dirtyTricks:true})) return false;
  const unique=new Map();
  for (const row of candidates) {
    const identity=JSON.stringify(fields.map(key=>row[key]));
    unique.set(identity,unique.has(identity)?null:row);
  }
  const valid=[...unique.values()].filter(row=>row?.[owner] && validatePicks(id,[row],false));
  if (distinct.some(key=>new Set(valid.map(row=>row[key])).size<2)) return false;
  return valid.some((a,i)=>valid.some((b,j)=>j>i && distinct.every(key=>a[key]!==b[key])));
}

// Only for fresh Class declarations. Actor takeover uses select alone because
// Spotlight inherits the original payment. Keep source-specific costs outside.
function prepare(state,playerId,id,candidates,picks,paired) {
  const selected=select(id,candidates,picks,paired);
  if (!selected) return null;
  const infamy=paired?payment(state,playerId,{dirtyTricks:true}):null;
  if (paired && !infamy) return null;
  return {...selected,infamy};
}

module.exports={token,tokenIds:Object.freeze([...tokens.keys()]),classIds:Object.freeze(Object.keys(classes)),
  exactIds,validatePicks,select,payment,canExtend,prepare};
