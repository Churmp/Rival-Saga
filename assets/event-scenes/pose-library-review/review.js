(function(){
  'use strict';
  const models=Object.freeze({'ace-trainer':'Ace Trainer · purple hair','ace-trainer-male':'Ace Trainer · white hair'});
  const defaults=Object.keys(models);
  const scenes=Object.freeze([
    {id:'draft-night',name:'Draft Night',family:'choice',label:'Choice / Deliberation',room:'../draft-night/cinematic/room.png',folder:'../draft-night/cinematic/',detail:'A considers an option; B presents a choice.'},
    {id:'city-development',name:'City Development',family:'consultation',label:'Consultation / Inspection',room:'rooms/city-development.png',folder:'consultation/',detail:'A examines the plan; B indicates a detail.'},
    {id:'ban-list',name:'Ban List',family:'consultation',label:'Consultation / Inspection',room:'rooms/ban-list.png',folder:'consultation/',detail:'The exact same consultation poses now examine a public registry.'},
    {id:'great-reset',name:'Great Reset',family:'witness',label:'Witness / Reaction',room:'rooms/great-reset.png',folder:'witness/',detail:'Both trainers observe the central mechanism; neither is controlling the result.'}
  ]);
  const stage=document.getElementById('stage'),room=document.getElementById('room');
  const eventNav=document.getElementById('events');
  const inputs=['a','b'].map(id=>document.getElementById(id));
  const roles=['a','b'].map(id=>document.getElementById('role-'+id));
  let current=scenes[0];
  function setRole(i){
    const role=roles[i],id=inputs[i].value;role.replaceChildren();
    if(!Object.hasOwn(models,id))return;
    const url=current.folder+id+'-'+(i===0?'a':'b')+'.png';
    const reflection=document.createElement('img');reflection.src=url;reflection.alt='';reflection.className='reflection';reflection.decoding='async';
    const shadow=document.createElement('span');shadow.className='shadow';
    const actor=document.createElement('img');actor.src=url;actor.alt='';actor.className='actor';actor.decoding='async';role.append(reflection,shadow,actor);
  }
  function setScene(scene){
    current=scene;stage.dataset.family=scene.family;room.src=scene.room;
    document.getElementById('family').textContent=scene.label;document.getElementById('description').textContent=scene.detail;
    for(const button of eventNav.querySelectorAll('button'))button.setAttribute('aria-pressed',String(button.value===scene.id));
    setRole(0);setRole(1);
  }
  for(const scene of scenes){const button=document.createElement('button');button.type='button';button.value=scene.id;button.textContent=scene.name;button.addEventListener('click',()=>setScene(scene));eventNav.append(button);}
  inputs.forEach((input,i)=>{input.add(new Option('Empty',''));for(const [id,name] of Object.entries(models))input.add(new Option(name,id));input.addEventListener('change',()=>setRole(i));});
  function restore(values){inputs.forEach((input,i)=>{input.value=values[i];setRole(i);});}
  document.getElementById('swap').addEventListener('click',()=>restore([inputs[1].value,inputs[0].value]));
  document.getElementById('clear').addEventListener('click',()=>restore(['','']));
  document.getElementById('reset').addEventListener('click',()=>restore(defaults));
  restore(defaults);setScene(scenes[0]);
})();
