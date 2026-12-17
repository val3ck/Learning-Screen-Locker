import type { WebContents } from 'electron';
import { assistTargetSelector, type AssistTarget } from '../src/core/study-assist';

export interface AssistHighlightResult {
  highlighted: boolean;
  needsClarification?: boolean;
  reason?: string;
}

/** Check the live DOM before telling the caller that a highlight succeeded. */
export async function dispatchAssistHighlight(contents: WebContents, target: AssistTarget): Promise<AssistHighlightResult> {
  if (contents.isDestroyed()) return { highlighted: false, needsClarification: true, reason: 'Вікно вправи недоступне.' };
  if (typeof target.confidence === 'number' && target.confidence < 0.6) {
    return { highlighted: false, needsClarification: true, reason: 'Потрібно уточнити місце підказки.' };
  }
  const selector = assistTargetSelector(target);
  if (!selector) return { highlighted: false, needsClarification: true, reason: 'Потрібно уточнити, яке місце показати.' };
  let exists = false;
  try {
    const lineCheck=target.line===undefined?'return true;':"if(el.matches('[data-review-line=\""+target.line+"\"]'))return true;const value=typeof el.value==='string'?el.value:el.textContent||'';return "+target.line+"<=value.split(/\\r?\\n/).length;";
    exists = await contents.executeJavaScript(
      '(()=>{try{const el=document.querySelector('+JSON.stringify(selector)+');if(!el)return false;'+lineCheck+'}catch{return false}})()',
    );
  } catch {
    return { highlighted: false, needsClarification: true, reason: 'Не вдалося перевірити місце у відкритій вправі.' };
  }
  if (!exists || contents.isDestroyed()) {
    return { highlighted: false, needsClarification: true, reason: 'Не знайшов цього місця у відкритій вправі.' };
  }
  contents.send('recall:assist-highlight', target);
  return { highlighted: true };
}
