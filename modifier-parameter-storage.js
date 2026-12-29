'use strict';
// Saved Type Lock options retain their exact order; only their representation changes.
function pack(row){
  if(row.modifierId!=='type-lock'||!Array.isArray(row.legalParameters)||!row.legalParameters.length)return row;
  const types=[...require('./modifier-type-bounty').types];
  if(types.length>24)throw Error('Type Lock dictionary exceeds saved mask capacity.');
  const bytes=Buffer.alloc(row.legalParameters.length*3);
  row.legalParameters.forEach((option,index)=>{
    const names=option.types;
    if(Object.keys(option).join()!=='types'||!Array.isArray(names)||names.length!==9||new Set(names).size!==9||names.some(name=>!types.includes(name)))throw Error('Invalid Type Lock tuple.');
    const mask=names.reduce((value,name)=>value|1<<types.indexOf(name),0);
    if(JSON.stringify(types.filter((_,i)=>mask&(1<<i)))!==JSON.stringify(names))throw Error('Type Lock tuple order differs from its dictionary.');
    bytes.writeUIntLE(mask,index*3,3);
  });
  const {legalParameters,...rest}=row;
  return {...rest,parameterStorage:{encoding:'type-masks-v1',types,count:legalParameters.length,data:bytes.toString('base64')}};
}
function options(row){
  if(!row.parameterStorage){
    if(!Array.isArray(row.legalParameters)||!row.legalParameters.length)throw Error('Missing saved parameter options.');
    return {count:row.legalParameters.length,at:index=>row.legalParameters[index]};
  }
  const {encoding,types,count,data}=row.parameterStorage;
  if(row.modifierId!=='type-lock'||encoding!=='type-masks-v1'||!Array.isArray(types)||types.length>24||new Set(types).size!==types.length||types.some(t=>typeof t!=='string')||!Number.isSafeInteger(count)||count<1||count>48620||typeof data!=='string')throw Error('Invalid saved Type Lock encoding.');
  const bytes=Buffer.from(data,'base64');
  if(bytes.length!==count*3||bytes.toString('base64')!==data)throw Error('Invalid saved Type Lock data.');
  return {count,at(index){
    if(!Number.isInteger(index)||index<0||index>=count)throw Error('Invalid Type Lock option index.');
    const mask=bytes.readUIntLE(index*3,3),names=types.filter((_,i)=>mask&(1<<i));
    if(names.length!==9||mask>=(2**types.length))throw Error('Invalid saved Type Lock mask.');
    return {types:names};
  }};
}
module.exports={pack,options};
