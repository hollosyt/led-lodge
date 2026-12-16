import { useState } from "react";
export const inches = (mm: number) => Number((mm / 25.4).toFixed(3));
export const displayMm = (mm: number) => Number(mm.toFixed(3));
export const lengths = (mm: number) =>
  mm.toFixed(1) + " mm · " + inches(mm) + " in";
export const feet = (m: number) => (m / 0.3048).toFixed(1);
function UnitInput({
  label,
  value,
  min,
  max,
  unit,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  unit: string;
  onChange: (v: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const scale = unit === "in" ? 25.4 : 1;
  const show = (n: number) => (unit === "in" ? inches(n) : displayMm(n));
  function update(n: number) {
    if (!Number.isFinite(n)) return;

    onChange(Math.min(max, Math.max(min, Number((n * scale).toFixed(6)))));
  }
  return (
    <div className="number-field">
      <input
        type="number"
        aria-label={label + " in " + (unit === "mm" ? "millimeters" : "inches")}
        value={draft ?? show(value)}
        min={show(min)}
        max={show(max)}
        step="any"
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          setDraft(e.target.value);
        }}
        onBlur={(e) => {
          if (draft !== null) update(e.target.valueAsNumber);
          setDraft(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
      <span>{unit}</span>
    </div>
  );
}
export function Range({
  label,
  value,
  min,
  max,
  step = 1,
  unit = "",
  onChange,
  disabled = false,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (n: number) => void;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  function commit() {
    if (draft !== null && draft.trim() && Number.isFinite(Number(draft)))
      onChange(
        Number(
          Math.max(
            min,
            Math.min(max, Math.round(Number(draft) / step) * step),
          ).toFixed(2),
        ),
      );
    setDraft(null);
  }
  return (
    <div className={`range-field ${disabled ? "disabled" : ""}`}>
      <div className="field-label">
        <label>{label}</label>
        {unit === "mm" ? (
          <div className="measure-pair">
            {["mm", "in"].map((u) => (
              <UnitInput
                key={u}
                {...{ unit: u, value, min, max, label, onChange }}
              />
            ))}
          </div>
        ) : (
          <div className="number-field">
            <input
              aria-label={label}
              type="number"
              value={draft ?? value}
              min={min}
              max={max}
              step={step}
              disabled={disabled}
              onFocus={(e) => e.target.select()}
              onChange={(e) => {
                setDraft(e.target.value);
              }}
              onBlur={commit}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
            />
            <span>{unit}</span>
          </div>
        )}
      </div>
      <input
        aria-label={`${label} slider`}
        type="range"
        value={value}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        style={
          {
            "--fill": `${((value - min) / (max - min)) * 100}%`,
          } as React.CSSProperties
        }
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}
export function Toggle({
  label,
  checked,
  onChange,
  description,
}: {
  label: string;
  checked: boolean;
  onChange: () => void;
  description?: string;
}) {
  return (
    <button className="toggle-row" onClick={onChange} aria-pressed={checked}>
      <span>
        {label}
        {description && <small>{description}</small>}
      </span>
      <span className={`switch ${checked ? "on" : ""}`}>
        <i />
      </span>
    </button>
  );
}
