const $=id=>document.getElementById(id);
const defaults={mode:"auto",provider:"openai",backendUrl:"",localUrl:"http://127.0.0.1:8080/v1",modelName:""};
let cfg={...defaults,...JSON.parse(localStorage.getItem("ultron.settings")||"{}")};
let history=JSON.parse(localStorage.getItem("ultron.history")||"[]");
const chat=$("chat");
function save(){localStorage.setItem("ultron.settings",JSON.stringify(cfg));localStorage.setItem("ultron.history",JSON.stringify(history.slice(-100)));}
function add(role,content,saveIt=true){const welcome=chat.querySelector(".welcome");if(welcome)welcome.remove();const el=document.createElement("div");el.className="msg "+role;const meta=document.createElement("div");meta.className="meta";meta.textContent=role==="user"?"YOU":"ULTRON";const body=document.createElement("div");body.textContent=content;el.append(meta,body);chat.append(el);chat.scrollTop=chat.scrollHeight;if(saveIt){history.push({role,content});save();}}
function setStatus(label,provider,online=false){$("modeLabel").textContent=label;$("providerLabel").textContent=provider;$("statusDot").style.background=online?"#4bd58a":"#e5aa45";}
function localAnswer(q){const s=q.toLowerCase();if(/what time|time is it|समय|kitne baje/.test(s))return "Abhi ka local time: "+new Date().toLocaleTimeString();if(/today|date|तारीख|aaj/.test(s))return "Aaj ki date: "+new Date().toLocaleDateString();if(/who are you|introduce|tum kaun|your name/.test(s))return "Main ULTRON hoon — tumhara hybrid personal AI assistant. Online AI configure hone par advanced answers, aur local engine connect hone par offline AI chat kar sakta hoon.";if(/offline|without internet/.test(s))return "Offline mode mein local commands aur saved chat history available hain. Full offline AI ke liye Android-compatible local model runtime ko install karke Settings mein uska OpenAI-compatible endpoint set karna hoga.";if(/calculate|plus|multiply|times/.test(s)){const m=s.match(/(-?\\d+(?:\\.\\d+)?)\\s*(?:\\+|plus|\\*|times|multiply|x|minus|-)\\s*(-?\\d+(?:\\.\\d+)?)/);if(m){let a=+m[1],b=+m[2];return "Result: "+(s.includes("+")||s.includes("plus")?a+b:s.includes("*")||s.includes("times")||s.includes("multiply")||s.includes("x")?a*b:a-b)}}return "Main abhi local tools mode mein hoon. Advanced AI ke liye Settings mein local model endpoint ya secure online backend configure karo. Main bina configured model ke AI answer ka natak nahi karunga."}
async function ask(q){
  add("user",q);
  $("message").value="";
  $("sendBtn").disabled=true;
  const mode=cfg.mode;
  try {
    if(mode!=="local" && cfg.backendUrl){
      try {
        const r=await fetch(cfg.backendUrl.replace(/\/$/,"")+"/api/chat",{
          method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({provider:cfg.provider,model:cfg.modelName,message:q,history:history.slice(0,-1).slice(-12)})
        });
        if(!r.ok) throw Error("Cloud backend returned "+r.status);
        const d=await r.json();
        if(!d.reply) throw Error("Empty response");
        add("assistant",d.reply);
        speak(d.reply);
        setStatus("ONLINE AI",cfg.provider.toUpperCase(),true);
        return;
      } catch(e) {
        if(mode==="cloud"){
          add("assistant","Online AI connect nahi hua: "+e.message);
          return;
        }
      }
    }
    if(mode!=="cloud" && cfg.localUrl){
      try {
        const base=cfg.localUrl.replace(/\/$/,"");
        const r=await fetch(base+"/chat/completions",{
          method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({
            model:cfg.modelName||"local-model",
            messages:[
              {role:"system",content:"You are ULTRON, a helpful Hindi-English personal assistant."},
              ...history.slice(0,-1).slice(-12).map(x=>({role:x.role==="assistant"?"assistant":"user",content:x.content})),
              {role:"user",content:q}
            ],
            temperature:.7
          })
        });
        if(!r.ok) throw Error("Local engine returned "+r.status);
        const d=await r.json();
        const reply=d.choices?.[0]?.message?.content;
        if(!reply) throw Error("No local response");
        add("assistant",reply);
        speak(reply);
        setStatus("OFFLINE AI","Local model",false);
        return;
      } catch(e) {
        if(mode==="local"){
          add("assistant","Local AI connect nahi hua: "+e.message+" — endpoint aur local model runtime check karo.");
          return;
        }
      }
    }
    if(mode==="cloud"){
      add("assistant","Online mode selected hai, lekin secure backend URL configured nahi hai. Settings mein backend URL add karo.");
      return;
    }
    add("assistant",localAnswer(q));
    setStatus("LOCAL TOOLS","On-device commands",false);
  } finally {
    $("sendBtn").disabled=false;
  }
}
$("sendBtn").onclick=()=>{const q=$("message").value.trim();if(q)ask(q)};$("message").addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();$("sendBtn").click();}});
document.querySelectorAll("[data-prompt]").forEach(b=>b.onclick=()=>ask(b.dataset.prompt));
$("settingsOpen").onclick=()=>{ $("modeSelect").value=cfg.mode;$("providerSelect").value=cfg.provider;$("backendUrl").value=cfg.backendUrl;$("localUrl").value=cfg.localUrl;$("modelName").value=cfg.modelName;$("settings").showModal();};
$("settingsClose").onclick=()=>$("settings").close();
$("saveSettings").onclick=()=>{cfg={mode:$("modeSelect").value,provider:$("providerSelect").value,backendUrl:$("backendUrl").value.trim(),localUrl:$("localUrl").value.trim(),modelName:$("modelName").value.trim()};save();$("settings").close();setStatus(cfg.mode==="cloud"?"ONLINE SELECTED":cfg.mode==="local"?"OFFLINE SELECTED":"AUTO MODE",cfg.provider.toUpperCase(),false);};
$("testConnection").onclick=async()=>{const url=$("backendUrl").value.trim().replace(/\/$/,"");const provider=$("providerSelect").value;const out=$("connectionResult");if(!url){out.textContent="Pehle deployed HTTPS backend URL enter karo.";return;}out.textContent="Testing secure AI gateway...";$("testConnection").disabled=true;try{const r=await fetch(url+"/api/test",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({provider,model:$("modelName").value.trim()})});const d=await r.json();if(!r.ok||!d.ok)throw Error(d.error||"Connection test failed");out.textContent="✓ "+d.reply; }catch(e){out.textContent="Connection failed: "+e.message;}finally{$("testConnection").disabled=false;}};
$("clearHistory").onclick=()=>{history=[];save();chat.innerHTML='<div class="welcome"><div class="orb"><span>U</span></div><h2>History cleared.</h2><p>ULTRON is ready.</p></div>';};
if(history.length){chat.querySelector(".welcome")?.remove();history.forEach(x=>add(x.role,x.content,false));}
setStatus(cfg.mode==="cloud"?"ONLINE SELECTED":cfg.mode==="local"?"OFFLINE SELECTED":"AUTO MODE",cfg.provider.toUpperCase(),false);
const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
$("micBtn").onclick=()=>{if(!SR){add("assistant","Is browser/device par speech recognition supported nahi hai. Keyboard se message bhejo.");return;}const rec=new SR();rec.lang="hi-IN";rec.interimResults=false;rec.onresult=e=>{$("message").value=e.results[0][0].transcript;};rec.onerror=()=>add("assistant","Voice input unavailable. Android speech recognition permission/service check karo.");rec.start();};
function speak(text){if(!("speechSynthesis"in window))return;const u=new SpeechSynthesisUtterance(text);u.lang="hi-IN";u.rate=.9;u.pitch=.72;speechSynthesis.speak(u);}
