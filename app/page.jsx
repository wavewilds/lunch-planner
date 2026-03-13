"use client";
import { useState, useEffect, useRef, useCallback } from "react";

// ─── Constants ────────────────────────────────────────────────────────────────
const WEEKDAYS = ["周一", "周二", "周三", "周四", "周五"];
const WEEKDAY_SUB = ["MON", "TUE", "WED", "THU", "FRI"];
const CATEGORIES = ["肉菜", "素菜", "汤"];
const CAT_ICON = { "肉菜": "🥩", "素菜": "🥦", "汤": "🍲" };
const CAT = {
  "肉菜": { pill:"#FFF0E8", border:"#F48060", text:"#A83010", stripe:"#F48060" },
  "素菜": { pill:"#EDFAED", border:"#52B256", text:"#1A6020", stripe:"#52B256" },
  "汤":   { pill:"#E8F4FF", border:"#4A9FE0", text:"#0A5490", stripe:"#4A9FE0" },
};
const SHELF = { 1:"当天用", 2:"可放2天", 3:"可放3天+" };

const DEFAULT_DISHES = [
  { id:"d1",  name:"红烧肉",    category:"肉菜", ingredients:["五花肉"],         shelfLife:3 },
  { id:"d2",  name:"清蒸鱼",    category:"肉菜", ingredients:["鲈鱼"],           shelfLife:1 },
  { id:"d3",  name:"宫保鸡丁",  category:"肉菜", ingredients:["鸡胸肉","花生"],  shelfLife:2 },
  { id:"d4",  name:"土豆炖牛肉",category:"肉菜", ingredients:["牛肉","土豆"],    shelfLife:3 },
  { id:"d5",  name:"虾仁豆腐",  category:"肉菜", ingredients:["虾仁","豆腐"],    shelfLife:1 },
  { id:"d6",  name:"番茄炒蛋",  category:"素菜", ingredients:["番茄","鸡蛋"],    shelfLife:2 },
  { id:"d7",  name:"炒时蔬",    category:"素菜", ingredients:["青菜"],           shelfLife:1 },
  { id:"d8",  name:"蒜蓉西兰花",category:"素菜", ingredients:["西兰花","大蒜"],  shelfLife:2 },
  { id:"d9",  name:"冬瓜排骨汤",category:"汤",   ingredients:["冬瓜","排骨"],    shelfLife:2 },
  { id:"d10", name:"番茄蛋花汤",category:"汤",   ingredients:["番茄","鸡蛋"],    shelfLife:1 },
];

function uid() { return `${Date.now()}-${Math.random().toString(36).slice(2,6)}`; }

function getWeekRange() {
  const now = new Date(), day = now.getDay();
  const mon = new Date(now); mon.setDate(now.getDate() - (day===0?6:day-1));
  const fri = new Date(mon); fri.setDate(mon.getDate()+4);
  const f = d => `${d.getMonth()+1}月${d.getDate()}日`;
  return `${f(mon)} — ${f(fri)}`;
}

// ─── Core logic ───────────────────────────────────────────────────────────────
function generateMenu(dishes, mode, inventory) {
  const invN = inventory.map(i => i.name.toLowerCase());
  const hasI = d => d.ingredients.some(g => invN.some(n => g.toLowerCase().includes(n) || n.includes(g.toLowerCase())));
  const pool = cat => {
    const all = dishes.filter(d => d.category===cat);
    return [...all.filter(hasI), ...all.filter(d=>!hasI(d))].sort(()=>Math.random()-.5);
  };
  const M=pool("肉菜"), V=pool("素菜"), S=pool("汤");
  if (!M.length || !V.length) return null;
  const menu = {};
  WEEKDAYS.forEach((day,i) => {
    if (mode==="2肉1素") menu[day]=[M[(i*2)%M.length],M[(i*2+1)%M.length],V[i%V.length]];
    else menu[day]=[M[i%M.length],V[i%V.length],S.length?S[i%S.length]:V[(i+1)%V.length]];
  });
  return menu;
}

function generateShopping(menu, inventory) {
  const invN = inventory.map(i=>i.name.toLowerCase());
  const ok = g => invN.some(n=>g.toLowerCase().includes(n)||n.includes(g.toLowerCase()));
  const map = {};
  WEEKDAYS.forEach((day,di)=>{
    (menu[day]||[]).forEach(dish=>{
      if(!dish) return;
      dish.ingredients.forEach(g=>{
        if(ok(g)) return;
        if(!map[g]) map[g]={min:di,max:di,shelf:dish.shelfLife};
        else { map[g].max=Math.max(map[g].max,di); map[g].shelf=Math.min(map[g].shelf,dish.shelfLife); }
      });
    });
  });
  const b1=[], b2=[];
  Object.entries(map).forEach(([g,{min,max,shelf}])=>{
    const note = shelf===1?"易坏，当天用":"";
    const early=min<=2, late=max>2, keep=shelf>=(2-min+1);
    if(early&&late&&!keep){b1.push({name:g,note});b2.push({name:g,note});}
    else if(early&&late&&keep) b1.push({name:g,note:""});
    else if(early) b1.push({name:g,note});
    else b2.push({name:g,note});
  });
  return { b1, b2, day1:"周一", day2:b2.some(i=>i.note)?"周四":"周三" };
}

// ─── Storage ──────────────────────────────────────────────────────────────────
async function sv(key,val,shared=false){try{await window.storage.set(key,JSON.stringify(val),shared);}catch{}}
async function ld(key,fb,shared=false){try{const r=await window.storage.get(key,shared);return r?JSON.parse(r.value):fb;}catch{return fb;}}

// Simple hash (not cryptographic, but sufficient for this use case)
function hashPwd(s){let h=0;for(let i=0;i<s.length;i++){h=Math.imul(31,h)+s.charCodeAt(i)|0;}return h.toString(36);}

// ══════════════════════════════════════════════════════════════════════════════
// PASSWORD SETUP (first time)
// ══════════════════════════════════════════════════════════════════════════════
function PasswordSetup({ onDone, onBack }) {
  const [step, setStep] = useState(1); // 1=set, 2=confirm
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const [err, setErr] = useState("");
  const [show1, setShow1] = useState(false);
  const [show2, setShow2] = useState(false);

  const next = () => {
    if (p1.length < 4) { setErr("密码至少4位"); return; }
    setErr(""); setStep(2);
  };
  const confirm = async () => {
    if (p1 !== p2) { setErr("两次输入不一致，请重新确认"); setP2(""); return; }
    await sv("mp_pwdhash", hashPwd(p1));
    await sv("mp_lockout", { attempts: 0, lockedUntil: null });
    onDone();
  };

  return (
    <div style={PWS.root}>
      <div style={PWS.bg}/>
      <div style={PWS.box}>
        <button onClick={onBack} style={PWS.topBackBtn}>← 返回</button>
        <div style={PWS.icon}>🔐</div>
        <div style={PWS.title}>设置规划模式密码</div>
        <div style={PWS.sub}>{step===1 ? "首次使用，请为规划模式设置一个密码" : "再输入一次确认密码"}</div>

        {step===1 ? (
          <>
            <div style={PWS.inputWrap}>
              <input
                type={show1?"text":"password"}
                placeholder="请输入密码（至少4位）"
                value={p1}
                onChange={e=>{setP1(e.target.value);setErr("");}}
                onKeyDown={e=>e.key==="Enter"&&next()}
                style={PWS.inp}
                autoFocus
              />
              <button onClick={()=>setShow1(s=>!s)} style={PWS.eyeBtn}>{show1?"🙈":"👁"}</button>
            </div>
            {err && <div style={PWS.err}>{err}</div>}
            <button onClick={next} style={PWS.btn}>下一步 →</button>
          </>
        ) : (
          <>
            <div style={PWS.inputWrap}>
              <input
                type={show2?"text":"password"}
                placeholder="再次输入密码"
                value={p2}
                onChange={e=>{setP2(e.target.value);setErr("");}}
                onKeyDown={e=>e.key==="Enter"&&confirm()}
                style={PWS.inp}
                autoFocus
              />
              <button onClick={()=>setShow2(s=>!s)} style={PWS.eyeBtn}>{show2?"🙈":"👁"}</button>
            </div>
            {err && <div style={PWS.err}>{err}</div>}
            <div style={{display:"flex",gap:10}}>
              <button onClick={()=>{setStep(1);setP2("");setErr("");}} style={PWS.backBtn}>← 返回</button>
              <button onClick={confirm} style={PWS.btn}>确认设置 ✓</button>
            </div>
          </>
        )}
        <div style={PWS.hint}>密码仅存在此设备，忘记密码可在设置中重置</div>
      </div>
    </div>
  );
}

const PWS = {
  root:{minHeight:"100vh",background:"#FDF8F0",display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"'Noto Serif SC','Songti SC',Georgia,serif",position:"relative",overflow:"hidden"},
  bg:{position:"fixed",inset:0,background:"radial-gradient(ellipse at 30% 30%,#FFE8D4,transparent 60%),radial-gradient(ellipse at 70% 70%,#E8F4D4,transparent 60%)",pointerEvents:"none"},
  box:{background:"white",borderRadius:24,padding:"24px 36px 40px",maxWidth:380,width:"100%",boxShadow:"0 8px 40px rgba(0,0,0,0.12)",border:"1px solid #F0E8DC",position:"relative",zIndex:1,textAlign:"center"},
  topBackBtn:{display:"block",textAlign:"left",background:"none",border:"none",color:"#B4A494",fontSize:13,cursor:"pointer",fontFamily:"inherit",padding:"0 0 20px",letterSpacing:"0.04em",width:"100%"},
  icon:{fontSize:48,marginBottom:16},
  title:{fontSize:22,fontWeight:800,color:"#2C1A0E",marginBottom:8,letterSpacing:"0.04em"},
  sub:{fontSize:13,color:"#9C8874",marginBottom:24,lineHeight:1.6},
  inputWrap:{position:"relative",marginBottom:12},
  inp:{width:"100%",padding:"12px 44px 12px 16px",border:"2px solid #E0D4C4",borderRadius:12,fontSize:15,fontFamily:"inherit",color:"#3D2B1A",background:"#FFFDF8",outline:"none",boxSizing:"border-box",transition:"border-color 0.2s"},
  eyeBtn:{position:"absolute",right:12,top:"50%",transform:"translateY(-50%)",border:"none",background:"transparent",fontSize:18,cursor:"pointer",padding:0,lineHeight:1},
  err:{fontSize:12,color:"#E05020",background:"#FFF0E8",borderRadius:8,padding:"6px 12px",marginBottom:12,textAlign:"left"},
  btn:{width:"100%",padding:"12px",borderRadius:12,background:"linear-gradient(135deg,#F4845F,#E05020)",color:"white",border:"none",fontSize:15,fontWeight:700,cursor:"pointer",fontFamily:"inherit",boxShadow:"0 4px 14px rgba(224,80,32,0.35)",marginBottom:8},
  backBtn:{flex:1,padding:"12px",borderRadius:12,background:"white",color:"#6A5A4A",border:"1.5px solid #E0D4C4",fontSize:14,cursor:"pointer",fontFamily:"inherit"},
  hint:{fontSize:11,color:"#C4B4A4",marginTop:8,lineHeight:1.6},
};

// ══════════════════════════════════════════════════════════════════════════════
// PASSWORD LOGIN
// ══════════════════════════════════════════════════════════════════════════════
const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 10 * 60 * 1000; // 10 minutes

function PasswordLogin({ onSuccess, onBack }) {
  const [pwd, setPwd]         = useState("");
  const [err, setErr]         = useState("");
  const [show, setShow]       = useState(false);
  const [attempts, setAttempts] = useState(0);
  const [lockedUntil, setLockedUntil] = useState(null);
  const [now, setNow]         = useState(Date.now());

  useEffect(()=>{
    ld("mp_lockout",{attempts:0,lockedUntil:null}).then(lo=>{
      setAttempts(lo.attempts||0);
      setLockedUntil(lo.lockedUntil||null);
    });
    const t = setInterval(()=>setNow(Date.now()),1000);
    return ()=>clearInterval(t);
  },[]);

  const isLocked = lockedUntil && now < lockedUntil;
  const remaining = isLocked ? Math.ceil((lockedUntil - now)/1000) : 0;
  const mins = Math.floor(remaining/60);
  const secs = remaining%60;

  const tryLogin = async () => {
    if (isLocked) return;
    const hash = await ld("mp_pwdhash","");
    if (hashPwd(pwd) === hash) {
      await sv("mp_lockout",{attempts:0,lockedUntil:null});
      onSuccess();
    } else {
      const newAttempts = attempts + 1;
      const remaining2 = MAX_ATTEMPTS - newAttempts;
      if (newAttempts >= MAX_ATTEMPTS) {
        const until = Date.now() + LOCKOUT_MS;
        setLockedUntil(until);
        setAttempts(newAttempts);
        await sv("mp_lockout",{attempts:newAttempts,lockedUntil:until});
        setErr("密码错误次数过多，已锁定10分钟，请联系主人");
      } else {
        setAttempts(newAttempts);
        await sv("mp_lockout",{attempts:newAttempts,lockedUntil:null});
        setErr(`密码错误，还可尝试 ${remaining2} 次`);
      }
      setPwd("");
    }
  };

  return (
    <div style={PWS.root}>
      <div style={PWS.bg}/>
      <div style={PWS.box}>
        <button onClick={onBack} style={PWS.topBackBtn}>← 返回</button>
        <div style={PWS.icon}>{isLocked ? "🔒" : "🔑"}</div>
        <div style={PWS.title}>规划模式</div>
        <div style={PWS.sub}>请输入密码进入</div>

        {isLocked ? (
          <div style={{...PWL.lockBox}}>
            <div style={PWL.lockTitle}>已暂时锁定</div>
            <div style={PWL.timer}>{mins}:{secs.toString().padStart(2,"0")}</div>
            <div style={PWL.lockSub}>密码输错次数过多<br/>请联系主人或等待解锁</div>
          </div>
        ) : (
          <>
            <div style={PWS.inputWrap}>
              <input
                type={show?"text":"password"}
                placeholder="输入密码"
                value={pwd}
                onChange={e=>{setPwd(e.target.value);setErr("");}}
                onKeyDown={e=>e.key==="Enter"&&tryLogin()}
                style={{...PWS.inp,...(err?{borderColor:"#F48060"}:{})}}
                autoFocus
                disabled={isLocked}
              />
              <button onClick={()=>setShow(s=>!s)} style={PWS.eyeBtn}>{show?"🙈":"👁"}</button>
            </div>
            {err && <div style={PWS.err}>{err}</div>}
            {attempts>0&&!err&&<div style={PWL.attemptsNote}>已失败 {attempts}/{MAX_ATTEMPTS} 次</div>}
            <button onClick={tryLogin} style={PWS.btn}>进入 →</button>
          </>
        )}
      </div>
    </div>
  );
}

const PWL = {
  lockBox:{background:"#FFF8F0",borderRadius:16,padding:"20px 16px",marginBottom:16,border:"1px solid #F4C090"},
  lockTitle:{fontSize:14,fontWeight:700,color:"#C05010",marginBottom:8},
  timer:{fontSize:36,fontWeight:800,color:"#E05020",fontVariantNumeric:"tabular-nums",letterSpacing:"0.05em",marginBottom:8},
  lockSub:{fontSize:12,color:"#9C8874",lineHeight:1.7},
  attemptsNote:{fontSize:11,color:"#C4A880",marginBottom:10},
  backLink:{background:"none",border:"none",color:"#C4B4A4",fontSize:12,cursor:"pointer",fontFamily:"inherit",marginTop:4,textDecoration:"underline"},
};

// ══════════════════════════════════════════════════════════════════════════════
// LANDING PAGE
// ══════════════════════════════════════════════════════════════════════════════
function Landing({ onSelect }) {
  const [hov, setHov] = useState(null);

  return (
    <div style={LS.root}>
      {/* background texture */}
      <div style={LS.bg}/>
      <div style={LS.grain}/>

      {/* floating food emojis */}
      {["🥩","🥦","🍲","🧅","🫚","🍋"].map((e,i)=>(
        <div key={i} style={{...LS.floatEmoji,
          top:`${[12,68,22,78,8,60][i]}%`,
          left:`${[8,88,92,5,55,48][i]}%`,
          animationDelay:`${i*0.7}s`,
          fontSize:`${[22,18,26,16,20,18][i]}px`,
          opacity:0.18,
        }}>{e}</div>
      ))}

      <div style={LS.center}>
        {/* Logo */}
        <div style={LS.logoWrap}>
          <div style={LS.logoEmoji}>🍱</div>
          <div style={LS.logoShadow}/>
        </div>
        <h1 style={LS.title}>午餐管家</h1>
        <p style={LS.sub}>请选择你的身份进入</p>

        {/* Cards */}
        <div style={LS.cards}>
          {/* Planner card */}
          <div
            style={{...LS.card, ...LS.cardPlanner, ...(hov==="planner"?LS.cardHov:{})}}
            onMouseEnter={()=>setHov("planner")}
            onMouseLeave={()=>setHov(null)}
            onClick={()=>onSelect("planner")}
          >
            <div style={LS.cardTopPlanner}/>
            <div style={LS.cardEmoji}>👩‍💻</div>
            <div style={LS.cardTitle}>规划模式</div>
            <div style={LS.cardDesc}>安排每周菜单<br/>管理菜品和库存<br/>生成买菜清单</div>
            <div style={{...LS.cardBtn, ...LS.cardBtnPlanner}}>进入 →</div>
          </div>

          {/* Cook card */}
          <div
            style={{...LS.card, ...LS.cardCook, ...(hov==="cook"?LS.cardHovCook:{})}}
            onMouseEnter={()=>setHov("cook")}
            onMouseLeave={()=>setHov(null)}
            onClick={()=>onSelect("cook")}
          >
            <div style={LS.cardTopCook}/>
            <div style={LS.cardEmoji}>👩‍🍳</div>
            <div style={LS.cardTitle}>做菜模式</div>
            <div style={LS.cardDesc}>查看本周菜单<br/>一目了然<br/>今日高亮提示</div>
            <div style={{...LS.cardBtn, ...LS.cardBtnCook}}>进入 →</div>
          </div>
        </div>

        <div style={LS.hint}>下次打开会自动记住你的选择</div>
      </div>

      <style>{`
        @keyframes float {
          0%,100%{transform:translateY(0) rotate(0deg);}
          50%{transform:translateY(-14px) rotate(8deg);}
        }
        @keyframes fadeUp {
          from{opacity:0;transform:translateY(24px);}
          to{opacity:1;transform:translateY(0);}
        }
      `}</style>
    </div>
  );
}

const LS = {
  root:{ minHeight:"100vh", background:"#FDF8F0", position:"relative", overflow:"hidden",
    fontFamily:"'Noto Serif SC','Songti SC',Georgia,serif", display:"flex", alignItems:"center", justifyContent:"center" },
  bg:{ position:"fixed", inset:0,
    background:"radial-gradient(ellipse at 20% 20%, #FFE8D4 0%, transparent 55%), radial-gradient(ellipse at 80% 80%, #D4EDD4 0%, transparent 55%)",
    pointerEvents:"none" },
  grain:{ position:"fixed", inset:0,
    backgroundImage:"url(\"data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)' opacity='0.04'/%3E%3C/svg%3E\")",
    pointerEvents:"none", zIndex:0 },
  floatEmoji:{ position:"fixed", pointerEvents:"none", zIndex:0,
    animation:"float 4s ease-in-out infinite" },
  center:{ position:"relative", zIndex:1, textAlign:"center",
    animation:"fadeUp 0.6s ease both" },
  logoWrap:{ position:"relative", display:"inline-block", marginBottom:8 },
  logoEmoji:{ fontSize:72, filter:"drop-shadow(0 8px 20px rgba(0,0,0,0.15))", lineHeight:1 },
  logoShadow:{ position:"absolute", bottom:-8, left:"50%", transform:"translateX(-50%)",
    width:60, height:16, background:"rgba(0,0,0,0.1)", borderRadius:"50%", filter:"blur(6px)" },
  title:{ fontSize:34, fontWeight:800, color:"#2C1A0E", letterSpacing:"0.06em", margin:"0 0 6px" },
  sub:{ fontSize:15, color:"#9C8874", letterSpacing:"0.08em", margin:"0 0 36px" },
  cards:{ display:"flex", gap:20, justifyContent:"center", flexWrap:"wrap", marginBottom:24 },
  card:{ width:200, borderRadius:24, overflow:"hidden", cursor:"pointer",
    transition:"transform 0.22s cubic-bezier(.34,1.56,.64,1), box-shadow 0.22s",
    boxShadow:"0 4px 24px rgba(0,0,0,0.10)", userSelect:"none" },
  cardHov:{ transform:"translateY(-8px) scale(1.03)", boxShadow:"0 16px 40px rgba(200,100,50,0.22)" },
  cardHovCook:{ transform:"translateY(-8px) scale(1.03)", boxShadow:"0 16px 40px rgba(40,120,60,0.22)" },
  cardPlanner:{ background:"#FFF8F2" },
  cardCook:{ background:"#F2FAF2" },
  cardTopPlanner:{ height:8, background:"linear-gradient(90deg,#F4845F,#E05020)" },
  cardTopCook:{ height:8, background:"linear-gradient(90deg,#52B256,#287830)" },
  cardEmoji:{ fontSize:48, padding:"24px 0 8px", lineHeight:1 },
  cardTitle:{ fontSize:20, fontWeight:800, color:"#2C1A0E", marginBottom:10, letterSpacing:"0.04em" },
  cardDesc:{ fontSize:13, color:"#9C8874", lineHeight:2, marginBottom:20, padding:"0 16px" },
  cardBtn:{ margin:"0 20px 24px", padding:"10px 0", borderRadius:14, fontSize:14, fontWeight:700, letterSpacing:"0.06em" },
  cardBtnPlanner:{ background:"linear-gradient(135deg,#F4845F,#E05020)", color:"white" },
  cardBtnCook:{ background:"linear-gradient(135deg,#52B256,#287830)", color:"white" },
  hint:{ fontSize:12, color:"#C4B4A4", letterSpacing:"0.08em" },
};

// ══════════════════════════════════════════════════════════════════════════════
// COOK MODE — Auntie view
// ══════════════════════════════════════════════════════════════════════════════
function CookMode({ menu, onSwitch }) {
  const cardRef = useRef();
  const todayIdx = new Date().getDay()-1;
  const today = WEEKDAYS[todayIdx] || null;
  const [exportMsg, setExportMsg] = useState("");

  const doExport = () => {
    setExportMsg("生成中…");
    const run = () => {
      window.html2canvas(cardRef.current,{scale:3,backgroundColor:null,useCORS:true}).then(canvas=>{
        const a=document.createElement("a");
        a.download=`本周菜单.png`; a.href=canvas.toDataURL("image/png"); a.click();
        setExportMsg("✓ 已保存！"); setTimeout(()=>setExportMsg(""),3000);
      }).catch(()=>setExportMsg("失败，请重试"));
    };
    if(window.html2canvas) run();
    else{
      const s=document.createElement("script");
      s.src="https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js";
      s.onload=run; s.onerror=()=>setExportMsg("加载失败"); document.head.appendChild(s);
    }
  };

  return (
    <div style={CS.root}>
      <div style={CS.bg}/>

      {/* top bar */}
      <div style={CS.topBar}>
        <button onClick={onSwitch} style={CS.backBtn}>← 返回</button>
        <div style={CS.topTitle}>做菜模式</div>
        <div style={{width:60}}/>
      </div>

      {!menu || !Object.keys(menu).length ? (
        <div style={CS.empty}>
          <div style={{fontSize:60,marginBottom:16}}>🍽️</div>
          <div style={{fontSize:20,color:"#E8D5B0",fontWeight:600}}>本周菜单还没安排好</div>
          <div style={{fontSize:13,color:"#7A9060",marginTop:8}}>请等主人规划后查看</div>
        </div>
      ) : (
        <div style={CS.content}>
          {/* Menu card */}
          <div ref={cardRef} style={CS.card}>
            {/* Card header */}
            <div style={CS.cardHead}>
              <div style={CS.cardHeadLeft}>
                <span style={{fontSize:38}}>🍱</span>
                <div>
                  <div style={CS.cardHeadTitle}>本周午餐菜单</div>
                  <div style={CS.cardHeadSub}>{getWeekRange()}</div>
                </div>
              </div>
            </div>

            {/* Days */}
            <div style={CS.rows}>
              {WEEKDAYS.map((day,di)=>{
                const dishes = menu[day]||[];
                const isToday = day===today;
                return (
                  <div key={day} style={{...CS.row, ...(isToday?CS.rowToday:{})}}>
                    {isToday && <div style={CS.todayBar}/>}
                    <div style={CS.dayCol}>
                      <div style={{...CS.dayZh, ...(isToday?{color:"#F0C060"}:{})}}>{day}</div>
                      <div style={{...CS.dayEn, ...(isToday?{color:"#A08840"}:{})}}>{WEEKDAY_SUB[di]}</div>
                      {isToday && <div style={CS.todayDot}>今天</div>}
                    </div>
                    <div style={CS.divider}/>
                    <div style={CS.dishWrap}>
                      {dishes.map((d,i)=> d && (
                        <span key={i} style={{...CS.pill,
                          background:CAT[d.category].pill,
                          borderColor:CAT[d.category].border,
                          color:CAT[d.category].text,
                        }}>
                          <span style={{fontSize:13}}>{CAT_ICON[d.category]}</span>
                          {d.name}
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            <div style={CS.cardFoot}>✦ 如有调整请联系主人 ✦</div>
          </div>

          {/* Export button */}
          <div style={{textAlign:"center",marginTop:20}}>
            <button onClick={doExport} style={CS.exportBtn}>📷 保存图片</button>
            {exportMsg && <div style={CS.exportMsg}>{exportMsg}</div>}
          </div>
        </div>
      )}
    </div>
  );
}

const CS = {
  root:{ minHeight:"100vh", background:"linear-gradient(160deg,#172E1C 0%,#0C1E10 100%)",
    fontFamily:"'Noto Serif SC','Songti SC',Georgia,serif", position:"relative", overflow:"hidden" },
  bg:{ position:"fixed", inset:0,
    background:"radial-gradient(ellipse at 30% 20%, rgba(80,160,80,0.12) 0%, transparent 60%), radial-gradient(ellipse at 70% 80%, rgba(40,80,40,0.15) 0%, transparent 60%)",
    pointerEvents:"none" },
  topBar:{ display:"flex", justifyContent:"space-between", alignItems:"center",
    padding:"20px 24px", position:"relative", zIndex:1 },
  topTitle:{ fontSize:14, color:"#6A9C6A", letterSpacing:"0.12em", fontWeight:600 },
  backBtn:{ fontSize:13, color:"#8AAF8A", background:"rgba(255,255,255,0.07)",
    border:"1px solid rgba(255,255,255,0.12)", borderRadius:18, padding:"7px 16px",
    cursor:"pointer", fontFamily:"inherit", letterSpacing:"0.04em", minWidth:60 },
  empty:{ display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center",
    height:"80vh", position:"relative", zIndex:1 },
  content:{ padding:"0 20px 40px", position:"relative", zIndex:1 },
  card:{ background:"linear-gradient(150deg,#1E3824 0%,#142818 100%)",
    borderRadius:22, overflow:"hidden",
    border:"1px solid rgba(80,140,80,0.25)",
    boxShadow:"0 20px 60px rgba(0,0,0,0.5)" },
  cardHead:{ display:"flex", justifyContent:"space-between", alignItems:"center",
    padding:"22px 22px 18px", borderBottom:"1px solid rgba(80,140,80,0.2)" },
  cardHeadLeft:{ display:"flex", alignItems:"center", gap:14 },
  cardHeadTitle:{ fontSize:20, fontWeight:700, color:"#E8D5A0", letterSpacing:"0.06em" },
  cardHeadSub:{ fontSize:11, color:"#7A9C6A", marginTop:3, letterSpacing:"0.1em" },
  rows:{ padding:"12px 16px" },
  row:{ display:"flex", alignItems:"center", gap:0, marginBottom:8,
    padding:"11px 12px", borderRadius:14, position:"relative", overflow:"hidden",
    background:"rgba(255,255,255,0.04)", border:"1px solid rgba(80,140,80,0.12)",
    transition:"all 0.2s" },
  rowToday:{ background:"rgba(200,160,40,0.1)", border:"1px solid rgba(200,160,40,0.3)" },
  todayBar:{ position:"absolute", left:0, top:0, bottom:0, width:3,
    background:"linear-gradient(180deg,#F0C060,#C0900A)", borderRadius:"3px 0 0 3px" },
  dayCol:{ minWidth:46, textAlign:"center", paddingLeft:6 },
  dayZh:{ fontSize:16, fontWeight:800, color:"#9DC09A", lineHeight:1 },
  dayEn:{ fontSize:9, color:"#4A7A4A", letterSpacing:"0.1em", marginTop:2 },
  todayDot:{ fontSize:9, background:"#F0C060", color:"#3A2800", borderRadius:4,
    padding:"1px 5px", marginTop:3, fontWeight:700, display:"inline-block" },
  divider:{ width:1, background:"rgba(80,140,80,0.25)", alignSelf:"stretch", margin:"0 12px" },
  dishWrap:{ display:"flex", flexWrap:"wrap", gap:6, flex:1 },
  pill:{ display:"inline-flex", alignItems:"center", gap:5,
    padding:"5px 13px", borderRadius:20, border:"1.5px solid",
    fontSize:14, fontWeight:600, lineHeight:1.4 },
  cardFoot:{ textAlign:"center", fontSize:11, color:"#3A6040",
    padding:"14px 0 16px", borderTop:"1px solid rgba(80,140,80,0.15)",
    letterSpacing:"0.18em" },
  exportBtn:{ padding:"12px 28px", borderRadius:24,
    background:"linear-gradient(135deg,#D4AC30,#A07810)",
    color:"white", border:"none", fontSize:15, fontWeight:700,
    cursor:"pointer", fontFamily:"inherit",
    boxShadow:"0 4px 20px rgba(180,140,20,0.4)" },
  exportMsg:{ fontSize:13, color:"#9DC09A", marginTop:10, letterSpacing:"0.06em" },
};

// ══════════════════════════════════════════════════════════════════════════════
// PLANNER MODE — Owner view
// ══════════════════════════════════════════════════════════════════════════════
function PlannerMode({ onSwitch }) {
  const [tab, setTab]             = useState("menu");
  const [dishes, setDishes]       = useState(DEFAULT_DISHES);
  const [inventory, setInventory] = useState([]);
  const [mode, setMode]           = useState("2肉1素");
  const [menu, setMenu]           = useState(null);
  const [shop, setShop]           = useState(null);
  const [showShop, setShowShop]   = useState(false);
  const [showPrev, setShowPrev]   = useState(false);
  const [saving, setSaving]       = useState(false);
  const [exportMsg, setExportMsg] = useState("");
  const [loaded, setLoaded]       = useState(false);

  const [newDish, setND] = useState({name:"",category:"肉菜",ingredients:"",shelfLife:2});
  const [newInv,  setNI] = useState({name:"",qty:""});

  const previewRef = useRef();

  useEffect(()=>{
    (async()=>{
      const [d,inv,m,wm]=await Promise.all([
        ld("mp_dishes",DEFAULT_DISHES), ld("mp_inv",[]),
        ld("mp_mode","2肉1素"), ld("mp_menu",null,true),
      ]);
      setDishes(d); setInventory(inv); setMode(m);
      if(wm){setMenu(wm);setShop(generateShopping(wm,inv));}
      setLoaded(true);
    })();
  },[]);

  const persist = useCallback(async(wm,d,inv,m)=>{
    setSaving(true);
    await Promise.all([sv("mp_dishes",d),sv("mp_inv",inv),sv("mp_mode",m),sv("mp_menu",wm,true)]);
    setSaving(false);
  },[]);

  const handleGen = ()=>{
    const wm=generateMenu(dishes,mode,inventory);
    if(!wm){alert("菜品库里肉菜或素菜不够，请先添加");return;}
    setMenu(wm); setShop(generateShopping(wm,inventory)); setShowShop(false);
    persist(wm,dishes,inventory,mode);
  };

  const handleSwap = (day,idx)=>{
    const cur=menu[day][idx];
    const pool=dishes.filter(d=>d.category===cur.category&&d.id!==cur.id);
    if(!pool.length) return;
    const next=pool[Math.floor(Math.random()*pool.length)];
    const wm={...menu,[day]:menu[day].map((d,i)=>i===idx?next:d)};
    setMenu(wm); setShop(generateShopping(wm,inventory));
    persist(wm,dishes,inventory,mode);
  };

  const doExport = ()=>{
    setExportMsg("生成中…");
    const el=previewRef.current; if(!el) return;
    const run=()=>{
      window.html2canvas(el,{scale:3,backgroundColor:null,useCORS:true}).then(canvas=>{
        const a=document.createElement("a");
        a.download="本周菜单.png"; a.href=canvas.toDataURL("image/png"); a.click();
        setExportMsg("✓ 已保存！"); setTimeout(()=>setExportMsg(""),3000);
      }).catch(()=>setExportMsg("失败，请重试"));
    };
    if(window.html2canvas) run();
    else{const s=document.createElement("script");s.src="https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js";s.onload=run;document.head.appendChild(s);}
  };

  const addDish=()=>{
    if(!newDish.name.trim()) return;
    const ings=newDish.ingredients.split(/[，,、\s]+/).map(s=>s.trim()).filter(Boolean);
    const d={id:uid(),...newDish,ingredients:ings.length?ings:[newDish.name]};
    const next=[...dishes,d]; setDishes(next); sv("mp_dishes",next);
    setND({name:"",category:"肉菜",ingredients:"",shelfLife:2});
  };
  const delDish=id=>{const n=dishes.filter(d=>d.id!==id);setDishes(n);sv("mp_dishes",n);};

  const addInv=()=>{
    if(!newInv.name.trim()) return;
    const n=[...inventory,{id:uid(),...newInv}]; setInventory(n); sv("mp_inv",n);
    setNI({name:"",qty:""});
  };
  const delInv=id=>{const n=inventory.filter(i=>i.id!==id);setInventory(n);sv("mp_inv",n);};

  if(!loaded) return <div style={{display:"flex",alignItems:"center",justifyContent:"center",height:"100vh",fontFamily:"serif",color:"#9C8874",fontSize:16}}>加载中…</div>;

  return (
    <div style={PS.root}>
      <div style={PS.blob1}/><div style={PS.blob2}/>

      <header style={PS.hdr}>
        <span style={PS.logo}>🍱</span>
        <div style={{flex:1}}>
          <div style={PS.title}>午餐管家 <span style={PS.modeBadge}>规划模式</span></div>
          <div style={PS.sub}>工作日菜单 · 买菜清单</div>
        </div>
        {saving && <div style={PS.saving}>保存…</div>}
        <button onClick={onSwitch} style={PS.backBtn}>← 返回</button>
      </header>

      <nav style={PS.nav}>
        {[["menu","📅 菜单"],["dishes","🥘 菜品库"],["inventory","🧺 库存"],["settings","⚙️ 设置"]].map(([k,l])=>(
          <button key={k} onClick={()=>setTab(k)} style={{...PS.nb,...(tab===k?PS.nba:{})}}>
            {l}
          </button>
        ))}
      </nav>

      {/* ── MENU TAB ── */}
      {tab==="menu" && (
        <div style={PS.sec}>
          <div style={PS.ctrl}>
            <div style={PS.modeRow}>
              <span style={PS.ctrlLbl}>搭配</span>
              {["2肉1素","1肉1素1汤"].map(m=>(
                <button key={m} onClick={()=>setMode(m)} style={{...PS.mb,...(mode===m?PS.mba:{})}}>
                  {m}
                </button>
              ))}
            </div>
            <button onClick={handleGen} style={PS.genBtn}>✨ 生成菜单</button>
          </div>

          {!menu ? (
            <div style={PS.empty}>
              <div style={{fontSize:60,marginBottom:14}}>🍽️</div>
              <div style={{fontSize:18,color:"#5A4A3A",fontWeight:700}}>点击「生成菜单」开始规划</div>
              <div style={{fontSize:13,color:"#C4B4A4",marginTop:6}}>会优先安排冰箱里已有食材</div>
            </div>
          ) : (
            <>
              <div style={PS.grid}>
                {WEEKDAYS.map(day=>(
                  <div key={day} style={PS.dayCard}>
                    <div style={PS.dayLbl}>{day}</div>
                    {(menu[day]||[]).map((dish,i)=>{
                      if(!dish) return null;
                      const c=CAT[dish.category];
                      const hi=inventory.some(iv=>dish.ingredients.some(g=>
                        g.toLowerCase().includes(iv.name.toLowerCase())||iv.name.toLowerCase().includes(g.toLowerCase())));
                      return (
                        <div key={i} style={{...PS.chip,background:c.pill,borderColor:c.border}}>
                          <span style={{fontSize:11}}>{CAT_ICON[dish.category]}</span>
                          <span style={{...PS.chipTxt,color:c.text}}>{dish.name}</span>
                          {hi&&<span style={PS.invBadge}>库存</span>}
                          <button onClick={()=>handleSwap(day,i)} style={PS.swap} title="换一个">↻</button>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>

              <div style={PS.actRow}>
                <button onClick={()=>setShowPrev(p=>!p)} style={PS.prevBtn}>
                  {showPrev?"▲ 收起预览":"👁 阿姨预览"}
                </button>
                <button onClick={doExport} style={PS.expBtn}>📷 导出图片</button>
              </div>
              {exportMsg && <div style={PS.expMsg}>{exportMsg}</div>}

              {/* Auntie preview inline */}
              {showPrev && (
                <div style={{marginBottom:16}}>
                  <AuntieCardInner menu={menu} />
                </div>
              )}

              {/* Hidden export target */}
              <div style={{position:"fixed",left:-9999,top:0,width:440,pointerEvents:"none",opacity:0,zIndex:-1}}>
                <div ref={previewRef}><AuntieCardInner menu={menu} /></div>
              </div>

              {/* Shopping */}
              <button onClick={()=>setShowShop(s=>!s)} style={PS.shopToggle}>
                {showShop?"▲ 收起买菜计划":"🛒 展开买菜计划"}
              </button>

              {showShop && shop && (
                <div style={PS.shopGrid}>
                  {[[`${shop.day1} 采购（周一～三用）`,shop.b1],[`${shop.day2} 采购（周四～五用）`,shop.b2]].map(([ttl,items],bi)=>(
                    <div key={bi} style={PS.shopCard}>
                      <div style={PS.shopTtl}>{ttl}</div>
                      {bi===0&&inventory.length>0&&(
                        <div style={PS.invNote}>已有食材已排除：{inventory.map(i=>i.name).join("、")}</div>
                      )}
                      {items.length===0
                        ?<div style={PS.shopNone}>无需采购 🎉</div>
                        :items.map((it,i)=>(
                          <div key={i} style={PS.shopRow}>
                            <span style={{color:"#F4845F",fontSize:9}}>●</span>
                            <span style={PS.shopIng}>{it.name}</span>
                            {it.note&&<span style={PS.shopNote}>{it.note}</span>}
                          </div>
                        ))
                      }
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ── DISHES TAB ── */}
      {tab==="dishes" && (
        <div style={PS.sec}>
          <div style={PS.fcard}>
            <div style={PS.fttl}>添加菜品</div>
            <div style={PS.frow}>
              <input placeholder="菜名" value={newDish.name} onChange={e=>setND(p=>({...p,name:e.target.value}))} style={PS.inp}/>
              <select value={newDish.category} onChange={e=>setND(p=>({...p,category:e.target.value}))} style={PS.sel}>
                {CATEGORIES.map(c=><option key={c}>{c}</option>)}
              </select>
            </div>
            <div style={PS.frow}>
              <input placeholder="主要食材（逗号分隔）" value={newDish.ingredients}
                onChange={e=>setND(p=>({...p,ingredients:e.target.value}))} style={{...PS.inp,flex:2}}/>
              <select value={newDish.shelfLife} onChange={e=>setND(p=>({...p,shelfLife:Number(e.target.value)}))} style={PS.sel}>
                <option value={1}>当天用（海鲜/叶菜）</option>
                <option value={2}>可放2天</option>
                <option value={3}>可放3天+</option>
              </select>
            </div>
            <button onClick={addDish} style={PS.addBtn}>+ 添加</button>
          </div>
          {CATEGORIES.map(cat=>{
            const c=CAT[cat], list=dishes.filter(d=>d.category===cat);
            return (
              <div key={cat} style={{marginBottom:22}}>
                <div style={{...PS.catHdr,color:c.text,borderLeftColor:c.stripe}}>
                  <span>{CAT_ICON[cat]}</span> {cat}
                  <span style={PS.catCnt}>{list.length}道</span>
                </div>
                {list.map(d=>(
                  <div key={d.id} style={{...PS.drow,borderColor:c.border+"55"}}>
                    <div><span style={PS.dname}>{d.name}</span><span style={PS.ding}>{d.ingredients.join("、")}</span></div>
                    <div style={{display:"flex",alignItems:"center",gap:8}}>
                      <span style={PS.shelfTag}>{SHELF[d.shelfLife]}</span>
                      <button onClick={()=>delDish(d.id)} style={PS.delBtn}>✕</button>
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}

      {/* ── INVENTORY TAB ── */}
      {tab==="inventory" && (
        <div style={PS.sec}>
          <div style={PS.fcard}>
            <div style={PS.fttl}>添加冰箱食材</div>
            <div style={PS.frow}>
              <input placeholder="食材名" value={newInv.name} onChange={e=>setNI(p=>({...p,name:e.target.value}))} style={PS.inp}/>
              <input placeholder="数量（如 500g）" value={newInv.qty} onChange={e=>setNI(p=>({...p,qty:e.target.value}))} style={PS.inp}/>
            </div>
            <button onClick={addInv} style={PS.addBtn}>+ 添加</button>
          </div>
          {inventory.length===0?(
            <div style={PS.empty}>
              <div style={{fontSize:52,marginBottom:12}}>🧺</div>
              <div style={{fontSize:16,color:"#5A4A3A",fontWeight:600}}>冰箱还空着</div>
              <div style={{fontSize:12,color:"#C4B4A4",marginTop:6}}>添加后生成菜单时优先使用，并从买菜清单排除</div>
            </div>
          ):(
            <>
              <div style={{display:"flex",flexWrap:"wrap",gap:10,marginBottom:14}}>
                {inventory.map(it=>(
                  <div key={it.id} style={PS.invChip}>
                    <span style={{fontSize:13,fontWeight:600,color:"#3D2B1A"}}>{it.name}</span>
                    {it.qty&&<span style={{fontSize:11,color:"#AAA"}}>{it.qty}</span>}
                    <button onClick={()=>delInv(it.id)} style={PS.delBtn}>✕</button>
                  </div>
                ))}
              </div>
              <div style={PS.invTip}>💡 生成菜单时优先安排含以上食材的菜品，买菜清单中不会重复出现</div>
            </>
          )}
        </div>
      )}

      {/* ── SETTINGS TAB ── */}
      {tab==="settings" && (
        <div style={PS.sec}>
          <PasswordSettings />
        </div>
      )}
    </div>
  );
}

// Shared auntie card component (used inside planner for preview/export)
function AuntieCardInner({ menu }) {
  return (
    <div style={{background:"linear-gradient(145deg,#FDF6EC,#FAF0E0)",borderRadius:20,overflow:"hidden",fontFamily:"'Noto Serif SC','Songti SC',Georgia,serif",boxShadow:"0 4px 24px rgba(0,0,0,0.10)"}}>
      <div style={{background:"linear-gradient(135deg,#3D2B1A,#6B4226)",padding:"20px 22px 16px",position:"relative",overflow:"hidden"}}>
        <div style={{position:"absolute",top:-24,right:-24,width:100,height:100,borderRadius:"50%",background:"rgba(255,255,255,0.05)"}}/>
        <div style={{display:"flex",alignItems:"center",gap:12,position:"relative"}}>
          <span style={{fontSize:34}}>🍱</span>
          <div>
            <div style={{fontSize:19,fontWeight:700,color:"#F5E6C8",letterSpacing:"0.06em"}}>本周午餐菜单</div>
            <div style={{fontSize:11,color:"#C4A878",marginTop:2,letterSpacing:"0.1em"}}>{getWeekRange()}</div>
          </div>
        </div>
      </div>
      <div style={{padding:"12px 16px 16px"}}>
        {WEEKDAYS.map((day,di)=>(
          <div key={day} style={{display:"flex",alignItems:"center",gap:10,padding:"10px 12px",marginBottom:7,background:"white",borderRadius:12,border:"1px solid #EFE5D4",boxShadow:"0 1px 4px rgba(61,43,26,0.05)"}}>
            <div style={{textAlign:"center",minWidth:34}}>
              <div style={{fontSize:15,fontWeight:800,color:"#3D2B1A",lineHeight:1}}>{day}</div>
              <div style={{fontSize:9,color:"#C4A878",letterSpacing:"0.08em",marginTop:2}}>{WEEKDAY_SUB[di]}</div>
            </div>
            <div style={{width:1,background:"#EFE5D4",alignSelf:"stretch"}}/>
            <div style={{display:"flex",flexWrap:"wrap",gap:5,flex:1}}>
              {(menu[day]||[]).map((d,i)=>d&&(
                <span key={i} style={{display:"inline-flex",alignItems:"center",gap:4,padding:"4px 10px",borderRadius:18,background:CAT[d.category].pill,border:`1.5px solid ${CAT[d.category].border}`,fontSize:13,fontWeight:600,color:CAT[d.category].text}}>
                  <span style={{fontSize:11}}>{CAT_ICON[d.category]}</span>{d.name}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div style={{textAlign:"center",fontSize:11,color:"#C4A878",padding:"0 16px 16px",letterSpacing:"0.14em"}}>✦ 如有调整请联系主人 ✦</div>
    </div>
  );
}

// ── Password Settings (inside planner) ───────────────────────────────────────
function PasswordSettings() {
  const [mode, setMode]       = useState("idle"); // idle | change | reset
  const [oldPwd, setOldPwd]   = useState("");
  const [newPwd, setNewPwd]   = useState("");
  const [confPwd, setConfPwd] = useState("");
  const [msg, setMsg]         = useState(null); // {type:"ok"|"err", text}
  const [showOld, setShowOld] = useState(false);
  const [showNew, setShowNew] = useState(false);

  const clearAll = () => { setOldPwd(""); setNewPwd(""); setConfPwd(""); setMsg(null); };

  const changePassword = async () => {
    const hash = await ld("mp_pwdhash","");
    if (hashPwd(oldPwd) !== hash) { setMsg({type:"err",text:"当前密码不正确"}); return; }
    if (newPwd.length < 4) { setMsg({type:"err",text:"新密码至少4位"}); return; }
    if (newPwd !== confPwd) { setMsg({type:"err",text:"两次新密码不一致"}); return; }
    await sv("mp_pwdhash", hashPwd(newPwd));
    await sv("mp_lockout",{attempts:0,lockedUntil:null});
    setMsg({type:"ok",text:"密码已更新 ✓"}); clearAll(); setMode("idle");
  };

  const resetPassword = async () => {
    if (newPwd.length < 4) { setMsg({type:"err",text:"密码至少4位"}); return; }
    if (newPwd !== confPwd) { setMsg({type:"err",text:"两次密码不一致"}); return; }
    await sv("mp_pwdhash", hashPwd(newPwd));
    await sv("mp_lockout",{attempts:0,lockedUntil:null});
    setMsg({type:"ok",text:"密码已重置 ✓"}); clearAll(); setMode("idle");
  };

  return (
    <div>
      <div style={PS.fcard}>
        <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:4}}>
          <span style={{fontSize:22}}>🔐</span>
          <div style={PS.fttl}>密码管理</div>
        </div>
        <div style={{fontSize:12,color:"#9C8874",marginBottom:18}}>规划模式受密码保护，最多输错5次将锁定10分钟</div>

        {msg && (
          <div style={{...STGS.msg, background: msg.type==="ok"?"#EDFAED":"#FFF0E8",
            color: msg.type==="ok"?"#1A6020":"#C05010",
            borderColor: msg.type==="ok"?"#52B256":"#F48060"}}>
            {msg.text}
          </div>
        )}

        {mode==="idle" && (
          <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
            <button onClick={()=>{setMode("change");clearAll();}} style={STGS.outlineBtn}>🔄 修改密码</button>
            <button onClick={()=>{setMode("reset");clearAll();}} style={STGS.dangerBtn}>⚠️ 重置密码</button>
          </div>
        )}

        {mode==="change" && (
          <div>
            <div style={{fontSize:13,fontWeight:700,color:"#5A4A3A",marginBottom:12}}>修改密码</div>
            <div style={PWS.inputWrap}>
              <input type={showOld?"text":"password"} placeholder="当前密码" value={oldPwd}
                onChange={e=>{setOldPwd(e.target.value);setMsg(null);}} style={PS.inp}/>
              <button onClick={()=>setShowOld(s=>!s)} style={STGS.eyeInline}>{showOld?"🙈":"👁"}</button>
            </div>
            <div style={PWS.inputWrap}>
              <input type={showNew?"text":"password"} placeholder="新密码（至少4位）" value={newPwd}
                onChange={e=>{setNewPwd(e.target.value);setMsg(null);}} style={PS.inp}/>
              <button onClick={()=>setShowNew(s=>!s)} style={STGS.eyeInline}>{showNew?"🙈":"👁"}</button>
            </div>
            <input type="password" placeholder="再次输入新密码" value={confPwd}
              onChange={e=>{setConfPwd(e.target.value);setMsg(null);}}
              style={{...PS.inp,width:"100%",boxSizing:"border-box",marginBottom:12}}
              onKeyDown={e=>e.key==="Enter"&&changePassword()}/>
            <div style={{display:"flex",gap:10}}>
              <button onClick={()=>{setMode("idle");clearAll();}} style={STGS.cancelBtn}>取消</button>
              <button onClick={changePassword} style={STGS.confirmBtn}>确认修改</button>
            </div>
          </div>
        )}

        {mode==="reset" && (
          <div>
            <div style={STGS.resetWarn}>⚠️ 重置密码不需要旧密码，直接设置新密码</div>
            <div style={PWS.inputWrap}>
              <input type={showNew?"text":"password"} placeholder="新密码（至少4位）" value={newPwd}
                onChange={e=>{setNewPwd(e.target.value);setMsg(null);}} style={PS.inp}/>
              <button onClick={()=>setShowNew(s=>!s)} style={STGS.eyeInline}>{showNew?"🙈":"👁"}</button>
            </div>
            <input type="password" placeholder="再次输入新密码" value={confPwd}
              onChange={e=>{setConfPwd(e.target.value);setMsg(null);}}
              style={{...PS.inp,width:"100%",boxSizing:"border-box",marginBottom:12}}
              onKeyDown={e=>e.key==="Enter"&&resetPassword()}/>
            <div style={{display:"flex",gap:10}}>
              <button onClick={()=>{setMode("idle");clearAll();}} style={STGS.cancelBtn}>取消</button>
              <button onClick={resetPassword} style={STGS.confirmBtn}>确认重置</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const STGS = {
  msg:{fontSize:12,padding:"8px 12px",borderRadius:9,border:"1px solid",marginBottom:14},
  outlineBtn:{padding:"9px 18px",borderRadius:10,background:"white",border:"1.5px solid #E0D4C4",color:"#5A4A3A",fontSize:13,cursor:"pointer",fontFamily:"inherit"},
  dangerBtn:{padding:"9px 18px",borderRadius:10,background:"#FFF0E8",border:"1.5px solid #F4845F",color:"#C05010",fontSize:13,cursor:"pointer",fontFamily:"inherit"},
  cancelBtn:{padding:"9px 16px",borderRadius:10,background:"white",border:"1.5px solid #E0D4C4",color:"#6A5A4A",fontSize:13,cursor:"pointer",fontFamily:"inherit"},
  confirmBtn:{flex:1,padding:"9px 16px",borderRadius:10,background:"linear-gradient(135deg,#F4845F,#E05020)",color:"white",border:"none",fontSize:13,fontWeight:700,cursor:"pointer",fontFamily:"inherit"},
  resetWarn:{fontSize:12,color:"#9C5010",background:"#FFF4E0",border:"1px solid #F4C060",borderRadius:9,padding:"8px 12px",marginBottom:12},
  eyeInline:{position:"absolute",right:10,top:"50%",transform:"translateY(-50%)",border:"none",background:"transparent",fontSize:16,cursor:"pointer",padding:0},
};

const PS = {
  root:{minHeight:"100vh",background:"#FFFDF8",fontFamily:"'Noto Serif SC','Songti SC',Georgia,serif",paddingBottom:60,position:"relative",overflow:"hidden"},
  blob1:{position:"fixed",top:-100,right:-100,width:360,height:360,borderRadius:"50%",background:"radial-gradient(circle,#FFE8D0,transparent 68%)",pointerEvents:"none",zIndex:0},
  blob2:{position:"fixed",bottom:-80,left:-80,width:300,height:300,borderRadius:"50%",background:"radial-gradient(circle,#EDF7ED,transparent 68%)",pointerEvents:"none",zIndex:0},
  hdr:{display:"flex",alignItems:"center",gap:12,padding:"24px 20px 12px",position:"relative",zIndex:1},
  logo:{fontSize:38,filter:"drop-shadow(0 4px 8px rgba(0,0,0,0.12))"},
  title:{fontSize:21,fontWeight:700,color:"#2C1A0E",letterSpacing:"0.04em"},
  modeBadge:{fontSize:11,background:"#FFF0E8",color:"#E05020",border:"1px solid #F4845F",borderRadius:8,padding:"2px 8px",verticalAlign:"middle",marginLeft:6},
  sub:{fontSize:11,color:"#9C8874",marginTop:1,letterSpacing:"0.06em"},
  saving:{fontSize:11,color:"#F4845F",background:"#FFF0E8",borderRadius:8,padding:"3px 9px"},
  backBtn:{fontSize:13,color:"#6A5A4A",background:"white",border:"1.5px solid #E0D4C4",borderRadius:18,padding:"7px 16px",cursor:"pointer",fontFamily:"inherit"},
  nav:{display:"flex",gap:8,padding:"0 18px 14px",position:"relative",zIndex:1},
  nb:{padding:"7px 16px",border:"1.5px solid #E8DDD0",borderRadius:20,background:"white",color:"#7A6A5A",fontSize:13,cursor:"pointer",fontFamily:"inherit"},
  nba:{background:"#3D2B1A",color:"white",borderColor:"#3D2B1A",boxShadow:"0 4px 12px rgba(61,43,26,0.25)"},
  sec:{padding:"0 18px",position:"relative",zIndex:1},
  ctrl:{display:"flex",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:10,marginBottom:14,background:"white",borderRadius:14,padding:"13px 16px",boxShadow:"0 2px 10px rgba(0,0,0,0.06)",border:"1px solid #F0E8DC"},
  modeRow:{display:"flex",alignItems:"center",gap:8},
  ctrlLbl:{fontSize:12,color:"#9C8874"},
  mb:{padding:"6px 13px",borderRadius:17,border:"1.5px solid #E0D4C4",background:"white",color:"#6A5A4A",fontSize:12,cursor:"pointer",fontFamily:"inherit"},
  mba:{background:"#F4845F",color:"white",borderColor:"#F4845F",boxShadow:"0 3px 10px rgba(244,132,95,0.4)"},
  genBtn:{padding:"9px 18px",borderRadius:20,background:"linear-gradient(135deg,#F4845F,#E05020)",color:"white",border:"none",fontSize:14,fontWeight:600,cursor:"pointer",fontFamily:"inherit",boxShadow:"0 4px 14px rgba(224,80,32,0.4)"},
  empty:{textAlign:"center",padding:"50px 20px"},
  grid:{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(148px,1fr))",gap:10,marginBottom:12},
  dayCard:{background:"white",borderRadius:14,padding:11,boxShadow:"0 2px 8px rgba(0,0,0,0.05)",border:"1px solid #F0E8DC"},
  dayLbl:{fontSize:13,fontWeight:700,color:"#8B7355",marginBottom:8,letterSpacing:"0.1em"},
  chip:{display:"flex",alignItems:"center",gap:4,borderRadius:9,padding:"5px 7px",border:"1.5px solid",marginBottom:5},
  chipTxt:{fontSize:12,fontWeight:600,flex:1,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"},
  invBadge:{fontSize:9,background:"#4CAF50",color:"white",borderRadius:5,padding:"1px 4px",flexShrink:0},
  swap:{border:"none",background:"transparent",fontSize:14,cursor:"pointer",color:"#CCC",padding:"0 1px"},
  actRow:{display:"flex",gap:10,marginBottom:8,flexWrap:"wrap"},
  prevBtn:{flex:1,padding:"10px",background:"white",border:"1.5px dashed #D4C8B8",borderRadius:12,fontSize:13,color:"#7A6A5A",cursor:"pointer",fontFamily:"inherit"},
  expBtn:{flex:1,padding:"10px",background:"linear-gradient(135deg,#F4845F,#E05020)",border:"none",borderRadius:12,fontSize:13,fontWeight:600,color:"white",cursor:"pointer",fontFamily:"inherit"},
  expMsg:{fontSize:12,color:"#9C8874",marginBottom:10,textAlign:"center"},
  shopToggle:{width:"100%",padding:"10px",background:"white",border:"1.5px dashed #D0C4B0",borderRadius:12,fontSize:13,color:"#7A6A5A",cursor:"pointer",fontFamily:"inherit",marginBottom:12},
  shopGrid:{display:"grid",gridTemplateColumns:"1fr 1fr",gap:11,marginBottom:16},
  shopCard:{background:"white",borderRadius:13,padding:14,boxShadow:"0 2px 8px rgba(0,0,0,0.05)",border:"1px solid #F0E8DC"},
  shopTtl:{fontSize:12,fontWeight:700,color:"#3D2B1A",marginBottom:9,paddingBottom:7,borderBottom:"1px solid #F0E8DC"},
  invNote:{fontSize:10,color:"#9C8874",background:"#FFF8F0",borderRadius:6,padding:"4px 8px",marginBottom:7},
  shopNone:{fontSize:12,color:"#BBB",textAlign:"center",padding:"8px 0"},
  shopRow:{display:"flex",alignItems:"baseline",gap:5,marginBottom:5},
  shopIng:{fontSize:13,color:"#3D2B1A"},
  shopNote:{fontSize:10,color:"#E05C32",background:"#FFF0E6",borderRadius:5,padding:"1px 5px"},
  fcard:{background:"white",borderRadius:14,padding:16,boxShadow:"0 2px 8px rgba(0,0,0,0.05)",border:"1px solid #F0E8DC",marginBottom:18},
  fttl:{fontSize:14,fontWeight:700,color:"#5A4A3A",marginBottom:10},
  frow:{display:"flex",gap:8,marginBottom:8,flexWrap:"wrap"},
  inp:{flex:1,minWidth:100,padding:"8px 11px",border:"1.5px solid #E0D4C4",borderRadius:9,fontSize:13,fontFamily:"inherit",color:"#3D2B1A",background:"#FFFDF8",outline:"none"},
  sel:{padding:"8px 11px",border:"1.5px solid #E0D4C4",borderRadius:9,fontSize:13,fontFamily:"inherit",color:"#3D2B1A",background:"#FFFDF8",outline:"none",cursor:"pointer"},
  addBtn:{padding:"7px 16px",borderRadius:9,background:"#3D2B1A",color:"white",border:"none",fontSize:13,cursor:"pointer",fontFamily:"inherit"},
  catHdr:{display:"flex",alignItems:"center",gap:7,fontSize:14,fontWeight:700,marginBottom:8,paddingLeft:4,borderLeft:"3px solid"},
  catCnt:{fontSize:11,color:"#AAA",fontWeight:400,marginLeft:4},
  drow:{display:"flex",justifyContent:"space-between",alignItems:"center",background:"white",borderRadius:11,padding:"8px 12px",border:"1.5px solid",marginBottom:5,boxShadow:"0 1px 4px rgba(0,0,0,0.04)"},
  dname:{fontSize:13,fontWeight:600,color:"#3D2B1A",marginRight:6},
  ding:{fontSize:11,color:"#AAA"},
  shelfTag:{fontSize:10,background:"#F5F0E8",color:"#8B7355",borderRadius:7,padding:"2px 7px"},
  delBtn:{border:"none",background:"transparent",fontSize:12,color:"#CCC",cursor:"pointer",padding:2},
  invChip:{background:"white",borderRadius:11,padding:"8px 12px",border:"1.5px solid #E8DDD0",display:"flex",alignItems:"center",gap:8,boxShadow:"0 1px 4px rgba(0,0,0,0.04)"},
  invTip:{fontSize:12,color:"#9C8874",background:"#FFF8F0",borderRadius:10,padding:"10px 14px",border:"1px dashed #E8DDD0"},
};

// ══════════════════════════════════════════════════════════════════════════════
// ROOT — handles role selection + password gate + memory
// ══════════════════════════════════════════════════════════════════════════════
export default function App() {
  const [role, setRole]         = useState(null);
  const [menu, setMenu]         = useState(null);
  const [booting, setBooting]   = useState(true);
  // password states: "none"=not set yet | "setup" | "login" | "unlocked"
  const [pwdState, setPwdState] = useState("none");

  useEffect(()=>{
    (async()=>{
      const [savedRole, savedMenu, pwdHash] = await Promise.all([
        ld("mp_role", null),
        ld("mp_menu", null, true),
        ld("mp_pwdhash", null),
      ]);
      if(savedMenu) setMenu(savedMenu);
      if(savedRole) setRole(savedRole);
      // Determine initial password state
      if (pwdHash) setPwdState("login");
      else setPwdState("setup");
      setBooting(false);
    })();
  },[]);

  const selectRole = async (r) => {
    await sv("mp_role", r);
    if (r === "planner") {
      // check if password exists
      const hash = await ld("mp_pwdhash", null);
      setRole(r);
      if (!hash) setPwdState("setup");
      else setPwdState("login");
    } else {
      setRole(r);
    }
  };

  const switchRole = async () => {
    setRole(null);
    setPwdState("login"); // reset to login gate for next planner entry
    await sv("mp_role", null);
  };

  const onPasswordSetDone = () => setPwdState("unlocked");
  const onLoginSuccess    = () => setPwdState("unlocked");

  if(booting) return (
    <div style={{display:"flex",alignItems:"center",justifyContent:"center",
      height:"100vh",background:"#FDF8F0",fontFamily:"serif",color:"#9C8874",fontSize:32}}>
      🍱
    </div>
  );

  if(!role) return <Landing onSelect={selectRole} />;
  if(role==="cook") return <CookMode menu={menu} onSwitch={switchRole} />;

  // Planner: password gate
  if(pwdState==="setup") return <PasswordSetup onDone={onPasswordSetDone} onBack={switchRole} />;
  if(pwdState==="login") return <PasswordLogin onSuccess={onLoginSuccess} onBack={switchRole} />;
  return <PlannerMode onSwitch={switchRole} />;
}
