// Experimental identity and destinations live here, independently of Mana's configuration.
export const hubConfig = Object.freeze({
  identity: Object.freeze({
    name: 'Taverna Nimrod',
    description: 'Encontre a turma, puxe uma cadeira e desafie alguém para uma partida.',
    stage: 'Salão da comunidade',
  }),
  routes: Object.freeze({
    html5: '/lobby/html5',
    mana: '/lobby',
    classic: '/?experience=classic',
    missions: '/missions',
    profile: '/profile',
    foundryConnection: '/foundry-connect',
  }),
  renderer: Object.freeze({
    background: 0x191610,
    maxResolution: 2,
  }),
});
