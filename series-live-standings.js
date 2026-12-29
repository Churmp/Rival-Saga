(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.SagaSeriesLiveStandings=api;
})(globalThis,function(){
  'use strict';
  function differential(battles,id){
    return battles.reduce((total,b)=>total+Number(
      b.player1Id===id?b.player1Differential||0:b.player2Id===id?b.player2Differential||0:0
    ),0);
  }
  function standings(state,{openingScores=false}={}){
    const battles=(state.battleRecords||[]).filter(b=>b.series===state.series&&Number(b.gym)<=Number(state.gym)&&!b.undone);
    const rows=state.players.map(player=>{
      const entries=(player.seriesPerformance||[]).filter(e=>e?.label===state.series);
      let points=entries[0]?.sagaPoints;
      if(openingScores&&!entries.length){
        const payouts=(state.gymResults||[]).filter(r=>r.series===state.series&&r.finalizedAt&&!r.undone);
        const awards=payouts.map(r=>r.placements?.find(row=>row.playerId===player.id)?.sagaPointsAwarded);
        if(awards.every(Number.isFinite))points=awards.reduce((sum,n)=>sum+n,0);
      }
      if(entries.length>1||!Number.isFinite(points))throw Error('Current Series scores are unavailable.');
      return {playerId:player.id,points,
        wins:battles.filter(b=>b.winnerId===player.id).length,differential:differential(battles,player.id)};
    });
    function groups(tied,step=0){
      if(tied.length<2||step>4)return [tied];
      const ids=new Set(tied.map(row=>row.playerId));
      const mini=battles.filter(b=>ids.has(b.player1Id)&&ids.has(b.player2Id));
      const scores=[r=>r.points,r=>r.wins,r=>mini.filter(b=>b.winnerId===r.playerId).length,r=>differential(mini,r.playerId),r=>r.differential];
      const buckets=new Map();
      for(const row of tied){
        const score=scores[step](row);
        if(!buckets.has(score))buckets.set(score,[]);
        buckets.get(score).push(row);
      }
      return [...buckets.keys()].sort((a,b)=>b-a).flatMap(score=>groups(buckets.get(score),step+1));
    }
    let occupied=0;
    return groups(rows).flatMap(group=>{
      const placement=occupied+1;occupied+=group.length;
      return group.map(row=>({...row,placement}));
    });
  }
  return {standings};
});
