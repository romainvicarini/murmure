// Logique pure du « maintenir pour parler » : aucune dépendance à uiohook, testable.
export type HoldEvent =
  | { type: 'start' }
  | { type: 'stop'; heldMs: number }
  | { type: 'cancel'; reason: 'escape' | 'other-key' | 'mouse' | 'too-short' };

export class HoldDetector {
  private downAt: number | null = null;
  private cancelled = false;

  constructor(
    private readonly minPressMs: number,
    private readonly now: () => number = () => performance.now(),
  ) {}

  get holding(): boolean {
    return this.downAt !== null && !this.cancelled;
  }

  keyDown(kind: 'dictate' | 'escape' | 'other'): HoldEvent | null {
    if (kind === 'dictate') {
      if (this.downAt !== null) return null; // répétition automatique du clavier
      this.downAt = this.now();
      this.cancelled = false;
      return { type: 'start' };
    }
    if (!this.holding) return null;
    // Ctrl droit + autre touche = un raccourci normal (Ctrl+C…) : ce n'était pas une dictée.
    this.cancelled = true;
    return { type: 'cancel', reason: kind === 'escape' ? 'escape' : 'other-key' };
  }

  mouseDown(): HoldEvent | null {
    if (!this.holding) return null;
    this.cancelled = true;
    return { type: 'cancel', reason: 'mouse' };
  }

  keyUp(kind: 'dictate' | 'other'): HoldEvent | null {
    if (kind !== 'dictate' || this.downAt === null) return null;
    const heldMs = this.now() - this.downAt;
    const wasCancelled = this.cancelled;
    this.downAt = null;
    this.cancelled = false;
    if (wasCancelled) return null;
    if (heldMs < this.minPressMs) return { type: 'cancel', reason: 'too-short' };
    return { type: 'stop', heldMs };
  }
}
