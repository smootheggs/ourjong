import { updateSettings, useSettings } from "../../settings";
import { MenuToggle } from "../GameMenu";
import { Panel, PanelButton } from "../Panel";
import { PlayingCard } from "./PlayingCard";
import type { BackColor } from "./CardBack";

/** The deck's options, from any card game's menu: the backs' colour, and where the table sits. */
export function DeckOptions({ glyph, onClose }: { glyph: string; onClose: () => void }) {
  const s = useSettings();
  return (
    <Panel label="Deck options" glyph={glyph} title="The deck" onDismiss={onClose} actions={<PanelButton onClick={onClose}>Done</PanelButton>}>
      <div role="radiogroup" aria-label="Card backs" style={{ display: "flex", gap: 16, justifyContent: "center", margin: "6px 0 14px" }}>
        {(["red", "blue"] as BackColor[]).map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={s.cardBack === c}
            aria-label={c === "red" ? "Red backs" : "Blue backs"}
            onClick={() => updateSettings({ cardBack: c })}
            className="ojk-btn"
            style={{
              padding: 6,
              borderRadius: 12,
              border: `2px solid ${s.cardBack === c ? "#f2b134" : "transparent"}`,
              background: "transparent",
              cursor: "pointer",
            }}
          >
            <PlayingCard back={c} width={64} />
          </button>
        ))}
      </div>
      <MenuToggle label="Table on the right when sideways" checked={s.boardSide === "right"} onChange={(right) => updateSettings({ boardSide: right ? "right" : "left" })} />
    </Panel>
  );
}
