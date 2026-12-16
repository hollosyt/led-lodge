import { Route } from "lucide-react";
import type { ShellLead } from "./shellWiring";
import { MAX_BULLETS, type Finish } from "./lattice";
import { Range, Toggle, feet, lengths } from "./Controls";

export default function ShellWiringPanel({
  inner,
  finish,
  change,
  links,
  count,
  solo,
  setSolo,
}: {
  inner: boolean;
  finish: Finish;
  change: (patch: Partial<Finish>) => void;
  links: ShellLead[];
  count: number;
  solo: boolean;
  setSolo: (value: boolean) => void;
}) {
  const short = links.filter((l) => l.slack < 0);
  const spare = links.reduce((s, l) => s + Math.max(l.slack, 0), 0);
  const longest = Math.max(0, ...links.map((l) => l.required));
  const meters = (links.length * finish.lead) / 1000;
  return (
    <>
      <div className="section-heading">
        WS2811 {inner ? "lattice" : "shell"} wiring <Route size={15} />
      </div>
      {!finish.pixels ? (
        <Toggle
          label="Enable bullet pixels"
          checked={false}
          onChange={() => change({ pixels: true })}
        />
      ) : count < 2 ? (
        <>
          <p className="hint">
            {count === 0
              ? "Increase the shell gap to fit bullets on the lattice."
              : "Add a second bullet to see the cable."}
          </p>
          <Range
            label="Pixel count"
            min={1}
            max={MAX_BULLETS}
            value={finish.count}
            onChange={(count) => change({ mode: "count", count })}
          />
        </>
      ) : (
        <>
          <Range
            label="Free lead"
            unit="mm"
            min={25}
            max={300}
            step={1}
            value={finish.lead}
            onChange={(lead) => change({ lead })}
          />
          <p className="hint">
            Exposed wire between pixel bases. The default is 100 mm per
            connection.
          </p>
          <div className="segmented">
            <button
              className={!finish.ribTies ? "active" : ""}
              aria-pressed={!finish.ribTies}
              onClick={() => change({ ribTies: false })}
            >
              Pixel ties
            </button>
            <button
              className={finish.ribTies ? "active" : ""}
              aria-pressed={finish.ribTies}
              onClick={() => change({ ribTies: true })}
            >
              Follow ribs
            </button>
          </div>
          <p className="hint">
            {finish.ribTies
              ? "Extra ties guide the cable through rib junctions. Runs can double back along a rib."
              : "Bullets are tied to the ribs. Wire hangs between them and can cross openings."}{" "}
            Long slack folds back near the mounts.
          </p>
          <div
            className={"lead-status " + (short.length ? "short" : "")}
            role="status"
          >
            <strong>
              {short.length
                ? short.length + " of " + links.length + " leads too short"
                : "All " + links.length + " leads reach"}
            </strong>
            <span>
              {short.length
                ? "Pink dashes show missing wire. Worst gap is " +
                  lengths(longest - finish.lead) +
                  "."
                : "Least slack is " + lengths(finish.lead - longest) + "."}
            </span>
          </div>
          <Toggle
            label="Double back"
            description="Skip nearby bullets and pick them up on the return"
            checked={finish.returns}
            onChange={() => change({ returns: !finish.returns })}
          />
          {finish.mode === "count" ? (
            <Range
              label="Pixel count"
              min={1}
              max={MAX_BULLETS}
              onChange={(count) => change({ count })}
              value={finish.count}
            />
          ) : (
            <Range
              label="Min. spacing"
              unit="mm"
              min={14}
              max={250}
              value={finish.spacing}
              onChange={(spacing) => change({ spacing })}
            />
          )}
          <Toggle
            label={inner ? "Show lattice wires" : "Show shell wires"}
            description="Black three-conductor cable"
            checked={finish.wires}
            onChange={() => change({ wires: !finish.wires })}
          />
          <Toggle
            label="Show zip ties"
            checked={finish.ties}
            onChange={() => change({ ties: !finish.ties })}
          />
          <Toggle
            label={inner ? "Isolate inner lattice" : "Isolate outer shell"}
            checked={solo}
            onChange={() => setSolo(!solo)}
          />
          <div className="section-divider" />
          <div className="section-heading">Wire budget</div>
          <div className="spec-row">
            <span>Stock wire</span>
            <strong>
              {meters.toFixed(2)} m · {feet(meters)} ft
            </strong>
          </div>
          <div className="spec-row">
            <span>Longest run</span>
            <strong>{lengths(longest)}</strong>
          </div>
          <div className="spec-row">
            <span>Loose wire</span>
            <strong>
              {(spare / 1000).toFixed(2)} m · {feet(spare / 1000)} ft
            </strong>
          </div>
          <div className="spec-row">
            <span>Folded leads</span>
            <strong>{links.filter((l) => l.folded).length}</strong>
          </div>
          <div className="wire-legend shell-legend">
            <span>
              <i />0 · start
            </span>
            <span>
              <i />
              {count - 1} · end
            </span>
          </div>
          <details className="lead-table">
            <summary>All connections · mm</summary>
            <table>
              <thead>
                <tr>
                  <th>Bullets</th>
                  <th>Required</th>
                  <th>Slack</th>
                </tr>
              </thead>
              <tbody>
                {links.map((l) => (
                  <tr key={l.fromLED} className={l.slack < 0 ? "short" : ""}>
                    <td>
                      {l.fromLED} → {l.toLED}
                    </td>
                    <td>{l.required.toFixed(1)}</td>
                    <td>{l.slack.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
          <p className="hint">
            Slack stays on its own lead. Check bends, tie placement and
            clearance on a sample. Controller leads and joins are excluded.
          </p>
        </>
      )}
    </>
  );
}
