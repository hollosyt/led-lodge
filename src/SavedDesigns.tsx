import { useState, type ReactNode } from "react";
import { Plus, Trash2 } from "lucide-react";
export default function SavedDesigns<T extends object>({
  title,
  hint,
  storageKey,
  value,
  loadDesigns,
  restore,
  describe,
}: {
  title: string;
  hint?: string;
  storageKey: string;
  value: T;
  loadDesigns: () => (T & { name: string })[];
  restore: (design: T & { name: string }) => void;
  describe: (design: T) => ReactNode;
}) {
  type Design = T & { name: string };
  const [designs, setDesigns] = useState(loadDesigns);
  const [name, setName] = useState("");
  const [error, setError] = useState(false);
  function save(items: Design[]) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(items));
      setDesigns(items);
      setError(false);
      setName("");
    } catch {
      setError(true);
    }
  }
  return (
    <>
      <div className="section-heading">Save this {title.toLowerCase()}</div>
      <form
        className="save-shell"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) save([{ name: name.trim(), ...value }, ...designs]);
        }}
      >
        <input
          aria-label={title + " name"}
          placeholder={title + " name"}
          maxLength={40}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button className="primary-button" disabled={!name.trim()}>
          <Plus size={15} /> Save
        </button>
      </form>
      {error && (
        <p className="warning" role="alert">
          Couldn’t update browser storage. Export project settings to keep this
          design.
        </p>
      )}
      <p className="hint">
        {hint ?? (
          <>
            Saved here in this browser. Select a {title.toLowerCase()} to
            restore its shape, plastic and pixels around the current sphere.
          </>
        )}
      </p>
      {designs.map((d, i) => (
        <div className="saved-shell" key={i}>
          <button
            onClick={() => restore(d)}
            aria-pressed={Object.keys(value).every(
              (key) =>
                JSON.stringify(d[key as keyof T]) ===
                JSON.stringify(value[key as keyof T]),
            )}
          >
            <strong>{d.name}</strong>
            <small>{describe(d)}</small>
          </button>
          <button
            className="icon-button"
            aria-label={"Delete " + title.toLowerCase() + " " + d.name}
            onClick={() => save(designs.filter((_, j) => j !== i))}
          >
            <Trash2 size={15} />
          </button>
        </div>
      ))}
    </>
  );
}
