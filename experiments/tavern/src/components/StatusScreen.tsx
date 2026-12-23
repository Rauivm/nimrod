interface StatusScreenProps {
  title: string;
  message?: string;
  tone?: "loading" | "error";
}

export function StatusScreen({ title, message, tone = "loading" }: StatusScreenProps) {
  return (
    <div className="tavern-charselect">
      <div className="tavern-panel tavern-charselect__card" data-tone={tone}>
        <h2 className="tavern-charselect__title">{title}</h2>
        {message && <p className="tavern-charselect__hint">{message}</p>}
      </div>
    </div>
  );
}
