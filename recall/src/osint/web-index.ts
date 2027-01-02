import {days} from './catalog';
import {neighbours} from './neighbours';
import {pages} from './press';
import type {Source} from './types';

// One public index for the fictional web. Neither the active investigation
// nor the evidence key can influence the order of hits of equal relevance.
export const webSources:Source[]=[...days.flatMap(day=>day.sources),...pages,...neighbours]
  .sort((a,b)=>b.date.localeCompare(a.date)||a.url.localeCompare(b.url));
export const webById=new Map(webSources.map(s=>[s.id,s]));
export const siteCount=new Set(webSources.map(s=>s.url.split('/')[0])).size;
