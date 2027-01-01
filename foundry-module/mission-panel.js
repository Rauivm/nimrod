/* Extends nimrod-bridge; keeps the existing handshake and event modules. */
(() => {
  const moduleId = 'nimrod-bridge';
  let dialog,
    selected = null,
    pollTimer = null,
    pendingProof = null;
  let renderVersion=0, active=null, changing=false, hintSession=null;
  let discovering=false, discoveryTimer=null, rejectedIdentityToken=null;
  const offeredSessions = new Set();
  function changeTable(ctx){
    active=ctx;
    Hooks.callAll('nimrodTableChanged',ctx);
  }
  async function exclusive(work){
    if(changing)return;
    changing=true;
    try{await work();}
    finally{changing=false;}
  }
  const statusName={RUNNING:'Em andamento',OPEN:'Inscrições abertas',CLOSED:'Inscrições encerradas',PAUSED:'Pausada'};
  const settings = () => game.settings.get(moduleId, 'missionIdentity') || {};
  const validIdentity = value => value?.token && value.token!==rejectedIdentityToken &&
    value.worldId===game.world.id && value.foundryUserId===game.user.id;
  const currentIdentity = () => {
    const value=settings();
    if(validIdentity(value))return value;
    // The standalone master association has the same backend JWT purpose.
    if(game.user.isGM)try{const existing=game.settings.get('nimrod-sync','currencyIdentity');if(validIdentity(existing))return existing;}catch{}
    return {};
  };
  const baseUrl = () => {
    try{const url=String(game.settings.get('nimrod-sync','bridgeUrl')||'').trim().replace(/\/$/,'');return url?url+'/mission':'';}catch{return '';}
  };
  const publicUrl = () => {
    try{const url=game.settings.get('nimrod-sync','nimrodUrl');if(url)return String(url).replace(/\/$/,'');}catch{}
    return String(game.settings.get(moduleId,'nimrodUrl')||'').replace(/\/$/,'');
  };
  async function request(path, body, options = {}) {
    if(!baseUrl())throw new Error('Configure a Bridge URL no Nimrod Sync.');
    const token = currentIdentity().token;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(`${baseUrl()}${path}`, {
          method: body === undefined ? 'GET' : 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? {
              Authorization: `Bearer ${token}`
            } : {})
          },
          ...(body === undefined ? {} : {
            body: JSON.stringify(body)
          }),
          ...options
        });
        const data = await res.json().catch(()=>({error:'Resposta invalida da ponte (HTTP '+res.status+').'}));
        if(res.status===401&&token){rejectedIdentityToken=token;await game.settings.set(moduleId,'missionIdentity',{});}
        if (!res.ok) throw Object.assign(new Error(data.error || `HTTP ${res.status}`), {
          status: res.status
        });
        return data;
      } catch (error) {
        if (body !== undefined || error.status < 500 || attempt === 2) throw error;
        await new Promise(resolve => setTimeout(resolve, 300 * (attempt + 1)));
      }
    }
  }
  function element(tag, text, parent) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    parent?.appendChild(node);
    return node;
  }
  function button(label, parent, action, disabled = false) {
    const node = element('button', label, parent);
    node.type = 'button';
    node.style.cssText = 'width:auto;margin:4px 6px 4px 0;padding:7px 12px;background:#49351b;color:#f6e4b8;border:1px solid #9a7838;border-radius:4px;cursor:pointer;font:inherit;';
    node.disabled = disabled;
    node.addEventListener('click', async () => {
      if(node.disabled)return;
      node.disabled = true;
      try {
        await action();
      } catch (error) {
        message(error.message);
      } finally {
        node.disabled = disabled;
      }
    });
    return node;
  }
  async function openReplay() {
    try {
      const replay = globalThis.NimrodReplay;
      if (replay?.open) await replay.open();
      else {
        // The viewer is independent of registration in the Foundry scene toolbar.
        const {openFoundryReplay} = await import('/modules/nimrod-session/scripts/FoundryReplay.js');
        await openFoundryReplay();
      }
      if(dialog?.open)dialog.close();
    } catch (error) {
      ui.notifications.error('Nimrod Replay: '+error.message);
    }
  }
  function message(text) {
    if (dialog?.open) {
      const node = dialog.querySelector('[role=status]');
      if (node) node.textContent = text;
    }
  }
  async function associate() {
    const proof = await request('/nimrod/identity/proofs', {
      worldId: game.world.id,
      foundryUserId: game.user.id,
      isGM: Boolean(game.user.isGM)
    });
    pendingProof = proof;
    // Only the opaque proof ID leaves Foundry. The redemption secret stays in this client.
    const url = new URL('/foundry-connect',publicUrl());
    url.searchParams.set('proofId', proof.proofId);
    const link = element('a', 'Abrir Nimrod para confirmar a associação', dialog.querySelector('.nm-content'));
    link.href = url.toString();
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    message('Confirme sua conta no Nimrod e clique em Concluir associação.');
  }
  async function completeAssociation() {
    if (!pendingProof) throw new Error('Inicie uma associação neste painel primeiro.');
    const result = await request(`/nimrod/identity/${pendingProof.proofId}/redeem`, {
      secret: pendingProof.secret
    });
    if (result.pending) throw new Error('A confirmação no Nimrod ainda está pendente.');
    rejectedIdentityToken=null;
    await game.settings.set(moduleId, 'missionIdentity', {
      token: result.token,
      userId: result.userId,
      worldId: game.world.id,
      foundryUserId: game.user.id
    });
    pendingProof = null;
    await render();
  }
  async function render() {
    const version=++renderVersion;
    message('');
    const content = dialog.querySelector('.nm-content');
    content.replaceChildren();
    if (!currentIdentity().token) {
      element('p', 'Associe sua conta autenticada do Nimrod. Nomes de jogadores e personagens não comprovam identidade.', content);
      button('Associar minha conta', content, associate);
      button('Concluir associação', content, completeAssociation);
      element('p', 'O código do painel antigo continua disponível como alternativa de vinculação; ele não concede administração.', content);
      return;
    }
    button('Atualizar lista', content, render);
    const missions = await request('/nimrod/missions');
    if(version!==renderVersion)return;
    if(hintSession && !missions.some(m=>m.id===selected && m.active_session_id===hintSession)){
      selected=null;
      message('A sessão indicada mudou ou está indisponível para esta conta. Confira a lista antes de prosseguir.');
    }
    hintSession=null;
    if (!missions.length) {
      element('p', 'Nenhuma missão associada à sua conta. Confirme sua inscrição ou aceite um convite de narração no Nimrod.', content);
      return;
    }
    const select = element('select', null, content);
    select.style.cssText='width:100%;max-width:100%;padding:6px;';
    select.setAttribute('aria-label', 'Missão Nimrod');
    element('option','Escolha a aventura desta mesa',select).value='';
    for (const mission of missions) {
      const date=new Date(mission.display_date).toLocaleString('pt-BR');
      const label=mission.active_session_id?'Sessão '+mission.session_number:statusName[mission.status];
      const option = element('option', mission.title+' · '+label+' · '+date, select);
      option.value = mission.id;
    }
    if (selected && missions.some(m => m.id === selected)) select.value = selected;
    const details = element('div', null, content);
    let showVersion=0;
    async function show() {
      const showing=++showVersion;
      const current=()=>version===renderVersion && showing===showVersion;
      selected = select.value;
      details.replaceChildren();
      const mission = missions.find(m => m.id === selected);
      if (!mission) return;
      element('h3', mission.title, details);
      element('p', mission.description, details);
      element('p', `Jogadores: ${mission.min_players ?? '?'}–${mission.max_players}; níveis: ${mission.min_level ?? '?'}–${mission.max_level ?? '?'}`, details);
      const list = element('ul', null, details);
      for (const p of mission.participants) element('li', `${p.name}: ${p.approvalStatus === 'APPROVED' ? p.type === 'PLAYER' ? 'confirmado' : 'reserva' : 'aguardando aprovação'}`, list);
      if (active && mission.active_session_id!==active.sessionId) {
        element('p','Libere a mesa atual antes de mudar de aventura.',details);
        return;
      }
      if (!mission.active_session_id && game.user.isGM && mission.canManage) {
        const approved=mission.participants.filter(p=>p.type==='PLAYER'&&p.approvalStatus==='APPROVED').length;
        const blocked=!mission.min_players || approved<mission.min_players;
        element('p',blocked?'Confira o mínimo e as aprovações em Missões no Nimrod.':'Iniciar fecha as inscrições. Depois confirme a mesa para registrar os eventos.',details);
        button('Iniciar nova sessão',details,()=>exclusive(async()=>{
          if(!current() || !window.confirm('Criar uma nova sessão de '+mission.title+'?'))return;
          await request('/nimrod/missions/'+mission.id+'/start',{intent:'create',previousSessionId:mission.last_session_id});
          await render();
          message('Confira a sessão aberta e confirme a mesa.');
        }),blocked);
        return;
      }
      if (mission.active_session_id) {
        const sessionId = mission.active_session_id;
        const route='/nimrod/sessions/'+sessionId;
        const target={missionId:mission.id,contextId:mission.context_id,worldId:game.world.id};
        const canConduct=mission.narrator && game.user.isGM;
        if (mission.narrator && !game.user.isGM) {
          element('p','Entre com a conta de mestre deste mundo.',details);return;
        }
        const mine=mission.context_id && mission.narrator_id===currentIdentity().userId;
        if(canConduct && mission.context_id && !mine){
          element('p','Outro narrador conduz a mesa. Peça a liberação antes de assumir.',details);return;
        }
        if(!active){
          element('p','Confirme a aventura, a sessão e a cena atual antes de registrar eventos.',details);
          button(canConduct?'Continuar sessão '+mission.session_number:'Entrar nesta sessão',details,()=>exclusive(async()=>{
            if(!current() || !window.confirm('Confirmar '+mission.title+' · sessão '+mission.session_number+' neste mundo?'))return;
            const account=currentIdentity().userId;
            const ctx=await request(route+'/select',target);
            if(!current() || account!==currentIdentity().userId || ctx.sessionId!==sessionId || ctx.missionId!==mission.id || ctx.worldId!==game.world.id) {
              throw new Error('A seleção mudou. Atualize a lista e confirme novamente.');
            }
            if(!ctx.narrator && ctx.actorId && ctx.actorId!==game.user.character?.id){
              throw new Error('Selecione no Foundry a ficha usada na inscrição e confirme novamente.');
            }
            changeTable({...ctx,userId:account});
            if(!ctx.narrator && (!ctx.actorId || !window.NimrodSession?.sync?.enabled))
              await request(route+'/connection',{eventType:'enter',contextId:ctx.contextId});
            await render();
          }));
        } else {
          const state=window.NimrodSession?.sync?.status();
          element('p',state?.enabled?'Mesa confirmada · '+state.pending+' pendentes. '+state.problem:'Mesa confirmada. Ative o módulo Nimrod Session para registrar eventos.',details);
          if(!active.narrator && !active.actorId)element('p','Sem ficha vinculada à sessão. Apenas a conexão será registrada.',details);
          if(state?.otherPending)element('p','Registros de outra mesa em espera: '+state.otherPending+'. Eles não serão enviados aqui.',details);
          if(state?.retryable)button('Reenviar pendências desta mesa',details,async()=>{await window.NimrodSession.sync.retry();await render();});
        }
        if(canConduct && mine)button('Liberar mesa sem encerrar sessão',details,()=>exclusive(async()=>{
          if(!current() || !window.confirm('Liberar esta mesa? Pendências antigas não serão enviadas a outra sessão.'))return;
          await request(route+'/release',target);
          changeTable(null);await render();
        }));
        if(!active || active.contextId!==mission.context_id)return;
        if (game.user.isGM && mission.canManage) {
          button('Encerrar sessão e pausar', details, async () => {
            await request(`/nimrod/missions/${mission.id}/pause`, {expectedSessionId:sessionId});
            changeTable(null);
            await render();
          });
          button('Concluir aventura', details, async () => {
            if (!window.confirm('Concluir esta aventura e encerrar a sessão?')) return;
            await request(`/nimrod/missions/${mission.id}/finish`, {
              confirmed: true,expectedSessionId:sessionId
            });
            changeTable(null);
            await render();
          });
        }
        if (mission.narrator && !mission.canManage) return;
        const rows = await request(`/nimrod/sessions/${sessionId}/attendance`);
        if(!current())return;
        if (rows.some(row => row.user_id === currentIdentity().userId)) button('Confirmar minha presença', details, async () => {
          await request(`/nimrod/sessions/${sessionId}/attendance`, {
            confirmed: true
          });
          await render();
        });
        for (const row of rows) {
          const line = element('p', `${row.name}: ${row.connected ? 'conectado' : 'desconectado'}; ${row.confirmed_at ? 'presença confirmada' : 'presença não confirmada'}`, details);
          if (game.user.isGM && mission.canManage) button(row.confirmed_at ? 'Corrigir: retirar presença' : 'Validar presença', line, async () => {
            const reason = window.prompt('Motivo da correção de presença:');
            if (!reason?.trim()) return;
            await request(`/nimrod/sessions/${sessionId}/attendance`, {
              userId: row.user_id,
              confirmed: !row.confirmed_at,
              reason
            });
            await render();
          });
        }
      }
    }
    select.addEventListener('change', () => show().catch(error => message(error.message)));
    await show();

    button('Sair desta associação no PC', content, async () => {
      changeTable(null);
      await game.settings.set(moduleId, 'missionIdentity', {});
      await render();
    });
    const manage=element('a','Gerenciar minhas associações no Nimrod',content);
    manage.href=`${baseUrl().replace(/\/api$/,'')}/foundry-connect`;
    manage.target='_blank';manage.rel='noopener noreferrer';
    manage.style.cssText='display:block;margin-top:10px;color:#edcf8e;';
  }
  async function open() {
    if(dialog?.open)return;
    dialog?.remove();
    if(active)selected=active.missionId;
    dialog = document.createElement('dialog');
    dialog.style.cssText = 'box-sizing:border-box;width:min(600px,94vw);max-height:85vh;overflow:auto;background:#21190f;color:#eee1c8;padding:24px;border:1px solid #b28b42;border-radius:10px;z-index:100001;';
    element('h2', 'Nimrod — missões e presença', dialog);
    button('Fechar', dialog, async () => dialog.close());
    button('Assistir replay', dialog, openReplay);
    const status = element('p', '', dialog);
    status.setAttribute('role', 'status');
    element('div', null, dialog).className = 'nm-content';
    document.body.appendChild(dialog);
    dialog.showModal();
    try {
      await render();
    } catch (error) {
      message(error.message);
    }
  }
  // Only offer a session after the actual Foundry login and the verified
  // Nimrod association. Listing is read-only; the existing explicit select
  // action remains the sole way to bind a table and begin audit capture.
  function eligibleSessions(missions, identity) {
    return missions.filter(m => m.status==='RUNNING' && m.active_session_id &&
      (m.narrator ? game.user.isGM && (!m.context_id || m.narrator_id===identity.userId)
                  : Boolean(m.context_id)));
  }
  async function discoverSessions() {
    if(discovering || active || changing || dialog?.open || !baseUrl())return;
    const identity=currentIdentity();
    if(!identity.token)return;
    discovering=true;
    try {
      const missions=await request('/nimrod/missions');
      if(active || changing || dialog?.open || currentIdentity().token!==identity.token)return;
      const eligible=eligibleSessions(missions,identity);
      if(!eligible.length)return;
      const fresh=eligible.filter(m=>!offeredSessions.has(m.active_session_id));
      if(!fresh.length)return;
      for(const m of eligible)offeredSessions.add(m.active_session_id);
      // Don't choose between campaigns for the narrator. A single eligible
      // session is highlighted, but still requires the explicit confirmation.
      selected=eligible.length===1?eligible[0].id:null;
      hintSession=eligible.length===1?eligible[0].active_session_id:null;
      await open();
      message(eligible.length===1?'Há uma missão aguardando sua confirmação.':'Há sessões disponíveis. Escolha a aventura que vai jogar.');
    } catch(error) {
      // Integration outage must never prevent an ordinary Foundry login.
      console.warn('[nimrod-bridge] Não foi possível consultar missões disponíveis.',error.message);
    } finally {discovering=false;}
  }
  Hooks.once('init', () => game.settings.register(moduleId, 'missionIdentity', {
    scope: 'client',
    config: false,
    type: Object,
    default: {}
  }));
  Hooks.on('nimrodTableHint',hint=>{
    if(active)return;
    selected=hint.missionId;
    hintSession=hint.sessionId;
    void open();
  });
  Hooks.once('ready', () => {
    const launchers = element('div', null, document.body);
    launchers.id = 'nimrod-launchers';
    launchers.style.cssText = 'position:fixed;bottom:16px;left:16px;z-index:9999;display:flex;gap:6px;flex-wrap:wrap;max-width:calc(100vw - 32px);';
    const launcher = button('Nimrod: missões e presença', launchers, open);
    const replay = button('Replay Nimrod', launchers, openReplay);
    for(const b of [launcher,replay])b.style.cssText='background:#21190f;color:#edcf8e;padding:10px;border:1px solid #b28b42;border-radius:4px;cursor:pointer;font:inherit;';
    void discoverSessions();
    discoveryTimer=setInterval(()=>void discoverSessions(),15000);
    // Connection heartbeat is separate from confirmation and retries after temporary failures.
    pollTimer = setInterval(async () => {
      const ctx=active;
      if(!ctx || changing)return;
      try{
        if(!ctx.narrator && ctx.actorId && game.user.character?.id!==ctx.actorId){
          changeTable(null);ui.notifications.warn('Nimrod · A ficha mudou. Confirme a mesa novamente.');return;
        }
        if(currentIdentity().userId!==ctx.userId){changeTable(null);return;}
        const missions=await request('/nimrod/missions');
        if(ctx!==active)return;
        if(!missions.some(m=>m.active_session_id===ctx.sessionId && m.context_id===ctx.contextId)){
          changeTable(null);
          ui.notifications.warn('Nimrod · Vínculo encerrado. Escolha a mesa novamente.');
          if(dialog?.open)await render();
          return;
        }
        if(!ctx.narrator && (!ctx.actorId || !window.NimrodSession?.sync?.enabled))
          await request('/nimrod/sessions/'+ctx.sessionId+'/connection',{eventType:'heartbeat',contextId:ctx.contextId});
      } catch(error){
        if (active===ctx && [401,403,409].includes(error.status))changeTable(null);
        message('Não foi possível confirmar a mesa. Atualize a lista e confira sua associação.');
      }
    }, 30000);
    window.addEventListener('beforeunload', () => {
      clearInterval(pollTimer);
      clearInterval(discoveryTimer);
    });
  });
})();
