// SRD 5.2.1 subclass tables. Only entries with implemented execution can pass
// spell2024; these grants do not bypass mechanics/source-structure validation.
const grants={
  fiend:{3:['burning-hands','command','scorching-ray','suggestion'],5:['fireball','stinking-cloud'],7:['fire-shield','wall-of-fire'],9:['geas','insect-plague']},
  life:{3:['aid','bless','cure-wounds','lesser-restoration'],5:['mass-healing-word','revivify'],7:['aura-of-life','death-ward'],9:['greater-restoration','mass-cure-wounds']},
  devotion:{3:['protection-from-evil-and-good','shield-of-faith'],5:['aid','zone-of-truth'],9:['beacon-of-hope','dispel-magic'],13:['freedom-of-movement','guardian-of-faith'],17:['commune','flame-strike']},
  draconic:{3:['alter-self','chromatic-orb','command','dragons-breath'],5:['fear','fly'],7:['arcane-eye','charm-monster'],9:['legend-lore','summon-dragon']},
};
export const LAND_SPELLS_2024={arid:{3:['blur','burning-hands','fire-bolt'],5:['fireball'],7:['blight'],9:['wall-of-stone']},polar:{3:['fog-cloud','hold-person','ray-of-frost'],5:['sleet-storm'],7:['ice-storm'],9:['cone-of-cold']},temperate:{3:['misty-step','shocking-grasp','sleep'],5:['lightning-bolt'],7:['freedom-of-movement'],9:['tree-stride']},tropical:{3:['acid-splash','ray-of-sickness','web'],5:['stinking-cloud'],7:['polymorph'],9:['insect-plague']}};
export function subclassSpellGranted2024(c,id,options={}){
  const table=c.subclass==='land'?LAND_SPELLS_2024[options.druid?.land]:grants[c.subclass];
  return Object.entries(table||{}).some(([at,ids])=>c.level>=Number(at)&&ids.includes(id));
}
