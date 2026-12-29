'use strict';
const path=require('node:path');

// Node may report a file itself as passing when the filter selected no tests.
module.exports=async function* count(source){
  for await(const {type,data} of source){
    if(type!=='test:pass' || data.skip || data.todo || data.details?.type==='suite')continue;
    if(data.file && path.resolve(data.name)===path.resolve(data.file))continue;
    yield '1\n';
  }
};
