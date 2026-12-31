export type TutorContext = {id: string; text: string; work?: string};
export function tutorExcerpt(value: string, limit: number, cursor?: number): string;
export function tutorPayload(current: TutorContext, includeWork: boolean): string;
export function tutorChat(
  context: () => TutorContext,
  onName?: (identity: {name: string; icon: string; hue: number}, paint: (element: Element, identity: {name: string; icon: string; hue: number}) => void) => void,
  options?: {rememberScopes?: boolean},
): {root: HTMLElement; refresh(): TutorContext; prefill(value: string): void} | null;
