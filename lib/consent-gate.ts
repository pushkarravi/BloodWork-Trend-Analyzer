let _onAccepted: (() => void) | null = null;

export function registerConsentCallback(cb: () => void): void {
  _onAccepted = cb;
}

export function notifyConsentAccepted(): void {
  _onAccepted?.();
}
