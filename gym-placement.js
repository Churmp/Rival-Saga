(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SagaGymPlacement=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  // Gym-only competition ranking. Stable display order never breaks a shared rank.
  function split(rows,score) {
    const groups=[];
    for(const row of [...rows].sort((a,b)=>score(b)-score(a))) {
      const last=groups.at(-1);
      if(last && score(last[0])===score(row))last.push(row);else groups.push([row]);
    }
    return groups;
  }
  function rank(rows,battles,scope = null) {
    if(scope) battles=battles.filter(b=>b.series===scope.series && Number(b.gym)===Number(scope.gym));
    const groups=split(rows,r=>r.wins).flatMap(group=>{
      const ids=new Set(group.map(r=>r.playerId));
      const mini=battles.filter(b=>ids.has(b.player1Id)&&ids.has(b.player2Id)&&!b.undone);
      return split(group,r=>mini.filter(b=>b.winnerId===r.playerId).length)
        .flatMap(part=>split(part,r=>r.differential));
    });
    let occupied=0;
    return groups.flatMap(group=>{
      const place=occupied+1;occupied+=group.length;
      return group.map(row=>({...row,rank:place,sharedPlacement:group.length>1,tiedPlayerIds:group.length>1?group.map(r=>r.playerId):[]}));
    });
  }
  return {rank};
});
