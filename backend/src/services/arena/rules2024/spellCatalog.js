import {arenaError} from '../catalog.js';
import {readFileSync} from 'node:fs';
// Independent, reviewed SRD 5.2.1 definitions. No fallback to the 2014 catalog.
const arcane=['sorcerer','wizard'],divine=['cleric','paladin'],primal=['druid','ranger'];
const damage=(level,kind,range,count,sides,type,classes,extra={})=>({level,kind,range,count,sides,type,classes,activation:'action',components:['vocal','somatic'],...extra});
const buff=(level,range,classes,effect,extra={})=>({level,kind:'buff',range,classes,effect,activation:'action',components:['vocal','somatic'],rounds:10,...extra});
const control=(level,range,classes,save,condition,extra={})=>({level,kind:'control',range,classes,save,condition,activation:'action',components:['vocal','somatic'],concentration:true,rounds:10,...extra});
const spells={
  'fire-bolt':damage(0,'attack',120,1,10,'fire',arcane,{scale:1}),
  'ray-of-frost':damage(0,'attack',60,1,8,'cold',arcane,{scale:1,rider:'slow'}),
  'chill-touch':damage(0,'attack',5,1,10,'necrotic',[...arcane,'warlock'],{scale:1,rider:'no-healing',ranged:false}),
  'shocking-grasp':damage(0,'attack',5,1,8,'lightning',arcane,{scale:1,rider:'no-opportunity',ranged:false}),
  'eldritch-blast':damage(0,'attack',120,1,10,'force',['warlock'],{beams:true}),
  'poison-spray':damage(0,'attack',30,1,12,'poison',[...arcane,'druid','warlock'],{scale:1}),
  'acid-splash':damage(0,'save',60,1,6,'acid',arcane,{scale:1,save:'dex'}),
  'sacred-flame':damage(0,'save',60,1,8,'radiant',['cleric'],{scale:1,save:'dex',sight:true}),
  'vicious-mockery':damage(0,'save',60,1,6,'psychic',['bard'],{scale:1,save:'wis',rider:'mockery',seeOrHear:true,components:['vocal']}),
  'starry-wisp':damage(0,'attack',60,1,8,'radiant',['bard','druid'],{scale:1,rider:'highlight'}),
  'burning-hands':damage(1,'save',15,3,6,'fire',arcane,{save:'dex',half:true,scale:1}),
  thunderwave:damage(1,'save',15,2,8,'thunder',[...arcane,'bard','druid'],{save:'con',half:true,scale:1,rider:'push'}),
  'guiding-bolt':damage(1,'attack',120,4,6,'radiant',['cleric'],{scale:1,rider:'guiding-bolt'}),
  'inflict-wounds':damage(1,'save',5,2,10,'necrotic',['cleric'],{save:'con',half:true,scale:1}),
  'magic-missile':damage(1,'missile',120,3,4,'force',arcane,{scale:1,sight:true}),
  'hellish-rebuke':damage(1,'save',60,2,10,'fire',['warlock'],{save:'dex',half:true,scale:1,sight:true,activation:'reaction'}),
  'scorching-ray':damage(2,'attack',120,1,6,'fire',arcane,{count:2,rays:true}),
  shatter:damage(2,'save',60,3,8,'thunder',[...arcane,'bard'],{save:'con',half:true,scale:1,components:['vocal','somatic','material']}),
  fireball:damage(3,'save',150,8,6,'fire',arcane,{save:'dex',half:true,scale:1,components:['vocal','somatic','material']}),
  'lightning-bolt':damage(3,'save',100,8,6,'lightning',arcane,{save:'dex',half:true,scale:1,components:['vocal','somatic','material']}),
  blight:damage(4,'save',30,8,8,'necrotic',[...arcane,'druid','warlock'],{save:'con',half:true,scale:1,sight:true}),
  'cone-of-cold':damage(5,'save',60,8,8,'cold',[...arcane,'druid'],{save:'con',half:true,scale:1,components:['vocal','somatic','material']}),
  'chain-lightning':damage(6,'save',150,10,8,'lightning',arcane,{save:'dex',half:true,sight:true,components:['vocal','somatic','material']}),
  disintegrate:damage(6,'save',60,10,6,'force',arcane,{save:'dex',bonus:40,scale:3,sight:true,components:['vocal','somatic','material']}),
  'finger-of-death':damage(7,'save',60,7,8,'necrotic',[...arcane,'warlock'],{save:'con',half:true,bonus:30,sight:true}),
  'fire-storm':damage(7,'save',150,7,10,'fire',['cleric','druid','sorcerer'],{save:'dex',half:true}),
  sunburst:damage(8,'save',150,12,6,'radiant',[...arcane,'druid','cleric'],{save:'con',half:true,rider:'blind',components:['vocal','somatic','material']}),
  'meteor-swarm':damage(9,'save',5280,20,6,'fire',arcane,{save:'dex',half:true,sight:true,secondary:{count:20,sides:6,type:'bludgeoning'}}),
  'cure-wounds':damage(1,'heal',5,2,8,'healing',[...divine,...primal,'bard'],{scale:2,abilityBonus:true}),
  'healing-word':damage(1,'heal',60,2,4,'healing',['bard','cleric','druid'],{scale:2,abilityBonus:true,activation:'bonus',components:['vocal'],sight:true}),
  'mass-healing-word':damage(3,'heal',60,2,4,'healing',['bard','cleric'],{scale:1,abilityBonus:true,activation:'bonus',components:['vocal'],sight:true}),
  'mass-cure-wounds':damage(5,'heal',60,5,8,'healing',['bard','cleric','druid'],{scale:1,abilityBonus:true,sight:true}),
  heal:damage(6,'heal',60,0,0,'healing',['cleric','druid'],{bonus:70,scaleBonus:10,sight:true}),
  'power-word-heal':damage(9,'heal',60,0,0,'healing',['bard','cleric'],{fullHeal:true,components:['vocal'],sight:true}),
  'power-word-kill':{level:9,kind:'kill',range:60,classes:['bard','sorcerer','warlock','wizard'],activation:'action',components:['vocal'],sight:true},
  shield:buff(1,0,arcane,{ac:5},{activation:'reaction',rounds:1,components:['vocal','somatic']}),
  'mage-armor':buff(1,5,arcane,{baseAc:13},{rounds:4800,components:['vocal','somatic','material']}),
  'shield-of-faith':buff(1,60,divine,{ac:2},{activation:'bonus',concentration:true,rounds:100,components:['vocal','somatic','material']}),
  bless:buff(1,30,divine,{rollBonus:{die:4,sign:1,kinds:['attack','save']}},{concentration:true,components:['vocal','somatic','material']}),
  blur:buff(2,0,arcane,{incomingDisadvantage:true},{concentration:true,components:['vocal']}),
  'greater-invisibility':buff(4,5,['bard',...arcane],{condition:'invisible'},{concentration:true}),
  invisibility:buff(2,5,['bard','warlock',...arcane],{condition:'invisible',endsOnHostile:true},{concentration:true,rounds:600,components:['vocal','somatic','material']}),
  'divine-favor':buff(1,0,['paladin'],{weaponExtra:{count:1,sides:4,type:'radiant'}},{activation:'bonus',components:['vocal','somatic']}),
  longstrider:buff(1,5,['bard','druid','ranger','wizard'],{speed:10},{rounds:600,components:['vocal','somatic','material']}),
  'hold-person':control(2,60,['bard','cleric','druid','sorcerer','warlock','wizard'],'wis','paralyzed',{repeat:'wis',humanoid:true,sight:true,components:['vocal','somatic','material']}),
  'hold-monster':control(5,90,['bard',...arcane,'warlock'],'wis','paralyzed',{repeat:'wis',sight:true,components:['vocal','somatic','material']}),
  'blindness-deafness':control(2,120,['bard','cleric',...arcane],'con','blinded',{repeat:'con',concentration:false,components:['vocal'],sight:true}),
  'faerie-fire':control(1,60,['bard','druid'],'dex',null,{effect:{highlight:true},components:['vocal']}),
  'hunters-mark':{level:1,kind:'mark',range:90,classes:['ranger'],activation:'bonus',components:['vocal'],concentration:true,rounds:600,sight:true},
  hex:{level:1,kind:'mark',range:90,classes:['warlock'],activation:'bonus',components:['vocal','somatic','material'],concentration:true,rounds:600,sight:true},
  'divine-smite':{level:1,kind:'smite',range:0,classes:['paladin'],activation:'bonus',components:['vocal']},
  'misty-step':{level:2,kind:'teleport',range:30,classes:[...arcane,'warlock'],activation:'bonus',components:['vocal']},
  counterspell:{level:3,kind:'counterspell',range:60,classes:[...arcane,'warlock'],activation:'reaction',components:['somatic']},
  'dispel-magic':{level:3,kind:'dispel',range:120,classes:['bard','cleric','druid','paladin','ranger','sorcerer','warlock','wizard'],activation:'action',components:['vocal','somatic']},
  'find-familiar':{level:1,kind:'familiar',range:10,classes:['wizard'],activation:'hour',components:['vocal','somatic','material'],materialCost:10,consumed:true},
  'find-steed':{level:2,kind:'steed',range:30,classes:['paladin'],activation:'action',components:['vocal','somatic']},
  'summon-dragon':{level:5,kind:'dragon',range:60,classes:['wizard'],activation:'action',components:['vocal','somatic','material'],materialCost:500,sight:true,concentration:true,rounds:600},
};
const metadata=JSON.parse(readFileSync(new URL('./data/spellMetadata.json',import.meta.url),'utf8')).spells;
const areas={'acid-splash':['sphere',5],'burning-hands':['cone',15],thunderwave:['cube',15],shatter:['sphere',10],fireball:['sphere',20],'lightning-bolt':['line',100],'cone-of-cold':['cone',60],'fire-storm':['cube',10],sunburst:['sphere',60],'meteor-swarm':['sphere',40]};
export const SPELLS_2024=Object.freeze(Object.fromEntries(Object.entries(spells).map(([id,s])=>[id,Object.freeze({id,...s,...areas[id]?{area:areas[id]}:{},school:metadata[id]?.school,evocation:metadata[id]?.school==='Evocation'})])));
export function spell2024(id){if(!Object.hasOwn(SPELLS_2024,id))throw arenaError(`Magia 2024 sem execução validada: ${id}.`);return SPELLS_2024[id];}
export function spellDice2024(spec,slot,totalLevel){return (spec.count||0)+(spec.scale||0)*(spec.level===0?Number(totalLevel>=5)+Number(totalLevel>=11)+Number(totalLevel>=17):slot-spec.level);}
