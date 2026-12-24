import {tutorRules} from '../src/core/live-help';

export class GeminiConnection {
  private ws:WebSocket;
  private connected=false;
  private closed=false;
  private timeout:ReturnType<typeof setTimeout>;
  private response='';
  private input='';
  private handle?:string;
  constructor(key:string,private emit:(type:string,value?:any)=>void,resume?:string,private readonly translate?:'uk'|'en',proactive=false){
    const url='wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
    const ws=this.ws=new WebSocket(url+'?key='+encodeURIComponent(key));
    ws.binaryType='arraybuffer';
    this.timeout=setTimeout(()=>this.fail('timeout'),18000);
    ws.onopen=()=>this.send({setup:translate?{
      model:'models/gemini-4-live-translate',outputAudioTranscription:{},
      generationConfig:{responseModalities:['AUDIO'],
        speechConfig:{voiceConfig:{prebuiltVoiceConfig:{voiceName:'Kore'}}},
        translationConfig:{targetLanguageCode:translate,echoTargetLanguage:false}}
    }:{
      model:'models/gemini-live-1',generationConfig:{responseModalities:['AUDIO']},
      ...(proactive?{proactivity:{proactiveAudio:true,proactiveVideo:true}}:{}),
      realtimeInputConfig:{automaticActivityDetection:{disabled:true},turnCoverage:'TURN_INCLUDES_AUDIO_ACTIVITY_AND_ALL_VIDEO'},inputAudioTranscription:{},outputAudioTranscription:{},
      systemInstruction:{parts:[{text:tutorRules}]},
      sessionResumption:resume?{handle:resume}:{},
      contextWindowCompression:{slidingWindow:{}}
    }});
    ws.onmessage=e=>{
      if(this.closed)return;
      try{this.receive(JSON.parse(typeof e.data==='string'?e.data:Buffer.from(e.data).toString()))}
      catch{this.fail('format')}
    };
    ws.onerror=()=>{};
    ws.onclose=e=>this.fail(/quota|exhaust|limit|429/i.test(e.reason)||e.code===1013?'quota':
      /permission|denied|api key|invalid key/i.test(e.reason)?'key':e.code===1007?'format':'network');
  }
  private receive(msg:any){
    if(msg.setupComplete){clearTimeout(this.timeout);this.connected=true;this.emit('ready')}
    if(msg.sessionResumptionUpdate?.resumable)this.handle=msg.sessionResumptionUpdate.newHandle;
    if(msg.usageMetadata)this.emit('usage',msg.usageMetadata);
    if(msg.error){this.fail(msg.error.code===429?'quota':'format');return}
    const c=msg.serverContent;
    if(!c)return;
    if(c.interrupted){this.response='';this.input='';this.emit('interrupted');return}
    if(this.translate){
      // Continuous translation has no question/answer turns. Forward only the new caption.
      if(c.outputTranscription?.text)this.emit('caption',c.outputTranscription.text);
      for(const part of c.modelTurn?.parts??[]){
        if(part.inlineData?.mimeType?.startsWith('audio/'))this.emit('audio',Buffer.from(part.inlineData.data,'base64'));
      }
      return;
    }
    if(c.inputTranscription?.text){this.input+=c.inputTranscription.text;this.emit('question',this.input)}
    if(c.outputTranscription?.text){
      this.response+=c.outputTranscription.text;
      this.emit('partial',this.response.trim());
    }
    for(const part of c.modelTurn?.parts??[]){
      if(part.inlineData?.mimeType?.startsWith('audio/'))this.emit('audio',Buffer.from(part.inlineData.data,'base64'));
    }
    if(c.turnComplete){
      this.emit('answer',this.response.trim());
      this.response='';this.input='';
    }
  }
  private fail(reason:string){
    if(this.closed)return;
    this.close();
    this.emit('failed',{reason,handle:this.connected?this.handle:undefined});
  }
  private send(data:unknown){
    if(this.closed||this.ws.readyState!==1||this.ws.bufferedAmount>2000000)return false;
    this.ws.send(JSON.stringify(data));return true;
  }
  endAudio(){return !!this.translate&&this.send({realtimeInput:{audioStreamEnd:true}})}
  activity(start:boolean){return !this.translate&&this.send({realtimeInput:start?{activityStart:{}}:{activityEnd:{}}})}
  image(data:Buffer){return !this.translate&&this.send({realtimeInput:{video:{mimeType:'image/jpeg',data:data.toString('base64')}}})}
  text(text:string){return !this.translate&&this.send({realtimeInput:{text}})}
  audio(data:Uint8Array){return this.send({realtimeInput:{audio:{mimeType:'audio/pcm;rate=16000',data:Buffer.from(data).toString('base64')}}})}
  close(){this.closed=true;clearTimeout(this.timeout);this.ws.close()}
}
