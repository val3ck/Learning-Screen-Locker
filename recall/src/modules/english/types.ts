import type {LearningEnvelope} from '../../core/learning';
import type {SpeakingDialogue} from './dialogue';
import type {LessonAdaptation} from './lesson-adaptation';
export type EnglishSpeechRequest={kind:'word'|'catch-word';index:number}|{kind:'dialogue'|'model'|'luna-reply'};
export interface EnglishSpeechAudio {base64:string;mime:'audio/wav';voice:string;language:string;provider?:string;fallbackReason?:string}
export interface EnglishChoice {prompt:string;options:string[];correct:number;explanation:string;id?:string;openPrompt?:string;instruction?:string;targetForm?:string;gradingCriteria?:string[];hint?:string;example?:string;requiredFacts?:string[];evidenceTurn?:number;responseKind?:'question'|'sentence'}
export interface EnglishWord {id:string;en:string;uk:string;example:string;pos?:string;definition?:string;idea?:string;conceptPrompt?:string;task?:{instruction:string;prompt:string;clue:string;answer:string;example:string;hint:string}}
export interface EnglishCatchWord {word:string;pos:string;uk:string;meaning:string;quote:string}
export interface EnglishFrame {label:string;phrase:string;uk:string;example:string}
export interface EnglishGuidedTask {key:string;kind:'reorder'|'gap';prompt:string;answer:string;instruction:string;chunks:string[];context?:string;explanation:string}
export interface EnglishReadingGlossary {term:string;definition:string;translation?:string}
export interface EnglishReadingStep {id:string;kind:'case'|'concept'|'application'|'boundary'|'discussion';title:string;text:string;questionIndex:number;questionId:string;answerKey:string;requiredFacts?:string[];glossary?:EnglishReadingGlossary[]}
export interface EnglishGradeJournalEntry {
  id:string;attemptId:string;runId?:string;lessonId:string;lessonTitle:string;lessonVersion:string;block:string;
  taskId:string;task:string;context:string;checkedAnswer:string;checkedAt:string;source:'ai'|'local';criterion:string;
  result:{correct?:boolean|null;passed?:boolean;score?:number;assisted?:boolean;ungraded?:boolean;message?:string;expectedAnswer?:string;matchCount?:number};
  rubric?:Record<string,number>;
  explanation:{summary:string;taskFeedback?:string;nextStep?:string;corrections?:{original:string;replacement:string;explanation:string}[]};
  ai?:{provider:string;model:string;systemPromptId?:string;inputId?:string};
}
export interface EnglishGradeJournal {version:1;entries:EnglishGradeJournalEntry[];prompts:Record<string,string>;inputs:Record<string,string>}
export interface EnglishLesson {
  caseVersion?:number;
 productionMode?:'ai-opinion-v1';
 connectedPilot?:{kind:'booking-handover';facts:string;opening:string;goal:string}|
  {kind:'workplace-story';facts:string;opening:string;goal:string;transfer:{prompt:string;context:string;answer:string;explanation:string;instruction:string}};
 curriculumVersion?:number;
  guidedTasks?:{version:1;vocabulary:EnglishGuidedTask[];reading:EnglishGuidedTask[];speaking:EnglishGuidedTask[];writing:EnglishGuidedTask[]};
  id:string;version:string;number:number;week:number;day:number;type:'lesson'|'simulation'|'checkpoint';title:string;theme:string;mission:string;level:string;minutes:number;newVocabulary:boolean;
  blocks:{id:string;title:string;minutes:number}[];
  concept:{explanation:string;uk:string;caveat:string;summary?:string;steps?:string[];realWorldWhy?:string;misconception?:string;ukBrief?:string;caseStudy?:{scene:string;problem:string}};
  vocabulary:EnglishWord[];
   reading:{version?:number;format?:'retell';steps?:EnglishReadingStep[];title?:string;genre?:string;guide?:string;text:string;questions:EnglishChoice[];retell:string};
  listening:{version?:number;sourceBound?:boolean;gistHelpTurns?:number[];context?:string;catchWords?:EnglishCatchWord[];dialogue:{speaker:string;text:string}[];questions:EnglishChoice[]};
  grammar:{title:string;explanation:string;context?:string;nativePatterns?:EnglishFrame[];exercises:EnglishChoice[]};
  speaking:{role:string;prompt:string;outline:string[];phrases:string[];questions:string[];optionalQuestion:string;model:string;retry:string;code:string|null;scenario?:{layerTitle:string;context:string;task:string;pointsToCover:string[]};frames?:EnglishFrame[]};
  writing:{prompt:string;minWords:number;targetWords:string;checklist:string[];model:string;brief?:{version?:number;layerTitle?:string;format:string;recipient:string;purpose:string;situation:string;requirements:string[]};frames?:EnglishFrame[]};
}
export interface EnglishResult {correct:boolean;assisted:boolean;at:string;selfReported?:boolean;ungraded?:boolean;wordingChecked?:boolean;scope?:'rules'|'answer'|'guided'|'wording'|'ai';message?:string}
export interface EnglishLanguageIssue {message:string;offset:number;length:number;replacements:string[];ruleId:string;category:string}
export interface EnglishLanguageReport {version:1;source:'local-rules';engine:string;text:string;matches:EnglishLanguageIssue[];checkedAt:string;reviewed:boolean;ignored:boolean;taskMessage?:string}
export interface EnglishReview {id:string;kind:string;prompt:string;answer:string;explanation:string;context?:string;unresolved?:boolean;dueDay?:string;lastDay?:string;mixed?:boolean;intervalIndex?:number;independent?:number;assisted?:number}
export interface EnglishFeedback {source:'self'|'ai'|'local';summary:string;corrections:{original:string;improved:string;explanation:string}[];rewrite?:string;skills?:Record<string,number|null>|null}
export interface EnglishAttempt {
  liveSpeaking?:SpeakingDialogue;
  completedSpeaking?:SpeakingDialogue;
  speakingTurnOffset?:number;
  taskRevisions?:Record<string,string>;
  lessonAdaptations?:LessonAdaptation[];
  revisedGrades?:Record<string,{old:number;next:number;revision:string}>;
  readingStepId?:string;
  pilotListening?:{failedDrafts:string[];helpOpen:boolean;helpedDraft?:string};
  id:string;lessonId:string;dayKey:string;startedAt:string;endedAt?:string;status:'active'|'completed';paused:boolean;activeMs:number;blockIndex:number;blockMs:Record<string,number>;lesson:EnglishLesson;reviews:EnglishReview[];answers:Record<string,string>;sources:Record<string,string>;results:Record<string,EnglishResult>;attempts:({key:string;correct:boolean;assisted:boolean;at:string;selfReported?:boolean;technical?:boolean;scope?:string;ungraded?:boolean;answer?:string})[];revealed:Record<string,boolean>;listens:number;transcriptVisible:boolean;listeningUnavailable?:boolean;feedback:Record<string,EnglishFeedback>;support:string;languageChecks?:Record<string,EnglishLanguageReport>;[key:string]:unknown;
}
export interface EnglishCourseState {version:1;contentVersion:string;createdAt:string;activeSession:EnglishAttempt|null;sessions:EnglishAttempt[];reviews:Record<string,EnglishReview>;completedDays:string[];xp:number;legacy:Record<string,unknown>;gradeJournal:EnglishGradeJournal;familiarWords:{id:string;verified:false}[];settings:{reminderTime:string;reminderEnabled:boolean};migration:unknown}
export interface EnglishPractice {aiAssessment?:any;id:string;kind:'word'|'choice'|'production'|'sentence';prompt:string;answer:string;explanation:string;options?:string[];correct?:number;result?:EnglishResult;value:string;revealed:boolean;attempts:number;instruction?:string;clue?:string;hint?:string;example?:string;wordBank?:string[];wordId?:string;presentationVersion?:number;reference?:{label:string;text:string;status:string};previousAnswers?:string[]}
export interface EnglishRunPayload {phase:'lesson'|'break'|'reinforcement';lessonId:string;pauseUntil?:number;breakRemainingMs:number;breakUsed:boolean;manualBreaks?:number;practiceIndex:number;practice:EnglishPractice|null;practiceHistory?:EnglishPractice[];extraPractice?:true;revisit?:true;overtimeBlock?:number}
export interface EnglishDay {activeMs:number;targetMinutes?:number;dismissed:boolean;fulfilled:boolean;learningComplete:boolean}
export interface EnglishDocument {version:2;revision:number;course:EnglishCourseState;days:Record<string,EnglishDay>;runs:LearningEnvelope<EnglishRunPayload>[];activeRunId:string|null;lease?:{owner:string;expiresAt:number};importedAt?:string;parkedAttempts?:EnglishAttempt[];primaryAttemptId?:string}
export interface EnglishView {
  insights?: import('../../core/english-insights').EnglishInsights;
 targetMs:number;
 pauseMinutes?:number;
 timedPauseUntil?:number;
 speakingModel?:string;
 reviewGroups?:{id:string;title:string;rule:string;count:number;total:number;maintained:boolean;evidence:{episodeId:string;original:string;replacement:string}[]}[];
 reviewGroupMessage?:string;
 canExtend?:boolean;
 topics?:{lessonId:string;title:string;number:number;status:'active'|'unfinished'|'complete'|'next';attemptId?:string}[];
 blockStatus?:{id:string;title:string;done:boolean}[];
 advanceBlocker?:string;
  revision:number;courseVersion:string;lesson:EnglishLesson;attempt:EnglishAttempt|null;run:LearningEnvelope<EnglishRunPayload>|null;day:EnglishDay;completedLessons:number;totalLessons:number;familiarWords:number;reviewsDue:number;readonly:boolean;canAdvance:boolean;canCompleteLesson:boolean;canSurrender:boolean;canFinish:boolean;exitQuestions:{key:string;prompt:string;kind:'word'|'choice';answer:string;options?:string[];correct?:number}[];history:{id:string;title:string;at:string;activeMs:number;selfReported:number;assisted:number;independent:number;listeningUnavailable:boolean}[];recordings?:Record<string,string>;message?:string;
  savedWork?:{id:string;title:string;at:string;answers:Record<string,string>;tasks:Record<string,string>;checks:Record<string,EnglishLanguageReport>;assessments?:Record<string,any>;coachingPrompt?:string;liveSpeaking?:SpeakingDialogue}[];
}
