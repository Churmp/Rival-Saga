'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const catalog=require('../victory-road-catalog'),sources=require('../docs/sources/victory-road-v0.json').sources;
const clean=s=>s.replace(/<[^>]*>/g,'').trim();
function table(text) {
  const tables=[...text.matchAll(/<table[^>]*>([\s\S]*?)<\/table>/g)];
  return tables.map(t=>[...t[1].matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(r=>[...r[1].matchAll(/<td>([\s\S]*?)<\/td>/g)].map(c=>clean(c[1]))));
}
function compare(entries,rows,label) {
  const ranks=rows[0].slice(1).map(r=>parseInt(r));
  rows=rows.slice(1).filter(r=>r[0]!=='Total');assert.equal(rows.length,entries.length,label);
  for(const row of rows) {
    const entry=entries.find(e=>e.name.replace(/ Gate$/,'')===row[0]);assert.ok(entry,`${label}: ${row[0]}`);
    const weights=[0,0,0,0,0];ranks.forEach((rank,i)=>weights[rank-1]=row[i+1]==='—'?0:parseFloat(row[i+1]));
    assert.deepEqual(entry.weights,weights,`${label}: ${entry.name}`);
  }
}
compare(catalog.gates,table(sources['12.2 Placement & Reward Chances'].text)[0],'Gates');
const plan=fs.readFileSync(path.join(__dirname,'../docs/FOUNDATION_VICTORY_ROAD_CHECKPOINTS.md'),'utf8');
let count=0;
for(const gate of catalog.gates) {
  assert.ok(sources[gate.id]?.text.includes('<content>'),gate.id);
  if(gate.id!=='token')compare(gate.slices,table(sources[gate.id].text).at(-1),gate.id);
  else {
    assert.equal(gate.selectionMode,'persistent-token-wheel');
    const rows=table(sources.token.text)[0].slice(1);
    assert.deepEqual(Object.fromEntries(rows.map(r=>[r[0],parseFloat(r[1])])),Object.fromEntries(gate.roulette.wildcards.map(r=>[r.name,r.weight])));
    assert.deepEqual(gate.roulette.minimumTokenValue,[5000,6000,7000,8000,9000]);
    assert.equal(gate.roulette.spaces,12);assert.equal(gate.roulette.normalSpaces,6);assert.equal(gate.roulette.maxLoads,2);assert.equal(gate.roulette.loadCost,2500);
  }
  const allocations=plan.split('\n').filter(line=>/^\| V[45]/.test(line)&&line.includes(`| ${gate.name}: `)).flatMap(line=>line.split('|')[2].split(': ')[1].trim().split('; '));
  for(const slice of gate.slices){assert.equal(allocations.filter(name=>name===slice.name).length,1,`${gate.id}/${slice.id} needs exactly one owner`);count++;}
  assert.equal(allocations.length,gate.slices.length,gate.id);
}
assert.equal(count,124);console.log('V0 source audit passed: 12 Gate distributions, 117 ordinary slice rows, 7 Token reward kinds and exactly one owner for each of 124 entries.');
