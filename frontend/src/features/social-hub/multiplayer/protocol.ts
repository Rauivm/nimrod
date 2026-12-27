import { tavernMap } from '../world/tavernMap';
import { Navigation } from '../world/Navigation';
import type { Point } from '../world/isometric';

export interface RoomPlayer {
  id: string; name: string; level: number | null; classe: string | null;
  position: Point; direction: Point; moving: boolean; presence: 'online' | 'away';
}
export type Table = 'cards' | 'dice';
export interface Game {
  table: Table; id: string; seats: string[]; ready: string[]; again: string[];
  seconds: number; result: null | { hands: number[][]; winner: string | null };
}
export interface Speech {
  id: string; sender: string; name: string; text: string; emote: boolean; expires: number;
}
export interface RoomState {
  games?: Game[]; lines?: Speech[]; feedback?: string;
  status: 'offline' | 'joining' | 'joined' | 'error'; players: RoomPlayer[]; selfId: string | null; error: string | null;
}
export interface HubTransport {
  send(message: Record<string, unknown>): boolean;
  observe(listener: (message: unknown) => void): () => void;
}
// Account/page-local admission choice, not an authentication credential.
export interface RoomAdmission { blocked: boolean }
const navigation = new Navigation(tavernMap);
const point = (v: unknown): v is Point => !!v && typeof v === 'object'
  && typeof (v as Point).x === 'number' && Number.isFinite((v as Point).x)
  && typeof (v as Point).y === 'number' && Number.isFinite((v as Point).y);
function readGames(raw: unknown, ids: Set<string>, now: unknown): Game[] {
  if (!Array.isArray(raw) || raw.length>2 || typeof now!=='number') return [];
  const games: Game[]=[];
  for (const g of raw) {
    if (!g || !['cards','dice'].includes(g.table) || games.some(x=>x.table===g.table)
      || typeof g.id!=='string' || !g.id || !Number.isFinite(g.until)
      || !Array.isArray(g.seats) || ![1,2].includes(g.seats.length) || !ids.has(g.seats[0])
      || (g.seats.length===2 && !ids.has(g.seats[1]) && g.seats[1]!=='house')
      || new Set(g.seats).size!==g.seats.length
      || ![g.ready,g.again].every(a=>Array.isArray(a) && a.length<=2 && a.every(id=>g.seats.includes(id)))) continue;
    if (g.result!==null && (!g.result || g.seats.length!==2 ||
      ![null,...g.seats].includes(g.result.winner) || !Array.isArray(g.result.hands) || g.result.hands.length!==2 ||
      !g.result.hands.every((h:unknown)=>Array.isArray(h) && h.length===(g.table==='dice'?2:1)
        && h.every(v=>Number.isInteger(v) && (g.table==='dice'? v>=1 && v<=6 : v>=0 && v<52))))) continue;
    games.push({table:g.table,id:g.id,seats:g.seats,ready:g.ready,again:g.again,result:g.result,
      seconds:Math.max(0,Math.ceil((g.until-now)/1000))});
  }
  return games;
}
export function readSnapshot(value: unknown): { players: RoomPlayer[]; revision: number; games: Game[] } | null {
  if (!value || typeof value !== 'object') return null;
  const data = value as Record<string, unknown>;
  if (data.version !== 1 || data.mapId !== tavernMap.id || data.mapVersion !== tavernMap.version
    || !Number.isSafeInteger(data.revision) || (data.revision as number) < 0 || !Array.isArray(data.players) || data.players.length > 32) return null;
  const ids = new Set<string>(), players: RoomPlayer[] = [];
  for (const v of data.players) {
    if (!v || typeof v !== 'object' || typeof v.id !== 'string' || !v.id || ids.has(v.id)
      || typeof v.name !== 'string' || !v.name || v.name.length > 150
      || !(v.level === null || (Number.isInteger(v.level) && v.level > 0))
      || !(v.classe === null || (typeof v.classe === 'string' && v.classe.length <= 500))
      || !point(v.position) || !navigation.isWalkable(v.position) || !point(v.direction)
      || typeof v.moving !== 'boolean' || !['online','away'].includes(v.presence)) return null;
    ids.add(v.id); players.push({ id: v.id, name: v.name, level: v.level, classe: v.classe,
      position: { ...v.position }, direction: { ...v.direction }, moving: v.moving, presence: v.presence });
  }
  return { players, revision: data.revision as number, games:readGames(data.games,ids,data.serverTime) };
}
