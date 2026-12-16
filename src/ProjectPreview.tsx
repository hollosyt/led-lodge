import { ArrowDownToLine, ArrowUpFromLine } from "lucide-react";
import { byId } from "./catalog";
import { displayMm } from "./Controls";
import type { Project } from "./project";

export default function ProjectPreview({
  filename,
  project,
  backup,
  cancel,
  apply,
}: {
  filename: string;
  project: Project;
  backup: () => void;
  cancel: () => void;
  apply: () => void;
}) {
  const { sphere, lattice, shell } = project;
  const botanical = sphere.type === "botanical";
  const rows = [
    [
      "Sphere",
      (botanical ? "Botanical" : "Fibonacci") +
        " · " +
        displayMm(sphere[sphere.type].diameter) +
        " mm",
      sphere,
    ],
    [
      "Lattice",
      lattice.shape.pattern + " · " + lattice.bridges.count + " contacts",
      lattice,
    ],
    ["Shell", shell.shape.pattern + " · " + shell.finish.plastic, shell],
  ] as const;
  return (
    <>
      <span className="modal-symbol">
        <ArrowUpFromLine size={25} />
      </span>
      <h2 id="modal-title">Import project settings</h2>
      <p className="project-file">{filename}</p>
      <dl className="project-summary">
        {rows.map(([label, desc, layer]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              {desc}
              <small>{byId.get(layer.lighting.fx)?.name}</small>
            </dd>
          </div>
        ))}
      </dl>
      {rows.some(([, , layer]) => layer.lighting.fx === 53) && (
        <p>Reopen the original image for each image effect after importing.</p>
      )}
      <p>
        Loading replaces your current settings. Your saved designs and presets
        stay in this browser.
      </p>
      <button className="project-backup" onClick={backup}>
        <ArrowDownToLine size={15} /> Export current settings first
      </button>
      <div className="project-actions">
        <button autoFocus onClick={cancel}>
          Cancel
        </button>
        <button className="primary-button" onClick={apply}>
          Load settings
        </button>
      </div>
    </>
  );
}
