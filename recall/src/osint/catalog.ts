import {early} from './early';
import {late} from './late';
import type {Day} from './types';

export const days:Day[]=[...early,...late];
