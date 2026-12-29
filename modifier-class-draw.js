'use strict';
const {createHash}=require('node:crypto');

module.exports=seed=>{
  let sequence=0;
  return max=>{
    const hash=createHash('sha256').update(JSON.stringify([seed,sequence++])).digest();
    return Number(hash.readBigUInt64BE()%BigInt(max));
  };
};
