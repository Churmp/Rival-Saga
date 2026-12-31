(function(){
  'use strict';
  const models = Object.freeze({
    'famous-cynthia':'Cynthia',
    'famous-steven':'Steven',
    'ace-trainer':'Ace Trainer · purple hair',
    'ace-trainer-male':'Ace Trainer · white hair'
  });
  const defaults = ['famous-cynthia','famous-steven'];
  const inputs = ['a','b'].map(id=>document.getElementById(id));
  const roles = ['a','b'].map(id=>document.getElementById(`role-${id}`));
  function renderRole(i){
    const id=inputs[i].value;
    const role=roles[i];
    role.replaceChildren();
    if(!Object.hasOwn(models,id))return;
    const url=`cinematic/${id}-${i===0?'a':'b'}.png`;
    const reflection=document.createElement('img');reflection.src=url;reflection.alt='';reflection.className='reflection';reflection.decoding='async';
    const shadow=document.createElement('span');shadow.className='shadow';
    const actor=document.createElement('img');actor.src=url;actor.alt='';actor.className='actor';actor.decoding='async';
    role.append(reflection,shadow,actor);
  }
  inputs.forEach((input,i)=>{
    input.add(new Option('Empty',''));
    for(const [id,label] of Object.entries(models))input.add(new Option(label,id));
    input.addEventListener('change',()=>renderRole(i));
  });
  function restore(values){inputs.forEach((input,i)=>{input.value=values[i];renderRole(i);});}
  document.getElementById('swap').addEventListener('click',()=>restore([inputs[1].value,inputs[0].value]));
  document.getElementById('clear').addEventListener('click',()=>restore(['','']));
  document.getElementById('reset').addEventListener('click',()=>restore(defaults));
  restore(defaults);
})();
