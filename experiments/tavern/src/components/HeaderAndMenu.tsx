import type { ConnectionStatus } from "../engine/socket";

interface HeaderProps {
  tavernName: string;
  realm: string;
  clock: string;
  connectionStatus: ConnectionStatus;
}

export function TavernHeader({ tavernName, realm, clock, connectionStatus }: HeaderProps) {
  return (
    <header className="tavern-panel tavern-header">
      <div className="tavern-header__crest" aria-hidden="true" />
      <div>
        <p className="tavern-header__title">{tavernName}</p>
        <div className="tavern-header__meta">
          <span>{realm}</span>
          <span>{clock}</span>
          <span className="tavern-header__status">
            <span
              className="tavern-header__status-dot"
              data-status={connectionStatus}
            />
            {connectionLabel(connectionStatus)}
          </span>
        </div>
      </div>
    </header>
  );
}

function connectionLabel(status: ConnectionStatus): string {
  switch (status) {
    case "open":
      return "Conectado";
    case "connecting":
      return "Conectando...";
    case "closed":
      return "Desconectado";
    case "error":
      return "Erro de conexao";
  }
}

export interface MenuItem {
  id: string;
  label: string;
  icon: string;
  badge?: number;
}

interface LeftMenuProps {
  items: MenuItem[];
  activeId?: string;
  onSelect: (id: string) => void;
}

export function LeftMenu({ items, activeId, onSelect }: LeftMenuProps) {
  return (
    <nav className="tavern-panel tavern-menu" aria-label="Menu principal">
      {items.map((item) => (
        <div className="tavern-menu__item-wrap" key={item.id}>
          <button
            type="button"
            className="tavern-menu__item"
            data-active={item.id === activeId}
            title={item.label}
            aria-label={item.label}
            onClick={() => onSelect(item.id)}
          >
            <span aria-hidden="true">{item.icon}</span>
          </button>
          {item.badge ? <span className="tavern-menu__badge">{item.badge}</span> : null}
        </div>
      ))}
    </nav>
  );
}
