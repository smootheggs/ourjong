/** A dominoes table played across devices: moves go to the room's host instead of the local game. */
export interface DominoNet {
  act(action: string): void;
  /** The link is up: moves can go. */
  readonly linked: boolean;
  readonly isHost: boolean;
  /** The host starts the whole game again. */
  again(): void;
}
