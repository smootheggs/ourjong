import { useState } from "react";
import type { ReactNode } from "react";
import { Panel, PanelButton } from "./Panel";

/**
 * A game in a bubble (Android): the app's SlothLynxBubble bridge puts the table in a small window
 * that floats over other apps (android/…/Bubbles.kt). Only inside the app on Android 11 and later.
 */
interface BubbleBridge {
  open(title: string): string;
  settings(): void;
  close(): void;
  inBubble(): boolean;
}

const bridge = (): BubbleBridge | null => {
  const b = (globalThis as { SlothLynxBubble?: BubbleBridge }).SlothLynxBubble;
  return b && typeof b.open === "function" ? b : null;
};

/** The app can put the game in a bubble, and the page isn't in one already. */
export function canBubble(): boolean {
  const b = bridge();
  if (!b) return false;
  try {
    return !b.inBubble();
  } catch {
    return true;
  }
}

export type BubbleAnswer = "ok" | "asking" | "blocked" | "unsupported";

export function openBubble(title: string): BubbleAnswer {
  try {
    const answer = bridge()?.open(title);
    return answer === "ok" || answer === "asking" || answer === "blocked" ? answer : "unsupported";
  } catch {
    return "unsupported";
  }
}

/**
 * The "Bubble" link for a table's links, and the card that explains when it can't open yet.
 * Null link when there is no bubble to offer.
 */
export function useBubble(title = "SlothLynx"): { link: { label: string; onClick: () => void } | null; card: ReactNode } {
  const [answer, setAnswer] = useState<BubbleAnswer | null>(null);
  const link = canBubble() ? { label: "Bubble", onClick: () => setAnswer(openBubble(title)) } : null;
  const close = () => setAnswer(null);
  let card: ReactNode = null;
  if (answer === "asking") {
    card = (
      <Panel
        label="Allow notifications"
        title="Allow notifications first"
        subtitle="Android shows bubbles as notifications. Allow them for SlothLynx, then tap Bubble again."
        onDismiss={close}
        actions={<PanelButton onClick={close}>OK</PanelButton>}
      />
    );
  } else if (answer === "blocked") {
    card = (
      <Panel
        label="Bubbles are off"
        title="Bubbles are off for SlothLynx"
        subtitle="Switch on bubbles for SlothLynx (All conversations can bubble), then tap Bubble again."
        onDismiss={close}
        actions={
          <>
            <PanelButton variant="pass" onClick={close}>
              Not now
            </PanelButton>
            <PanelButton
              onClick={() => {
                bridge()?.settings();
                close();
              }}
            >
              Open settings
            </PanelButton>
          </>
        }
      />
    );
  } else if (answer === "unsupported") {
    card = <Panel label="No bubbles here" title="No bubbles on this device" subtitle="Bubbles need Android 11 or later." onDismiss={close} actions={<PanelButton onClick={close}>OK</PanelButton>} />;
  }
  return { link, card };
}
