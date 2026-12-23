// SRD 2014 subclass lists. Domain/oath spells are always prepared and do not
// consume the ordinary preparation allowance; patron spells expand choices.
const life=[['bless','cure-wounds'],['lesser-restoration','spiritual-weapon'],['beacon-of-hope','revivify'],['death-ward','guardian-of-faith'],['mass-cure-wounds','raise-dead']];
const devotion=[['protection-from-evil-and-good','sanctuary'],['lesser-restoration','zone-of-truth'],['beacon-of-hope','dispel-magic'],['freedom-of-movement','guardian-of-faith'],['commune','flame-strike']];
const arctic=[['hold-person','spike-growth'],['sleet-storm','slow'],['freedom-of-movement','ice-storm'],['commune-with-nature','cone-of-cold']];
export function alwaysPrepared(p){
  const rows=p.class==='cleric'&&p.subclass==='life'?life:p.class==='paladin'&&p.subclass==='devotion'?devotion:p.class==='druid'&&p.subclass==='land'&&p.choices?.land==='arctic'?arctic:null;
  if(!rows)return [];
  const unlock=p.class==='cleric'?[1,3,5,7,9]:p.class==='druid'?[3,5,7,9]:[3,5,9,13,17];
  return rows.flatMap((ids,i)=>p.level>=unlock[i]?ids:[]);
}
export function expandedList(p){
  if(p.class!=='warlock'||p.subclass!=='fiend')return [];
  return [['burning-hands','command'],['blindness-deafness','scorching-ray'],['fireball','stinking-cloud'],['fire-shield','wall-of-fire'],['flame-strike','hallow']].flatMap((ids,i)=>p.level>=i*2+1?ids:[]);
}
