'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const rows=require('../presence-source-audit').rows;
test('Every current Event, Modifier and Perk has an explicit Presence assessment',()=>{
 const sources={modifier:require('../modifier-catalog.json').entries,event:require('../event-catalog.json').entries,perk:require('../team-access-context').perkDefinitions};
 assert.equal(new Set(rows.map(r=>r.source+':'+r.effectId)).size,rows.length);
 for(const [source,catalog] of Object.entries(sources))assert.deepEqual(rows.filter(r=>r.source===source).map(r=>r.effectId).sort(),catalog.map(r=>r.id).sort());
 assert.deepEqual(rows.filter(r=>r.presence==='unassessed'),[],'New effects need explicit review, not inherited exemptions');
 for(const row of rows)assert.ok(fs.existsSync(path.join(__dirname,'..',row.adapter)),row.adapter);
});
test('Catalog-only hostile Perks cannot inherit connected status from similar Token names',()=>{
 for(const id of ['toxic-haze'])
  assert.equal(rows.find(r=>r.source==='perk'&&r.effectId===id).presence,'source-pending',id);
 for(const id of ['champion-s-tribute','forced-retirement','the-greater-reset','token-freeze','terminator','heist','spotlight-battle','anti-carry','bluntmons','grudge-match','final-gambit','iron-barbs','emergency-exit'])
  assert.equal(rows.find(r=>r.source==='perk'&&r.effectId===id).presence,'connected');
 assert.equal(rows.find(r=>r.source==='perk'&&r.effectId==='dark-sage').presence,'connected');
 assert.equal(rows.find(r=>r.source==='perk'&&r.effectId==='the-great-reset').presence,'connected');
 assert.equal(rows.find(r=>r.source==='perk'&&r.effectId==='team-rocket').presence,'connected');
 assert.equal(rows.find(r=>r.source==='perk'&&r.effectId==='tax-collector').presence,'connected');
 assert.equal(rows.find(r=>r.source==='modifier'&&r.effectId==='bluntmons-exhibition').presence,'not-applicable','Global battle rules differ from targeted opposing effects');
});
test('Direct resource harm stays distinct from global rules and ordinary expiry',()=>{
 for(const id of ['power-limiter','meta-maker'])assert.equal(rows.find(r=>r.source==='perk'&&r.effectId===id).presence,'not-applicable');
 for(const id of ['inventory-purge','trade-deadline','identity-crisis','classless-gym'])assert.equal(rows.find(r=>r.source==='modifier'&&r.effectId===id).presence,'connected');
 for(const id of ['token-embargo','type-tax','maintenance-day','power-outage','trail-closure','gate-closure','lingering-curses','roster-audit'])assert.equal(rows.find(r=>r.source==='modifier'&&r.effectId===id).presence,'not-applicable');
 assert.equal(rows.find(r=>r.source==='lifecycle'&&r.effectId==='class-loss-cleanup').presence,'delegated');
 assert.equal(rows.find(r=>r.source==='event'&&r.effectId==='the-purge').presence,'not-applicable');
});
test('Published non-Victory-Road inventory matches its reviewed declarations',()=>{
 assert.equal(fs.readFileSync(path.join(__dirname,'../PRESENCE_SOURCE_AUDIT.md'),'utf8').replace(/\r\n/g,'\n'),require('./generate-presence-source-audit').render());
});
