export function tutorChat(
  context: () => { id: string; text: string },
  onName?: (identity: {name: string; icon: string; hue: number}, paint: (element: Element, identity: {name: string; icon: string; hue: number}) => void) => void,
  options?: {rememberScopes?: boolean},
): {root: HTMLElement; refresh(): {id: string; text: string}; prefill(value: string): void} | null;
