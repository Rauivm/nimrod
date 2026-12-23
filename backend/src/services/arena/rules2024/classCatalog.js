// Reviewed against SRD 5.2.1, pp. 28–81. Coverage is explicit: a class entry
// never approves an unimplemented subclass, spell, item, or source structure.
export const CLASS_SUBCLASSES_2024=Object.freeze({barbarian:['berserker'],bard:['lore'],cleric:['life'],druid:['land'],fighter:['champion'],monk:['open-hand'],paladin:['devotion'],ranger:['hunter'],rogue:['thief'],sorcerer:['draconic'],warlock:['fiend'],wizard:['evocation']});
// PHB 2024 import identifiers differ from the short SRD runtime IDs. Resolve
// only these same-edition names, preserving the original identifier in source
// evidence. This does not authorize a structure; every item still needs its
// reviewed blueprint. Names from another class/book/edition are not aliases.
const sourceSubclassAliases={barbarian:{'path-of-the-berserker':'berserker'},bard:{'college-of-lore':'lore'},cleric:{'life-domain':'life'},druid:{'circle-of-the-land':'land'},monk:{'warrior-of-the-open-hand':'open-hand'},paladin:{'oath-of-devotion':'devotion'},sorcerer:{'draconic-sorcery':'draconic'},warlock:{'fiend-patron':'fiend'},wizard:{evoker:'evocation'}};
export function sourceSubclassId2024(classId,item){const s=item?.system,key=String(s?.identifier||'').trim().toLowerCase();return s?.source?.rules==='2024'&&s.source.book==='PHB 2024'?sourceSubclassAliases[classId]?.[key]||key:key;}
const sourceFeatureAliases={'divine-order-protector':'protector','divine-order-thaumaturge':'thaumaturge','primal-order-warden':'warden','primal-order-magician':'magician'};
export function sourceFeatureId2024(item){const s=item?.system,key=String(s?.identifier||'').trim().toLowerCase();return s?.source?.rules==='2024'&&s.source.book==='PHB 2024'?sourceFeatureAliases[key]||key:key;}
export const CLASS_FEATURES_2024=Object.freeze({
  barbarian:{rage:1,'unarmored-defense':1,'weapon-mastery':1,'danger-sense':2,'reckless-attack':2,'primal-knowledge':3,'extra-attack':5,'fast-movement':5,'feral-instinct':7,'instinctive-pounce':7,'brutal-strike':9,'relentless-rage':11,'improved-brutal-strike':13,'persistent-rage':15,'indomitable-might':18,'primal-champion':20},
  bard:{'bardic-inspiration':1,spellcasting:1,expertise:2,'jack-of-all-trades':2,'font-of-inspiration':5,countercharm:7,'magical-secrets':10,'superior-inspiration':18,'words-of-creation':20},
  cleric:{spellcasting:1,'divine-order':1,protector:1,thaumaturge:1,'channel-divinity':2,'divine-spark':2,'turn-undead':2,'sear-undead':5,'blessed-strikes':7,'divine-strike':7,'potent-spellcasting':7,'divine-intervention':10,'improved-blessed-strikes':14,'greater-divine-intervention':20},
  druid:{spellcasting:1,druidic:1,'primal-order':1,magician:1,warden:1,'wild-shape':2,'wild-companion':2,'wild-resurgence':5,'elemental-fury':7,'primal-strike':7,'potent-spellcasting':7,'improved-elemental-fury':15,'beast-spells':18,archdruid:20},
  fighter:{'fighting-style':1,'second-wind':1,'weapon-mastery':1,'action-surge':2,'tactical-mind':2,'extra-attack':5,'tactical-shift':5,indomitable:9,'tactical-master':9,'two-extra-attacks':11,'studied-attacks':13,'three-extra-attacks':20},
  monk:{'martial-arts':1,'bonus-unarmed-strike':1,'martial-arts-die':1,'dexterous-attacks':1,'unarmored-defense':1,'focus-point':2,'monks-focus':2,'flurry-of-blows':2,'patient-defense':2,'step-of-the-wind':2,'unarmored-movement':2,'uncanny-metabolism':2,'deflect-attacks':3,'slow-fall':4,'extra-attack':5,'stunning-strike':5,'empowered-strikes':6,evasion:7,'acrobatic-movement':9,'heightened-focus':10,'self-restoration':10,'deflect-energy':13,'disciplined-survivor':14,'perfect-focus':15,'superior-defense':18,'body-and-mind':20},
  paladin:{'lay-on-hands':1,spellcasting:1,'weapon-mastery':1,'fighting-style':2,'blessed-warrior':2,'paladins-smite':2,'channel-divinity':3,'divine-sense':3,'extra-attack':5,'faithful-steed':5,'aura-of-protection':6,'abjure-foes':9,'aura-of-courage':10,'radiant-strikes':11,'restoring-touch':14,'aura-expansion':18},
  ranger:{spellcasting:1,'favored-enemy':1,'weapon-mastery':1,'deft-explorer':2,'fighting-style':2,'druidic-warrior':2,'extra-attack':5,roving:6,expertise:9,tireless:10,'relentless-hunter':13,'natures-veil':14,'precise-hunter':17,'feral-senses':18,'foe-slayer':20},
  rogue:{expertise:1,'sneak-attack':1,'thieves-cant':1,'weapon-mastery':1,'cunning-action':2,'steady-aim':3,'cunning-strike':5,'uncanny-dodge':5,evasion:7,'reliable-talent':7,'improved-cunning-strike':11,'devious-strikes':14,'slippery-mind':15,elusive:18,'stroke-of-luck':20},
  sorcerer:{spellcasting:1,'innate-sorcery':1,'font-of-magic':2,metamagic:2,'sorcerous-restoration':5,'sorcery-incarnate':7,'arcane-apotheosis':20},
  warlock:{'eldritch-invocations':1,'pact-magic':1,'magical-cunning':2,'contact-patron':9,'mystic-arcanum':11,'eldritch-master':20},
  wizard:{spellcasting:1,ritual:1,'ritual-adept':1,'arcane-recovery':1,scholar:2,memorize:5,'memorize-spell':5,'spell-mastery':18,'signature-spells':20},
});
export const SUBCLASS_FEATURES_2024=Object.freeze({
  berserker:{frenzy:3,'mindless-rage':6,retaliation:10,'intimidating-presence':14},
  lore:{'bonus-proficiencies':3,'cutting-words':3,'magical-discoveries':6,'peerless-skill':14},
  life:{'disciple-of-life':3,'life-domain-spells':3,'preserve-life':3,'blessed-healer':6,'supreme-healing':17},
  land:{'circle-of-the-land-spells':3,'lands-aid':3,'natural-recovery':6,'natures-ward':10,'natures-sanctuary':14},
  champion:{'improved-critical':3,'remarkable-athlete':3,'additional-fighting-style':7,'heroic-warrior':10,'superior-critical':15,survivor:18},
  'open-hand':{'open-hand-technique':3,'wholeness-of-body':6,'fleet-step':11,'quivering-palm':17},
  devotion:{'oath-of-devotion-spells':3,'sacred-weapon':3,'aura-of-devotion':7,'smite-of-protection':15,'holy-nimbus':20},
  hunter:{'hunters-lore':3,'hunters-prey':3,'defensive-tactics':7,'superior-hunters-prey':11,'superior-hunters-defense':15},
  thief:{'fast-hands':3,'second-story-work':3,'supreme-sneak':9,'use-magic-device':13,'thiefs-reflexes':17},
  draconic:{'draconic-resilience':3,'draconic-spells':3,'elemental-affinity':6,'dragon-wings':14,'dragon-companion':18},
  fiend:{'dark-ones-blessing':3,'fiend-spells':3,'dark-ones-own-luck':6,'fiendish-resilience':10,'hurl-through-hell':14},
  evocation:{'evocation-savant':3,'potent-cantrip':3,'sculpt-spells':6,'empowered-evocation':10,overchannel:14},
});
export function classPackSupported2024(c){return c.rules==='2024'&&Object.hasOwn(CLASS_SUBCLASSES_2024,c.id)&&Number.isInteger(c.level)&&c.level>=1&&c.level<=20&&(c.level<3||CLASS_SUBCLASSES_2024[c.id].includes(c.subclass));}
export const PENDING_FEATURES_2024=Object.freeze({
  'wild-companion':'Coruja, iniciativa e Help já executam; compartilhamento dos sentidos, entrega de magias e demais escolhas ainda exigem revisão.',
  'dragon-companion':'O espírito dracônico já executa; a adaptação da escolha oficial e a revisão completa desta capacidade ainda estão pendentes.',
  'faithful-steed':'A montaria celestial já tem PV e ações; combate montado e as variantes feérica/corruptora ainda estão pendentes.',
  'greater-divine-intervention':'Wish e o intervalo de 2d4 descansos ainda exigem execução específica.',
  'blessed-warrior':'Os dois truques substitutos do estilo precisam de origem e preparação específicas.',
  'druidic-warrior':'Os dois truques substitutos do estilo precisam de origem e preparação específicas.',
  'abjure-foes':'Abjure Foes exige seu resolver próprio de alvos, salvaguardas e duração.',
  'fast-hands':'Fast Hands ainda não aplica a ativação bônus a cada item e à ação de utilizar.',
  'use-magic-device':'Use Magic Device exige a revisão de itens mágicos, cargas e pergaminhos.',
  'sculpt-spells':'A escolha dos aliados protegidos de cada área ainda exige uma política validada.',
});
export function classFeatureSupported2024(key,classes){return !Object.hasOwn(PENDING_FEATURES_2024,key)&&classes.some(c=>c.rules==='2024'&&((CLASS_FEATURES_2024[c.id]?.[key]??Infinity)<=c.level||(c.level>=3&&(SUBCLASS_FEATURES_2024[c.subclass]?.[key]??Infinity)<=c.level)));}
