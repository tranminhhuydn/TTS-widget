(() => {
  "use strict";
  class HybridSync {
    constructor({video,sentences,speak,prepare,cancel,resetPreload,pauseSpeech,resumeSpeech,onStatus,onError}) {
      Object.assign(this,{video,sentences,speak,prepare,cancel,resetPreload,pauseSpeech,resumeSpeech,onStatus,onError});
      this.index=0;this.active=false;this.waiting=false;this.seeking=false;this.speaking=false;this.session=0;this.timer=null;
      this.preparing=new Set();this.preloadAttempted=new Set();this.preloadAhead=20;
      this.onPlay=()=>this.resume();this.onPause=()=>this.pause();this.onSeeking=()=>this.seek();
      this.onSeeked=()=>{this.seeking=false;this.index=this.findIndex(this.video.currentTime);this.waiting=this.video.paused;if(!this.waiting){this.resumeSpeech();this.preload();this.tick();}};
      this.onRate=()=>this.tick();
      video.addEventListener("play",this.onPlay);video.addEventListener("pause",this.onPause);
      video.addEventListener("ended",this.onPause);video.addEventListener("seeking",this.onSeeking);
      video.addEventListener("seeked",this.onSeeked);video.addEventListener("ratechange",this.onRate);
    }
    findIndex(t){
      // Xác định cue bắt đầu gần nhất trước thời điểm tua đến.
      // Không để cue cũ có endTime bất thường/chồng lấn giữ quyền ưu tiên.
      let lastStarted=-1,futureIndex=this.sentences.length;
      for(let i=0;i<this.sentences.length;i++){
        const item=this.sentences[i],start=Number(item.startTime)||0;
        if(start<=t+.25)lastStarted=i;
        else if(futureIndex===this.sentences.length)futureIndex=i;
      }
      if(lastStarted>=0&&(Number(this.sentences[lastStarted].endTime)||0)>=t-.25)return lastStarted;
      return futureIndex;
    }
    preload(){
      if(!this.active||!this.prepare)return;
      const end=Math.min(this.sentences.length,this.index+this.preloadAhead);
      for(let i=this.index;i<end;i++){
        const item=this.sentences[i];
        if(this.preloadAttempted.has(item.id))continue;
        this.preparing.add(item.id);this.preloadAttempted.add(item.id);
        Promise.resolve(this.prepare(item)).catch(error=>{
          if(this.active&&error?.message!=="Đã hủy hàng đợi audio cũ.")this.onError?.(error,item);
        }).finally(()=>this.preparing.delete(item.id));
      }
    }
    start(t){
      this.stop(false);this.preparing.clear();this.preloadAttempted.clear();this.active=true;this.session++;this.index=this.findIndex(t);
      this.preload();this.tick();this.timer=setInterval(()=>{this.preload();this.tick();},200);
    }
    pause(){if(this.active){this.pauseSpeech();this.onStatus("paused");}}
    resume(){if(this.active&&!this.seeking){this.waiting=false;this.resumeSpeech();this.preload();this.tick();}}
    seek(){
      if(!this.active)return;
      this.seeking=true;this.waiting=true;this.session++;this.cancel();this.resetPreload?.();this.preparing.clear();this.preloadAttempted.clear();
      this.speaking=false;this.onStatus("resync");
    }
    tick(){
      if(!this.active)return;
      this.preload();
      if(this.waiting||this.speaking||this.video.paused||this.video.ended)return;
      const now=this.video.currentTime;
      while(this.index<this.sentences.length&&this.sentences[this.index].endTime<now-8)this.index++;
      const item=this.sentences[this.index];if(!item){if(this.index>=this.sentences.length)this.onStatus("ended");return;}
      if(now+1.5<item.startTime)return;
      if(now-item.startTime>8){this.index=this.findIndex(now);if(this.index>=this.sentences.length)return;this.preload();}
      const index=this.index,session=this.session;this.speaking=true;this.onStatus("reading");
      Promise.resolve(this.speak(this.sentences[index])).then(()=>this.finish(index,session),error=>{
        this.onError?.(error,this.sentences[index]);this.finish(index,session);
      });
    }
    finish(index,session){
      if(!this.active||session!==this.session)return;
      this.index=Math.max(this.index,index+1);this.speaking=false;this.preload();this.tick();
    }
    stop(notify=true){
      this.active=false;this.waiting=false;this.speaking=false;this.session++;
      clearInterval(this.timer);this.timer=null;this.cancel();this.resetPreload?.();this.preparing.clear();this.preloadAttempted.clear();
      if(notify)this.onStatus("stopped");
    }
    destroy(){
      this.stop(false);this.video.removeEventListener("play",this.onPlay);this.video.removeEventListener("pause",this.onPause);
      this.video.removeEventListener("ended",this.onPause);this.video.removeEventListener("seeking",this.onSeeking);
      this.video.removeEventListener("seeked",this.onSeeked);this.video.removeEventListener("ratechange",this.onRate);
    }
  }
  window.TTSSubtitleHybridSync=HybridSync;
})();