export default function WizardChoices({level,value={},onChange,spells}){
  const update=(key,index,id)=>{const next=[...(value[key]||['',''])];next[index]=id;onChange({...value,[key]:next});};
  const select=(key,index,spellLevel,label)=><label key={`${key}-${index}`}>{label}<select value={value[key]?.[index]||''} onChange={e=>update(key,index,e.target.value)}><option value="">Selecione uma magia do livro</option>{spells.filter(s=>s.level===spellLevel&&s.classes.includes('wizard')&&(index===0||s.id!==value[key]?.[0])).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>;
  return <div className="arena-fields">{level>=18&&[select('spellMastery',0,1,'Spell Mastery · 1º círculo'),select('spellMastery',1,2,'Spell Mastery · 2º círculo')]}
    {level>=20&&[select('signatureSpells',0,3,'Signature Spell · primeira'),select('signatureSpells',1,3,'Signature Spell · segunda')]}</div>;
}
