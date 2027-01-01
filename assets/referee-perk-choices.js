// The sheet and Live Referee use the same offers. Draft selections stay local
// and the command is reconstructed from current legal choices on confirmation.
window.SagaRefereePerks = (() => {
  "use strict";
  let draft = null;
  const setup = {
    "master-class":"masterClassAbilityId", "call-of-the-goated":"linkedPokemonId",
    "road-scholar":"roadScholarGateId", "vip-card":"vipFacilityId", "franchise-owner":"franchiseLocationId"
  };
  const icons = {
    "forced-retirement":"restricted", birthright:"inheritance", "the-great-reset":"buff-removed",
    stabmons:"move-grant", bluntmons:"move-seal", "small-sponsor":"house-credit", beatdown:"badge-reduction",
    "bench-warmer":"level-bonus", "power-limiter":"tier-access", "badge-bandit":"badge-hex",
    "anti-carry":"buff-suppressed", "shadow-realm":"banned", "team-rocket":"loaned",
    "champion-s-tribute":"sacrifice-value", "grudge-match":"infamy", "spotlight-battle":"spotlight",
    "low-tier-menace":"battle-ready", "a-bigger-blacker-market-unban":"unban-protected"
  };
  const esc = value => escapeHtml(String(value ?? ""));
  const player = id => state.players.find(p=>p.id===id);
  const art = id => '<img width="40" height="40" alt="" src="assets/status-emblems/'+(icons[id] || "choice-required")+'.png">';
  const context = id => JSON.stringify([activeSiteProfileId(),backendSync.saveIdentityEpoch,liveRefereeNavigationKey(),id]);
  const hostileTargets = id => state.players.filter(p=>p.id!==id && !controlTokenEffects.opposingPlayerEffectReason(state,id,p.id));

  function offers(id) {
    const owner=player(id);
    if (!owner || !connectedUndoRoom() || !currentProfileCanControlPlayer(owner)) return [];
    const view=currentPrivateGameplayView();
    if (!owner.perks?.length && !state.perkSystem?.assignments?.some(a=>a.playerId===id && a.status==="active") &&
      !view?.battleFinish?.[id] && !view?.winnerRewards?.some(row=>row.playerId===id) &&
      !state.perkSystem?.marketUnbans?.some(row=>row.playerId===id && !row.kept)) return [];
    const o=perkControlOptions(owner), rows=[];
    function add(perk, cue, data={}, key="") {
      rows.push({perk,cue,data,key:JSON.stringify([perk,key])});
    }
    for (const [perk,field] of Object.entries(setup)) {
      const source=SagaPerkRuntime.effectiveSources(state,id,perk)[0];
      if (source && !o.assignments.find(a=>a.id===source.assignmentId)?.[field])
        add(perk,"Finish your one-time selection",{setup:true},source.assignmentId);
    }
    for (const reward of o.winnerRewards) add(reward.perkId,reward.title+" · Choose or pass",{reward},[reward.step,reward.resultId]);
    if (o.rocketTargets?.length) add("team-rocket","Steal from a rival after your Gym win",{targets:o.rocketTargets});
    if (o.bench) add("bench-warmer","Share two Levels among your bench",{bench:o.bench});
    if (o.limiterSpecies?.length) add("power-limiter","Restrict one fielded species above the cap",{species:o.limiterSpecies});
    if (o.banditTargets.length) add("badge-bandit","Take a Badge from a defeated rival",{rivals:o.banditTargets});
    if (o.finish?.smog?.length) add("anti-carry","Clear the opposing KO leader’s buffs",{targets:o.finish.smog});
    if (o.finish?.steal?.length) add("spotlight-battle","Claim your Spotlight win",{targets:o.finish.steal},"steal");
    for (const invite of o.finish?.answer || [])
      add("spotlight-battle","Answer "+livePlayerName(invite.actor)+"’s challenge",{invite},invite.id);
    if (o.finish?.challenge?.length) add("spotlight-battle","Challenge a scheduled rival",{rivals:o.finish.challenge.map(player)},"challenge");
    if (o.grudge) add("grudge-match","Announce your rival for this Gym",{rivals:o.grudge.candidates});
    if (o.beatdown.length) add("beatdown","Challenge a lower-Badge rival",{rivals:o.beatdown});
    if (o.sponsor) add("small-sponsor","Back one Pokémon for a matchup",{sponsor:o.sponsor});
    if (o.menace) add("low-tier-menace","Grant temporary battle Levels",{targets:o.menace.pokemon});
    if (o.marketOptions.length) add("a-bigger-blacker-market-unban","Unban owned species for this Gym",{market:o.marketOptions,assignmentId:o.marketGrant.id},o.marketGrant.id);
    for (const session of o.pendingMarkets)
      add("a-bigger-blacker-market-unban","Keep one permanent Unban",{session},session.assignmentId);
    if (o.retirement?.rivals.length) add("forced-retirement","Nominate a rival’s Pokémon · $2,000",{retirement:o.retirement});
    if (o.birthright && o.donors.length && o.inheritanceRoster.length>1)
      add("birthright","Release a donor to pass on its access",{donors:o.donors,roster:o.inheritanceRoster,pass:o.birthright},o.birthright.id);
    for (const pass of o.piles) add("the-great-reset","Clear one Pokémon’s buffs · "+pass.usesRemaining+" left",{pass},pass.id);
    for (const {id:perk,pass} of o.formatsAvailable) {
      if (perk==="bluntmons" && !hostileTargets(id).length) continue;
      add(perk,(perk==="stabmons"?"Unlock your":"Block rival")+" STAB moves in slots 1–2",{pass},pass.id);
    }
    return rows;
  }

  function menu(id) {
    const rows=offers(id);
    if (!rows.length) return "";
    return '<div class="ref-perk-list">'+rows.map(({perk,cue,key,data})=>{
      const attr=data.setup ? 'data-destination-setup="'+perk+'" data-player="'+esc(id)+'"' :
        'data-ref-choice="'+perk+'" data-choice-key="'+esc(key)+'"';
      return '<button type="button" class="ref-inventory-link" '+attr+'>'+art(perk)+'<span><strong>'+
        esc(PERK_DEFINITIONS.find(d=>d.id===perk).name)+'</strong><small>'+esc(cue)+'</small></span></button>';
    }).join("")+'</div>';
  }

  function decision(id) {
    if (!draft || draft.context!==context(id)) return;
    const row=offers(id).find(r=>r.key===draft.key);
    if (!row) return;
    const {perk,data:d}=row, def=PERK_DEFINITIONS.find(p=>p.id===perk);
    const out={title:def.name,rule:SagaAbilityGuide.perkGuide(def).rule,body:"",perk,action:"Confirm",cost:0};
    const money=n=>"$"+formatMoney(n);
    const payday=ids=>SagaPaydayCosts.quote(state,{payerId:id,affectedPlayerIds:ids}).reduce((n,r)=>n+r.amount,0);
    const send=(name,fields)=>()=>sendPerkCommand(name,id,fields);
    const battle=(ids=[],rival="",species)=>()=>chooseBattlePerk(player(id),perk,ids,rival,undefined,species);
    const finish=(action,fields={})=>send("battle-finish",{action,gymId:currentPhaseKey(),...fields});
    const option=(field,value,content,selected,disabled=false,many=false)=>
      '<button type="button" class="ref-recipient" data-perk-field="'+field+'" data-pick="'+esc(value)+
      '" aria-pressed="'+selected+'"'+(disabled?' disabled':'')+(many?' data-many':'')+'>'+content+'</button>';
    function group(title,html,type="") {
      out.body+='<section class="perk-step"><h4>'+esc(title)+'</h4><div class="ref-recipients '+type+'">'+
        (html || '<p>No eligible choices.</p>')+'</div></section>';
    }
    function trainers(rivals, title="Choose a rival", notes={}) {
      const selected=rivals.find(p=>p.id===draft.trainer);
      if (selected) {
        out.body+=option("trainer",selected.id,liveRefereePlayerAvatarMarkup(selected)+'<strong>'+esc(selected.name)+
          '</strong><small>Change Trainer</small>',true);
        return selected;
      }
      group(title,rivals.map(p=>option("trainer",p.id,liveRefereePlayerAvatarMarkup(p)+'<strong>'+esc(p.name)+
        '</strong>'+(notes[p.id]?'<small>'+esc(notes[p.id])+'</small>':""),draft.trainer===p.id)).join(""),"perk-trainers");
      return null;
    }
    function pokemon(title,targets,field="pokemon",max=1) {
      const chosen=targets.filter(p=>draft[field].includes(p.id));
      if (chosen.length && max===1 && (perk==="birthright" || d.reward?.step==="tribute")) {
        const pick=chosen[0], role=field==="recipient"?"Recipient":"Donor";
        out.body+=option(field,pick.id,renderPokemonSpriteContent(pick)+'<strong>'+role+' · '+esc(tmShopPokemonDisplayLabel(pick,targets))+'</strong><small>Change</small>',true);
        return chosen;
      }
      group(title,targets.map(p=>{
        const label=tmShopPokemonDisplayLabel(p,targets);
        const selected=chosen.includes(p);
        return option(field,p.id,renderPokemonSpriteContent(p)+'<strong>'+esc(label)+'</strong>'+
          (p.note?'<small>'+esc(p.note)+'</small>':""),selected,!selected && max>1 && chosen.length>=max,max>1);
      }).join(""));
      return chosen;
    }
    function byTrainer(targets,smog=false) {
      const groups=state.players.map(p=>{
        const list=targets.filter(t=>t.trainerId===p.id);
        return {p,list,count:list.filter(t=>t.useful).length};
      }).filter(g=>g.list.length);
      if (smog) groups.sort((a,b)=>b.count-a.count);
      const trainer=trainers(groups.map(g=>g.p),"Choose a Trainer",smog?
        Object.fromEntries(groups.map(g=>[g.p.id,g.count+" buffed"])):{});
      if (!trainer) return;
      const list=groups.find(g=>g.p===trainer).list;
      if (smog) list.sort((a,b)=>Number(b.useful)-Number(a.useful));
      const mons=list.map(t=>{
        const p=findPokemonRecord(t.pokemonId);
        return {...p,id:t.pokemonId,name:t.name || p?.name,note:smog?(t.useful?"Removable buffs":"No removable buffs"):t.kos?t.kos+" KOs":""};
      });
      const [pick]=pokemon("Choose a Pokémon",mons);
      return list.find(t=>t.pokemonId===pick?.id);
    }
    if (d.retirement) {
      const rows=d.retirement.rivals;
      const rival=trainers(rows.map(r=>player(r.playerId)),"Who must bench a Pokémon?",Object.fromEntries(rows.map(r=>[r.playerId,money(r.cost)])));
      const r=rows.find(r=>r.playerId===rival?.id);
      out.action="Confirm nominations";
      if (r) {
        out.cost=r.cost;
        const count=Math.min(3,r.pokemonIds.length);
        const selected=pokemon("Nominate "+count+" · "+draft.pokemon.length+" selected",r.pokemonIds.map(findPokemonRecord).filter(Boolean),"pokemon",count);
        if (selected.length===count) out.confirm=send("declare-retirement",{perkId:perk,targetPlayerId:r.playerId,pokemonIds:selected.map(p=>p.id)});
      }
    } else if (perk==="birthright") {
      const [donor]=pokemon("Choose a donor to release",d.donors);
      out.action="Confirm Birthright";
      if (donor) {
        const [target]=pokemon("Choose who inherits",d.roster.filter(p=>p.id!==donor.id),"recipient");
        if (target) {
          out.action="Release "+donor.name+" · Teach "+target.name;
          out.confirm=send("declare-birthright",{perkId:perk,assignmentId:d.pass.id,pokemonId:donor.id,targetPokemonId:target.id});
        }
      }
    } else if (perk==="stabmons" || perk==="bluntmons") {
      const hostile=perk==="bluntmons";
      const affected=hostile?hostileTargets(id):[player(id)];
      out.cost=hostile?payday(affected.map(p=>p.id)):0;
      out.body='<div class="perk-format">'+art(perk)+'<strong>Slots 1 &amp; 2 · Next Battle Phase</strong><span>'+
        esc(affected.map(p=>p.name).join(" · "))+'</span><span>'+(hostile?"Rivals may respond.":"Only your party gains access.")+'</span></div>';
      out.action="Use "+def.name;
      out.confirm=send("declare-move-format",{gymId:currentPhaseKey(),perkId:perk,assignmentId:d.pass.id});
    } else if (perk==="the-great-reset") {
      const targets=smogStockpileTargets(player(id)).map(p=>({trainerId:p.trainerId,pokemonId:p.id,name:p.name,
        useful:controlTokenEffects.hasClearSmogTarget(state,p)}));
      const pick=byTrainer(targets,true);
      out.action="Declare Clear Smog";
      if (pick) {
        if (!pick.useful) out.action="Spend use · No buffs to clear";
        out.cost=payday([pick.trainerId]);
        out.confirm=send("declare-stockpile",{targetPokemonId:pick.pokemonId,assignmentId:d.pass.id});
      }
    } else if (d.invite) {
      out.body='<div class="perk-format">'+liveRefereePlayerAvatarMarkup(player(d.invite.actor))+'<strong>'+
        esc(livePlayerName(d.invite.actor))+' challenges you</strong><span>The winner chooses one eligible Pokémon to Steal.</span></div>';
      out.action="Accept challenge";
      out.alternative="Decline";
      out.confirm=finish("accept",{challengeId:d.invite.id});
      out.pass=finish("decline",{challengeId:d.invite.id});
    } else if (d.rivals) {
      const rival=trainers(d.rivals);
      out.action=({"beatdown":"Choose opponent","spotlight-battle":"Send challenge","grudge-match":"Announce rival","badge-bandit":"Remove one Badge"})[perk];
      if (perk==="badge-bandit") out.pass=send("choose-badge-bandit",{targetPlayerId:""});
      if (rival) {
        const targetPlayerId=rival.id;
        if (perk==="badge-bandit" || perk==="grudge-match") out.cost=payday([targetPlayerId]);
        out.confirm=perk==="beatdown"?()=>chooseBeatdownOpponent(player(id),targetPlayerId):
          perk==="spotlight-battle"?finish("challenge",{targetPlayerId}):
          perk==="grudge-match"?battle([],targetPlayerId):send("choose-badge-bandit",{targetPlayerId});
      }
    } else if (d.sponsor) {
      const rival=trainers(d.sponsor.rivals,"Choose the matchup");
      out.action="Sponsor for this battle";
      if (rival) {
        const [pick]=pokemon("Choose your sponsored Pokémon",d.sponsor.pokemon);
        if (pick) out.confirm=battle([pick.id],rival.id);
      }
    } else if (d.bench) {
      out.pass=battle();
      if (d.bench.missing) out.body="<p>Restore your registered party to choose recipients.</p>";
      else {
        const picks=pokemon("Select one or two benched Pokémon",d.bench.pokemon,"pokemon",2);
        out.action=picks.length===2?"Give +1 Level each":"Give +2 Levels";
        if (picks.length) out.confirm=battle(picks.map(p=>p.id));
      }
    } else if (perk==="low-tier-menace") {
      const [pick]=pokemon("Choose a registered Pokémon",d.targets.map(p=>({...p,note:"+"+p.levels+" Levels"})));
      out.action="Apply battle Levels";
      if (pick) out.confirm=battle([pick.id]);
    } else if (d.species) {
      const [pick]=pokemon("Fielded above the Gym cap",d.species.map(name=>({id:name,name})));
      out.action="Restrict species";
      out.pass=battle([],"","");
      if (pick) {
        out.cost=payday(SagaPaydayCosts.tokenTargets(state,"restrict-token",{targetText:pick.name}));
        out.confirm=battle([],"",pick.name);
      }
    } else if (d.market || d.session) {
      const list=d.market || d.session.selected;
      const picks=pokemon(d.market?"Select species to Unban":"Choose one permanent Unban",
        list.map(p=>({id:p.speciesKey,name:p.name})),"pokemon",d.market?list.length:1);
      out.action=d.market?"Unban selected · "+picks.length:"Keep Unbanned";
      if (picks.length) out.confirm=d.market?send("activate-market-unban",{assignmentId:d.assignmentId,speciesKeys:picks.map(p=>p.id)}):
        send("keep-market-unban",{assignmentId:d.session.assignmentId,keepKey:picks[0].id});
    } else if (d.reward) {
      const {choices,step,resultId,title}=d.reward;
      const fields={perkId:perk,step,resultId};
      out.title=title;
      if (step==="tribute") out.rule="Release a rival’s Pokémon to teach one permanent Move. Prevention still spends this choice.";
      out.action=step==="tribute"?"Confirm release and teach":step==="ban"?"Ban species":"Unban species";
      out.alternative="Pass on "+(step==="tribute"?"Tribute":step==="ban"?"Ban":"Unban");
      out.pass=send("winner-reward",{...fields,pass:true});
      if (!choices.length) out.body="<p>No legal choices remain. Pass to close this opportunity.</p>";
      else if (step==="unban") {
        out.rule="Lift a league-wide Ban. The species cannot be banned again for six Gyms. Restricts stay in place.";
        const [pick]=pokemon("Choose a banned species",choices.map(t=>({id:t.statusId,name:t.name})));
        if (pick) out.confirm=send("winner-reward",{...fields,pass:false,selectedStatusId:pick.id});
      } else {
        const pick=byTrainer(choices);
        if (pick) {
          out.cost=pick.cost;
          const commit=extra=>send("winner-reward",{...fields,pass:false,targetPokemonId:pick.pokemonId,...extra});
          if (step==="ban") out.confirm=commit({});
          else {
            const [recipient]=pokemon("Teach a permanent Move",pick.recipients.map(r=>({...findPokemonRecord(r.id),...r})),"recipient");
            if (recipient) {
              out.body+='<label class="ref-trait">Move from '+esc(pick.name)+'<select data-tribute-trait data-recipient-id="'+escapeHtml(recipient.id)+'"><option value="">Choose a Move</option>'+
                SagaBattleChoices.ordered(recipient.moves,'move',recipient).map(m=>'<option '+(m===draft.trait?"selected":"")+'>'+esc(m)+'</option>').join("")+'</select></label>'+BattleChoiceCards.browse('move');
              if (recipient.moves.includes(draft.trait)) out.confirm=commit({recipientId:recipient.id,trait:draft.trait});
            }
          }
        }
      }
    } else if (d.targets) {
      const pick=byTrainer(d.targets);
      const smog=perk==="anti-carry";
      out.action=smog?"Declare Clear Smog":"Declare Steal";
      if (smog) out.pass=finish("pass");
      if (pick) {
        out.cost=payday([pick.trainerId]);
        const fields={targetPokemonId:pick.pokemonId};
        out.confirm=perk==="team-rocket"?send("declare-team-rocket",fields):finish(smog?"smog":"steal",fields);
      }
    }
    if (out.cost) {
      out.action+=" · "+money(out.cost);
      if (player(id).balance<out.cost) {
        out.action="Need "+money(out.cost)+" to confirm";
        out.confirm=null;
      }
    }
    return out;
  }

  function render(id) {
    if (!draft) return "";
    const choice=decision(id);
    const actions=[liveRefereeChoiceButtonMarkup({label:"Back",screen:"effects"})];
    if (!choice) return liveRefereeGameScreenMarkup({situation:"This choice is no longer available.",choices:liveRefereeNavActionsMarkup(actions)});
    draft.cost=choice.cost;
    if (choice.pass) actions.push(liveRefereeChoiceButtonMarkup({label:choice.alternative || "Pass this Gym",attrs:"data-perk-pass",disabled:perkCommandBusy}));
    actions.push(liveRefereeChoiceButtonMarkup({label:choice.action,variant:"primary",attrs:"data-perk-commit",
      disabled:!choice.confirm || perkCommandBusy}));
    return liveRefereeGameScreenMarkup({
      className:"ref-activation ref-perk-decision",situation:choice.title,detail:choice.rule,
      body:'<div class="perk-workspace">'+choice.body+'</div>',choices:liveRefereeNavActionsMarkup(actions,{compact:true})
    });
  }
  function bind(panel,screen,id) {
    if (screen!=="perkTarget") draft=null;
    if (screen==="effects") for (const b of panel.querySelectorAll("[data-ref-choice]")) {
      b.onclick=()=>{
        draft={context:context(id),key:b.dataset.choiceKey,trainer:"",pokemon:[],recipient:[],trait:""};
        liveRefereeSetScreen("perkTarget");
        panel.querySelector(".ref-perk-decision :is([data-perk-field],[data-perk-commit])")?.focus({preventScroll:true});
      };
    }
    if (!draft || !panel.querySelector(".ref-perk-decision")) return;
    const current=draft;
    for (const b of panel.querySelectorAll("[data-perk-field]")) {
      b.onclick=()=>{
        if (draft!==current || !b.isConnected || perkCommandBusy) return;
        const {perkField:field,pick}=b.dataset;
        if (field==="trainer") {
          draft.trainer=draft.trainer===pick?"":pick;
          draft.pokemon=[];
        } else {
          const list=draft[field];
          draft[field]=list.includes(pick)?list.filter(v=>v!==pick):b.hasAttribute("data-many")?[...list,pick]:[pick];
        }
        if (field!=="recipient") draft.recipient=[];
        draft.trait="";
        renderLiveRefereePanel();
        const next=Array.from(panel.querySelectorAll("[data-perk-field]")).find(el=>el.dataset.perkField===field && el.dataset.pick===pick);
        next?.focus({preventScroll:true});
        const work=panel.querySelector(".perk-workspace");
        const follow=work?.querySelector(".ref-trait") || work?.querySelector(".perk-step:last-child");
        if (follow && !follow.contains(next)) follow.scrollIntoView({block:"nearest",behavior:"instant"});
      };
    }
    const trait=panel.querySelector("[data-tribute-trait]");
    if (trait) trait.onchange=()=>{
      draft.trait=trait.value;
      panel.querySelector("[data-perk-commit]").disabled=!decision(id)?.confirm || perkCommandBusy;
    };
    for (const b of panel.querySelectorAll("[data-perk-commit],[data-perk-pass]")) {
      b.onclick=async()=>{
        if (draft!==current || !b.isConnected || perkCommandBusy || id!==liveRefereeControlledPlayerId() ||
          !liveRefereeControlAccess(getCurrentLivePrompt()).allowed || liveRefereeCurrentScreen()!=="perkTarget") return;
        const choice=decision(id);
        const submit=b.hasAttribute("data-perk-pass")?choice?.pass:choice?.confirm;
        if (!submit || choice.cost!==draft.cost) return renderLiveRefereePanel();
        b.disabled=true;
        const ok=await submit();
        if (current!==draft) return;
        if (ok && context(id)===current.context) liveRefereeSetScreen("play");
        else renderLiveRefereePanel();
      };
    }
  }
  return {available:id=>offers(id).length>0,menu,render,bind};
})();
