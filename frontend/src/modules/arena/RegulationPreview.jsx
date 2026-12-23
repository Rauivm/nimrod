export const arenaClassName=id=>({barbarian:'Bárbaro',bard:'Bardo',cleric:'Clérigo',druid:'Druida',fighter:'Guerreiro',monk:'Monge',paladin:'Paladino',ranger:'Patrulheiro',rogue:'Ladino',sorcerer:'Feiticeiro',warlock:'Bruxo',wizard:'Mago'}[id]||id);
const kitSummary=c=>({
  barbarian:`fúria e resistência${c.level>=2?', ataque temerário':''}${c.level>=11?', Fúria Implacável limitada a uma tentativa':''}`,
  bard:'conjuração de dano, suporte e cura limitada',
  cleric:'conjuração e cura limitada',
  druid:'conjuração da Terra árida, sem Forma Selvagem ou criaturas auxiliares',
  fighter:`recuperação limitada${c.level>=2?', Surto de Ação':''}${c.level>=5?', ataques extras':''}`,
  monk:`artes marciais${c.level>=2?', foco e mobilidade':''}; sem atordoamento ou Quivering Palm`,
  paladin:`conjuração e cura limitada${c.level>=2?', smite':''}${c.level>=6?', aura':''}`,
  ranger:'marca do caçador, tiro e conjuração do pacote',
  rogue:`ataque furtivo${c.level>=2?' e ação astuta':''}; sem escolhas de Golpe Ardiloso`,
  sorcerer:`conjuração${c.level>=2?' e metamagias Empowered/Quickened':''}`,
  warlock:'Pacto, rajadas e invocações do pacote; sem remoção planar',
  wizard:'conjuração de evocação, sem usos ilimitados de maestria ou assinatura',
}[c.id]);
export default function RegulationPreview({profile}){
  if(profile?.format!==4)return null;
  const abilityNames={str:'FOR',dex:'DES',con:'CON',int:'INT',wis:'SAB',cha:'CAR'};
  return <details className="arena-regulation-preview"><summary>Pacote padronizado de {profile.name}</summary>
    <p><strong>Regulamento Arena v1</strong> · {profile.classes.map(c=>`${arenaClassName(c.id)} ${c.level} (origem ${c.rules})`).join(' / ')}</p>
    <p>{profile.maxHp} PV · CA {profile.sourceAc} · {profile.weapon}{profile.twoHanded?' · duas mãos':''}. Equipamento exclusivo deste regulamento.</p>
    {profile.hpBonus>0&&<p>Bônus de guerreiro puro: +{profile.hpBonus} PV sobre os {profile.baseMaxHp} PV base. Exclusivo dos níveis 5–10; não se aplica a multiclasses.</p>}
    <p>{Object.keys(abilityNames).map(id=>`${abilityNames[id]} ${profile.abilities[id]}`).join(' · ')}</p>
    <p>Multiplicador de dano: {profile.damageScale.toLocaleString('pt-BR',{maximumFractionDigits:3})}×. Cura acumulada: até {Math.floor(profile.maxHp*profile.healingFraction)} PV por duelo.</p>
    <p><strong>Capacidades adaptadas por classe:</strong></p>
    <ul>{profile.classes.map(c=><li key={c.id}>{arenaClassName(c.id)} {c.level}: {kitSummary(c)}.{c.subclass?` Subclasse de origem registrada: ${c.subclass}; suas escolhas são substituídas pelo pacote.`:''}</li>)}</ul>
    <p>Magias do pacote: {profile.spells.length?profile.spells.map(e=>`${e.id.replaceAll('-',' ')} (${arenaClassName(e.classId)})`).join(', '):'sem magias preparadas; recursos de classe próprios do pacote'}.</p>
    <ul>{profile.adaptations.map(term=><li key={term}>{term}</li>)}</ul>
  </details>;
}
