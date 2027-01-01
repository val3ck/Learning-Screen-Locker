import type {LunaEffort,LunaModel,LunaOptions,LunaPreferences,LunaProvider} from '../../../shared/luna-chat';
import type {TrackDurations,TrackProgress,TrackStarts,TrackStart,TrackId,TrackModes} from './tracks';
export interface Topic {id:string; title:string; chapter:number; prerequisites:string[]}
export interface Progress {version:1; moduleId:string; catalogVersion:string; confirmedTopicIds:string[]; practiceTopicIds:string[]; completedSourceIds:string[]; syncedAt:string}
export interface DataTable {name:string; columns:{name:string; type:string}[]; rows:Record<string,unknown>[]}
export interface Task {
  moduleId:string; contentVersion:string; id:string; templateId:string; topicIds:string[];
  seed:number; difficulty:number; title:string; brief:string; hints:string[];
  starter:string; tables:DataTable[]; payload:unknown; selectionReason?:string;
  learning?:{topicId:string;title:string;explanation:string;showExample?:boolean};
  review?:{brief:string;completed:number};
  wording?:string;
  syntaxTopic?:string;
  diagnosis?:{line?:number;kind?:string};
}
export interface SQLOutputSample { columns:string[]; rows:string[][]; count:number }
export interface SQLComparison { expected?:SQLOutputSample; actual?:SQLOutputSample; otherData?:boolean }
export interface SQLReviewRequest {sessionId:string;taskId:string;attemptIndex:number;output:SQLComparison}
export interface ExecutionResult {output?:SQLComparison;requirement?:string;status:'correct'|'incorrect'|'error'|'ran'; message:string; tables?:DataTable[]; technical?:boolean; diagnostic?:{key:string;offset?:number;hint:string}}
export interface Runner {prepare():Promise<void>; run(task:Task,answer:string,check:boolean|'sample'):Promise<ExecutionResult>; dispose():void}
export interface TopicHistory {topicId:string; intervalIndex:number; dueAt:string; lastReviewedAt:string; independent:number; assisted:number; missed:number}
export interface Attempt {clarification?:string;teamNote?:string;at:string; taskId:string; templateId:string; topicIds:string[]; seed:number; answer:string; status:ExecutionResult['status']; technical:boolean; elapsedMs:number; hints:number; check:boolean}
export interface SessionRecord {
  version:1; id:string; moduleId:string; contentVersion:string; dayKey:string; mode:'daily'|'practice'|'demo';
  startedAt:string; endedAt?:string; outcome?:'completed'|'surrendered'|'interrupted'|'technical';
  activeMs:number; currentIndex:number; tasks:Task[]; answers:string[]; hintLevels:number[];
  solved:boolean[]; taskElapsedMs:number[]; attempts:Attempt[]; pauseUntil?:number; paused?:boolean; baseTaskCount?:number; durationMinutes?:number;
}
export interface GenerationContext {confirmedTopicIds:string[]; history:Record<string,TopicHistory>; sessions:SessionRecord[]; now:string; seed:number;allowNewTopic?:boolean}
export interface SolutionExample {id:string; title:string; code:string; explanation:string; whenToUse:string; requiredTopicIds:string[]}
export interface SolutionReview {recommended:SolutionExample; alternatives:SolutionExample[]; principles:string[]; pitfalls:string[]; performanceNote:string}
export interface LessonPreview {topicId:string; title:string; explanation:string; brief:string; example:string; tables:DataTable[]}
export interface LearningModule {
  controller?:{restore(state:unknown,now?:()=>Date):import('./learning').LearningController};
  manifest:{id:string; version:string; title:string; capabilities:string[]};
  catalog:Topic[];
  progressAdapter:{parse(input:unknown):Progress; source?:{url:string; serverEntry:string; storageConfigFile?:string; bridgeAssets?:string[]}};
  taskProvider:{generate(context:GenerationContext):Task[]; solution(task:Task):string; review?(task:Task):SolutionReview; extraTask?(context:GenerationContext,session:SessionRecord):Task; nextLesson?(confirmedTopicIds:string[]):LessonPreview|null};
  runner:{create():Runner};
  presentation:{language:string; answerLabel:string; contextLabel:string};
}
export interface ModuleState {version:1; moduleId:string; progress:Progress|null; history:Record<string,TopicHistory>; learnedTopicIds?:string[]}
export interface Settings {version:1; studyAssist?:import('./study-assist').AssistSettings; recallCalendar?:import('./calendar').RecallCalendar; setupComplete:boolean; autoStart:boolean; interfaceMotion?:boolean; statisticsPath:string; coursePath:string; activeModuleId:string; minPracticeMinutes:number; durationMinutes?:TrackDurations; startTimes?:TrackStarts; trackModes?:TrackModes; disabledTracks?:TrackId[]; lunaModels?:Partial<Record<TrackId,LunaModel>>; tutorLunaPreferences?:Partial<Record<'git'|'vim'|'linux'|'docker'|'tickets',LunaPreferences>>; dailyEnabledAfterDay:string; englishEnabled?:boolean;englishPauseMinutes?:number;englishEnabledAfterDay?:string;englishStartHour?:number;englishCoursePath?:string;sqlAIEnabled?:boolean;sqlReviewAI?:boolean;sqlLearningBonus?:boolean;sqlAIFallback?:boolean;sqlWarnAfter16?:boolean}
export interface ScheduleState {version:1; dayKey:string; eligible:boolean; delayMs:number; activeMs:number; warned:boolean; triggered:boolean; finished:boolean; lastTick:number; snoozedUntil?:number; warningRemainingMs?:number}
export interface WarningStatus {remainingSeconds:number; shortcutAvailable:boolean; pausedSession:boolean}
export interface SQLAIStatus {enabled:boolean;lunaConfigured:boolean;fallbackEnabled:boolean;fallbackConfigured:boolean;cached:number;busy:boolean;message:string}
export const SQL_CHAT_LIMIT = 5;
export const SQL_CHAT_QUESTION_LIMIT = 1200;
export interface SQLChatRequest {sessionId:string;taskId:string;question:string;feedback?:string;output?:SQLComparison;luna?:LunaOptions}
export interface SQLChatReply {answer:string;model:string;provider:string;wording?:string;showLearningExample?:boolean;syntaxTopic?:string|null}
export interface SharedAISettings {
  providers:{id:LunaProvider;configured:boolean;model:string;effort?:LunaEffort}[];
  order?:LunaProvider[];automaticFallback?:boolean;hybridRouting?:boolean;
  complimentaryEnrolled?:boolean;translationGroqFreeConfirmed?:boolean;cloudVoice?:boolean;
  openaiRegularModel?:string;openaiHeavyModel?:string;openaiMiniBudget?:number;openaiStandardBudget?:number;
  openaiUsage?:{used?:{mini:number;standard:number}};
}
export interface Bootstrap {osint?:import('../osint/progress').Summary;settings:Settings;aiSettings?:SharedAISettings;chatModels?:{postgresql?:string;english?:string;englishComplex?:string;speaking?:string}; tracks:TrackProgress; startTimes:Record<TrackId,TrackStart>; module:ModuleState; sessions:SessionRecord[]; schedule:ScheduleState; demo:boolean; recoveryMessages:string[]; activeSession:SessionRecord|null; shortcutAvailable:boolean;english?:import('../modules/english/types').EnglishView;activeLearningSession?:import('./learning').LearningEnvelope|null;sqlAI?:SQLAIStatus}
export interface DesktopAPI {
  recallCalendar(value:import('./calendar').RecallCalendar):Promise<void>;
  assistMcp(enabled:boolean):Promise<{url:string;token:string}|null>;
  onAssistCard(callback:(card:{text:string;focus:boolean})=>void):()=>void;
  assistSettings(value?:import('./study-assist').AssistSettings):Promise<{settings:import('./study-assist').AssistSettings;source:{id:string;name:string}|null;nodeSource:{id:string;name:string}|null}>;
  assistSources():Promise<{id:string;name:string;kind:'window'|'screen'}[]>;
  assistSource(id:string|null):Promise<{id:string;name:string}|null>;
  assistNodeSource(id:string|null):Promise<{id:string;name:string}|null>;
  assistPreview():Promise<void>;
  assistSQL(event:{sessionId:string;taskId:string;answer:string;check:boolean;passed?:boolean;summary?:string;diagnostic?:ExecutionResult['diagnostic']}):Promise<void>;
  assistContext(context:import('./study-assist').ExerciseContext):Promise<{saved:boolean}>;
  assistHighlight(target:import('./study-assist').AssistTarget):Promise<{highlighted:boolean;needsClarification?:boolean;reason?:string}>;
  onAssistHighlight(callback:(target:import('./study-assist').AssistTarget)=>void):()=>void;
  assistVersionsList(scope?:string):Promise<import('./assist-versions').AssistRevision[]>;
  assistVersionsCommit(content:import('./assist-versions').AssistVersionContent&{scope:string;parentId?:string}):Promise<import('./assist-versions').AssistRevision>;
  assistVersionsDiff(input:{scope:string;fromId:string;toId:string}):Promise<{from:import('./assist-versions').AssistRevision;to:import('./assist-versions').AssistRevision;lines:string[]}>;
  assistVersionsRollback(input:{scope:string;id:string}):Promise<import('./assist-versions').AssistRevision>;
  englishGradeAudit(limit?:number):Promise<import('../../electron/english-assessment-journal').EnrichedAssessmentRecord[]>;
  englishGradeFairness(input:{recordId:string;verdict:'fair'|'unfair';note?:string}):Promise<import('../../electron/english-assessment-journal').AssessmentFairnessMark>;
  englishGradeSecondReview(input:{recordId:string}):Promise<import('../../electron/english-assessment-journal').AssessmentSecondReview>;
  onAssistTarget(callback:(target:import('./study-assist').AssistTarget)=>void):()=>void;
  studyStatistics():Promise<import('./study-statistics').StudyStatistics>;
  focusFolderCourse(id:string|null):Promise<void>;
  folderCourses():Promise<import('./folder-courses').FolderCourseLibrary>;
  openOsint(review?:boolean|'board'):Promise<void>;
  openDockerCourse():Promise<void>;
  openDailyTickets():Promise<void>;
  openRustWorkshop():Promise<void>;
  openTrackCourse(id:TrackId):Promise<void>;
  checkFolderCourse(input:import('./folder-courses').CourseSubmission):Promise<import('./folder-courses').CourseResult>;
  bootstrap():Promise<Bootstrap>;
  setInterfaceMotion(enabled:boolean):Promise<boolean>;
  configure(settings:{autoStart:boolean;minPracticeMinutes?:number;sqlWarnAfter16?:boolean}):Promise<void>;
  configureLunaModels(models:Partial<Record<TrackId,LunaModel>>):Promise<void>;
  configureTracks(settings:{durationMinutes:TrackDurations;startTimes:TrackStarts;trackModes?:TrackModes;englishPauseMinutes?:number}):Promise<void>;
  setTrackEnabled(id:TrackId,enabled:boolean):Promise<TrackId[]>;
  nodePractice():Promise<void>;
  browserPractice(id:'git'|'vim'|'linux'):Promise<void>;
  trackProgress():Promise<TrackProgress>;
  openCourse():Promise<{ok:boolean; message:string}>;
  importProgress():Promise<{ok:boolean; message:string}>;
  openStatistics():Promise<void>;
  start(mode:'practice'|'demo'|'sql-review'):Promise<Bootstrap>;
  saveSession(session:SessionRecord):Promise<void>;
  sqlDraft(sessionId:string,index:number,answer:string):Promise<void>;
  finishSession(session:SessionRecord):Promise<void>;
  extendSession(session:SessionRecord):Promise<SessionRecord>;
  snooze():Promise<Bootstrap>;
  previewWarning():Promise<void>;
  resumeDaily():Promise<Bootstrap>;
  sessionReady(sessionId:string):Promise<void>;
  sqlBreak(resume:boolean):Promise<SessionRecord>;
  englishStart(extend?:boolean,lessonId?:string):Promise<import('../modules/english/types').EnglishView>;
  englishPauseExtension():Promise<import('../modules/english/types').EnglishView>;
  englishInPlaceBreak(resume:boolean):Promise<import('../modules/english/types').EnglishView>;
  englishAction(action:import('./learning').LearningAction):Promise<import('../modules/english/types').EnglishView>;
  englishFinish(reason:'surrendered'|'completed'):Promise<import('../modules/english/types').EnglishView>;
  englishOpen(ruleId?:string):Promise<{ok:boolean;message:string}>;
  englishImport():Promise<{ok:boolean;message:string}>;
  englishRequestRecording(attempt:string):Promise<boolean>;
  englishRecordingPermission():Promise<'ask'|'allowed'|'declined'>;
  englishResetRecordingPermission():Promise<void>;
  englishSaveAudio(key:string,bytes:number[],mime:string):Promise<string>;
  englishLoadAudio(key:string):Promise<{bytes:number[];mime:string}|null>;
  englishSpeech(request:import('../modules/english/types').EnglishSpeechRequest):Promise<import('../modules/english/types').EnglishSpeechAudio>;
  englishTranslate(request:import('../modules/english/translator-view').EnglishTextRequest):Promise<any>;
  englishAI(request:{action:string;selection?:string;selectionContext?:string;selectionHelp?:boolean;area?:string;targetKey?:string;question?:string;luna?:LunaOptions;provider?:string;options?:Record<string,unknown>;context?:import('../modules/english/dialogue').LunaMessage[]}):Promise<any>;
  sqlAI(request:{action:'settings'|'prepare'|'test';options?:{key?:string;remove?:boolean;enabled?:boolean;fallbackEnabled?:boolean;learningBonus?:boolean;reviewAI?:boolean}}):Promise<SQLAIStatus>;
  sqlReview(request:SQLReviewRequest):Promise<string|null>;
  sqlChat(request:SQLChatRequest):Promise<SQLChatReply>;
  englishCheckLanguage(request:{key:string;attemptId?:string}):Promise<{view:import('../modules/english/types').EnglishView;report:import('../modules/english/types').EnglishLanguageReport}>;
  activity(kind:'interaction'|'playback'|'recording'|'waiting'|'idle'):Promise<void>;
  onEvent(callback:(event:{type:'daily'|'progress'|'practice'|'tick'|'pause'|'schedule'|'english'|'sql-state'; active?:boolean;clock?:{id:string;activeMs:number;taskElapsedMs:number[];breakRemainingMs?:number}})=>void):()=>void;
}
