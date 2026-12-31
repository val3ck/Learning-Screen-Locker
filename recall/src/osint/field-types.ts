import type {Day} from './types';
export type FieldTool={
  name:string;
  brief:string;
  guide:string;
  hint:string;
  lesson:string;
  mount:(host:HTMLElement,day:Day,win:(query?:string)=>void,miss:(msg:string)=>void)=>void;
};
