import type { NimrodCharacter } from "../engine/types";

interface CharacterSelectProps {
  characters: NimrodCharacter[];
  onSelect: (characterId: string) => void;
}

/**
 * Implementacao minima de fallback. Se o Nimrod ja tem uma tela/contexto
 * global de selecao de personagem, prefira reusar esse fluxo (redirecionar
 * pra la, ou ler o personagem ativo de um contexto compartilhado) em vez
 * deste componente local — ele existe so pra Taverna nao ficar bloqueada
 * caso essa selecao ainda nao exista em nenhum lugar reutilizavel.
 */
export function CharacterSelect({ characters, onSelect }: CharacterSelectProps) {
  return (
    <div className="tavern-charselect">
      <div className="tavern-panel tavern-charselect__card">
        <h2 className="tavern-charselect__title">Escolha seu personagem</h2>
        <p className="tavern-charselect__hint">
          Voce tem {characters.length} personagens. Escolha com qual entrar na Taverna.
        </p>
        <ul className="tavern-charselect__list">
          {characters.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                className="tavern-charselect__item"
                onClick={() => onSelect(c.id)}
              >
                <img
                  className="tavern-charselect__portrait"
                  src={c.portraitImageUrl}
                  alt=""
                  width={44}
                  height={44}
                />
                <span className="tavern-charselect__name">{c.name}</span>
                <span className="tavern-charselect__level">Lv {c.level}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
