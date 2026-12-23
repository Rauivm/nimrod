export interface ActionBarItem {
  id: string;
  label: string;
  icon: string;
}

interface ActionBarProps {
  items: ActionBarItem[];
  activeId: string;
  onSelect: (id: string) => void;
}

export function ActionBar({ items, activeId, onSelect }: ActionBarProps) {
  return (
    <nav className="tavern-panel tavern-actionbar" aria-label="Navegacao principal">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          className="tavern-actionbar__item"
          data-active={item.id === activeId}
          onClick={() => onSelect(item.id)}
        >
          <span className="tavern-actionbar__icon" aria-hidden="true">
            {item.icon}
          </span>
          {item.label}
        </button>
      ))}
    </nav>
  );
}
