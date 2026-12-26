import { query, transaction } from '../db/index.js';
import { isGM, isGMPrincipal } from '../lib/roles.js';
import { fail, requireUuid } from './missionRules.js';

// Match the session's narrators, not the mission creator or the current persona.
const narrates = '($3 OR ($2 AND (s.primary_gm_id=$1 OR $1=ANY(s.narrator_ids))))';
const managesArchive = '($3 OR ($2 AND a.recorded_by=$1))';
const viewer = user => [user.id, isGM(user), isGMPrincipal(user)];
const access = (id, user) => [...viewer(user), requireUuid(id)];

export async function profileCharacters(ownerId, user) {
  const {rows} = await query(`
    SELECT pc.*, (SELECT COUNT(DISTINCT d.mission_id)::int FROM diary_participation d
                  JOIN session_logs s ON s.id=d.session_id
                  WHERE d.character_id=pc.id AND (d.user_id=$1 OR ${narrates}))
               + (SELECT COUNT(*)::int FROM diary_archive_access a
                  WHERE a.character_id=pc.id AND (a.user_id=$1 OR ${managesArchive})) AS attended_missions
    FROM player_characters pc WHERE user_id=$4 ORDER BY active DESC, updated_at DESC`, access(ownerId,user));
  return rows;
}

export async function narratedCharacters(user) {
  if (!isGM(user)) return [];
  const {rows} = await query(`
    SELECT d.character_id AS id, d.name, COALESCE(u.display_name,u.name) AS player
    FROM (
      SELECT d.character_id, d.user_id, d.name, s.started_at
      FROM diary_participation d JOIN session_logs s ON s.id=d.session_id
      WHERE ${narrates}
      UNION ALL
      SELECT a.character_id, a.user_id, pc.name, a.played_on::timestamp AT TIME ZONE 'America/Sao_Paulo'
      FROM diary_archive_access a JOIN player_characters pc ON pc.id=a.character_id WHERE ${managesArchive}
    ) d
    JOIN users u ON u.id=d.user_id
    GROUP BY d.character_id,d.name,u.id
    ORDER BY MAX(d.started_at) DESC NULLS LAST, d.name, d.character_id`, viewer(user));
  return rows;
}

export async function diary(id, user) {
  const { rows } = await query(`
    SELECT pc.id, pc.name, pc.level, pc.user_id, entry.*
    FROM player_characters pc
    LEFT JOIN LATERAL (
      SELECT s.id AS session_id, s.title, s.session_number, s.started_at,
             m.id AS mission_id, m.title AS adventure, d.level_at_start,
             ${narrates} AS can_write,
             (SELECT h.created_at FROM mission_history h
              WHERE h.mission_id=m.id AND h.action='FINISH' AND m.status='FINISHED'
                AND h.details->>'sessionId'=s.id::text
              ORDER BY h.created_at DESC LIMIT 1) AS finished_at,
             ARRAY(SELECT p.name FROM diary_participation p
                   WHERE p.session_id=s.id AND p.character_id<>pc.id
                   ORDER BY p.name, p.character_id) AS companions,
             c.body, c.published_at, c.revision, COALESCE(u.display_name,u.name) AS author
      FROM diary_participation d
      JOIN session_logs s ON s.id=d.session_id
      JOIN missions m ON m.id=d.mission_id
      LEFT JOIN session_chronicles c ON c.session_id=s.id AND (c.published_at IS NOT NULL OR ${narrates})
      LEFT JOIN users u ON u.id=c.author_id
      WHERE d.character_id=pc.id AND (d.user_id=$1 OR ${narrates})
      UNION ALL
      SELECT a.id, a.title, NULL, a.played_on::timestamp AT TIME ZONE 'America/Sao_Paulo',
             a.id, a.reference, NULL, FALSE, NULL,
             ARRAY(SELECT m.name FROM diary_archive_members m
                   WHERE m.archive_id=a.id AND m.name<>a.member_name ORDER BY m.name),
             a.body, a.published_at, NULL, a.credit
      FROM diary_archive_access a
      WHERE a.character_id=pc.id AND (a.user_id=$1 OR ${managesArchive})
    ) entry ON TRUE
    WHERE pc.id=$4 AND (pc.user_id=$1 OR entry.session_id IS NOT NULL OR $3)
    ORDER BY entry.started_at NULLS LAST, entry.adventure, entry.session_id`, access(id,user));

  if (!rows.length) fail(404,'Diário indisponível para esta conta.');
  const first = rows[0];
  return {
    character: {id:first.id, name:first.name, ownerId:first.user_id, level:first.level > 0 ? first.level : null},
    sessions: rows.filter(r => r.session_id).map(r => ({
      id:r.session_id, title:r.title, number:r.session_number, startedAt:r.started_at,
      missionId:r.mission_id, adventure:r.adventure, levelAtStart:r.level_at_start,
      finishedAt:r.finished_at, companions:r.companions, canWrite:r.can_write,
      chronicle:r.body ? {
        text:r.body, author:r.author, publishedAt:r.published_at,
        ...(r.can_write ? {revision:r.revision} : {}),
      } : null,
    })),
  };
}

export async function changeChronicle(id, user, input) {
  const { action, text, revision } = input ?? {};
  if (!['draft','publish','withdraw'].includes(action) || !Number.isSafeInteger(revision) || revision < 0)
    fail(400,'Ação ou versão inválida.');
  if (action === 'draft' && (typeof text !== 'string' || !text.trim() || text.length > 1200 || text.includes('\0')))
    fail(400,'Escreva uma crônica de até 1.200 caracteres.');

  return transaction(async client => {
    // Serialize writers, including two concurrent attempts to create the first draft.
    const session = (await client.query(`
      SELECT s.id FROM session_logs s JOIN missions m ON m.id=s.mission_id
      WHERE s.id=$4 AND m.kind='MISSION' AND s.deleted_at IS NULL
        AND s.status IN ('closed','archived') AND s.closed_at IS NOT NULL AND ${narrates}
      FOR UPDATE OF s`, access(id,user))).rows[0];
    if (!session) fail(403,'Sem permissão para narrar esta sessão.');
    const current = (await client.query('SELECT revision,published_at FROM session_chronicles WHERE session_id=$1',[id])).rows[0];
    if (revision !== (current?.revision ?? 0)) fail(409,'A crônica mudou. Recarregue o Diário antes de continuar.');
    if ((action === 'withdraw') !== Boolean(current?.published_at))
      fail(409,'Ação indisponível para o estado atual da crônica.');
    if (action === 'publish' && !current) fail(409,'Salve um rascunho antes de publicar.');
    if (action !== 'withdraw') {
      const audience = await client.query('SELECT 1 FROM diary_participation WHERE session_id=$1 LIMIT 1',[id]);
      if (!audience.rowCount) fail(409,'Sessão sem personagens com presença confirmada.');
    }
    if (action === 'draft') {
      await client.query(`INSERT INTO session_chronicles(session_id,body,author_id) VALUES($1,$2,$3)
        ON CONFLICT(session_id) DO UPDATE SET body=EXCLUDED.body, author_id=EXCLUDED.author_id,
          revision=session_chronicles.revision+1`,[id,text.trim(),user.id]);
    } else {
      await client.query(`UPDATE session_chronicles SET revision=revision+1,
        published_at=CASE WHEN $2 THEN NOW() ELSE NULL END WHERE session_id=$1`,[id,action==='publish']);
    }
    return {revision:revision+1};
  });
}
