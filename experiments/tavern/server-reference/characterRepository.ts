// Interface de acesso a dados — de proposito SEM implementacao real aqui.
// A Taverna nao deve criar uma segunda fonte de verdade para personagens:
// implemente CharacterRepository usando o acesso a dados que o Nimrod ja
// tem (Prisma/Drizzle/pg direto, o que ja for usado no resto do backend),
// reaproveitando a tabela/entidade de personagem existente — nao crie uma
// tabela nova so pra Taverna.

export interface TavernCharacterSnapshot {
  id: string;
  userId: string;
  name: string;
  level: number;
  foundryActorId: string | null;
  /** Token de mapa/combate ja sincronizado do Foundry (bridge BullMQ/Redis existente). */
  tokenImageUrl: string;
  /** Retrato do personagem, tambem sincronizado do Foundry. */
  portraitImageUrl: string;
  accentColor?: string;
}

export interface CharacterRepository {
  /** Todos os personagens do usuario autenticado (para GET /api/characters/mine e o seletor). */
  getCharactersForUser(userId: string): Promise<TavernCharacterSnapshot[]>;
  /** Um personagem especifico, com checagem implicita de que pertence a userId (ver nota abaixo). */
  getCharacterById(characterId: string, userId: string): Promise<TavernCharacterSnapshot | null>;
}

/**
 * Stub que falha alto e claro se alguem esquecer de trocar pela
 * implementacao real antes de subir isso. Nao finja funcionar com dados
 * fake — isso e exatamente o que a Taverna real nao pode ter.
 */
export class NotImplementedCharacterRepository implements CharacterRepository {
  async getCharactersForUser(_userId: string): Promise<TavernCharacterSnapshot[]> {
    throw new Error(
      "CharacterRepository nao implementado. Injete uma implementacao real " +
        "(reaproveitando as queries de personagem que ja existem no Nimrod) " +
        "ao registrar o gateway da Taverna."
    );
  }

  async getCharacterById(_characterId: string, _userId: string): Promise<TavernCharacterSnapshot | null> {
    throw new Error("CharacterRepository nao implementado (ver getCharactersForUser).");
  }
}
