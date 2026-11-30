(() => {
  if (window.__ttsSubtitleYouTubeLoaded) return;
  window.__ttsSubtitleYouTubeLoaded=true;
  const DEFAULTS={enabled:false,engine:"browser",vieneuVoice:"Pham Tuyen",vieneuVoices:["Pham Tuyen"],rate:1,volume:1,voiceURI:"",voiceURIs:[],rotateVoices:false,autoLanguage:true,subtitleSourceLanguage:"auto",subtitleTargetLanguage:"vi",readingMode:"story",autoRate:false,textFilters:{enabled:true,rules:[{id:"default-music",enabled:true,pattern:"\\[(?:âm nhạc|nhạc nền|tiếng vỗ tay|music|background music|laughter|applause)\\]",replacement:"",flags:"gi"}]}};
  const isVieNeuEngine=value=>value==="vieneu"||value==="vieneu-gpu";
  let settings={...DEFAULTS},enabled=false,video=null,engine=null,sentences=[],track=null,utterance=null,activeAudio=null,activeAudioUrl=null,activeAudioResolve=null,activeAudioItem=null,rateChangeVideo=null,rotationIndex=0,status="idle",loadToken=0;
  let capturedTimedtext=null,editorCues=[],editorVideoId=null,editorCustomActive=false,subtitleOverlay=null;
  const editorKey=id=>"ttsSubtitleEditor:v1:"+id;
  const videoSettingsKey=id=>"ttsSubtitleVideoSettings:v1:"+id;
  let settingsVideoId="";
  const currentVideoId=()=>new URL(location.href).searchParams.get("v")||"";
  function loadVideoSettings(id,callback=()=>{}){if(!id){settingsVideoId="";callback();return;}const key=videoSettingsKey(id),lastKey="ttsSubtitleLastVideoSettings:v1";chrome.storage.local.get([key,lastKey],data=>{const own=data[key],hasOwn=!!(own&&typeof own==="object"),inherited=hasOwn?own:(data[lastKey]&&typeof data[lastKey]==="object"?data[lastKey]:{});settings={...DEFAULTS,...inherited};settingsVideoId=id;if(hasOwn)chrome.storage.local.set({[lastKey]:{...own}});else if(Object.keys(inherited).length)chrome.storage.local.set({[key]:{...inherited}});callback();});}
  function saveVideoSettings(patch,callback=()=>{}){const id=currentVideoId();if(!id){callback({error:"Không xác định được video hiện tại."});return;}const key=videoSettingsKey(id),lastKey="ttsSubtitleLastVideoSettings:v1";settings={...settings,...patch};chrome.storage.local.get(key,data=>{const next={...(data[key]||{}),...patch,updatedAt:Date.now()};chrome.storage.local.set({[key]:next,[lastKey]:{...next}},()=>callback(chrome.runtime.lastError?{error:chrome.runtime.lastError.message}:{ok:true,videoId:id,settings:next}));});}
  function ensureCurrentVideoSettings(callback){const id=currentVideoId();if(settingsVideoId===id){callback();return;}loadVideoSettings(id,callback);}
  function readEditorDocument(id){return new Promise(resolve=>chrome.storage.local.get(editorKey(id),data=>resolve(data[editorKey(id)]||null)));}
  function normalizeEditorCues(cues){return(Array.isArray(cues)?cues:[]).map((cue,index)=>({id:String(cue.id||"cue-"+index),text:String(cue.text||"").trim(),startTime:Math.max(0,Number(cue.startTime)||0),endTime:Math.max(0,Number(cue.endTime)||0),voice:String(cue.voice||""),voiceEngine:String(cue.voiceEngine||"")})).filter(cue=>cue.text&&Number.isFinite(cue.startTime)&&Number.isFinite(cue.endTime)&&cue.endTime>cue.startTime).sort((a,b)=>a.startTime-b.startTime).map((cue,index)=>({...cue,id:String(index+1)}));}
  function renderSubtitleOverlay(){if(!subtitleOverlay||!video)return;if(!enabled||!editorCustomActive){subtitleOverlay.textContent="";subtitleOverlay.classList.remove("is-visible");return;}const now=video.currentTime||0;const cue=editorCues.find(item=>Number(item.startTime)<=now&&Number(item.endTime)>=now);subtitleOverlay.textContent=cue?.text||"";subtitleOverlay.classList.toggle("is-visible",!!cue?.text);}
  function ensureSubtitleOverlay(){if(!video)return;const player=video.closest(".html5-video-player")||video.parentElement;if(!player)return;if(subtitleOverlay?.parentElement!==player){subtitleOverlay?.remove();subtitleOverlay=document.createElement("div");subtitleOverlay.id="tts-subtitle-editor-overlay";subtitleOverlay.setAttribute("aria-live","off");player.append(subtitleOverlay);}video.removeEventListener("timeupdate",renderSubtitleOverlay);video.addEventListener("timeupdate",renderSubtitleOverlay);video.removeEventListener("seeked",renderSubtitleOverlay);video.addEventListener("seeked",renderSubtitleOverlay);renderSubtitleOverlay();}
  function clearSubtitleOverlay(){if(video){video.removeEventListener("timeupdate",renderSubtitleOverlay);video.removeEventListener("seeked",renderSubtitleOverlay);}subtitleOverlay?.remove();subtitleOverlay=null;}
  async function getEditorData(){const id=currentVideoId();if(!id)throw Error("Không xác định được video YouTube hiện tại.");const saved=await readEditorDocument(id);if(saved&&Array.isArray(saved.cues))return{videoId:id,title:document.title.replace(/ - YouTube$/,""),cues:saved.cues,custom:true,currentTime:video?.currentTime||0};let payload=capturedTimedtext?.pageVideoId===id?capturedTimedtext.payload:null;if(!payload){window.postMessage({source:"tts-subtitle-content",type:"GET_TIMEDTEXT_CACHE"},location.origin);try{const captured=await Promise.race([waitForTimedtext(track?.languageCode||"",loadToken),new Promise((_,reject)=>setTimeout(()=>reject(Error("Chưa có phụ đề YouTube")),3500))]);payload=captured.payload;}catch(error){payload=null;}}const cues=payload?window.TTSSubtitleParser.parse(payload).map((cue,index)=>({id:String(index+1),text:cue.text,startTime:cue.start,endTime:cue.end})):[];return{videoId:id,title:document.title.replace(/ - YouTube$/,""),cues,custom:false,currentTime:video?.currentTime||0};}
  window.addEventListener("message",event=>{
    const data=event.data;
    if(event.source!==window||event.origin!==location.origin||data?.source!=="tts-subtitle-network"||data.type!=="TIMEDTEXT_RESPONSE")return;
    try{
      const url=new URL(data.url,location.href),id=new URL(location.href).searchParams.get("v");
      if(!id||data.pageVideoId!==id||(url.searchParams.get("v")&&url.searchParams.get("v")!==id))return;
      const payload=window.TTSSubtitleParser.parseText(data.body);
      if(Array.isArray(payload?.events)&&payload.events.length)capturedTimedtext={url:data.url,payload,body:data.body,pageVideoId:data.pageVideoId};
    }catch(error){console.warn("[TTS Subtitle] Không đọc được response timedtext:",error.message);}
  });
  // Yêu cầu Network Listener phát lại JSON3 nếu YouTube đã tải phụ đề trước document_idle.
  window.postMessage({source:"tts-subtitle-content",type:"GET_TIMEDTEXT_CACHE"},location.origin);
  let pronunciationEntries={},pronunciationLookup={},pronunciationPattern=null,pronunciationLoadPromise=null;
  function loadPronunciationDictionary(){
    if(pronunciationLoadPromise)return pronunciationLoadPromise;
    pronunciationLoadPromise=new Promise(resolve=>{
      chrome.runtime.sendMessage({target:"tts-pronunciation",type:"GET_DICTIONARY"},response=>{
        if(chrome.runtime.lastError||!response?.ok||!response.data?.entries){resolve(false);return;}
        pronunciationEntries=response.data.entries;
        pronunciationLookup=Object.fromEntries(Object.entries(pronunciationEntries).map(([key,value])=>[key.toLocaleLowerCase(),value]));
        const keys=Object.keys(pronunciationEntries).sort((a,b)=>b.length-a.length);
        if(keys.length){
          const special=[".", "*", "+", "?", "^", "$", "{", "}", "(", ")", "|", "[", "]", String.fromCharCode(92)];
        const slash=String.fromCharCode(92);
        const escaped=keys.map(key=>key.split("").map(char=>special.includes(char)?slash+char:char).join(""));
          pronunciationPattern=new RegExp("(^|[^\\p{L}\\p{N}])("+escaped.join("|")+")(?=$|[^\\p{L}\\p{N}])","giu");
        }
        console.info("[TTS Subtitle] Đã nạp từ điển phát âm:",response.data.count||keys.length,"mục");
        resolve(true);
      });
    });
    return pronunciationLoadPromise;
  }
  function pronunciationText(text){
    const source=String(text||"");
    if(!pronunciationPattern)return source;
    pronunciationPattern.lastIndex=0;
    return source.replace(pronunciationPattern,(match,prefix,term)=>prefix+(pronunciationLookup[term.toLocaleLowerCase()]||term));
  }
  function applyTextFilters(value){
    let result=String(value||"");
    const config=settings.textFilters||DEFAULTS.textFilters;
    if(config.enabled===false||!Array.isArray(config.rules))return result;
    for(const rule of config.rules.slice(0,30)){
      if(!rule||rule.enabled===false||!rule.pattern)continue;
      try{
        if(String(rule.pattern).length>300)continue;
        const flags=String(rule.flags||"g").replace(/[^dgimsuvy]/g,"").slice(0,8);
        result=result.replace(new RegExp(rule.pattern,flags),String(rule.replacement??""));
      }catch(error){console.warn("[TTS Subtitle] Regex không hợp lệ:",error.message);}
    }
    return result.replace(/[ \t]{2,}/g," ").replace(/\s+([,.;!?])/g,"$1").trim();
  }
  const norm=s=>String(s||"").replace(/\s+/g," ").trim();
  function language(text,trackLang){if(trackLang)return trackLang;if(/[\u3040-\u30ff]/.test(text))return"ja";if(/[\u4e00-\u9fff]/.test(text))return"zh";if(/[\uac00-\ud7af]/.test(text))return"ko";if(/[\u0100-\u017f]/.test(text))return"vi";if(/[\u0400-\u04ff]/.test(text))return"ru";return"en";}
  function voices(){return speechSynthesis.getVoices();}
  function chooseVoice(text,lang,voiceOverride=""){
    const all=voices();if(voiceOverride){const exact=all.find(v=>v.voiceURI===voiceOverride||v.name===voiceOverride);if(exact)return exact;}
    const code=(settings.autoLanguage?language(text,lang):"").toLowerCase();
    const selected=(settings.voiceURIs||[]).map(id=>all.find(v=>v.voiceURI===id)).filter(Boolean);
    const matches=list=>list.filter(v=>v.lang.toLowerCase()===code||v.lang.toLowerCase().startsWith(code+"-"));
    if(settings.rotateVoices&&selected.length){const pool=settings.autoLanguage&&matches(selected).length?matches(selected):selected;const v=pool[rotationIndex%pool.length];rotationIndex++;return v;}
    // Ưu tiên giọng người dùng đã chọn; autoLanguage chỉ lọc theo ngôn ngữ,
    // không được tự ý thay thế giọng Google bằng giọng khác cùng ngôn ngữ.
    if(selected.length){
      const preferred=settings.autoLanguage?matches(selected):selected;
      if(preferred.length)return preferred[0];
    }
    if(settings.autoLanguage){const v=all.find(v=>v.lang.toLowerCase()===code)||all.find(v=>v.lang.toLowerCase().startsWith(code+"-"));if(v)return v;}
    return all.find(v=>v.voiceURI===settings.voiceURI)||selected[0]||null;
  }
  const audioCache=new Map(),audioPending=new Map(),audioFailures=new Map(),synthesisQueue=[];
  let synthesisRunning=false,preloadGeneration=0,lastError="";
  const CACHE_LIMIT=24;
  function cancel(){
    try{speechSynthesis.cancel();}catch(_){}
    utterance=null;
    if(activeAudio){activeAudio.onended=null;activeAudio.onerror=null;activeAudio.pause();activeAudio.src="";activeAudio=null;activeAudioItem=null;}
    if(activeAudioUrl){URL.revokeObjectURL(activeAudioUrl);activeAudioUrl=null;}
    if(activeAudioResolve){const resolve=activeAudioResolve;activeAudioResolve=null;resolve();}
  }
  function resetPreload(){
    preloadGeneration++;
    for(const task of synthesisQueue){audioPending.delete(task.item.id);task.reject(Error("Đã hủy hàng đợi audio cũ."));}
    synthesisQueue.length=0;
    audioPending.clear();
    audioFailures.clear();
  }
  function selectedVieNeuVoice(voiceOverride="") {
    if(voiceOverride)return String(voiceOverride);
    if (settings.engine === "vieneu") return "Pham Tuyen";
    const selected = Array.isArray(settings.vieneuVoices) && settings.vieneuVoices.length
      ? settings.vieneuVoices
      : [settings.vieneuVoice || "Pham Tuyen"];
    const voice = selected[rotationIndex % selected.length];
    if (selected.length > 1) rotationIndex++;
    return voice;
  }
  async function synthesizeBlob(item){
    const text=applyTextFilters(item.text);
    if(!text)return null;
    await loadPronunciationDictionary();
    const voice = selectedVieNeuVoice(item.voiceEngine===settings.engine?item.voice:"");
    return new Promise((resolve,reject)=>{
      chrome.runtime.sendMessage({target:"vieneu-local-tts",type:"SYNTHESIZE",engine:settings.engine,text:pronunciationText(text),voice},response=>{
        const runtimeError=chrome.runtime.lastError;
        if(runtimeError){reject(Error("Không kết nối được VieNeu Local API: "+runtimeError.message));return;}
        if(!response?.ok){reject(Error(response?.error||"VieNeu không trả về âm thanh."));return;}
        try{
          const binary=atob(response.audioBase64),bytes=new Uint8Array(binary.length);
          for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
          resolve(new Blob([bytes],{type:response.mimeType||"audio/wav"}));
        }catch(error){reject(error);}
      });
    });
  }
  async function pumpSynthesisQueue(){
    if(synthesisRunning)return;
    synthesisRunning=true;
    while(synthesisQueue.length){
      const task=synthesisQueue.shift();
      try{
        const blob=await synthesizeBlob(task.item);
        if(task.generation===preloadGeneration){
          audioCache.set(task.item.id,blob);
          lastError="";
          while(audioCache.size>CACHE_LIMIT)audioCache.delete(audioCache.keys().next().value);
        }
        if(audioPending.get(task.item.id)===task.promise)audioPending.delete(task.item.id);
        task.resolve(blob);
      }catch(error){
        if(audioPending.get(task.item.id)===task.promise)audioPending.delete(task.item.id);
        if(task.generation===preloadGeneration)audioFailures.set(task.item.id,error);
        task.reject(error);
      }
    }
    synthesisRunning=false;
  }
  function prepare(item){
    if(!isVieNeuEngine(settings.engine))return Promise.resolve(null);
    const filteredText=applyTextFilters(item.text);
    if(!filteredText)return Promise.resolve(null);
    item={...item,text:filteredText};
    if(audioCache.has(item.id))return Promise.resolve(audioCache.get(item.id));
    if(audioFailures.has(item.id))return Promise.reject(audioFailures.get(item.id));
    if(audioPending.has(item.id))return audioPending.get(item.id);
    const generation=preloadGeneration;
    let resolveTask,rejectTask;
    const promise=new Promise((resolve,reject)=>{resolveTask=resolve;rejectTask=reject;});
    synthesisQueue.push({item,generation,promise,resolve:resolveTask,reject:rejectTask});
    audioPending.set(item.id,promise);
    pumpSynthesisQueue();
    return promise;
  }
  function effectiveSpeechRate(item){
    const base=Math.max(.5,Math.min(2,Number(settings.rate)||1));
    if(!settings.autoRate)return base;
    const text=applyTextFilters(item?.text||"").replace(/\s+/g," ").trim();
    const duration=Math.max(.5,(Number(item?.endTime)||0)-(Number(item?.startTime)||0));
    const chars=Array.from(text).length;
    // Mức tham chiếu 15 ký tự/giây ở tốc độ 1.0x; giới hạn hệ số để giọng vẫn tự nhiên.
    const contentFactor=Math.max(.7,Math.min(1.5,chars/(duration*15)));
    const videoFactor=Math.max(.25,Math.min(4,Number(video?.playbackRate)||1));
    return Math.max(.5,Math.min(2,base*contentFactor*videoFactor));
  }
  function handleVideoRateChange(){
    if(activeAudio&&activeAudioItem)activeAudio.playbackRate=effectiveSpeechRate(activeAudioItem);
  }
  function playVieNeu(item){
    return prepare(item).then(blob=>new Promise((resolve,reject)=>{
      if(!blob){reject(Error("Audio VieNeu chưa sẵn sàng."));return;}
      const url=URL.createObjectURL(blob),audio=new Audio(url);
      activeAudio=audio;activeAudioUrl=url;activeAudioItem=item;
      audio.volume=Math.max(0,Math.min(1,Number(settings.volume)||0));
      audio.playbackRate=effectiveSpeechRate(item);
      const cleanup=()=>{if(activeAudio===audio){activeAudio=null;activeAudioItem=null;}if(activeAudioUrl===url){URL.revokeObjectURL(url);activeAudioUrl=null;}if(activeAudioResolve===finish)activeAudioResolve=null;};
      const finish=()=>{cleanup();resolve();};
      activeAudioResolve=finish;
      audio.onended=finish;
      audio.onerror=()=>{cleanup();reject(Error("Không phát được WAV do VieNeu trả về."));};
      audio.play().catch(error=>{cleanup();reject(Error("Trình duyệt không phát được âm thanh VieNeu: "+error.message));});
    }));
  }
  async function speak(item){const filteredText=applyTextFilters(item.text);if(!filteredText)return;item={...item,text:filteredText};await loadPronunciationDictionary();if(isVieNeuEngine(settings.engine))return playVieNeu(item);return new Promise((resolve,reject)=>{
    // Chrome đôi khi bỏ lệnh speak ngay sau cancel(), đặc biệt với giọng đọc mạng.
    cancel();
    const spokenText=pronunciationText(item.text);
    const u=new SpeechSynthesisUtterance(spokenText),v=chooseVoice(spokenText,track?.languageCode||"",item.voiceEngine===settings.engine?item.voice:"");
    if(v){u.voice=v;u.lang=v.lang;}else u.lang=language(item.text,track?.languageCode);
    u.rate=effectiveSpeechRate(item);u.volume=Math.max(0,Math.min(1,Number(settings.volume)||0));
    utterance=u;
    u.onend=()=>{if(utterance===u)utterance=null;resolve();};
    u.onerror=event=>{
      if(utterance===u)utterance=null;
      console.warn("[TTS Subtitle] Lỗi SpeechSynthesis:",event.error||event.type,"Voice:",v?.name||"mặc định", "Language:",u.lang);
      reject(Error("Giọng đọc không phát được: "+(event.error||event.type||"speech error")));
    };
    setTimeout(()=>{
      if(utterance!==u){resolve();return;}
      try{speechSynthesis.speak(u);}catch(error){if(utterance===u)utterance=null;reject(error);}
    },80);
  });}
  function playerResponse(){
    if(window.ytInitialPlayerResponse)return window.ytInitialPlayerResponse;
    for(const s of document.scripts){const t=s.textContent||"",p=t.indexOf("ytInitialPlayerResponse");if(p<0)continue;const b=t.indexOf("{",p);if(b<0)continue;let d=0,q=false,e=false;
      for(let i=b;i<t.length;i++){const c=t[i];if(q){if(e)e=false;else if(c==="\\")e=true;else if(c==='"')q=false;continue;}if(c==='"'){q=true;continue;}if(c==="{")d++;else if(c==="}"&&--d===0){try{return JSON.parse(t.slice(b,i+1));}catch(_){break;}}}}
    return null;
  }
  function requestTrackTimedtext(trackInfo,targetLang,sourceLang,token,playerTimedtextUrl=""){
    return new Promise((resolve,reject)=>{
      const baseUrl=playerTimedtextUrl||trackInfo?.baseUrl;
      if(!baseUrl){reject(Error("Track phụ đề không có URL hợp lệ."));return;}
      const needsTranslation=!!targetLang&&targetLang!=="none"&&targetLang!==sourceLang;
      if(needsTranslation&&trackInfo.isTranslatable===false){
        reject(Error("Track phụ đề nguồn không hỗ trợ dịch tự động (isTranslatable=false). Hãy chọn track nguồn khác hoặc chọn Không dịch."));
        return;
      }
      const url=new URL(baseUrl);
      if(needsTranslation)url.searchParams.set("tlang",targetLang);
      else url.searchParams.delete("tlang");
      url.searchParams.set("fmt","json3");
      const requestInfo={sourceLanguage:trackInfo.languageCode||sourceLang||"",targetLanguage:targetLang||"none",tlang:url.searchParams.get("tlang")||"(không có)",isTranslatable:trackInfo.isTranslatable??"không được YouTube cung cấp",kind:trackInfo.kind||"manual/không rõ",vssId:trackInfo.vssId||"",fmt:url.searchParams.get("fmt")||"",playerUrlUsed:!!playerTimedtextUrl,hasPot:url.searchParams.has("pot")&&!!url.searchParams.get("pot"),hasPotc:url.searchParams.has("potc"),hasSignature:url.searchParams.has("signature"),hasKey:url.searchParams.has("key")};
      console.info("[TTS Subtitle] Đang lấy timedtext:",requestInfo);
      const requestId="tts-translate-"+Date.now()+"-"+Math.random().toString(36).slice(2);
      const cleanup=()=>window.removeEventListener("message",onMessage);
      const timer=setTimeout(()=>{cleanup();reject(Error("YouTube không trả về phụ đề dịch. Hãy kiểm tra track nguồn hoặc thử ngôn ngữ đích khác."));},15000);
      const onMessage=event=>{
        const data=event.data;
        if(event.source!==window||event.origin!==location.origin||data?.source!=="tts-subtitle-network"||data.type!=="TRANSLATED_TIMEDTEXT_RESPONSE"||data.requestId!==requestId)return;
        clearTimeout(timer);cleanup();
        if(token!==loadToken){reject(Error("Đã hủy yêu cầu tải phụ đề."));return;}
        if(data.error){reject(Error(data.error));return;}
        if(typeof data.body!=="string"||!data.body.trim()){
          const diagnostic={...requestInfo,httpStatus:data.status??"không rõ",contentType:data.contentType||"không rõ",responseUrl:data.url||""};
          console.warn("[TTS Subtitle] YouTube trả body rỗng:",diagnostic);
          reject(Error("YouTube trả response rỗng (HTTP "+(data.status??"không rõ")+"). Track nguồn: "+requestInfo.sourceLanguage+"; loại: "+requestInfo.kind+"; isTranslatable: "+requestInfo.isTranslatable+"; ngôn ngữ đích: "+requestInfo.targetLanguage+"; tlang gửi đi: "+requestInfo.tlang+". Mở Console để xem chẩn đoán chi tiết."));
          return;
        }
        try{const payload=window.TTSSubtitleParser.parseText(data.body);if(!Array.isArray(payload?.events)||!payload.events.length){reject(Error("YouTube trả dữ liệu nhưng không có cue phụ đề. Track nguồn: "+requestInfo.sourceLanguage+"; tlang: "+requestInfo.tlang+"."));return;}resolve({payload,url:data.url,body:data.body});}catch(error){reject(Error("Không phân tích được dữ liệu phụ đề YouTube: "+error.message));}
      };
      window.addEventListener("message",onMessage);
      window.postMessage({source:"tts-subtitle-content",type:"FETCH_TRANSLATED_TIMEDTEXT",requestId,url:url.toString(),videoId:currentVideoId()},location.origin);
    });
  }
  function waitForTimedtext(expectedLang,token){
    return new Promise((resolve,reject)=>{
      const started=Date.now();
      const cleanup=()=>{clearInterval(timer);window.removeEventListener("message",onMessage);};
      const check=()=>{
        if(token!==loadToken){cleanup();reject(Error("Đã hủy yêu cầu tải phụ đề."));return;}
        if(capturedTimedtext){
          let lang="";try{lang=new URL(capturedTimedtext.url).searchParams.get("lang")||"";}catch(_){}
          if(!expectedLang||!lang||lang===expectedLang){const result=capturedTimedtext;cleanup();resolve(result);return;}
        }
        if(Date.now()-started>=15000){cleanup();reject(Error("Chưa bắt được phản hồi /api/timedtext. Hãy bật phụ đề (CC) trên YouTube, đợi phụ đề xuất hiện rồi thử bật TTS lại."));}
      };
      const onMessage=event=>{
        const data=event.data;
        if(event.source!==window||event.origin!==location.origin||data?.source!=="tts-subtitle-network"||data.type!=="TIMEDTEXT_RESPONSE")return;
        try{
          const url=new URL(data.url,location.href),id=new URL(location.href).searchParams.get("v");
          if(!id||data.pageVideoId!==id||(url.searchParams.get("v")&&url.searchParams.get("v")!==id))return;
          const payload=window.TTSSubtitleParser.parseText(data.body);
          if(Array.isArray(payload?.events)&&payload.events.length)capturedTimedtext={url:data.url,payload,pageVideoId:data.pageVideoId};
        }catch(error){console.warn("[TTS Subtitle] Response timedtext không hợp lệ:",error.message);}
        check();
      };
      const timer=setInterval(check,150);
      window.addEventListener("message",onMessage);
      check();
    });
  }
  function buildStorySentences(cues){
    const groups=[];
    for(const cue of cues){const voice=cue.voiceEngine===settings.engine?String(cue.voice||""):"";const previous=groups[groups.length-1];if(previous&&previous.voice===voice)previous.cues.push(cue);else groups.push({voice,cues:[cue]});}
    const result=[];let sequence=0;
    for(const group of groups){const parsed=window.TTSSubtitleParser.toSentencesFromCues(group.cues);for(const sentence of parsed)result.push({...sentence,id:String(++sequence),voice:group.voice,voiceEngine:group.voice?settings.engine:""});}
    return result;
  }
  async function load(){
    const tracks=playerResponse()?.captions?.playerCaptionsTracklistRenderer?.captionTracks||[];
    const preferred=(navigator.language||"vi").split("-")[0].toLowerCase();
    const source=settings.subtitleSourceLanguage||"auto";
    const target=settings.subtitleTargetLanguage||"vi";
    const needsTranslation=!!target&&target!=="none";
    const languageMatches=t=>!!t.languageCode&&(source==="auto"||t.languageCode.toLowerCase()===source||t.languageCode.toLowerCase().startsWith(source+"-"));
    const pickTrack=list=>list.find(t=>!needsTranslation||t.isTranslatable!==false)||list[0]||null;
    if(source==="auto"){
      const preferredTracks=tracks.filter(t=>t.languageCode?.toLowerCase().startsWith(preferred));
      const vietnameseTracks=tracks.filter(t=>t.languageCode?.toLowerCase().startsWith("vi"));
      track=pickTrack(preferredTracks)||pickTrack(vietnameseTracks)||pickTrack(tracks);
    }else{
      track=pickTrack(tracks.filter(languageMatches));
    }
    const id=currentVideoId(),saved=await readEditorDocument(id);let cues;if(id!==currentVideoId())return[];
    editorCustomActive=!!(saved&&Array.isArray(saved.cues));
    if(editorCustomActive)cues=normalizeEditorCues(saved.cues);
    else{
      if(!track)throw Error(source==="auto"?"Video không có track phụ đề khả dụng.":"Video không có phụ đề nguồn "+source+". Hãy chọn ngôn ngữ khác hoặc Tự động nhận diện.");
      // Ưu tiên URL timedtext do chính YouTube player phát sinh: URL này có thể chứa
      // PO token (pot/potc), chữ ký và các tham số phiên mà captionTracks.baseUrl thiếu.
      let playerTimedtextUrl="";
      try{
        let captured=capturedTimedtext?.pageVideoId===id?capturedTimedtext:null;
        if(!captured)captured=await waitForTimedtext(track.languageCode,loadToken);
        const capturedUrl=new URL(captured.url,location.href);
        const capturedLang=capturedUrl.searchParams.get("lang")||"";
        const capturedVideo=capturedUrl.searchParams.get("v")||id;
        if(capturedVideo===id&&capturedLang===track.languageCode)playerTimedtextUrl=capturedUrl.toString();
      }catch(error){
        console.warn("[TTS Subtitle] Không bắt được URL timedtext từ player; thử baseUrl của track:",error.message);
      }
      const payload=(await requestTrackTimedtext(track,target,track.languageCode,loadToken,playerTimedtextUrl)).payload;
      cues=window.TTSSubtitleParser.parse(payload).map((cue,index)=>({id:String(index+1),text:cue.text,startTime:cue.start,endTime:cue.end}));
    }
    if(!cues.length)throw Error("Không tìm thấy nội dung phụ đề để đọc.");editorCues=cues;editorVideoId=id;
    const parsed=settings.readingMode==="original"?cues.map((cue,index)=>({...cue,id:String(index+1),voice:cue.voiceEngine===settings.engine?cue.voice:"",voiceEngine:cue.voiceEngine===settings.engine?settings.engine:""})):buildStorySentences(cues);
    if(!parsed.length)throw Error("Không tìm thấy câu phụ đề hợp lệ.");return parsed;
  }
  async function ensureYouTubeCaptionsEnabled(){
    const tracks=playerResponse()?.captions?.playerCaptionsTracklistRenderer?.captionTracks||[];
    if(!tracks.length)return false;
    const player=document.getElementById("movie_player");
    const button=player?.querySelector(".ytp-subtitles-button")||document.querySelector(".ytp-subtitles-button");
    if(button){
      if(button.getAttribute("aria-pressed")!=="true"&&!button.disabled)button.click();
    }else if(player&&typeof player.toggleSubtitles==="function"){
      const selected=typeof player.getOption==="function"?player.getOption("captions","track"):null;
      if(!selected||!selected.languageCode)player.toggleSubtitles();
    }
    // Cho YouTube thời gian bật CC và phát sinh request /api/timedtext.
    await new Promise(resolve=>setTimeout(resolve,350));
    return true;
  }
  async function activate(){
    const token=++loadToken;
    capturedTimedtext=null;
    video=document.querySelector("video.html5-main-video")||document.querySelector("video");
    if(!video)throw Error("Không tìm thấy video YouTube.");
    if(editorVideoId&&editorVideoId!==currentVideoId()){editorCues=[];editorVideoId=null;editorCustomActive=false;clearSubtitleOverlay();}
    ensureSubtitleOverlay();
    status="loading";lastError="";
    await ensureYouTubeCaptionsEnabled();
    if(token!==loadToken)return;
    window.postMessage({source:"tts-subtitle-content",type:"GET_TIMEDTEXT_CACHE"},location.origin);
    const next=await load();if(token!==loadToken)return;
    if(settings.engine==="browser"){
      await new Promise((resolve,reject)=>{
        chrome.runtime.sendMessage({target:"tts-subtitle-youtube",type:"TTS_CLAIM"},response=>{
          const runtimeError=chrome.runtime.lastError;
          if(runtimeError){reject(Error("Không điều phối được Google TTS giữa các tab: "+runtimeError.message));return;}
          if(!response?.ok){reject(Error(response?.error||"Không nhận được quyền sử dụng Google TTS."));return;}
          resolve();
        });
      });
      if(token!==loadToken)return;
    }
    if(engine)engine.destroy();resetPreload();audioCache.clear();sentences=next;
    engine=new window.TTSSubtitleHybridSync({video,sentences,speak,prepare,cancel,resetPreload,pauseSpeech:()=>{if(activeAudio)activeAudio.pause();speechSynthesis.pause();},resumeSpeech:()=>{if(activeAudio)activeAudio.play().catch(()=>{});speechSynthesis.resume();},onStatus:s=>status=s,onError:e=>{status="error";lastError=e.message;console.warn("[TTS Subtitle] VieNeu:",e.message);}});
    if(rateChangeVideo)rateChangeVideo.removeEventListener("ratechange",handleVideoRateChange);rateChangeVideo=video;rateChangeVideo.addEventListener("ratechange",handleVideoRateChange);
    enabled=true;chrome.storage.local.set({enabled:true});ensureSubtitleOverlay();renderSubtitleOverlay();engine.start(video.currentTime);status="reading";
  }
  function deactivate(persist=true){enabled=false;loadToken++;if(rateChangeVideo){rateChangeVideo.removeEventListener("ratechange",handleVideoRateChange);rateChangeVideo=null;}if(engine)engine.stop();resetPreload();audioCache.clear();cancel();if(subtitleOverlay)subtitleOverlay.classList.remove("is-visible");status="stopped";chrome.runtime.sendMessage({target:"tts-subtitle-youtube",type:"TTS_RELEASE"},()=>void chrome.runtime.lastError);if(persist)chrome.storage.local.set({enabled:false});}
  function response(){return{lastError,preloadedAudio:audioCache.size,pendingAudio:audioPending.size,enabled,videoId:currentVideoId(),engine:settings.engine,vieneuVoice:settings.vieneuVoice,vieneuVoices:settings.vieneuVoices,rate:settings.rate,volume:settings.volume,voiceURI:settings.voiceURI,voiceURIs:settings.voiceURIs,rotateVoices:settings.rotateVoices,autoLanguage:settings.autoLanguage,subtitleSourceLanguage:settings.subtitleSourceLanguage,subtitleTargetLanguage:settings.subtitleTargetLanguage,readingMode:settings.readingMode,autoRate:settings.autoRate,textFilters:settings.textFilters,status,voices:voices().map(v=>({name:v.name,lang:v.lang,voiceURI:v.voiceURI}))};}
  chrome.runtime.onMessage.addListener((m,s,send)=>{
    if(m?.target!=="tts-subtitle-youtube")return;
    if(m.type==="TTS_PREEMPT"){deactivate(false);send({stopped:true,reason:"another-tab"});return;}
    if(m.type==="GET_STATE"){ensureCurrentVideoSettings(()=>{const currentVideo=document.querySelector("video.html5-main-video")||document.querySelector("video");send({...response(),videoTitle:document.title.replace(/ - YouTube$/,""),currentTime:currentVideo?.currentTime||0,videoPaused:currentVideo?.paused??true});});return true;}
    if(m.type==="GET_EDITOR_DATA"){getEditorData().then(data=>send(data)).catch(error=>send({error:error.message,videoId:currentVideoId()}));return true;}
    if(m.type==="DOWNLOAD_TIMEDTEXT"){
      (async()=>{
        const id=currentVideoId();
        if(!id)throw Error("Không xác định được video YouTube hiện tại.");
        const tracks=playerResponse()?.captions?.playerCaptionsTracklistRenderer?.captionTracks||[];
        if(!tracks.length)throw Error("Video hiện tại không có track phụ đề từ YouTube.");
        const preferred=(navigator.language||"vi").split("-")[0].toLowerCase();
        const source=settings.subtitleSourceLanguage||"auto";
        const target=settings.subtitleTargetLanguage||"vi";
        const needsTranslation=!!target&&target!=="none";
        const matches=t=>!!t.languageCode&&(source==="auto"||t.languageCode.toLowerCase()===source||t.languageCode.toLowerCase().startsWith(source+"-"));
        const pick=list=>list.find(t=>!needsTranslation||t.isTranslatable!==false)||list[0]||null;
        let selected;
        if(source==="auto"){
          const preferredTracks=tracks.filter(t=>t.languageCode?.toLowerCase().startsWith(preferred));
          const viTracks=tracks.filter(t=>t.languageCode?.toLowerCase().startsWith("vi"));
          selected=pick(preferredTracks)||pick(viTracks)||pick(tracks);
        }else selected=pick(tracks.filter(matches));
        if(!selected)throw Error("Không tìm thấy track phụ đề phù hợp với ngôn ngữ nguồn đã chọn.");
        await ensureYouTubeCaptionsEnabled();
        if(id!==currentVideoId())throw Error("Video đã thay đổi. Hãy thử lại.");
        window.postMessage({source:"tts-subtitle-content",type:"GET_TIMEDTEXT_CACHE"},location.origin);
        let playerUrl="";
        let captured=capturedTimedtext?.pageVideoId===id?capturedTimedtext:null;
        if(!captured){
          try{captured=await waitForTimedtext(selected.languageCode,loadToken);}catch(_){}
        }
        if(id!==currentVideoId())throw Error("Video đã thay đổi. Hãy thử lại.");
        if(captured){
          try{
            const u=new URL(captured.url,location.href);
            if((u.searchParams.get("v")||id)===id&&(u.searchParams.get("lang")||"")===selected.languageCode)playerUrl=u.toString();
          }catch(_){}
        }
        const result=await requestTrackTimedtext(selected,target,selected.languageCode,loadToken,playerUrl);
        if(id!==currentVideoId())throw Error("Video đã thay đổi trong lúc tải phụ đề. Không xuất file để tránh nhầm video.");
        send({ok:true,videoId:id,title:document.title.replace(/ - YouTube$/,""),language:selected.languageCode,targetLanguage:target||"none",url:result.url,body:result.body});
      })().catch(error=>send({error:error.message,videoId:currentVideoId()}));
      return true;
    }
    if(m.type==="SEEK_TO_TIME"){const targetVideo=document.querySelector("video.html5-main-video")||document.querySelector("video");if(!targetVideo){send({error:"Không tìm thấy video."});return;}targetVideo.currentTime=Math.max(0,Number(m.value)||0);const player=document.getElementById("movie_player");const playResult=targetVideo.play();if(playResult&&typeof playResult.catch==="function")playResult.catch(()=>{if(player&&typeof player.playVideo==="function")player.playVideo();});else if(player&&typeof player.playVideo==="function")player.playVideo();send({ok:true,currentTime:targetVideo.currentTime});return;}
    if(m.type==="PAUSE_VIDEO"){const targetVideo=document.querySelector("video.html5-main-video")||document.querySelector("video");if(!targetVideo){send({error:"Không tìm thấy video."});return;}targetVideo.pause();send({ok:true,videoPaused:true,currentTime:targetVideo.currentTime});return;}
    if(m.type==="SAVE_EDITOR_DATA"){const id=currentVideoId();if(!id||m.videoId!==id){send({error:"Video đã thay đổi. Hãy tải lại Editor trước khi lưu."});return;}const cues=normalizeEditorCues(m.cues);if(!cues.length){send({error:"Bản biên tập cần có ít nhất một đoạn phụ đề hợp lệ."});return;}const key=editorKey(id),doc={version:2,videoId:id,updatedAt:Date.now(),cues};chrome.storage.local.set({[key]:doc},()=>{if(chrome.runtime.lastError){send({error:"Không lưu được: "+chrome.runtime.lastError.message});return;}editorCues=cues;editorVideoId=id;editorCustomActive=true;ensureSubtitleOverlay();renderSubtitleOverlay();if(enabled)activate().then(()=>send({ok:true,cues})).catch(error=>send({error:error.message}));else send({ok:true,cues});});return true;}
    if(m.type==="RESET_EDITOR_DATA"){const id=currentVideoId();if(!id||m.videoId!==id){send({error:"Video đã thay đổi. Hãy tải lại Editor."});return;}chrome.storage.local.remove(editorKey(id),()=>{if(chrome.runtime.lastError){send({error:chrome.runtime.lastError.message});return;}editorCues=[];editorVideoId=null;editorCustomActive=false;if(enabled)activate().then(()=>send({ok:true})).catch(error=>send({error:error.message}));else{clearSubtitleOverlay();send({ok:true});}});return true;}
    if(m.type==="SET_ENABLED"){if(m.value)activate().then(()=>send({enabled:true})).catch(e=>{status="error";send({error:e.message});});else{deactivate();send({enabled:false});}return true;}
    if(m.type==="STOP"){deactivate();send({stopped:true});return;}
    if(m.type==="SET_TEXT_FILTERS"){const filters=m.value&&typeof m.value==="object"?m.value:DEFAULTS.textFilters;saveVideoSettings({textFilters:filters},result=>{if(result.error){send(result);return;}settings.textFilters=filters;if(enabled){resetPreload();audioCache.clear();activate().then(()=>send({ok:true})).catch(error=>send({error:error.message}));}else send({ok:true});});return true;}
    if(m.type==="SET_ENGINE"){
      if(!["browser","vieneu","vieneu-gpu"].includes(m.value)){send({error:"TTS engine không hợp lệ."});return;}
      if(settings.engine==="browser"&&m.value!=="browser")chrome.runtime.sendMessage({target:"tts-subtitle-youtube",type:"TTS_RELEASE"},()=>void chrome.runtime.lastError);
      saveVideoSettings({engine:m.value},result=>{if(result.error){send(result);return;}lastError="";resetPreload();audioCache.clear();if(enabled)activate().then(()=>send({engine:settings.engine})).catch(e=>send({error:e.message}));else send({engine:settings.engine});});
      return true;
    }
    if(m.type==="SET_VIENEU_VOICES"){
      const selected = Array.isArray(m.value) ? [...new Set(m.value.map(v => String(v).trim()).filter(Boolean))] : [];
      if (!selected.length) { send({error:"Hãy chọn ít nhất một giọng VieNeu."}); return; }
      settings.vieneuVoices = selected;
      settings.vieneuVoice = selected[0];
      rotationIndex = 0; lastError = ""; resetPreload(); audioCache.clear();
      saveVideoSettings({vieneuVoices:selected,vieneuVoice:selected[0]},result=>{if(result.error){send(result);return;}if(enabled&&isVieNeuEngine(settings.engine))activate().then(()=>send({vieneuVoices:selected})).catch(error=>send({error:error.message}));else send({vieneuVoices:selected});});
      return true;
    }
    if(m.type==="SET_VIENEU_VOICE"){
      const voice=String(m.value||"Pham Tuyen").trim()||"Pham Tuyen";
      settings.vieneuVoice=voice;settings.vieneuVoices=[voice];
      lastError="";resetPreload();audioCache.clear();saveVideoSettings({vieneuVoice:voice,vieneuVoices:[voice]},result=>send(result.error?result:{vieneuVoice:voice,vieneuVoices:[voice]}));return;
    }
    if(m.type==="SET_READING_MODE"){
      if(!["original","story"].includes(m.value)){send({error:"Kiểu đọc không hợp lệ."});return;}
      const wasEnabled=enabled;
      settings.readingMode=m.value;
      saveVideoSettings({readingMode:settings.readingMode},result=>{if(result.error){send(result);return;}if(wasEnabled)activate().then(()=>send({readingMode:settings.readingMode,enabled:true})).catch(e=>send({error:e.message}));else send({readingMode:settings.readingMode,enabled:false});});
      return true;
    }
    if(m.type==="SET_SUBTITLE_SOURCE_LANGUAGE"||m.type==="SET_SUBTITLE_TARGET_LANGUAGE"){
      const key=m.type==="SET_SUBTITLE_SOURCE_LANGUAGE"?"subtitleSourceLanguage":"subtitleTargetLanguage";
      const allowed=key==="subtitleSourceLanguage"?["auto","en","vi","ja","ko","zh","ms","id","th","fr","de","es","ru"]:["none","en","vi","ja","ko","zh","ms","id","th","fr","de","es","ru"];
      if(!allowed.includes(m.value)){send({error:"Ngôn ngữ phụ đề không hợp lệ."});return;}
      const wasEnabled=enabled;
      saveVideoSettings({[key]:m.value},result=>{
        if(result.error){send(result);return;}
        if(wasEnabled)activate().then(()=>send({[key]:m.value,enabled:true})).catch(error=>send({error:error.message}));
        else send({[key]:m.value,enabled:false});
      });
      return;
    }
    if(m.type==="SET_AUTO_RATE"){const value=!!m.value;saveVideoSettings({autoRate:value},result=>{if(result.error){send(result);return;}settings.autoRate=value;if(activeAudio&&activeAudioItem)activeAudio.playbackRate=effectiveSpeechRate(activeAudioItem);send({autoRate:value});});return true;}
    const key={SET_RATE:"rate",SET_VOLUME:"volume",SET_VOICES:"voiceURIs",SET_ROTATE:"rotateVoices",SET_AUTO_LANGUAGE:"autoLanguage"}[m.type];
    if(key){settings[key]=m.value;if(key==="rate")settings.rate=Math.max(.5,Math.min(2,Number(m.value)||1));if(key==="volume")settings.volume=Math.max(0,Math.min(1,Number(m.value)||0));if(key==="voiceURIs")rotationIndex=0;if(key==="rate"&&activeAudio&&activeAudioItem)activeAudio.playbackRate=effectiveSpeechRate(activeAudioItem);saveVideoSettings({[key]:settings[key]},result=>send(result.error?result:{[key]:settings[key]}));if(engine&&key==="volume"&&utterance){}}
    return true;
  });
  speechSynthesis.onvoiceschanged=()=>{};
  let resumeAfterNavigation=false;
  chrome.storage.local.get(DEFAULTS,stored=>{settings={...DEFAULTS,...stored};if(!Array.isArray(settings.vieneuVoices)||!settings.vieneuVoices.length)settings.vieneuVoices=[settings.vieneuVoice||"Pham Tuyen"];enabled=false;loadVideoSettings(currentVideoId());});
  document.addEventListener("yt-navigate-start",()=>{
    resumeAfterNavigation=enabled;
    if(rateChangeVideo){rateChangeVideo.removeEventListener("ratechange",handleVideoRateChange);rateChangeVideo=null;}
    if(enabled){loadToken++;if(engine){engine.destroy();engine=null;}resetPreload();audioCache.clear();cancel();sentences=[];track=null;clearSubtitleOverlay();video=null;status="loading";}
    capturedTimedtext=null;editorCues=[];editorVideoId=null;editorCustomActive=false;
  });
  document.addEventListener("yt-navigate-finish",()=>{
    const shouldResume=resumeAfterNavigation;resumeAfterNavigation=false;
    loadVideoSettings(currentVideoId(),()=>{if(shouldResume)activate().catch(e=>{if(status!=="stopped"){status="error";lastError=e.message;console.warn("[TTS Subtitle]",e.message);}});});
  });
})();