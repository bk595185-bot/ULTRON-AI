// Optional secure cloud gateway. Keep provider API keys on the server, never in the APK.
require("dotenv").config();
const express=require("express");
const helmet=require("helmet");
const cors=require("cors");
const app=express();
app.use(helmet({contentSecurityPolicy:false}));
app.use(cors({origin:process.env.ALLOWED_ORIGIN||false}));
app.use(express.json({limit:"1mb"}));
const PORT=process.env.PORT||8787;
app.get("/health",(req,res)=>res.json({ok:true,service:"ULTRON gateway"}));
app.post("/api/chat",async(req,res)=>{
  try{
    const {provider="openai",model,message,history=[]}=req.body||{};
    if(typeof message!=="string"||!message.trim())return res.status(400).json({error:"message required"});
    const messages=[{role:"system",content:"You are ULTRON, a helpful, safe Hindi-English personal AI assistant."},...history.filter(x=>["user","assistant"].includes(x.role)).slice(-12),{role:"user",content:message}];
    let reply="";
    if(provider==="openai"){
      if(!process.env.OPENAI_API_KEY)throw Error("OPENAI_API_KEY is not configured");
      const r=await fetch("https://api.openai.com/v1/chat/completions",{method:"POST",headers:{"Authorization":"Bearer "+process.env.OPENAI_API_KEY,"Content-Type":"application/json"},body:JSON.stringify({model:model||process.env.OPENAI_MODEL||"gpt-4.1-mini",messages})});
      const d=await r.json();if(!r.ok)throw Error(d.error?.message||"OpenAI request failed");reply=d.choices?.[0]?.message?.content||"";
    }else if(provider==="gemini"){
      if(!process.env.GEMINI_API_KEY)throw Error("GEMINI_API_KEY is not configured");
      const prompt=messages.map(m=>m.role+": "+m.content).join("\\n");
      const m=model||process.env.GEMINI_MODEL||"gemini-2.5-flash";
      const r=await fetch("https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(m)+":generateContent?key="+encodeURIComponent(process.env.GEMINI_API_KEY),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({contents:[{parts:[{text:prompt}]}]})});
      const d=await r.json();if(!r.ok)throw Error(d.error?.message||"Gemini request failed");reply=d.candidates?.[0]?.content?.parts?.map(p=>p.text||"").join("")||"";
    }else if(provider==="anthropic"){
      if(!process.env.ANTHROPIC_API_KEY)throw Error("ANTHROPIC_API_KEY is not configured");
      const sys=messages.find(m=>m.role==="system")?.content||"You are ULTRON.";
      const r=await fetch("https://api.anthropic.com/v1/messages",{method:"POST",headers:{"x-api-key":process.env.ANTHROPIC_API_KEY,"anthropic-version":"2023-06-01","content-type":"application/json"},body:JSON.stringify({model:model||process.env.ANTHROPIC_MODEL||"claude-3-5-haiku-latest",max_tokens:1200,system:sys,messages:messages.filter(m=>m.role!=="system")})});
      const d=await r.json();if(!r.ok)throw Error(d.error?.message||"Anthropic request failed");reply=d.content?.map(p=>p.text||"").join("")||"";
    }else if(provider==="openai-compatible"){
      if(!process.env.COMPAT_API_KEY||!process.env.COMPAT_BASE_URL)throw Error("COMPAT_API_KEY and COMPAT_BASE_URL are required");
      const r=await fetch(process.env.COMPAT_BASE_URL.replace(/\/$/,"")+"/chat/completions",{method:"POST",headers:{"Authorization":"Bearer "+process.env.COMPAT_API_KEY,"Content-Type":"application/json"},body:JSON.stringify({model:model||process.env.COMPAT_MODEL,messages})});
      const d=await r.json();if(!r.ok)throw Error(d.error?.message||"Compatible provider failed");reply=d.choices?.[0]?.message?.content||"";
    }else return res.status(400).json({error:"Unsupported provider"});
    res.json({reply});
  }catch(e){res.status(502).json({error:e.message||"Provider error"});}
});
app.listen(PORT,()=>console.log("ULTRON gateway listening on "+PORT));
