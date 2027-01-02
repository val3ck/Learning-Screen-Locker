export type Source = {
  id:string; title:string; url:string; date:string; kind:string; body:string;
  rows?:[string,string][]; // label, value
  raw?:string; // visible via "Код / дані", escaped
  links?:string[]; // related ids
  fields?:Record<string,string>; // local inventory
};
export type Check = {
  q:string; hint:string; why:string;
  choices?:string[]; // multi when more than one answer, exact strings
  answers:string[]; // choices: all these. text: any one accepted. query: [reference query]
  query?:{ids:string[]; operators?:string[]}; // match exactly these sources in the shared index
};
export type Day = {
  id:number; title:string; topic:string; brief:string; theory:string[]; tip:string;
  sources:Source[]; checks:Check[]; cards:Check[];
  evidence:string[]; // exact required source ids to pin, tell learner in brief what to prove
  evidenceAlternatives?:Record<string,string[]>; // alternate editions that prove the same fact
  report?:{prompt:string; rubric:string[]}; // self-assessment + optional Luna
};
