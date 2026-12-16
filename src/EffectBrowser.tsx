import { useState } from "react";
import { Check, Search, X } from "lucide-react";
import { EFFECTS } from "./catalog";

export default function EffectBrowser({
  layer,
  current,
  choose,
  close,
}: {
  layer: string;
  current: number;
  choose: (id: number) => void;
  close: () => void;
}) {
  const [term, setTerm] = useState("");
  const [filter, setFilter] = useState("All");
  const query = term.toLowerCase().trim().replace(/^#/, "");
  const matches = EFFECTS.filter(
    (e) =>
      (e.name.toLowerCase().includes(query) || String(e.id) === query) &&
      (filter === "All" ||
        (filter === "Audio" && e.audio) ||
        (filter === "Particles" && e.particle) ||
        (filter === "2D" && e.matrix) ||
        (filter === "1D" && !e.matrix)),
  );
  return (
    <div className="modal-backdrop" onClick={close}>
      <section
        className="modal catalog"
        role="dialog"
        aria-modal="true"
        aria-label="WLED effect library"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="catalog-title">
          <h2>{layer} WLED effects</h2>
          <span>v16.0.1</span>
          <button
            className="icon-button"
            onClick={close}
            aria-label="Close library"
          >
            <X size={18} />
          </button>
        </div>
        <label className="effect-search">
          <Search size={16} />
          <input
            autoFocus
            type="search"
            placeholder="Search effects by name or ID"
            aria-label="Search effects"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && matches.length) choose(matches[0].id);
            }}
          />
        </label>
        <div className="filters">
          {["All", "1D", "2D", "Audio", "Particles"].map((key) => (
            <button
              key={key}
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {key}
            </button>
          ))}
          <span>
            {matches.length} / {EFFECTS.length}
          </span>
        </div>
        <div key={filter + term} className="catalog-list">
          {matches.map((e) => (
            <button
              key={e.id}
              aria-pressed={e.id === current}
              onClick={() => choose(e.id)}
            >
              <small>#{String(e.id).padStart(3, "0")}</small>
              <strong>{e.name}</strong>
              {e.id === current && <Check size={14} />}
              <span>
                {e.browser ? "Browser · " : ""}
                {e.audio ? "Audio · " : ""}
                {e.matrix ? "2D" : "1D"}
              </span>
            </button>
          ))}
          {!matches.length && (
            <p>No matching effects. Try another name or filter.</p>
          )}
        </div>
      </section>
    </div>
  );
}
