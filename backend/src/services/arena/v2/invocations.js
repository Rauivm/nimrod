export const INVOCATIONS={
  'agonizing-blast':{at:2,cantrip:'eldritch-blast'},'repelling-blast':{at:2,cantrip:'eldritch-blast'},'eldritch-spear':{at:2,cantrip:'eldritch-blast'},
  'devils-sight':{at:2},'armor-of-shadows':{at:2,spell:'mage-armor'},'fiendish-vigor':{at:2,spell:'false-life'},
  'thirsting-blade':{at:5,pact:'blade'},lifedrinker:{at:12,pact:'blade'},
  'beguiling-influence':{at:2},'eyes-of-the-rune-keeper':{at:2},
};
export function invocationSpells(choices){return (choices.invocations||[]).flatMap(id=>INVOCATIONS[id]?.spell?[INVOCATIONS[id].spell]:[]);}
export const invocationCount=level=>level>=18?8:level>=15?7:level>=12?6:level>=9?5:level>=7?4:level>=5?3:level>=2?2:0;
