/* =====================================================================
   CONFIG — edit these for your organisation
   ===================================================================== */
const CONFIG = {
  PASS_MARK: 0.8,              // 80 %
  MIN_WATCH_RATIO: 0.9,        // must actually play >= 90 % of each required video
  MAX_SKIP_SECONDS: 2,         // forward jumps bigger than this are rewound
  LOG_ENDPOINT: "",            // optional logging URL (Apps Script / Power Automate). "" = off
  COURSE_VERSION: "2026-12-v2",
  // Placeholders used in questions.js (fictional defaults — replace with your own)
  VARS: {
    org: "Northwind Components",
    domain: "northwind-components.eu",
    tenant: "northwindcomponents",
    domainHomoglyph: "northwlnd-components.eu",   // l instead of i
    domainTypo2: "northwind-cornponents.eu",      // rn instead of m
    ceo: "Laura Becker", ceoemail: "laura.becker",
    cfo: "Jan De Smet",  cfoemail: "jan.desmet",
    colleague: "Thomas Weber",
    itphone: "+32 2 000 00 00"
  }
};

const VIDEOS = {
  phishing_scams:     ["on1RtieAF0Y", "L01_4a5RY_s"],
  network_donots:     ["qH2efqE2bUo"],
  never_asked_verify: ["CeT2HA5QYTU", "xpeN92BZNUg"],
  mfa_device_hygiene: ["CeT2HA5QYTU", "xpeN92BZNUg"],
  do_not_actions:     ["CeT2HA5QYTU", "xpeN92BZNUg"],
  ai_attacks:         ["pVHo-nTn1WE"],
  shadow_ai_data:     ["pVHo-nTn1WE"]
};
const GROUP_ORDER = Object.keys(GROUPS);

/* ======================= STATE ======================= */
const store = {
  get(k,d){ try{ const v=sessionStorage.getItem(k); return v?JSON.parse(v):d; }catch(e){ return d; } },
  set(k,v){ try{ sessionStorage.setItem(k,JSON.stringify(v)); }catch(e){} }
};
const params = new URLSearchParams(location.search);
const MODE = params.get("mode")==="refresher" ? "refresher" : "initial";
const KEY = "cst_" + MODE + "_" + CONFIG.COURSE_VERSION;
let S = store.get(KEY, { user:null, attempt:1, phase:"intro", missedTags:[], watched:{} });
const save = () => store.set(KEY, S);

if (params.get("src")==="gophish") {
  S = { user:null, attempt:1, phase:"remediation", missedTags:[params.get("tag")||"phishing_scams"],
        watched:{}, fromSimulation:true, rid:params.get("rid")||"" };
  save(); log("gophish_click", { rid:S.rid });
}

/* ======================= HELPERS ======================= */
const $app = document.getElementById("app");
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const T = s => String(s).replace(/\{\{(\w+)\}\}/g, (_,k) => CONFIG.VARS[k] ?? "");
const t = s => esc(T(s));
const shuffle = a => { a=a.slice(); for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];} return a; };
const videosFor = tags => [...new Set(tags.flatMap(g => VIDEOS[g]||[]))];
const initials = n => T(n).split(/[\s–-]+/).filter(Boolean).slice(0,2).map(w=>w[0]).join("").toUpperCase();

function log(event, extra){
  if (!CONFIG.LOG_ENDPOINT) return;
  const body = JSON.stringify({ ts:new Date().toISOString(), event, mode:MODE, version:CONFIG.COURSE_VERSION,
                                user:S.user, attempt:S.attempt, ...extra });
  fetch(CONFIG.LOG_ENDPOINT, { method:"POST", mode:"no-cors", headers:{"Content-Type":"text/plain"}, body }).catch(()=>{});
}

/* ======================= SCENE RENDERERS ======================= */
const SCENES = {
  email(s){
    let body = t(s.body).replace(/\n/g,"<br>");
    (s.links||[]).forEach((l,i) => {
      body = body.replace(`[link:${i}]`, `<a href="#" class="mlink" data-url="${t(l.url)}">${t(l.text)}</a>`);
    });
    return `<div class="mail">
      <div class="mail-bar"><span>Inbox</span><span class="mail-actions">↩ Reply · ↪ Forward · 🗑 Delete · <b class="report">⚑ Report phishing</b></span></div>
      ${s.external ? `<div class="ext">⚠ <b>EXTERNAL:</b> This message came from outside your organisation.</div>` : ""}
      <div class="mail-subj">${t(s.subject)}</div>
      <div class="mail-head">
        <div class="avatar">${esc(initials(s.fromName))}</div>
        <div class="mail-from"><b>${t(s.fromName)}</b> <span class="addr">&lt;${t(s.fromAddr)}&gt;</span><div class="muted small">To: me</div></div>
        <div class="muted small">${t(s.date)}</div>
      </div>
      <div class="mail-body">${body}</div>
      ${(s.attachments||[]).length ? `<div class="atts">${s.attachments.map(a=>`<span class="att">📎 ${t(a.name)} <span class="muted">${t(a.size)}</span></span>`).join("")}</div>` : ""}
      ${(s.links||[]).length ? `<div class="statusbar" aria-live="polite">Tip: hover over (or tap) a link to see where it really goes</div>` : ""}
    </div>`;
  },
  sms(s){
    return `<div class="phone"><div class="phone-top">${t(s.sender)}</div>
      ${s.messages.map(m=>`<div class="bubble them">${t(m)}</div>`).join("")}</div>`;
  },
  chat(s){
    return `<div class="chat ${s.app==="Teams"?"teams":"wa"}">
      <div class="chat-top"><span class="avatar sm">${esc(initials(s.contact))}</span> <b>${t(s.contact)}</b> <span class="muted small">· ${esc(s.app)}</span></div>
      ${s.messages.map(m=>`<div class="bubble them">${m.audio?`<div class="audio">▶ ▁▂▅▃▆▂▅▃▁ ${esc(m.audio)}</div>`:""}${t(m.text)}</div>`).join("")}
    </div>`;
  },
  call(s){
    return `<div class="phone call">
      <div class="call-head"><div class="avatar lg">📞</div><b>${t(s.caller)}</b><div class="muted small">${t(s.label)}</div></div>
      ${s.transcript.map(([w,x])=>`<div class="line"><span class="who">${esc(w)}:</span> “${t(x)}”</div>`).join("")}
      ${s.note?`<div class="note">${t(s.note)}</div>`:""}
    </div>`;
  },
  wifi(s){
    const bars = n => "▂▄▆█".slice(0,n);
    return `<div class="wifi"><div class="wifi-top">📍 ${t(s.location)} — Available networks</div>
      ${s.networks.map(n=>`<div class="net ${n.connected?"connected":""}"><span>${n.secure?"🔒":"🔓"} ${t(n.name)}${n.connected?' <span class="pill">Connected</span>':""}</span><span class="bars">${bars(n.strength)}</span></div>`).join("")}
      ${s.note?`<div class="note">${t(s.note)}</div>`:""}</div>`;
  },
  browser(s){
    const secure = /^https:/.test(T(s.url));
    return `<div class="browser">
      <div class="addr-bar"><span>${secure?"🔒":"⚠️ Not secure"}</span> <span class="url">${t(s.url)}</span></div>
      <div class="page"><h3>${t(s.title)}</h3><p>${t(s.text)}</p>
        ${s.form?`<div class="fake-input">name@${t("{{domain}}")}</div><div class="fake-input">••••••••</div>`:""}
        <span class="fake-btn">${t(s.button)}</span></div></div>`;
  },
  mfa(s){
    return `<div class="phone lock"><div class="clock">${esc(s.time)}</div>
      ${Array.from({length:Math.min(s.count,4)}).map((_,i)=>`<div class="notif" style="opacity:${1-i*0.18}"><b>${esc(s.app)}</b><div>${t(s.text)}</div><div class="notif-actions"><span>Deny</span><span>Approve</span></div></div>`).join("")}
      ${s.count>4?`<div class="muted small center">+${s.count-4} more</div>`:""}
      ${s.note?`<div class="note">${t(s.note)}</div>`:""}</div>`;
  },
  situation(s){
    return `<div class="situation"><div class="sit-icon">${esc(s.icon)}</div><div><b>${t(s.title)}</b><p>${t(s.text)}</p></div></div>`;
  }
};

function wireScene(root){
  const bar = root.querySelector(".statusbar");
  root.querySelectorAll(".mlink").forEach(a => {
    const show = () => { if (bar) { bar.textContent = "🔗 " + a.dataset.url; bar.classList.add("on"); } };
    a.addEventListener("mouseenter", show);
    a.addEventListener("focus", show);
    a.addEventListener("touchstart", show, {passive:true});
    a.addEventListener("click", e => { e.preventDefault(); show(); a.classList.add("shake"); setTimeout(()=>a.classList.remove("shake"),400); });
  });
}

/* ======================= FLOW ======================= */
function render(){ ({intro:renderIntro, quiz:renderQuiz, result:renderResult, remediation:renderRemediation}[S.phase])(); window.scrollTo(0,0); }

function renderIntro(){
  const set = MODE==="initial" ? "A" : "R";
  const groups = GROUP_ORDER.filter(g => QUESTIONS.some(q => q.set===set && q.group===g));
  $app.innerHTML = `
    <header class="hero">
      <div class="kicker">${t("{{org}}")} · Security awareness</div>
      <h1>${MODE==="initial" ? "Cybersecurity Baseline Course" : "6-Month Refresher"}</h1>
      <p>${MODE==="initial" ? "≈ 15 minutes · 12 realistic scenarios · pass mark 80 %" : "≈ 6 minutes · 8 scenarios · pass mark 80 %"}</p>
    </header>
    <section class="card">
      <h2>What's covered</h2>
      <div class="topic-grid">${groups.map(g=>`<div class="topic"><span>${GROUPS[g].icon}</span>${esc(GROUPS[g].title)}</div>`).join("")}</div>
      <p class="muted small">Some messages are genuine, some are attacks. Inspect them as you would in real life — hover over links, check sender addresses and look at the address bar.</p>
    </section>
    ${MODE==="initial" ? `<details class="card"><summary><b>Suggested before you start (optional)</b> — short videos for newcomers</summary>
      <ul class="links">${GROUP_ORDER.map(g=>`<li>${GROUPS[g].icon} ${esc(GROUPS[g].title)}: ${(VIDEOS[g]||[]).map(v=>`<a href="https://www.youtube.com/watch?v=${v}" target="_blank" rel="noopener">video</a>`).join(" · ")}</li>`).join("")}</ul></details>` : ""}
    <section class="card">
      <h2>Your details</h2>
      <div class="form-row"><label>Name<input id="nm" type="text" autocomplete="name"></label>
      <label>Work email<input id="em" type="email" autocomplete="email"></label></div>
      <button id="go" class="primary">Start →</button>
    </section>`;
  document.getElementById("go").onclick = () => {
    const name = document.getElementById("nm").value.trim(), email = document.getElementById("em").value.trim();
    if (!name || !/^\S+@\S+\.\S+$/.test(email)) { alert("Please enter your name and a valid work email."); return; }
    S.user = { name, email }; startQuiz();
  };
}

function startQuiz(){
  const set = MODE==="refresher" ? "R" : (S.attempt===1 ? "A" : "B");
  const pool = QUESTIONS.filter(q => q.set===set);
  // keep topic groups together (in GROUP_ORDER), shuffle within each group
  const items = GROUP_ORDER.flatMap(g => shuffle(pool.filter(q => q.group===g)))
                           .map(q => ({ id:q.id, order: shuffle([0,1,2,3]) }));
  S.quiz = { set, items, i:0, answers:[] };
  S.phase = "quiz"; save(); log("quiz_start", { set }); render();
}
const qById = id => QUESTIONS.find(q => q.id===id);

function renderQuiz(){
  const Q = S.quiz, it = Q.items[Q.i], q = qById(it.id), n = Q.items.length;
  const groupsInRun = [...new Set(Q.items.map(x => qById(x.id).group))];
  const firstOfGroup = Q.i===0 || qById(Q.items[Q.i-1].id).group !== q.group;
  $app.innerHTML = `
    <nav class="steps">${groupsInRun.map(g => {
        const idx = Q.items.map((x,i)=>[i,qById(x.id).group]).filter(([,gg])=>gg===g).map(([i])=>i);
        const state = idx.every(i=>i<Q.i) ? "done" : idx.includes(Q.i) ? "now" : "";
        return `<span class="step ${state}" title="${esc(GROUPS[g].title)}">${GROUPS[g].icon}</span>`; }).join("")}
      <span class="count">${Q.i+1} / ${n}</span></nav>
    <div class="progress"><i style="width:${(Q.i/n)*100}%"></i></div>
    <div class="group-head ${firstOfGroup?"":"sub"}">${GROUPS[q.group].icon} ${esc(GROUPS[q.group].title)}</div>
    <div class="quiz">
      <div class="scene">${SCENES[q.scene.kind](q.scene)}</div>
      <div class="ask card">
        <h2>${t(q.question)}</h2>
        <div class="opts">${it.order.map(k=>`<button class="opt" data-k="${k}">${t(q.options[k])}</button>`).join("")}</div>
        <div id="fb"></div>
      </div>
    </div>`;
  wireScene($app.querySelector(".scene"));
  $app.querySelectorAll(".opt").forEach(b => b.onclick = () => choose(+b.dataset.k));
}

function choose(k){
  const Q = S.quiz, q = qById(Q.items[Q.i].id), ok = k===q.answer;
  Q.answers.push({ id:q.id, group:q.group, chosen:k, correct:ok });
  $app.querySelectorAll(".opt").forEach(b => {
    b.disabled = true; const bk = +b.dataset.k;
    if (bk===q.answer) b.classList.add("correct"); else if (bk===k) b.classList.add("wrong");
  });
  const bar = $app.querySelector(".statusbar"), l = q.scene.links && q.scene.links[0];
  if (bar && l) { bar.textContent = "🔗 " + T(l.url); bar.classList.add("on"); }
  const last = Q.i === Q.items.length-1;
  document.getElementById("fb").innerHTML = `
    <div class="fb ${ok?"ok":"bad"}"><b>${ok?"Correct.":"Not quite."}</b> ${t(q.feedback)}</div>
    <button id="nx" class="primary">${last?"See my result":"Next →"}</button>`;
  document.getElementById("nx").onclick = () => { if (last) finishQuiz(); else { Q.i++; save(); render(); } };
  save();
}

function finishQuiz(){
  const A = S.quiz.answers, score = A.filter(a=>a.correct).length / A.length;
  S.lastScore = score;
  S.missedTags = [...new Set(A.filter(a=>!a.correct).map(a=>a.group))];
  S.phase = "result"; save();
  log("quiz_end", { set:S.quiz.set, score:Math.round(score*100), passed:score>=CONFIG.PASS_MARK, missed:S.missedTags.join("|") });
  render();
}

function renderResult(){
  const A = S.quiz.answers, pct = Math.round(S.lastScore*100), pass = S.lastScore >= CONFIG.PASS_MARK;
  const rows = GROUP_ORDER.filter(g => A.some(a=>a.group===g)).map(g => {
    const ga = A.filter(a=>a.group===g), c = ga.filter(a=>a.correct).length;
    return `<tr><td>${GROUPS[g].icon} ${esc(GROUPS[g].title)}</td><td class="r">${c}/${ga.length}</td><td>${c===ga.length?"✅":"⚠️"}</td></tr>`;
  }).join("");
  $app.innerHTML = `
    <header class="hero ${pass?"pass":"fail"}"><div class="score">${pct}%</div>
      <h1>${pass ? "Passed — well done" : "Not yet passed"}</h1>
      <p>${pass ? `${esc(S.user.name)}, your completion is recorded (${new Date().toLocaleDateString()} · ${CONFIG.COURSE_VERSION}).`
                : "Watch the short videos for the topics marked ⚠️. The retake unlocks once each one is complete."}</p></header>
    <section class="card"><h2>Results by topic</h2><table class="res">${rows}</table></section>
    ${pass ? "" : `<button id="rem" class="primary">Go to required videos →</button>`}`;
  if (!pass) document.getElementById("rem").onclick = () => { S.phase="remediation"; S.watched={}; save(); render(); };
}

/* ---------- Remediation with strict YouTube gating ---------- */
function renderRemediation(){
  const vids = videosFor(S.missedTags);
  $app.innerHTML = `
    ${S.fromSimulation ? `<div class="fb bad"><b>This was a simulated phishing test.</b> No harm done — please complete the short video below.</div>` : ""}
    <header class="hero"><h1>Required videos</h1><p>Topics: ${S.missedTags.map(g=>`${GROUPS[g].icon} ${esc(GROUPS[g].title)}`).join(" · ")}</p>
    <p class="small">Play each video to the end. Skipping forward is disabled.</p></header>
    <div class="vids">${vids.map(v=>`<div class="vid card"><div class="player"><div id="p_${v}"></div></div>
       <div class="status" id="s_${v}">${S.watched[v]?"✅ Completed":"○ Not completed"}</div></div>`).join("")}</div>
    <button id="retake" class="primary" disabled>${S.fromSimulation ? "Finish" : (MODE==="initial" ? "Start retake (new scenarios) →" : "Retake →")}</button>`;
  document.getElementById("retake").onclick = () => {
    if (S.fromSimulation) {
      log("simulation_remediated", { rid:S.rid }); S.fromSimulation=false; S.phase="intro"; save();
      $app.innerHTML = `<header class="hero pass"><h1>Thank you</h1><p>Remediation recorded.</p></header>`; return;
    }
    S.attempt++; startQuiz();
  };
  loadYT(() => vids.forEach(makePlayer));
  updateGate(vids);
}

function loadYT(cb){
  if (window.YT && YT.Player) return cb();
  window.onYouTubeIframeAPIReady = cb;
  const s = document.createElement("script"); s.src = "https://www.youtube.com/iframe_api"; document.head.appendChild(s);
}

function makePlayer(v){
  let lastT = 0, played = 0, timer = null;
  new YT.Player("p_"+v, {
    videoId: v,
    playerVars: { rel:0, playsinline:1, disablekb:1 },
    events: {
      onStateChange: e => {
        const p = e.target;
        if (e.data === YT.PlayerState.PLAYING) {
          clearInterval(timer);
          timer = setInterval(() => {
            const now = p.getCurrentTime();
            if (now - lastT > CONFIG.MAX_SKIP_SECONDS) { p.seekTo(lastT, true); return; }
            if (now > lastT) played += (now - lastT);
            lastT = Math.max(lastT, now);
          }, 500);
        } else clearInterval(timer);
        if (e.data === YT.PlayerState.ENDED) {
          const el = document.getElementById("s_"+v), dur = p.getDuration() || 1;
          if (played / dur >= CONFIG.MIN_WATCH_RATIO) {
            S.watched[v] = true; save(); log("video_complete", { video:v }); el.textContent = "✅ Completed";
          } else el.textContent = "⚠ Not counted — please watch without skipping";
          updateGate(videosFor(S.missedTags));
        }
      },
      onError: e => {
        document.getElementById("s_"+v).textContent = `⚠ This video can't be embedded (error ${e.data}). Contact the training administrator.`;
      }
    }
  });
}

function updateGate(vids){
  const btn = document.getElementById("retake");
  if (btn) btn.disabled = !vids.every(v => S.watched[v]);
}

render();
