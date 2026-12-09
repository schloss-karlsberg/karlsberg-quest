interface PlayDismissalDeps {
  dismissCredits(): boolean;
  dismissNotice(): boolean;
  openPause(): void;
}

/** The same dismissal order for Escape and for browsers that report only a pointer-lock exit. */
export function createPlayDismissal({ dismissCredits, dismissNotice, openPause }: PlayDismissalDeps) {
  let hadLock = false;

  function dismiss(): boolean {
    if (dismissCredits() || dismissNotice()) return true;
    openPause();
    return false;
  }

  return {
    escape(): boolean {
      // If the browser reports an unlock after this key, both events came from the same press.
      hadLock = false;
      return dismiss();
    },
    pointerLockChanged(locked: boolean, selfRelease: boolean, inPlay: boolean): void {
      const lost = hadLock && !locked;
      hadLock = locked;
      if (lost && !selfRelease && inPlay) dismiss();
    },
  };
}
