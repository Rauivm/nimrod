export const ENGINE_VERSION = 'arena-1.0.0';
export const RULES_VERSION = 'SRD-5.1-2014';
export const STRATEGIES = ['aggressive', 'balanced', 'defensive'];
export const STYLES = ['defense', 'dueling', 'great-weapon-fighting', 'two-weapon-fighting', 'archery', 'protection'];
export const CATEGORIES = ['Aspirante', 'Aprendiz', 'Combatente', 'Gladiador', 'Veterano', 'Campeão', 'Mestre', 'Grão-Mestre', 'Lendário', 'Mítico'];
// [dice count, die sides, damage type, properties, versatile sides]
export const WEAPONS = {
  club: [1,4,'bludgeoning',['light']], dagger: [1,4,'piercing',['light','finesse']],
  greatclub: [1,8,'bludgeoning',['twoHanded']], handaxe: [1,6,'slashing',['light']],
  javelin: [1,6,'piercing',[]], 'light-hammer': [1,4,'bludgeoning',['light']],
  mace: [1,6,'bludgeoning',[]], quarterstaff: [1,6,'bludgeoning',[],8],
  sickle: [1,4,'slashing',['light']], spear: [1,6,'piercing',[],8],
  battleaxe: [1,8,'slashing',[],10], flail: [1,8,'bludgeoning',[]],
  greataxe: [1,12,'slashing',['heavy','twoHanded']], greatsword: [2,6,'slashing',['heavy','twoHanded']],
  longsword: [1,8,'slashing',[],10], maul: [2,6,'bludgeoning',['heavy','twoHanded']],
  morningstar: [1,8,'piercing',[]], rapier: [1,8,'piercing',['finesse']],
  scimitar: [1,6,'slashing',['light','finesse']], shortsword: [1,6,'piercing',['light','finesse']],
  trident: [1,6,'piercing',[],8], 'war-pick': [1,8,'piercing',[]], warhammer: [1,8,'bludgeoning',[],10],
};
// [base AC, maximum Dexterity bonus (null = unlimited, 0 = no Dexterity)]
export const ARMOR = {
  none: [10,null], padded:[11,null], leather:[11,null], 'studded-leather':[12,null],
  hide:[12,2], 'chain-shirt':[13,2], 'scale-mail':[14,2], breastplate:[14,2], 'half-plate':[15,2],
  'ring-mail':[14,0], 'chain-mail':[16,0], splint:[17,0], plate:[18,0],
};
export const DAMAGE_TYPES = ['bludgeoning','piercing','slashing','acid','cold','fire','force','lightning','necrotic','poison','psychic','radiant','thunder'];
export const modifier = score => Math.floor((score - 10) / 2);
export function armorClass(profile) {
  const [base, cap] = ARMOR[profile.armor];
  const dex = modifier(profile.abilities.dex);
  return base + (cap === 0 ? 0 : cap === null ? dex : Math.min(cap,dex))
    + (profile.shield ? 2 : 0) + (profile.style === 'defense' && profile.armor !== 'none' ? 1 : 0);
}
export function arenaError(message, statusCode = 400) { return Object.assign(new Error(message), { statusCode }); }

export function validateProfile(p) {
  const reasons = [];
  if (!p || typeof p !== 'object') throw arenaError('Ficha de combate ausente.');
  if (p.rules !== RULES_VERSION) reasons.push('Somente SRD 5.1 (2014).');
  if (p.class !== 'fighter' || ![1,2].includes(p.level)) reasons.push('Somente Guerreiro puro de nível 1 ou 2.');
  if (typeof p.name !== 'string' || !p.name.trim() || p.name.length > 120) reasons.push('Nome inválido.');
  for (const key of ['str','dex','con','int','wis','cha']) if (!Number.isInteger(p.abilities?.[key]) || p.abilities[key] < 1 || p.abilities[key] > 20) reasons.push(`Atributo ${key} inválido.`);
  if (!Number.isInteger(p.maxHp) || p.maxHp < 1 || p.maxHp > 100) reasons.push('PV máximo inválido.');
  const con = modifier(p.abilities?.con ?? 10);
  const minHp = 10 + con + (p.level === 2 ? Math.max(1,1+con) : 0);
  const maxHp = 10 + con + (p.level === 2 ? Math.max(1,10+con) : 0);
  if (p.maxHp < minHp || p.maxHp > maxHp) reasons.push('PV incompatível com dados de vida de Guerreiro sem talentos/efeitos.');
  if (!STYLES.includes(p.style)) reasons.push('Estilo de luta não suportado.');
  if (!Object.hasOwn(ARMOR,p.armor)) reasons.push('Armadura não suportada.');
  if (!Object.hasOwn(WEAPONS,p.weapon)) reasons.push('Arma corpo a corpo não suportada.');
  if (typeof p.shield !== 'boolean' || typeof p.twoHanded !== 'boolean') reasons.push('Empunhadura inválida.');
  const main = WEAPONS[p.weapon];
  if (main?.[3].includes('twoHanded') && !p.twoHanded) reasons.push('Esta arma exige duas mãos.');
  if (p.twoHanded && !main?.[3].includes('twoHanded') && !main?.[4]) reasons.push('Arma não permite duas mãos.');
  if (p.twoHanded && (p.shield || p.offhand)) reasons.push('Duas mãos incompatíveis com escudo/segunda arma.');
  if (p.offhand && (!Object.hasOwn(WEAPONS,p.offhand) || !WEAPONS[p.offhand][3].includes('light') || !main?.[3].includes('light') || p.shield)) reasons.push('Duas armas exigem armas leves e mãos livres.');
  for (const key of ['resistances','vulnerabilities','immunities']) if (!Array.isArray(p[key]) || p[key].some(t=>!DAMAGE_TYPES.includes(t))) reasons.push(`${key} inválidas.`);
  if (!Array.isArray(p.conditions) || p.conditions.some(c=>!['poisoned','frightened'].includes(c))) reasons.push('Condição não suportada.');
  if (!Array.isArray(p.unsupported) || p.unsupported.length) reasons.push(`Mecânicas não suportadas: ${(Array.isArray(p.unsupported) ? p.unsupported : ['não declaradas']).join(', ')}.`);
  if (reasons.length) throw arenaError(reasons.join(' '));
  // Canonical closed projection: arbitrary client properties cannot enter the engine.
  return Object.fromEntries(['rules','class','level','name','abilities','maxHp','style','armor','weapon','offhand','twoHanded','shield','resistances','vulnerabilities','immunities','conditions','unsupported'].map(k=>[k,structuredClone(p[k] ?? null)]));
}
