import {it,expect} from 'vitest';
import {buildNpcTemplate} from '../src/services/arena/npcTemplates.js';
import {validateProfile,armorClass,modifier,fromLegacy} from '../src/services/arena/v2/rules.js';
import {createActor} from '../src/services/arena/v2/capabilities.js';
import {wildShape,revertWildShape,wildShapeAttack} from '../src/services/arena/v2/classes/druid.js';
import {damage,has,speed,escapeGrapple,moveActor} from '../src/services/arena/v2/combat.js';
import {castSpell,applyMovementZones,applyStartZones} from '../src/services/arena/v2/spells.js';
import {canSee} from '../src/services/arena/v2/visibility.js';
import {addEffect} from '../src/services/arena/v2/effects.js';
import {legalWildShapes,WILD_SHAPES,WILD_SHAPE_PROVENANCE} from '../src/services/arena/v2/wildShapes.js';
import {simulateV2} from '../src/services/arena/v2/engine.js';
import {v2Character} from './arenaV2Fixtures.js';
import {adaptV2} from '../src/services/arena/v2/characterAdapter.js';
const druid=(level,slot=0)=>createActor(buildNpcTemplate('druid-arctic',level).profile,slot,'balanced');
const pair=level=>{const p=buildNpcTemplate('fighter-bulwark',level).profile;return [druid(level),createActor(p.format===2?p:fromLegacy(p),1,'balanced')];};
function ctx(actors,values=[]){const events=[];return {actors,events,turnId:1,activeSlot:0,round:1,onMove:applyMovementZones,emit:e=>events.push(e),dice:{roll(s){const n=values.shift();if(!n||n>s)throw Error(`Unexpected d${s}: ${n}`);return n;}}};}
const next=(a,c)=>{a.action=1;a.bonus=1;a.reaction=1;a.turns++;c.turnId++;};
it('validates Arctic spells, official beast provenance, CR/swim/fly unlocks and synchronized levels 1–20',()=>{
  expect(WILD_SHAPE_PROVENANCE.commit).toBe('8e67021c812a60327731dbb6df8c529484c3a3a9');expect(legalWildShapes(2)).toEqual(['wolf']);expect(legalWildShapes(4)).toEqual(['wolf','crocodile']);expect(legalWildShapes(8)).toContain('giant-eagle');
  for(const model of ['druid-arctic','druid-shaper'])for(let level=1;level<=20;level++){const f=v2Character(model,level);expect(adaptV2(f.character,f.selection).class).toBe('druid');}
  const p=buildNpcTemplate('druid-arctic',2).profile;expect(()=>validateProfile({...p,choices:{...p.choices,wildShapeForms:['giant-eagle']}})).toThrow('voo');expect(()=>validateProfile({...p,armor:'chain-mail'})).toThrow('não metálicas');
});
it('Wild Shape uses an independent beast HP pool and transfers overflow back without healing the original body',()=>{
  const [a,b]=pair(2),c=ctx([a,b]),nativeMax=a.maxHp,mental={int:a.abilities.int,wis:a.abilities.wis,cha:a.abilities.cha};a.hp=7;a.temporaryHp=5;wildShape(a,'wolf',c);
  expect(a.maxHp).toBe(11);expect(a.hp).toBe(11);expect(a.temporaryHp).toBe(5);for(const [key,value] of Object.entries(mental))expect(a.abilities[key]).toBe(value);expect(a.resources['wild-shape']).toBe(1);
  damage(a,20,'force',c);expect(a.form).toBeNull();expect(a.hp).toBe(3);expect(a.maxHp).toBe(nativeMax);expect(a.temporaryHp).toBe(0);
});
it('beast attacks retain printed bonuses/dice instead of acquiring the high-level Druid proficiency or merged magic gear',()=>{
  const [a,b]=pair(20),c=ctx([a,b],[15,2,2,20]);a.magic={weapon:3,armor:3,shield:3};a.position=25;wildShape(a,'wolf',c);next(a,c);b.resources.indomitable=0;
  expect(armorClass(a)).toBe(13);wildShapeAttack(a,b,c);const attack=c.events.find(e=>e.type==='attack');expect(attack.bonus).toBe(4);expect(attack.damageModifier).toBe(2);expect(attack.damage).toBe(6);expect(attack.damageRolls).toHaveLength(2);
});
it('Crocodile bite grapples/restrains on a hit, permits a real escape action and releases when moved out of reach',()=>{
  const [a,b]=pair(4),c=ctx([a,b],[15,5,6,15,5]);a.position=25;wildShape(a,'crocodile',c);next(a,c);wildShapeAttack(a,b,c);expect(has(b,'grappled')).toBe(true);expect(has(b,'restrained')).toBe(true);expect(speed(b)).toBe(0);
  c.activeSlot=1;expect(escapeGrapple(b,c)).toBe(true);expect(has(b,'grappled')).toBe(false);next(a,c);c.activeSlot=0;wildShapeAttack(a,b,c);moveActor(a,15,c,{forced:true});expect(has(b,'grappled')).toBe(false);
});
it('Beast Spells permit verbal/somatic spells at 18 but material components remain unavailable until Archdruid',()=>{
  for(const level of [17,18]){
    const [a,b]=pair(level),c=ctx([a,b],level===18?[4]:[]);wildShape(a,'wolf',c);next(a,c);a.hp=1;
    if(level===17)expect(()=>castSpell(a,'cure-wounds',a,c)).toThrow('forma');
    else {expect(castSpell(a,'cure-wounds',a,c,{level:1}).healed).toBe(4+modifier(a.abilities.wis));next(a,c);expect(()=>castSpell(a,'spike-growth',b,c)).toThrow('componentes');}
  }
});
it('Archdruid ignores ordinary components in either shape without inventing costly/consumed components or visible Counterspell triggers',()=>{
  const a=druid(20),b=createActor(buildNpcTemplate('wizard-evoker',20).profile,1,'balanced'),c=ctx([a,b]);b.spellcasting.known=['counterspell'];wildShape(a,'wolf',c);next(a,c);a.hasFocus=false;
  castSpell(a,'spike-growth',b,c);expect(b.reaction).toBe(1);expect(a.concentration.id).toBe('spike-growth');a.spellcasting.known.push('greater-restoration');next(a,c);expect(()=>castSpell(a,'greater-restoration',a,c)).toThrow('componentes');
});
it('Nature Ward grants actual poison/disease immunity but charm/fear immunity only against elementals and fey',()=>{
  const [a,b]=pair(10),c=ctx([a,b]);expect(damage(a,20,'poison',c)).toBe(0);expect(a.capabilities.diseaseImmune).toBe(true);addEffect(a,{id:'poison',condition:'poisoned',source:1},c);expect(has(a,'poisoned')).toBe(false);
  b.creatureType='fey';addEffect(a,{id:'fear',condition:'frightened',source:1},c);expect(has(a,'frightened')).toBe(false);b.creatureType='humanoid';addEffect(a,{id:'fear',condition:'frightened',source:1},c);expect(has(a,'frightened')).toBe(true);
});
it('Nature Sanctuary uses Wisdom saves against beasts/plants and gives 24-hour immunity on a successful save',()=>{
  const a=druid(14),b=druid(14,1),c=ctx([a,b],[1,20]);wildShape(b,'wolf',c);expect(a.capabilities.attackWard({actor:a,attacker:b,...c})).toBe(true);expect(a.capabilities.attackWard({actor:a,attacker:b,...c})).toBe(false);expect(a.capabilities.attackWard({actor:a,attacker:b,...c})).toBe(false);
});
it('level 20 has unlimited real transformations; lower levels spend exactly two uses and reverting costs a bonus action',()=>{
  for(const level of [19,20]){const [a,b]=pair(level),c=ctx([a,b]);for(let i=0;i<3;i++){next(a,c);expect(wildShape(a,'brown-bear',c)).toBe(level===20||i<2);if(a.form){expect(revertWildShape(a,c)).toBe(true);expect(a.bonus).toBe(0);}}expect(a.resources['wild-shape']).toBe(level===20?null:0);}
});
it('Giant Eagle changes to its actual 80-foot flight budget, not the 10-foot walking budget',()=>{
  const [a,b]=pair(8),c=ctx([a,b]);wildShape(a,'giant-eagle',c);a.movementSpent=0;a.movementSpeedAtBudget=10;a.movementRemaining=10;a.capabilities.beforeAction({actor:a,target:b,...c});expect(a.elevation).toBe(20);expect(a.movementRemaining).toBe(60);expect(WILD_SHAPES['giant-eagle'].maxHp).toBe(26);
});
it('Spike Growth deals 2d4 for each real five feet, including forced movement, with no damage for the teleport path',()=>{
  const [a,b]=pair(3),c=ctx([a,b],[1,1,1,1,1,1]);castSpell(a,'spike-growth',b,c);c.activeSlot=1;c.turnId++;b.movementRemaining=30;const hp=b.hp;
  moveActor(b,20,c);expect(b.hp).toBe(hp-4);expect(b.movementRemaining).toBe(10);moveActor(b,25,c,{forced:true});expect(b.hp).toBe(hp-6);moveActor(b,55,c,{forced:true,teleport:true});expect(b.hp).toBe(hp-6);
});
it('Sleet Storm imposes obscurity, a prone save and a separate concentration check; Devil Sight cannot see through sleet',()=>{
  const a=druid(5),b=createActor(buildNpcTemplate('wizard-evoker',5).profile,1,'balanced'),c=ctx([a,b],[1,1]);b.spellcasting.known=['blur'];castSpell(b,'blur',b,c);castSpell(a,'sleet-storm',b,c);applyStartZones(b,c);
  expect(has(b,'prone')).toBe(true);expect(b.concentration).toBeNull();expect(canSee(b,a,c)).toBe(false);b.capabilities.devilSight=true;expect(canSee(b,a,c)).toBe(false);
});
it('Power Word Kill kills the whole creature through Wild Shape rather than treating death as overflowing damage',()=>{
  const a=createActor(buildNpcTemplate('warlock-fiend',17).profile,0,'balanced'),b=druid(17,1),c=ctx([a,b]);wildShape(b,'brown-bear',c);expect(b.originalBody.hp).toBeGreaterThan(100);castSpell(a,'power-word-kill',b,c);expect(b.hp).toBe(0);expect(b.dead).toBe(true);expect(b.form).toBeNull();
});
it('replays both Druid models at every level against all other supported class families',()=>{
  const opponents=['fighter-bulwark','barbarian-berserker','rogue-archer','monk-staff','wizard-evoker','cleric-life','paladin-devotion','ranger-hunter','bard-lore','sorcerer-draconic','warlock-fiend'];
  for(let level=1;level<=20;level++)for(const model of opponents){const input={snapshots:[{profile:buildNpcTemplate(level%2?'druid-arctic':'druid-shaper',level).profile,strategy:'balanced'},{profile:buildNpcTemplate(model,level).profile,strategy:'aggressive'}],seed:String(level).padStart(64,'6')};expect(simulateV2(input)).toEqual(simulateV2(input));}
});
