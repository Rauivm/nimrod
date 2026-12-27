import { randomInt, randomUUID } from 'node:crypto';
import { tavernMap as map } from './world/tavernMap.js';

const actions = new Map([
  ['wave', 'acena para a turma.'], ['toast', 'faz um brinde!'],
  ['laugh', 'cai na gargalhada.'], ['clap', 'aplaude!'],
  ['tea', 'saboreia o chá de ervas da Nara.'], ['juice', 'brinda com o suco de maçã da Nara.'],
]);
const nearby = (p, pos, radius) => Math.hypot(p.motion.position.x-pos.x, p.motion.position.y-pos.y) <= radius;
const at = (p, id) => nearby(p, map.points.find(point => point.id === id).position, map.interactionRadius);
const exact = (msg, fields) => Object.keys(msg).length === fields.length+2 && fields.every(k=>Object.hasOwn(msg,k));
const score = (kind, hand) => kind === 'dice' ? hand[0]+hand[1] : hand[0]%13;
const ttl = 45000;

// Only the room owns these short-lived rounds. There are no stakes or persistent outcomes.
export class Tavern {
  constructor(room, draw = randomInt) {
    this.room = room;
    this.draw = draw;
    this.games = new Map();
  }

  receive(p, msg) {
    const room = this.room, table = msg.type === 'HUB_TABLE';
    if (!room.allow(p.record, table ? 'table' : 'speech', table ? 2 : 0.8, 4)) return;
    if (p.away || room.validationUnavailable) return room.error(p.record, 'NOT_PRESENT');
    p.lastSeen = room.now();
    if (table) return this.table(p, msg);
    const emote = msg.type === 'HUB_EMOTE';
    let text;
    if (emote && exact(msg,['action']) && actions.has(msg.action)) {
      if (['tea','juice'].includes(msg.action) && !at(p,'bar')) return room.error(p.record,'TOO_FAR');
      text = actions.get(msg.action);
    } else if (!emote && exact(msg,['text']) && typeof msg.text === 'string' && msg.text.length <= 180) {
      text = msg.text.replace(/[\u0000-\u001f\u007f-\u009f\u200b\u202a-\u202e\u2066-\u2069]/gu,' ').replace(/\s+/gu,' ').trim();
    }
    if (!text) return room.error(p.record,'INVALID_MESSAGE');
    const line = { id:randomUUID(), sender:p.id, name:p.name, emote, text };
    // Never put local speech in the shared snapshot or general WebSocket broadcast.
    for (const listener of [...room.players.values()]) {
      if (!listener.away && nearby(listener,p.motion.position,map.chatRadius))
        room.send(listener.record,'HUB_SPEECH',{...line, sessionId:listener.sessionId});
    }
  }

  table(p, msg) {
    const { table, action, round } = msg, room=this.room;
    const fail = code => room.error(p.record,code);
    if (!exact(msg,['table','action','round']) || !['cards','dice'].includes(table)
      || !['open','solo','join','play','leave','again'].includes(action)) return fail('INVALID_MESSAGE');
    this.prune();
    const game=this.games.get(table);
    if ((game?.id ?? null) !== round) return fail('ROUND_CHANGED');
    if (!at(p,table)) return fail('TOO_FAR');
    const now=room.now();
    if (!game) {
      if (action!=='open' && action!=='solo') return fail('ROUND_CHANGED');
      this.games.set(table,{ id:randomUUID(), seats:action==='open'?[p.id]:[p.id,'house'],
        ready:[], again:[], result:null, until:now+ttl });
    } else if (action==='join' && game.seats.length===1 && !game.seats.includes(p.id)) {
      game.seats.push(p.id);
      game.until=now+ttl;
    } else if (!game.seats.includes(p.id)) return fail('NOT_SEATED');
    else if (action==='leave') this.games.delete(table);
    else if (action==='play' && game.seats.length===2 && !game.result && !game.ready.includes(p.id)) {
      game.ready.push(p.id);
      if (game.seats.includes('house') || game.ready.length===2) {
        // No rolls or cards exist until both players have committed.
        let hands;
        if (table==='dice') hands=game.seats.map(()=>[1+this.draw(6),1+this.draw(6)]);
        else {
          const a=this.draw(52), b=this.draw(51);
          hands=[[a],[b>=a?b+1:b]];
        }
        const diff=score(table,hands[0])-score(table,hands[1]);
        game.result={ hands, winner:diff===0?null:game.seats[diff>0?0:1] };
        game.until=now+ttl;
      }
    } else if (action==='again' && game.result && !game.again.includes(p.id)) {
      game.again.push(p.id);
      if (game.seats.includes('house') || game.again.length===2)
        Object.assign(game,{id:randomUUID(),ready:[],again:[],result:null,until:now+ttl});
    } else return fail('ROUND_CHANGED');
    room.publish();
  }

  prune() {
    for (const [table, game] of this.games) {
      const invalid=game.seats.some(id=>{
        if (id==='house') return false;
        const p=this.room.players.get(id);
        return !p || p.away || !at(p,table);
      });
      if (invalid || this.room.now()>=game.until) {
        this.games.delete(table);
        this.room.dirty=true;
      }
    }
  }

  snapshot() {
    return [...this.games].map(([table,game])=>({table,...game}));
  }
}
