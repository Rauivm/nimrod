import {WEAPONS as oldWeapons,ARMOR,modifier} from '../v2/rules.js';
import {arenaError} from '../catalog.js';
import {CLASS_2024} from './progression.js';

// Reuse unchanged numerical weapon/armor data, never mutate the 2014 table.
// Edition changes and mastery properties come from SRD 5.2.1, pp. 89–92.
const weapons=Object.fromEntries(Object.entries(oldWeapons).map(([id,s])=>[id,structuredClone(s)]));
const thrown={dagger:[20,60],handaxe:[20,60],javelin:[30,120],'light-hammer':[20,60],spear:[20,60],trident:[20,60]};
for(const[id,range]of Object.entries(thrown)){weapons[id][3].push('thrown');weapons[id][5]=range[0];weapons[id][6]=range[1];}
weapons.trident=[1,8,'piercing',['thrown'],10,20,60];
weapons['war-pick']=[1,8,'piercing',[],10];
weapons.lance=[1,10,'piercing',['heavy','reach','twoHanded']];
weapons.blowgun=[0,0,'piercing',['ranged','ammunition','loading'],null,25,100,1];
weapons.pistol=[1,10,'piercing',['ranged','ammunition','loading'],null,30,90];
weapons.musket=[1,12,'piercing',['ranged','ammunition','loading','twoHanded'],null,40,120];
weapons.torch=[0,0,'fire',[],null,null,null,1];
export const WEAPONS_2024=Object.freeze(weapons);
export const MASTERIES=Object.freeze({
  club:'slow',dagger:'nick',greatclub:'push',handaxe:'vex',javelin:'slow','light-hammer':'nick',mace:'sap',quarterstaff:'topple',sickle:'nick',spear:'sap',
  dart:'vex','light-crossbow':'slow',shortbow:'vex',sling:'slow',battleaxe:'topple',flail:'sap',glaive:'graze',greataxe:'cleave',greatsword:'graze',halberd:'cleave',lance:'topple',longsword:'sap',maul:'topple',morningstar:'sap',pike:'push',rapier:'vex',scimitar:'nick',shortsword:'vex',trident:'topple',warhammer:'push','war-pick':'sap',whip:'slow',blowgun:'vex','hand-crossbow':'vex','heavy-crossbow':'push',longbow:'slow',musket:'slow',pistol:'vex',
});
const simple=new Set(['unarmed','torch','club','dagger','greatclub','handaxe','javelin','light-hammer','mace','quarterstaff','sickle','spear','dart','light-crossbow','shortbow','sling']);
export const weaponCategory=id=>simple.has(id)?'simple':'martial';
export const isMelee=id=>!WEAPONS_2024[id]?.[3].includes('ranged');
export const isMonkWeapon=id=>id==='unarmed'||isMelee(id)&&(weaponCategory(id)==='simple'||WEAPONS_2024[id]?.[3].includes('light'));
export const ammunitionType=id=>id.includes('crossbow')?'bolt':['shortbow','longbow'].includes(id)?'arrow':id==='sling'?'bullet-sling':['pistol','musket'].includes(id)?'bullet-firearm':id==='blowgun'?'needle':null;
export function weaponTraining2024(classes,{primaryClassId=null}={}){
  const primary=classes.length===1?classes[0]:classes.find(c=>c.id===primaryClassId);
  if(!primary||!Object.hasOwn(CLASS_2024,primary.id))throw arenaError('Primeira classe necessária para verificar proficiências em armas.');
  const training=new Set(CLASS_2024[primary.id].weapons);
  // These four multiclass entries grant Martial proficiency. Monk/Rogue do
  // not grant their initial weapon proficiencies when taken as another class.
  if(classes.some(c=>['barbarian','fighter','paladin','ranger'].includes(c.id)))training.add('martial');
  return [...training];
}
export function proficientWith2024(training,id){
  if(id==='unarmed')return true;
  if(!Object.hasOwn(WEAPONS_2024,id))return false;
  return training.includes(weaponCategory(id))||training.includes(id)||weaponCategory(id)==='martial'&&(
    training.includes('martial-light')&&WEAPONS_2024[id][3].includes('light')||training.includes('martial-finesse-or-light')&&WEAPONS_2024[id][3].some(p=>['light','finesse'].includes(p)));
}
export function masteryGrants(classes){
  return classes.flatMap(c=>{
    const count=c.id==='fighter'?(c.level>=16?6:c.level>=10?5:c.level>=4?4:3):c.id==='barbarian'?(c.level>=10?4:c.level>=4?3:2):['rogue','paladin','ranger'].includes(c.id)?2:0;
    return count?[{classId:c.id,count,meleeOnly:c.id==='barbarian'}]:[];
  });
}
// Class grants retain their individual capacities. A confirmed union of weapon
// choices only needs a legal allocation; no unrecorded weapon is invented.
export function validateMasteries(chosen,classes,options={}){
  if(!Array.isArray(chosen)||new Set(chosen).size!==chosen.length||chosen.some(id=>!Object.hasOwn(MASTERIES,id)))throw arenaError('Escolhas de maestria inválidas.');
  const training=weaponTraining2024(classes,options);
  if(chosen.some(id=>!proficientWith2024(training,id)))throw arenaError('Maestria exige proficiência na arma escolhida.');
  if(options.requireComplete&&masteryGrants(classes).some(g=>chosen.filter(id=>!g.meleeOnly||isMelee(id)).length<g.count))throw arenaError('Confirme todas as escolhas oficiais de maestria; uma lista parcial não autoriza aprovação automática.');
  const slots=masteryGrants(classes).flatMap(g=>Array.from({length:g.count},()=>g));
  const matching=new Map();
  function assign(id,visited){for(let n=0;n<slots.length;n++){
    if(visited.has(n)||slots[n].meleeOnly&&!isMelee(id))continue;visited.add(n);
    if(!matching.has(n)||assign(matching.get(n),visited)){matching.set(n,id);return true;}
  }return false;}
  if(chosen.some(id=>!assign(id,new Set())))throw arenaError('Maestrias excedem os recursos das classes ou suas restrições de armas.');
  return [...chosen];
}
export function weaponSpecification2024(actor,key=actor.weapon,{thrownAttack=false}={}){
  const source=WEAPONS_2024[key];if(!source)throw arenaError(`Arma sem definição 2024: ${key}.`);
  const spec=structuredClone(source);
  if(thrownAttack&&spec[3].includes('thrown')&&!spec[3].includes('ranged'))spec[3].push('ranged');
  if(key==='lance'&&actor.mounted)spec[3]=spec[3].filter(p=>p!=='twoHanded');
  return spec;
}
export function basicArmorClass2024(actor){
  const spec=ARMOR[actor.armor];if(!spec)throw arenaError('Armadura sem definição.');
  const dex=modifier(actor.abilities.dex),[base,cap]=spec;
  const ordinary=base+(cap===0?0:cap==null?dex:Math.min(cap,dex));
  const unarmored=actor.armor==='none'&&actor.acMode==='monk'&&!actor.shield?10+dex+modifier(actor.abilities.wis):actor.armor==='none'&&actor.acMode==='barbarian'?10+dex+modifier(actor.abilities.con):actor.armor==='none'&&actor.acMode==='draconic'?10+dex+modifier(actor.abilities.cha):ordinary;
  return unarmored+(actor.shield?2+(actor.magic.shield||0):0)+(actor.armor!=='none'?(actor.magic.armor||0)+(actor.styles.includes('defense')?1:0):0);
}
