"use strict";
const authority = require("./room-authority.js");
const { createHash } = require("node:crypto");
const channels = new Set(["game", "spectators"]);
const fail = (status, error) => ({ok:false,status,error});
function access(game, user, channel, write = false, store = {}) {
  if (!channels.has(channel)) {
    if (!user?.id) return fail(401,"Sign in to read private messages.");
    const conversation=store.conversations?.[channel];
    if (!conversation?.participantIds?.includes(user.id)) return fail(404,"Conversation not found.");
  }
  if (channel === "game" && !authority.controlledTrainerIds(game,user?.id || "").length) {
    return fail(user?.id ? 403 : 401,"Game chat is private to the accounts assigned to Trainer seats.");
  }
  if (write && !user?.id) return fail(401,"Sign in to send a message.");
  return {ok:true};
}
function messageView(message) {
  return {id:message.id,sequence:message.sequence,channel:message.channel,authorId:message.authorId,
    authorName:message.authorName,trainerIds:message.trainerIds,text:message.text,createdAt:message.createdAt};
}
function read(game, user, store, channel, before = null) {
  const permission=access(game,user,channel,false,store);
  if (!permission.ok) return permission;
  if (before !== null && (!Number.isSafeInteger(before) || before < 1)) return fail(400,"Invalid message cursor.");
  const all=(store.messages || []).filter(message=>message.channel===channel && (before===null || message.sequence<before));
  const page=all.slice(-50);
  return {ok:true,channel,canSend:Boolean(user?.id),canReadGame:authority.controlledTrainerIds(game,user?.id || "").length>0,
    messages:page.map(messageView),hasOlder:all.length>page.length,before:page[0]?.sequence || null};
}
function post(game, user, store, channel, command, now) {
  const permission=access(game,user,channel,true,store);
  if (!permission.ok) return permission;
  if (typeof command.text!=="string" || !command.text.trim() || command.text.trim().length>2000
      || typeof command.requestId!=="string" || !command.requestId.trim() || command.requestId.length>160) {
    return fail(400,"Enter a message of 1–2,000 characters and a valid request ID.");
  }
  const content=command.text.trim();
  const messages=store.messages || [];
  const prior=messages.find(message=>message.authorId===user.id && message.requestId===command.requestId);
  if (prior) return prior.channel===channel && prior.text===content
    ? {ok:true,duplicate:true,store,message:messageView(prior)} : fail(409,"This request ID was already used for another message.");
  const timestamp=Date.parse(now);
  if (messages.filter(message=>message.authorId===user.id && timestamp-Date.parse(message.createdAt)<10000).length>=5) {
    return fail(429,"Please wait a moment before sending more messages.");
  }
  const sequence=Number(store.sequences?.[channel] || 0)+1;
  const message={id:`${channel}-${sequence}`,sequence,channel,authorId:user.id,authorName:String(user.displayName || user.id),
    trainerIds:authority.controlledTrainerIds(game,user.id),text:content,createdAt:now,requestId:command.requestId};
  return {ok:true,duplicate:false,store:{...store,schemaVersion:1,sequences:{...store.sequences,[channel]:sequence},messages:[...messages,message]},message:messageView(message)};
}
function roomAccounts(game) {
  return new Set([...authority.members(game).map(member=>member.userId),...(game.state?.players || []).map(player=>authority.trainerOwnerId(game,player.id))].filter(Boolean));
}
function conversations(game,user,store,users) {
  if (!user?.id) return fail(401,"Sign in to use private messages.");
  const accounts=roomAccounts(game);
  return {ok:true,conversations:Object.values(store.conversations || {}).filter(conversation=>conversation.participantIds.includes(user.id)),
    contacts:accounts.has(user.id) ? users.filter(account=>account.id!==user.id && accounts.has(account.id)).map(account=>({id:account.id,displayName:account.displayName || account.id})) : []};
}
function createConversation(game,user,store,recipientId,users,now) {
  if (!user?.id) return fail(401,"Sign in to use private messages.");
  const accounts=roomAccounts(game);
  if (!accounts.has(user.id)) return fail(403,"Join this room before starting private messages.");
  if (typeof recipientId!=="string" || recipientId===user.id || !accounts.has(recipientId) || !users.some(account=>account.id===recipientId)) return fail(400,"Choose another account in this room.");
  const participantIds=[user.id,recipientId].sort();
  const id=`dm-${createHash("sha256").update(JSON.stringify(participantIds)).digest("hex")}`;
  const existing=store.conversations?.[id];
  if (existing) return {ok:true,duplicate:true,store,conversation:existing};
  const conversation={id,participantIds,createdAt:now};
  return {ok:true,duplicate:false,conversation,store:{...store,conversations:{...store.conversations,[id]:conversation}}};
}
module.exports={access,read,post,conversations,createConversation};
