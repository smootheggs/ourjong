import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";
import { GoldButton } from "./ui/kit";
import { CREAM, GLASS_BG, INK, INK_DIM, SERIF } from "./ui/theme";

interface Props {
  /** What the "back" button does: usually return to the menu. */
  onRecover: () => void;
  recoverLabel?: string;
  children: ReactNode;
}

interface State {
  readonly error: Error | null;
}

/**
 * Catches a crash in the screen below it and shows a calm card instead of a blank page. The
 * game's state lives above the boundary, so going back to the menu loses nothing but the
 * screen that broke.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("SlothLynx caught an error:", error, info.componentStack);
  }

  private recover = () => {
    this.setState({ error: null });
    this.props.onRecover();
  };

  render() {
    if (this.state.error === null) return this.props.children;
    return (
      <div role="alert" style={{ position: "fixed", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", padding: 24, background: "var(--th-room-base, #0b2a21)", color: INK, fontFamily: "system-ui, sans-serif" }}>
        <div style={{ maxWidth: 420, width: "100%", background: GLASS_BG, border: "1px solid rgba(var(--th-hi-rgb, 255,255,255), 0.14)", borderRadius: 20, padding: 24, display: "flex", flexDirection: "column", gap: 12, textAlign: "center", alignItems: "center" }}>
          <span aria-hidden="true" style={{ fontFamily: SERIF, fontSize: 40, color: "var(--th-gold, #ffd978)" }}>
            亂
          </span>
          <h1 style={{ margin: 0, fontFamily: SERIF, fontSize: 24, color: CREAM }}>That screen tripped over a tile</h1>
          <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: INK_DIM }}>
            Nothing else was lost. Go back and carry on.
          </p>
          <GoldButton onClick={this.recover}>{this.props.recoverLabel ?? "Back to the menu"}</GoldButton>
        </div>
      </div>
    );
  }
}
