import {arenaError} from '../catalog.js';
import {spellSpec} from './spellCatalog.js';
import {INVOCATIONS,invocationCount} from './invocations.js';
import {legalWildShapes} from './wildShapes.js';
const choice=(p,c,key,at,options)=>{
  if(p.level<at){if(c[key]!=null)throw arenaError(`Escolha ${key} antes do nível ${at}.`);}
  else if(!options.includes(c[key]))throw arenaError(`Escolha ${key} inválida ou ausente.`);
};
export function validateClassChoices(p,c){
  const allowed={wizard:['spellMastery','signatureSpells'],ranger:['hunterPrey','defensiveTactics','multiattack','superiorDefense','favoredEnemies'],bard:['magicalSecrets'],sorcerer:['dragonAncestry','metamagic'],warlock:['pact','pactWeapon','tomeCantrips','arcanum','invocations','fiendishResistance'],druid:['land','wildShapeForms','woodenShield']}[p.class]||[];
  if(Object.keys(c).some(k=>!['energyResistance',...allowed].includes(k)))throw arenaError('Escolha incompatível com a classe ou ainda sem validador.');
  if(p.class==='ranger'){
    choice(p,c,'hunterPrey',3,['colossus-slayer','giant-killer','horde-breaker']);
    choice(p,c,'defensiveTactics',7,['multiattack-defense','escape-the-horde','steel-will']);
    choice(p,c,'multiattack',11,['volley','whirlwind-attack']);
    choice(p,c,'superiorDefense',15,['evasion','uncanny-dodge','stand-against-the-tide']);
    const types=['aberration','beast','celestial','construct','dragon','elemental','fey','fiend','giant','monstrosity','ooze','plant','undead'],enemies=c.favoredEnemies;
    if(!Array.isArray(enemies)||new Set(enemies).size!==enemies.length||enemies.some(t=>!types.includes(t)&&!/^humanoid:[a-z][a-z-]{0,39}$/.test(t)))throw arenaError('Selecione inimigos favoritos válidos.');
    const humanoids=enemies.filter(t=>t.startsWith('humanoid:')).length,groups=enemies.length-humanoids+Math.ceil(humanoids/2),expected=p.level>=14?3:p.level>=6?2:1;
    if(groups!==expected||humanoids%2!==0)throw arenaError('Inimigos favoritos devem respeitar escolhas por nível e pares de raças humanoides.');
  }
  if(p.class==='bard'){
    const secrets=c.magicalSecrets||{};
    if(typeof secrets!=='object'||Array.isArray(secrets)||Object.keys(secrets).some(at=>![6,10,14,18].includes(Number(at))))throw arenaError('Segredos Mágicos inválidos.');
    const ids=[];
    for(const at of [6,10,14,18]){
      const selected=secrets[at]||[];
      if(p.level<at){if(selected.length)throw arenaError('Segredos Mágicos antes do nível correto.');continue;}
      if(!Array.isArray(selected)||selected.length!==2||selected.some(id=>typeof id!=='string'))throw arenaError(`Escolha dois Segredos Mágicos para o nível ${at}.`);
      ids.push(...selected);
    }
    if(new Set(ids).size!==ids.length)throw arenaError('Segredos Mágicos repetidos.');
  }
  if(p.class==='sorcerer'){
    if(!['black','blue','brass','bronze','copper','gold','green','red','silver','white'].includes(c.dragonAncestry))throw arenaError('Ancestral dracônico inválido.');
    const ids=c.metamagic,count=p.level>=17?4:p.level>=10?3:p.level>=3?2:0;
    if(!Array.isArray(ids)||ids.length!==count||new Set(ids).size!==ids.length||ids.some(id=>!['careful-spell','distant-spell','empowered-spell','extended-spell','heightened-spell','quickened-spell','subtle-spell','twinned-spell'].includes(id)))throw arenaError('Metamagias incompatíveis com o nível.');
  }
  if(p.class==='warlock'){
    choice(p,c,'pact',3,['blade','tome']);
    if(p.level>=3&&c.pact==='blade'&&c.pactWeapon!==p.weapon)throw arenaError('Arma de pacto deve ser a arma principal selecionada.');
    const tome=c.tomeCantrips||[];
    if(!Array.isArray(tome)||tome.length!==(p.level>=3&&c.pact==='tome'?3:0)||new Set(tome).size!==tome.length||tome.some(id=>spellSpec(id).level!==0))throw arenaError('Pacto do Tomo exige três truques distintos.');
    if(!Array.isArray(c.invocations)||c.invocations.length!==invocationCount(p.level)||new Set(c.invocations).size!==c.invocations.length)throw arenaError('Quantidade de invocações incompatível com o nível.');
    for(const id of c.invocations){const spec=INVOCATIONS[id];if(!spec||p.level<spec.at||spec.pact&&c.pact!==spec.pact||spec.cantrip&&!p.spells?.includes(spec.cantrip))throw arenaError(`Invocação ${id} sem implementação/pré-requisito.`);}
    const arcana=c.arcanum||{};
    if(typeof arcana!=='object'||Array.isArray(arcana)||Object.keys(arcana).some(k=>![6,7,8,9].includes(Number(k))))throw arenaError('Arcanum inválido.');
    for(const [power,at] of [[6,11],[7,13],[8,15],[9,17]]){
      if(p.level<at){if(arcana[power])throw arenaError('Arcanum antes do nível correto.');continue;}
      if(!arcana[power]||spellSpec(arcana[power]).level!==power||!spellSpec(arcana[power]).classes.includes('warlock'))throw arenaError(`Escolha um Arcanum de ${power}º círculo da lista do Bruxo.`);
    }
    if(p.level>=10&&!['acid','bludgeoning','cold','fire','force','lightning','necrotic','piercing','poison','psychic','radiant','slashing','thunder'].includes(c.fiendishResistance)||p.level<10&&c.fiendishResistance!=null)throw arenaError('Resiliência do Corruptor incompatível com o nível.');
  }
  if(p.class==='druid'){
    choice(p,c,'land',2,['arctic']);
    if(p.shield&&c.woodenShield!==true)throw arenaError('Druida exige confirmação de escudo de madeira.');
    const forms=c.wildShapeForms,legal=legalWildShapes(p.level);
    if(!Array.isArray(forms)||forms.length>4||new Set(forms).size!==forms.length||p.level>=2&&!forms.length||forms.some(id=>!legal.includes(id)))throw arenaError('Formas de fera vistas devem respeitar ND e os limites de voo/natação do nível.');
  }
}
