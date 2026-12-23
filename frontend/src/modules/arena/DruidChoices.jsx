export default function DruidChoices({level,value={},wildShapes=[],onChange}) {
  const legal=wildShapes.filter(f=>level>=2&&f.cr<=(level>=8?1:level>=4?.5:.25)&&(!f.movement.fly||level>=8)&&(!f.movement.swim||level>=4));
  return <fieldset><legend>Druida · Círculo da Terra · SRD 2014</legend>
    {level>=2&&<><label>Terreno do Círculo<select value={value.land||''} onChange={e=>onChange({...value,land:e.target.value})}><option value="">Selecione</option><option value="arctic">Ártico</option></select></label><p>Confirme somente feras que o personagem já viu. ND, voo e natação seguem o nível.</p><div className="arena-fields">{legal.map(f=><label key={f.id} className="arena-check"><input type="checkbox" checked={value.wildShapeForms?.includes(f.id)||false} onChange={e=>onChange({...value,wildShapeForms:e.target.checked?[...(value.wildShapeForms||[]),f.id]:(value.wildShapeForms||[]).filter(id=>id!==f.id)})}/>{f.name} · ND {f.cr} · {f.maxHp} PV · CA {f.ac}</label>)}</div></>}
    <label className="arena-check"><input type="checkbox" checked={value.woodenShield||false} onChange={e=>onChange({...value,woodenShield:e.target.checked})}/>O escudo selecionado é de madeira</label>
  </fieldset>;
}
