"use strict";
const effects = require("./token-control-effects.js");
const equal = require("node:util").isDeepStrictEqual;
function validate(state, activity, response) {
  if(require('./class-mass-liberation').isRoot(activity)&&activity.payload.targetPokemonIds.length!==1)throw Error('Smokescreen requires exactly one target for the entire Mass Liberation.');
  if(activity.payload?.tokenId==='arena-trap'&&activity.payload.choiceKind==='spider-web'&&activity.payload.targetPokemonIds?.length!==1)throw Error('Smokescreen requires exactly one target for the entire Spider Web.');
  if(activity.sourceType==='victory-road-hostile'&&(!['tax-season','the-smog-thickens','wicked-blow','surging-strikes','no-escape','total-embargo','rebrand','loadout-reroll','perk-rebrand','end-of-the-road','hostile-takeover','loan-shark','waiver-claim','bluntmons','monotype','type-clause'].includes(activity.payload?.rewardCommitment?.sliceId)||activity.payload.rewardCommitment.choices?.length!==1))throw Error('Smokescreen requires exactly one target for the entire reward.');
  if(activity.payload?.dirtyTricks&&(activity.payload.targetPokemonIds?.length>1||activity.payload.targetPlayerIds?.length>1))throw Error('Smokescreen requires a single target.');
  if (activity.payload?.tokenId === "haze-curse" && activity.payload.selectedRosterInstanceIds?.length !== 1) throw new Error("Smokescreen requires one selected Haze anchor.");
  const trainerRoot = ["bluntmons", "monotype", "type-clause", "infestation", "rebrand", "taunt", "embargo", "cold-wave"].includes(activity.payload?.tokenId);
  if ((!trainerRoot && !require('./class-dragons-presence').isRoot(activity) && !require('./class-mass-liberation').isRoot(activity) && !require('./class-bitter-fragrance').isRoot(activity) && !(activity.sourceType==='victory-road-hostile'&&activity.payload?.tokenId==='surging-strikes') && !["waiver-claim", "end-of-the-road", "arena-trap", "inverse-candy", "devolve-token", "knock-off-curse", "haze-curse", "silencing-curse", "imprison-curse", "toxic-curse", "iron-ball-curse", "flame-curse", "common-candy", "clear-smog", "steal-token", "wicked-blow"].includes(activity.payload?.tokenId)) || response.respondingToPromptId !== `event:${activity.id}`) throw new Error("Smokescreen requires a supported single-target root.");
  if (trainerRoot) {
    const targets = (state.players || []).filter(p => p.id === activity.payload.targetPlayerId);
    if (targets.length !== 1 || targets[0].id !== response.playerId) throw new Error("Smokescreen requires you to be the targeted Trainer.");
  } else {
    const targets = (state.pokemonRecords || []).filter(p => p.id === activity.payload.targetPokemonId);
    if (targets.length !== 1 || targets[0].trainerId !== response.playerId || ["Released", "Removed"].includes(targets[0].status)) throw new Error("Smokescreen requires your exact targeted Pokemon.");
  }
  const players = effects.smokescreenWheelPlayers(state);
  if (!players.length || new Set(players.map(p => p.id)).size !== players.length) throw new Error("The Smokescreen player identities are ambiguous.");
  return players;
}
function plan(game, activity, response, targetPokemonId = "", preview = false) {
  validate(game.state, activity, response);
  if (!preview) {
    const declared = Object.values(game.refereeResponseReceipts || {}).map(r => r.response).find(r => r?.id === response.id);
    if (!declared || declared.smokescreenWheelResultPlayerId !== response.smokescreenWheelResultPlayerId
      || !equal(declared.smokescreenOriginalPayload, activity.payload)) throw new Error("The Smokescreen declaration or server roll changed.");
  }
  const result = effects.resolveSmokescreenRedirect(game.state, {
    parentSource: activity.payload, wheelResultPlayerId: response.smokescreenWheelResultPlayerId,
    replacementTargetId: targetPokemonId || (["bluntmons", "monotype", "type-clause", "infestation", "rebrand", "taunt", "embargo", "cold-wave"].includes(activity.payload.tokenId) ? response.smokescreenWheelResultPlayerId : "")
  }, { isLegalPlayer: player => ['bluntmons','monotype','type-clause'].includes(activity.payload.tokenId)?require('./victory-road-bluntmons').candidates(game.state,activity.actorPlayerId).some(p=>p.playerId===player.id)&&!effects.opposingPlayerEffectReason(game.state,activity.actorPlayerId,player.id):['loadout-reroll','perk-rebrand'].includes(activity.payload.rewardCommitment?.sliceId)?require('./victory-road-loadout').candidates(game.state,activity.payload.rewardCommitment?.sliceId==='perk-rebrand').some(p=>p.playerId===player.id)&&!effects.opposingPlayerEffectReason(game.state,activity.actorPlayerId,player.id):(activity.payload.rewardCommitment?.sliceId!=='total-embargo'||require('./victory-road-total-embargo').candidates(game.state,activity.actorPlayerId).some(p=>p.playerId===player.id)) && !effects.witnessTokenReason(game.state,activity.payload.tokenId,activity.actorPlayerId,player.id) && (activity.payload.tokenId === "rebrand"
      ? !require("./rebrand-acquisition.js").targetReason(game.state, activity.actorPlayerId, player.id)
      : activity.payload.tokenId !== "taunt" || require("./taunt-runtime.js").selection(game.state, activity.actorPlayerId,
      player.id, activity.payload.inventoryRecordId, { excludeActivityId: activity.id, game }).ok),
    isLegalPokemon: pokemon => {
      const dragons=require('./class-dragons-presence');
      if(dragons.isRoot(activity))return dragons.redirectBuffs(game,activity,pokemon.trainerId,pokemon.id).length>0;
      const mass=require('./class-mass-liberation');
      if(mass.isRoot(activity))return mass.redirectTargets(game,activity).some(row=>row.pokemonId===pokemon.id);
      const bitter=require('./class-bitter-fragrance');
      if(bitter.isRoot(activity))return bitter.verify(game,activity).targetIds.includes(pokemon.id)&&Boolean(bitter.target(game.state,activity.actorPlayerId,pokemon.id));
      if (effects.ceasefirePokemonReason(game.state,activity.payload.tokenId,activity.actorPlayerId,[pokemon.id])) return false;
      if(activity.sourceType==='victory-road-hostile'&&activity.payload.rewardCommitment?.sliceId==='tax-season'){const {roll}=require('./victory-road-hostile-response').verify(game,activity),T=require('./victory-road-tax-season');return (roll.taxSeason.index<0?T.candidates(game.state,activity.actorPlayerId):T.retaliationCandidates(game.state,roll.taxSeason,activity.actorPlayerId)).some(p=>p.pokemonId===pokemon.id);}
      if(activity.sourceType==='victory-road-hostile')return (activity.payload.rewardCommitment?.sliceId==='waiver-claim'?require('./victory-road-waiver'):activity.payload.rewardCommitment?.sliceId==='loan-shark'?require('./victory-road-loan-shark'):activity.payload.rewardCommitment?.sliceId==='hostile-takeover'?require('./victory-road-takeover'):activity.payload.rewardCommitment?.sliceId==='end-of-the-road'?require('./victory-road-end-road'):activity.payload.rewardCommitment?.sliceId==='no-escape'?require('./victory-road-no-escape'):['wicked-blow','surging-strikes'].includes(activity.payload.rewardCommitment?.sliceId)?require('./victory-road-downgrade'):require('./victory-road-smog')).candidates(game.state,activity.actorPlayerId,activity.payload.rewardCommitment?.sliceId).some(p=>p.pokemonId===pokemon.id);
      if (activity.payload.tokenId === 'arena-trap') return require('./arena-trap-authority.js')[activity.payload.choiceKind==='spider-web'?'spiderWebEligibility':'eligibility'](game.state,{
        actorPlayerId:activity.actorPlayerId,targetPlayerId:pokemon.trainerId,targetPokemonId:pokemon.id,sourceEffectId:activity.id,
        classInstanceId:activity.payload.spiderWebClassInstanceId
      }).ok;
      if (["toxic-curse", "iron-ball-curse", "flame-curse"].includes(activity.payload.tokenId)) return effects.forcedItemCurseTarget(game.state, pokemon, {
        series:game.state.series,gym:game.state.gym,phase:require("./provisional-declaration-runtime.js").phaseFor(game.state)
      }).ok;
      if (activity.payload.tokenId === "wicked-blow") {
        const fusion=require('./class-shard-fusion');
        if(fusion.isRoot(activity)&&fusion.protectedTarget(game.state,activity.actorPlayerId,pokemon))return false;
        try {
          if(!require('./class-rock-slide').redirect(game,activity,pokemon))return false;
          const event = { ...activity, payload: { ...activity.payload, targetPokemonId:pokemon.id } };
          const preview = require("./wicked-blow-runtime.js").preview(game,event);
          return preview.ok || Boolean(preview.requiresOwnerChoice);
        } catch { return false; }
      }
      return (activity.payload.tokenId !== "steal-token" || (!pokemon.paintedCopy && pokemon.trainerId !== activity.actorPlayerId)) && (game.state.pokemonRecords || []).filter(p => p.id === pokemon.id).length === 1;
    } });
  if (["arena-trap", "inverse-candy", "devolve-token", "knock-off-curse", "haze-curse", "silencing-curse", "imprison-curse", "toxic-curse", "iron-ball-curse", "flame-curse"].includes(activity.payload.tokenId) && result.targetPatch) result.targetPatch.speciesName = result.replacement.name;
  if (activity.payload.tokenId === "haze-curse" && result.targetPatch) result.targetPatch.selectedRosterInstanceIds = [result.replacement.id];
  if (activity.payload.tokenId === 'arena-trap' && activity.payload.choiceKind === 'spider-web' && result.targetPatch) {
    result.targetPatch.targetPokemonIds=[result.replacement.id];
    result.targetPatch.selectedRosterInstanceIds=[result.replacement.id];
    result.targetPatch.targetPlayerIds=[result.replacement.trainerId];
  }
  return result;
}
module.exports = { validate, plan };
