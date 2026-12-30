import { lazy, type ComponentType } from 'react';
export * from './catalog';
const bodies = import.meta.glob<{ default: ComponentType }>('./lessons/*.mdx');
export const lessonBodies = new Map(Object.entries(bodies).map(([path, body]) => [path.split('/').pop()!.replace('.mdx', ''), lazy(body)]));

