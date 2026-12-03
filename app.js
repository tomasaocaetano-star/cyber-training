/* =====================================================================
   CONFIG — behaviour settings. Content (questions, topics, videos,
   names/domains) lives in questions.json.
   ===================================================================== */
const CONFIG = {
  PASS_MARK: 0.8,              // 80 %
  MIN_WATCH_RATIO: 0.9,        // must actually play >= 90 % of each required video
  MAX_SKIP_SECONDS: 2,         // forward jumps bigger than this are rewound
  LOG_ENDPOINT: "",            // optional logging URL (Apps Script / Power Automate). "" = off
  GUIDE_PDF: "guide.pdf",
  GUIDE_NAME: "Cybersecurity-Best-Practices.pdf"
};

let DB = null, GROUPS = {}, VARS = {}, GROUP_ORDER = [], S = null, KEY = "";
const params = new URLSearchParams(location.search);
const MODE = params.get("mode") === "refresher" ? "refresher" : "initial";
const $app = document.getElementById("app");

/* ======================= HELPERS ======================= */
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const T = s => String(s).replace(/\{\{(\w+)\}\}/g, (_, k) => VARS[k] ?? "");
const t = s => esc(T(s));
const LEGIT_TEXT = "It's legitimate — I can act on it normally";
const optText = o => o === "@LEGIT" ? LEGIT_TEXT : o;
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const videosFor = tags => [...new Set(tags.flatMap(g => (GROUPS[g] && GROUPS[g].videos) || []))];
const initials = n => T(n).replace(/\(.*?\)/g, "").split(/[\s–-]+/).filter(Boolean).slice(0, 2).map(w => w[0]).join("").toUpperCase();
const hue = n => { let h = 0; for (const c of T(n)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const qById = id => DB.questions.find(q => q.id === id);

const store = {
  get(k, d) { try { const v = sessionStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
const seen = {   // question ids this browser has already been shown (so refreshers prefer new ones)
  get() { try { return JSON.parse(localStorage.getItem("cst_seen") || "[]"); } catch (e) { return []; } },
  add(ids) { try { localStorage.setItem("cst_seen", JSON.stringify([...new Set([...this.get(), ...ids])])); } catch (e) {} }
};
const save = () => store.set(KEY, S);

function log(event, extra) {
  if (!CONFIG.LOG_ENDPOINT) return;
  const body = JSON.stringify({ ts: new Date().toISOString(), event, mode: MODE, version: DB.version,
                                user: S.user, attempt: S.attempt, ...extra });
  fetch(CONFIG.LOG_ENDPOINT, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain" }, body }).catch(() => {});
}

/* ======================= QUESTION DRAW ======================= */
/* Draws the quota per topic from the database, preferring questions not yet seen,
   guarantees at least `minLegit` genuine messages, keeps topics grouped (easy → hard). */
function draw(mode) {
  const plan = DB.plan[mode];
  const used = new Set([...(S.usedIds || []), ...seen.get()]);
  let picked = [];
  for (const [g, n] of Object.entries(plan.quota)) {
    const all = DB.questions.filter(q => q.topic === g);
    const fresh = shuffle(all.filter(q => !used.has(q.id)));
    const old = shuffle(all.filter(q => used.has(q.id)));
    picked.push(...[...fresh, ...old].slice(0, n));
  }
  let guard = 0;
  while (picked.filter(q => q.legit).length < (plan.minLegit || 0) && guard++ < 20) {
    let swapped = false;
    const pool = DB.questions.filter(q => q.legit && !picked.includes(q));
    const cands = [...shuffle(pool.filter(q => !used.has(q.id))), ...shuffle(pool.filter(q => used.has(q.id)))];
    for (const cand of cands) {
      const v = picked.findIndex(q => q.topic === cand.topic && !q.legit);
      if (v >= 0) { picked[v] = cand; swapped = true; break; }
    }
    if (!swapped) break;
  }
  return picked.sort((a, b) => GROUP_ORDER.indexOf(a.topic) - GROUP_ORDER.indexOf(b.topic) || a.difficulty - b.difficulty);
}

/* ======================= SCENE RENDERERS ======================= */
const ICON = {
  reply:  '<svg viewBox="0 0 20 20" width="16" height="16"><path d="M8 4 2 9.5 8 15v-3.2c4.2 0 7 1 9 4.2-.5-4.6-3.2-8.4-9-8.8z" fill="currentColor"/></svg>',
  replyAll: '<svg viewBox="0 0 20 20" width="16" height="16"><path d="M6 4 0 9.5 6 15V4zm3 0v3.2c4.4.5 7.200 3 8.500 7.800C17 10 14 8 9 8v3.500L15 7z" fill="currentColor" opacity=".9"/></svg>',
  fwd:    '<svg viewBox="0 0 20 20" width="16" height="16"><path d="M12 4l6 5.500-6 5.500v-3.200c-4.200 0-7 1-9 4.200.5-4.600 3.200-8.400 9-8.800z" fill="currentColor"/></svg>',
  del:    '<svg viewBox="0 0 20 20" width="16" height="16"><path d="M7 3h6l1 1.500h3V6H3V4.500h3zM5 7h10l-.8 10H5.800z" fill="currentColor"/></svg>',
  flag:   '<svg viewBox="0 0 20 20" width="16" height="16"><path d="M5 2v16h1.500v-6H16l-2-4.500L16 3H6.500V2z" fill="currentColor"/></svg>',
  info:   '<svg viewBox="0 0 20 20" width="16" height="16"><circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M9.200 9h1.600v5H9.200zM9.200 6h1.600v1.600H9.200z" fill="currentColor"/></svg>'
};
const fileType = n => { const e = (n.split(".").pop() || "").toLowerCase();
  return ({ pdf:["PDF","#d13438"], html:["HTM","#6b6b6b"], htm:["HTM","#6b6b6b"], zip:["ZIP","#c19c00"], xlsx:["XLS","#107c41"], docx:["DOC","#185abd"] })[e] || [e.toUpperCase().slice(0,3), "#6b6b6b"]; };

const SCENES = {
  email(s) {
    let body = t(s.body).replace(/\n/g, "<br>");
    (s.links || []).forEach((l, i) => {
      body = body.replace(`[link:${i}]`, `<a href="#" class="mlink" data-url="${t(l.url)}">${t(l.text)}</a>`);
    });
    const atts = (s.attachments || []).map(a => { const [ext, col] = fileType(T(a.name));
      return `<div class="ol-att"><span class="ol-ft" style="background:${col}">${esc(ext)}</span><span class="ol-an"><b>${t(a.name)}</b><br><span class="muted small">${t(a.size)}</span></span><span class="ol-caret">▾</span></div>`; }).join("");
    return `<div class="ol">
      <div class="ol-top"><span class="ol-app">Mail</span><span class="ol-search">Search</span><span class="ol-me">Me</span></div>
      <div class="ol-tools">
        <span class="tool">${ICON.reply} Reply</span><span class="tool">${ICON.replyAll} Reply all</span><span class="tool">${ICON.fwd} Forward</span>
        <span class="vsep"></span><span class="tool">${ICON.del} Delete</span>
        <span class="tool rep">${ICON.flag} Report ▾</span>
      </div>
      <div class="ol-read">
        <div class="ol-subject">${t(s.subject)}</div>
        <div class="ol-head">
          <div class="ol-av" style="background:hsl(${hue(s.fromName)} 45% 38%)">${esc(initials(s.fromName))}</div>
          <div class="ol-from"><b>${t(s.fromName)}</b> <span class="addr">&lt;${t(s.fromAddr)}&gt;</span>
            <div class="muted small">To: Me</div></div>
          <div class="ol-date">${t(s.date)}</div>
        </div>
        ${s.external ? `<div class="ol-banner">${ICON.info}<span><b>CAUTION:</b> This email originated from outside of the organisation. Do not click links or open attachments unless you recognise the sender and know the content is safe.</span></div>` : ""}
        <div class="ol-body">${body}</div>
        ${atts ? `<div class="ol-atts">${atts}</div>` : ""}
        <div class="ol-foot"><span class="btn-o">${ICON.reply} Reply</span><span class="btn-o">${ICON.fwd} Forward</span></div>
      </div>
      ${(s.links || []).length ? `<div class="statusbar" aria-live="polite">Hover over (or tap) a link to see where it really goes</div>` : ""}
    </div>`;
  },
  sms(s) {
    return `<div class="phone"><div class="phone-top">${t(s.sender)}</div>
      ${s.messages.map(m => `<div class="bubble them">${t(m)}</div>`).join("")}</div>`;
  },
  chat(s) {
    return `<div class="chat ${s.app === "Teams" ? "teams" : "wa"}">
      <div class="chat-top"><span class="avatar sm">${esc(initials(s.contact))}</span> <b>${t(s.contact)}</b> <span class="muted small">· ${esc(s.app)}</span></div>
      ${s.messages.map(m => `<div class="bubble them">${m.audio ? `<div class="audio">▶ ▁▂▅▃▆▂▅▃▁ ${esc(m.audio)}</div>` : ""}${t(m.text)}</div>`).join("")}
    </div>`;
  },
  call(s) {
    return `<div class="phone call">
      <div class="call-head"><div class="avatar lg">📞</div><b>${t(s.caller)}</b><div class="muted small">${t(s.label)}</div></div>
      ${s.transcript.map(([w, x]) => `<div class="line"><span class="who">${esc(w)}:</span> “${t(x)}”</div>`).join("")}
      ${s.note ? `<div class="note">${t(s.note)}</div>` : ""}
    </div>`;
  },
  wifi(s) {
    const bars = n => "▂▄▆█".slice(0, n);
    return `<div class="wifi"><div class="wifi-top">📍 ${t(s.location)} — Available networks</div>
      ${s.networks.map(n => `<div class="net ${n.connected ? "connected" : ""}"><span>${n.secure ? "🔒" : "🔓"} ${t(n.name)}${n.connected ? ' <span class="pill">Connected</span>' : ""}</span><span class="bars">${bars(n.strength)}</span></div>`).join("")}
      ${s.note ? `<div class="note">${t(s.note)}</div>` : ""}</div>`;
  },
  browser(s) {
    const secure = /^https:/.test(T(s.url));
    return `<div class="browser">
      <div class="addr-bar"><span>${secure ? "🔒" : "⚠️ Not secure"}</span> <span class="url">${t(s.url)}</span></div>
      <div class="page"><h3>${t(s.title)}</h3><p>${t(s.text)}</p>
        ${s.form ? `<div class="fake-input">name@${t("{{domain}}")}</div><div class="fake-input">••••••••</div>` : ""}
        <span class="fake-btn">${t(s.button)}</span></div></div>`;
  },
  mfa(s) {
    return `<div class="phone lock"><div class="clock">${esc(s.time)}</div>
      ${Array.from({ length: Math.min(s.count, 4) }).map((_, i) => `<div class="notif" style="opacity:${1 - i * 0.18}"><b>${esc(s.app)}</b><div>${t(s.text)}</div><div class="notif-actions"><span>Deny</span><span>Approve</span></div></div>`).join("")}
      ${s.count > 4 ? `<div class="muted small center">+${s.count - 4} more</div>` : ""}
      ${s.note ? `<div class="note">${t(s.note)}</div>` : ""}</div>`;
  },
  situation(s) {
    return `<div class="situation"><div class="sit-icon">${esc(s.icon)}</div><div><b>${t(s.title)}</b><p>${t(s.text)}</p></div></div>`;
  }
};

function wireScene(root) {
  const bar = root.querySelector(".statusbar");
  root.querySelectorAll(".mlink").forEach(a => {
    const show = () => { if (bar) { bar.textContent = "🔗 " + a.dataset.url; bar.classList.add("on"); } };
    a.addEventListener("mouseenter", show);
    a.addEventListener("focus", show);
    a.addEventListener("touchstart", show, { passive: true });
    a.addEventListener("click", e => { e.preventDefault(); show(); a.classList.add("shake"); setTimeout(() => a.classList.remove("shake"), 400); });
  });
}

/* ======================= FLOW ======================= */
function render() { ({ intro: renderIntro, quiz: renderQuiz, result: renderResult, remediation: renderRemediation }[S.phase])(); window.scrollTo(0, 0); }

const guideCard = () => `<section class="card dl">
  <div><b>📄 Best-practice guide (PDF)</b><div class="muted small">Do's and don'ts for every topic, how to report an incident, and a checklist for before you click.</div></div>
  <a class="btn primary" href="${CONFIG.GUIDE_PDF}" download="${CONFIG.GUIDE_NAME}">Download PDF</a></section>`;

function renderIntro() {
  const groups = Object.keys(DB.plan[MODE].quota);
  const n = Object.values(DB.plan[MODE].quota).reduce((a, b) => a + b, 0);
  $app.innerHTML = `
    <header class="hero">
      <div class="kicker">${t("{{org}}")} · Security awareness</div>
      <h1>${MODE === "initial" ? "Cybersecurity Baseline Course" : "6-Month Refresher"}</h1>
      <p>${MODE === "initial" ? `≈ 15 minutes · ${n} realistic scenarios · pass mark 80 %` : `≈ 6 minutes · ${n} scenarios · pass mark 80 %`}</p>
    </header>
    <section class="card">
      <h2>What's covered</h2>
      <div class="topic-grid">${groups.map(g => `<div class="topic"><span>${GROUPS[g].icon}</span>${esc(GROUPS[g].title)}</div>`).join("")}</div>
      <p class="muted small">Some messages are genuine, some are attacks. Inspect them as you would in real life — hover over links, check sender addresses and look at the address bar. You can go back to earlier scenarios with the arrows, but answers are locked once given.</p>
    </section>
    ${MODE === "initial" ? `<details class="card"><summary><b>Suggested before you start (optional)</b> — short videos for newcomers</summary>
      <ul class="links">${GROUP_ORDER.map(g => `<li>${GROUPS[g].icon} ${esc(GROUPS[g].title)}: ${(GROUPS[g].videos || []).map(v => `<a href="https://www.youtube.com/watch?v=${v}" target="_blank" rel="noopener">video</a>`).join(" · ")}</li>`).join("")}</ul></details>` : ""}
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

function startQuiz() {
  const picked = draw(MODE === "refresher" ? "refresher" : "initial");
  S.usedIds = [...new Set([...(S.usedIds || []), ...picked.map(q => q.id)])];
  seen.add(picked.map(q => q.id));
  S.quiz = { items: picked.map(q => ({ id: q.id, order: shuffle([0, 1, 2, 3]) })), i: 0, answers: [] };
  S.phase = "quiz"; save(); log("quiz_start", { ids: picked.map(q => q.id).join("|") }); render();
}

const answered = i => !!S.quiz.answers[i];
function go(i) {
  const Q = S.quiz;
  if (i < 0 || i >= Q.items.length || i > Q.answers.filter(Boolean).length) return;   // can't jump past the first unanswered
  Q.i = i; save(); render();
}
function next() {
  const Q = S.quiz;
  if (!answered(Q.i)) return;
  if (Q.i === Q.items.length - 1) finishQuiz(); else go(Q.i + 1);
}

function renderQuiz() {
  const Q = S.quiz, it = Q.items[Q.i], q = qById(it.id), n = Q.items.length, a = Q.answers[Q.i];
  const groupsInRun = [...new Set(Q.items.map(x => qById(x.id).topic))];
  const firstOfGroup = Q.i === 0 || qById(Q.items[Q.i - 1].id).topic !== q.topic;
  const last = Q.i === n - 1;
  $app.innerHTML = `
    <div class="topnav">
      <button class="arrow" id="prev" aria-label="Previous scenario" ${Q.i === 0 ? "disabled" : ""}>←</button>
      <nav class="steps">${groupsInRun.map(g => {
          const idx = Q.items.map((x, i) => [i, qById(x.id).topic]).filter(([, gg]) => gg === g).map(([i]) => i);
          const state = idx.every(i => i < Q.i) ? "done" : idx.includes(Q.i) ? "now" : "";
          return `<span class="step ${state}" title="${esc(GROUPS[g].title)}">${GROUPS[g].icon}</span>`; }).join("")}
        <span class="count">${Q.i + 1} / ${n}</span></nav>
      <button class="arrow" id="fwd" aria-label="${last ? "See result" : "Next scenario"}" ${a ? "" : "disabled"}>→</button>
    </div>
    <div class="progress"><i style="width:${(Q.answers.filter(Boolean).length / n) * 100}%"></i></div>
    <div class="group-head ${firstOfGroup ? "" : "sub"}">${GROUPS[q.topic].icon} ${esc(GROUPS[q.topic].title)}</div>
    <div class="quiz">
      <div class="scene">${SCENES[q.scene.kind](q.scene)}</div>
      <div class="ask card">
        <h2>${t(q.question)}</h2>
        <div class="opts">${it.order.map(k => `<button class="opt ${a ? (k === q.answer ? "correct" : (k === a.chosen ? "wrong" : "")) : ""}" data-k="${k}" ${a ? "disabled" : ""}>${t(optText(q.options[k]))}</button>`).join("")}</div>
        <div id="fb">${a ? feedbackHtml(q, a.correct, last) : ""}</div>
      </div>
    </div>`;
  wireScene($app.querySelector(".scene"));
  if (a) { const bar = $app.querySelector(".statusbar"), l = q.scene.links && q.scene.links[0]; if (bar && l) { bar.textContent = "🔗 " + T(l.url); bar.classList.add("on"); } }
  $app.querySelectorAll(".opt").forEach(b => b.onclick = () => choose(+b.dataset.k));
  document.getElementById("prev").onclick = () => go(Q.i - 1);
  document.getElementById("fwd").onclick = next;
  const nx = document.getElementById("nx"); if (nx) nx.onclick = next;
}

const feedbackHtml = (q, ok, last) => `
  <div class="fb ${ok ? "ok" : "bad"}"><b>${ok ? "Correct." : "Not quite."}</b> ${t(q.feedback)}</div>
  <button id="nx" class="primary">${last ? "See my result" : "Next →"}</button>`;

function choose(k) {
  const Q = S.quiz, q = qById(Q.items[Q.i].id);
  if (Q.answers[Q.i]) return;
  Q.answers[Q.i] = { id: q.id, topic: q.topic, chosen: k, correct: k === q.answer };
  save(); renderQuiz();
}

function finishQuiz() {
  const A = S.quiz.answers, score = A.filter(a => a.correct).length / A.length;
  S.lastScore = score;
  S.missedTags = [...new Set(A.filter(a => !a.correct).map(a => a.topic))];
  S.phase = "result"; save();
  log("quiz_end", { score: Math.round(score * 100), passed: score >= CONFIG.PASS_MARK, missed: S.missedTags.join("|") });
  render();
}

function renderResult() {
  const A = S.quiz.answers, pct = Math.round(S.lastScore * 100), pass = S.lastScore >= CONFIG.PASS_MARK;
  const rows = GROUP_ORDER.filter(g => A.some(a => a.topic === g)).map(g => {
    const ga = A.filter(a => a.topic === g), c = ga.filter(a => a.correct).length;
    return `<tr><td>${GROUPS[g].icon} ${esc(GROUPS[g].title)}</td><td class="r">${c}/${ga.length}</td><td>${c === ga.length ? "✅" : "⚠️"}</td></tr>`;
  }).join("");
  $app.innerHTML = `
    <header class="hero ${pass ? "pass" : "fail"}"><div class="score">${pct}%</div>
      <h1>${pass ? "Passed — well done" : "Not yet passed"}</h1>
      <p>${pass ? `${esc(S.user.name)}, your completion is recorded (${new Date().toLocaleDateString()} · ${esc(DB.version)}).`
                : "Watch the short videos for the topics marked ⚠️. The retake unlocks once each one is complete."}</p></header>
    <section class="card"><h2>Results by topic</h2><table class="res">${rows}</table></section>
    ${guideCard()}
    ${pass ? "" : `<button id="rem" class="primary">Go to required videos →</button>`}`;
  if (!pass) document.getElementById("rem").onclick = () => { S.phase = "remediation"; S.watched = {}; save(); render(); };
}

/* ---------- Remediation with strict YouTube gating ---------- */
function renderRemediation() {
  const vids = videosFor(S.missedTags);
  $app.innerHTML = `
    ${S.fromSimulation ? `<div class="fb bad"><b>This was a simulated phishing test.</b> No harm done — please complete the short video below.</div>` : ""}
    <header class="hero"><h1>Required videos</h1><p>Topics: ${S.missedTags.map(g => `${GROUPS[g].icon} ${esc(GROUPS[g].title)}`).join(" · ")}</p>
    <p class="small">Play each video to the end. Skipping forward is disabled.</p></header>
    <div class="vids">${vids.map(v => `<div class="vid card"><div class="player"><div id="p_${v}"></div></div>
       <div class="status" id="s_${v}">${S.watched[v] ? "✅ Completed" : "○ Not completed"}</div></div>`).join("")}</div>
    ${guideCard()}
    <button id="retake" class="primary" disabled>${S.fromSimulation ? "Finish" : (MODE === "initial" ? "Start retake (new scenarios) →" : "Retake →")}</button>`;
  document.getElementById("retake").onclick = () => {
    if (S.fromSimulation) {
      log("simulation_remediated", { rid: S.rid }); S.fromSimulation = false; S.phase = "intro"; save();
      $app.innerHTML = `<header class="hero pass"><h1>Thank you</h1><p>Remediation recorded.</p></header>${guideCard()}`; return;
    }
    S.attempt++; startQuiz();
  };
  loadYT(() => vids.forEach(makePlayer));
  updateGate(vids);
}

function loadYT(cb) {
  if (window.YT && YT.Player) return cb();
  window.onYouTubeIframeAPIReady = cb;
  const s = document.createElement("script"); s.src = "https://www.youtube.com/iframe_api"; document.head.appendChild(s);
}

function makePlayer(v) {
  let lastT = 0, played = 0, timer = null;
  new YT.Player("p_" + v, {
    videoId: v,
    playerVars: { rel: 0, playsinline: 1, disablekb: 1 },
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
          const el = document.getElementById("s_" + v), dur = p.getDuration() || 1;
          if (played / dur >= CONFIG.MIN_WATCH_RATIO) {
            S.watched[v] = true; save(); log("video_complete", { video: v }); el.textContent = "✅ Completed";
          } else el.textContent = "⚠ Not counted — please watch without skipping";
          updateGate(videosFor(S.missedTags));
        }
      },
      onError: e => {
        document.getElementById("s_" + v).textContent = `⚠ This video can't be embedded (error ${e.data}). Contact the training administrator.`;
      }
    }
  });
}

function updateGate(vids) {
  const btn = document.getElementById("retake");
  if (btn) btn.disabled = !vids.every(v => S.watched[v]);
}

/* ======================= START ======================= */
document.addEventListener("keydown", e => {
  if (!S || S.phase !== "quiz" || /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
  if (e.key === "ArrowLeft") go(S.quiz.i - 1);
  if (e.key === "ArrowRight") next();
});

fetch("questions.json", { cache: "no-store" })
  .then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
  .then(db => {
    DB = db; GROUPS = db.topics; VARS = db.vars || {}; GROUP_ORDER = Object.keys(db.topics);
    KEY = "cst_" + MODE + "_" + db.version;
    S = store.get(KEY, { user: null, attempt: 1, phase: "intro", missedTags: [], watched: {}, usedIds: [] });
    if (params.get("src") === "gophish") {
      S = { user: null, attempt: 1, phase: "remediation", missedTags: [params.get("tag") || "phishing_scams"],
            watched: {}, fromSimulation: true, rid: params.get("rid") || "", usedIds: [] };
      save(); log("gophish_click", { rid: S.rid });
    }
    render();
  })
  .catch(err => {
    $app.innerHTML = `<div class="card fb bad"><b>The question bank could not be loaded</b> (${esc(err.message)}).
      Open this page from the website address, not as a local file. If it is on the website, check that questions.json is in the same folder as index.html.</div>`;
  });
