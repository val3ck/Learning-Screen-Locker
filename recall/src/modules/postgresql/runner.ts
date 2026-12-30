import type {ExecutionResult,Runner,Task} from '../../core/contracts';

export class PostgreSQLRunner implements Runner {
  private worker:Worker|null=null;
  private ready:Promise<void>|null=null;
  private startupReject:((error:Error)=>void)|null=null;
  private startupTimer:ReturnType<typeof setTimeout>|null=null;
  private sequence=0;
  private pending:((result:ExecutionResult)=>void)|null=null;
  private timer:ReturnType<typeof setTimeout>|null=null;

  prepare():Promise<void>{
    if(this.ready)return this.ready;
    let worker:Worker;
    try{worker=new Worker(new URL('./worker.ts',import.meta.url),{type:'module'});}
    catch(error){return Promise.reject(error);}
    this.worker=worker;
    this.ready=new Promise((resolve,reject)=>{
      this.startupReject=reject;
      this.startupTimer=setTimeout(()=>this.dispose('PostgreSQL не запустився за 30 секунд.'),30000);
      worker.onmessage=({data})=>{
        if(this.worker!==worker)return;
        if(data.ready){
          if(this.startupTimer)clearTimeout(this.startupTimer);
          this.startupTimer=null;this.startupReject=null;resolve();return;
        }
        if(data.startupError){this.dispose(data.startupError);return;}
        if(data.id!==this.sequence)return;
        if(this.timer)clearTimeout(this.timer);
        this.timer=null;const pending=this.pending;this.pending=null;pending?.(data.result);
      };
      worker.onerror=()=>{if(this.worker===worker)this.dispose('Збій ізольованого SQL-рушія. Спробуй ще раз.');};
    });
    return this.ready;
  }

  async run(task:Task,answer:string,check:boolean|'sample'):Promise<ExecutionResult>{
    try{await this.prepare();}catch(error){return {status:'error',technical:true,message:String(error)};}
    if(!this.worker)return {status:'error',technical:true,message:'SQL-рушій зупинено.'};
    if(this.pending)return {status:'error',technical:true,message:'Попередній запит ще виконується.'};
    return new Promise(resolve=>{
      this.pending=resolve;const id=++this.sequence;
      this.timer=setTimeout(()=>this.dispose('Запит зупинено через 20 секунд. Рушій буде відновлено для наступної спроби.'),20000);
      try{this.worker!.postMessage({id,task,answer,check});}
      catch{this.dispose('Не вдалося запустити запит. Спробуй ще раз.');}
    });
  }

  dispose(message='SQL-рушій зупинено.'){
    if(this.startupTimer)clearTimeout(this.startupTimer);
    if(this.timer)clearTimeout(this.timer);
    this.startupTimer=this.timer=null;
    this.worker?.terminate();this.worker=null;this.ready=null;
    const reject=this.startupReject,complete=this.pending;
    this.startupReject=this.pending=null;
    reject?.(new Error(message));
    complete?.({status:'error',technical:true,message});
  }
}
