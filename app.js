/* ============================================================================
 * Advanced Omega II Strategy Quiz — application logic.
 * ==========================================================================*/
'use strict';
const STORE = 'omega2quiz.v1';
const $ = id => document.getElementById(id);

/* ---- persistent state ---- */
function load(){
  // Object.assign over blank() so a store written by an older build (which had no
  // count-drill keys) picks up the new fields instead of yielding undefined.
  try{ return Object.assign(blank(), JSON.parse(localStorage.getItem(STORE)) || {}); }
  catch(e){ return blank(); }
}
function blank(){ return {current:null, history:[], stats:{}, count:null, countHistory:[], cellsOff:{}, presets:[]}; }
function save(){ localStorage.setItem(STORE, JSON.stringify(state)); }
let state = load();

/* ---- category hand orderings (what rows each table quizzes) ---- */
const HAND_ROWS = {
  hardSD: [17,16,15,14,13,12],
  softSD: [19,18,17],
  hardDbl:[11,10,9,8],
  softDbl:[20,19,18,17,16,15,14,13],
  surr:   [17,16,15,14,13],
  split:  ['A','10','9','8','7','6','5','4','3','2'],
};

const REP_HARD = {17:['10','7'],16:['10','6'],15:['10','5'],14:['10','4'],13:['10','3'],
  12:['10','2'],11:['7','4'],10:['6','4'],9:['5','4'],8:['5','3']};

/* Build the display fields for a normal (non-exceptional) item. */
function handDisplay(cat, handKey){
  const t = CATS[cat].handType;
  if(t === 'hardTotal') return {player:REP_HARD[handKey].slice(), sub:'hard '+handKey};
  if(t === 'soft'){ const other = handKey-11; return {player:['A', String(other)], sub:'soft '+handKey}; }
  // pair
  const r = handKey;
  return {player:[r,r], sub: r==='A' ? 'pair of aces' : 'pair of '+r+'’s'};
}

/* ---- which table cells are in play ----------------------------------------
 * Stored as an *off*-list (`state.cellsOff`), so anything not named is on: the
 * default is "everything", and cells added to the tables later default on too.
 * The key is built from the canonical HAND_ROWS / CATS.dealers values, which are
 * what both the queue builder and the picker iterate, so they always agree.
 * ------------------------------------------------------------------------- */
function cellKey(cat, handKey, dealer){ return `${cat}|${handKey}|${dealer}`; }
function cellOn(cat, handKey, dealer){ return !state.cellsOff[cellKey(cat,handKey,dealer)]; }
function setCellOn(cat, handKey, dealer, on){
  const k = cellKey(cat, handKey, dealer);
  if(on) delete state.cellsOff[k]; else state.cellsOff[k] = true;
}
/* Walk every cell that actually exists in the given categories. */
function eachCell(cats, rules, fn){
  cats.forEach(cat=>HAND_ROWS[cat].forEach(handKey=>CATS[cat].dealers.forEach(dealer=>{
    const raw = rawCell(cat, handKey, dealer, rules);
    if(raw !== undefined) fn(cat, handKey, dealer, raw);
  })));
}
function countCells(cats, rules){
  let total = 0, on = 0;
  eachCell(cats, rules, (cat,hk,d)=>{ total++; if(cellOn(cat,hk,d)) on++; });
  return {total, on};
}

/* ---- build the shuffled question queue for selected categories ---- */
function buildQueue(cats, rules){
  const q = [];
  cats.forEach(cat=>{
    HAND_ROWS[cat].forEach(handKey=>{
      CATS[cat].dealers.forEach(dealer=>{
        const raw = rawCell(cat, handKey, dealer, rules);
        if(raw === undefined) return;
        if(!cellOn(cat, handKey, dealer)) return;   // switched off in the picker
        const correct = normalize(cat, raw);
        const disp = handDisplay(cat, handKey);
        q.push({
          cat, handKey, dealer, exc:false,
          player:disp.player, playerSub:disp.sub,
          correct,
          key:`${cat}|${handKey}|${dealer}|`
        });
      });
    });
  });

  // ---- exceptional extra questions (composition-dependent) ----
  const add = (cat,handKey,dealer,player,sub,correct,note) => q.push(
    {cat,handKey,dealer,exc:true,player,playerSub:sub,correct,note,
     key:`${cat}|${handKey}|${dealer}|x`});

  // …each one rides along with the ordinary cell it is an exception to, so turning
  // that cell off in the picker drops the exception question with it.
  if(cats.includes('hardSD') && cellOn('hardSD',14,10)){
    // (7,7) vs 10 standing — deck dependent within 1–2 decks
    const v = rules.decks === '2' ? 6 : 1;
    add('hardSD',14,10,['7','7'],'hard 14 · (7,7)',
      {kind:'index',value:v,dir:'gte',alt:null},
      `Composition exception: a (7,7) fourteen vs 10 stands at ${fmtTC(v)} in a ${rules.decks==='2'?'double':'single'}-deck game (a normal hard 14 vs 10 stands at +15).`);
  }
  if(cats.includes('surr')){
    if(cellOn('surr',16,10)) add('surr',16,10,['8','8'],'hard 16 · (8,8)',
      {kind:'index',value:3,dir:'gte',alt:null},
      'Composition exception: (8,8) vs 10 — surrender at +3 (a normal hard 16 vs 10 surrenders at −4).');
    if(cellOn('surr',14,10)) add('surr',14,10,['7','7'],'hard 14 · (7,7)',
      {kind:'index',value:2,dir:'gte',alt:null},
      'Composition exception: (7,7) vs 10 — surrender at +2 (a normal hard 14 vs 10 surrenders at +6).');
  }

  // Fisher–Yates
  for(let i=q.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [q[i],q[j]]=[q[j],q[i]]; }
  return q;
}

/* ============================ SCREEN CONTROL ============================ */
const screens = {setup:$('scSetup'), rules:$('scRules'), quiz:$('scQuiz'), done:$('scDone'),
  history:$('scHistory'), count:$('scCount'), countDone:$('scCountDone'), cells:$('scCells')};
function show(name){ for(const k in screens) screens[k].classList.toggle('hide', k!==name); }

/* ---- attempt timer: accumulate active time spent on a quiz ---- */
let sessionStart = null, tickTimer = null;
function accrue(){  // fold elapsed-since-sessionStart into current.elapsedMs, keep running
  if(sessionStart != null && state.current){
    state.current.elapsedMs = (state.current.elapsedMs||0) + (Date.now() - sessionStart);
    sessionStart = Date.now();
  }
}
function startTiming(){
  if(!state.current) return;
  sessionStart = Date.now();
  if(!tickTimer) tickTimer = setInterval(tick, 1000);
  tick();
}
function pauseTiming(){
  accrue(); sessionStart = null;
  if(tickTimer){ clearInterval(tickTimer); tickTimer = null; }
  save();
}
function tick(){
  accrue();
  const el = $('qTime');
  if(el && state.current) el.textContent = fmtClock(state.current.elapsedMs||0);
  save();   // tiny object; persist every second so a mid-question reload keeps the time
}
function fmtClock(ms){
  const s = Math.floor(ms/1000), h = Math.floor(s/3600), m = Math.floor(s%3600/60), ss = s%60;
  const mm = String(m).padStart(2,'0'), sc = String(ss).padStart(2,'0');
  return h ? `${h}:${mm}:${sc}` : `${mm}:${sc}`;
}
function fmtDur(ms){
  if(!ms) return '0s';
  const s = Math.floor(ms/1000), h = Math.floor(s/3600), m = Math.floor(s%3600/60), ss = s%60;
  if(h) return `${h}h ${m}m ${ss}s`;
  if(m) return `${m}m ${ss}s`;
  return `${ss}s`;
}
// pause timing when the tab is hidden; resume when it returns to the quiz screen
document.addEventListener('visibilitychange', ()=>{
  if(document.hidden){
    if(sessionStart != null) pauseTiming();
    if(cSession != null) cPauseTiming();
  }else{
    if(state.current && !screens.quiz.classList.contains('hide')) startTiming();
    if(state.count && !screens.count.classList.contains('hide')) cStartTiming();
  }
});
window.addEventListener('beforeunload', ()=>{ accrue(); cAccrue(); save(); });

/* ---------------- SETUP ---------------- */
const catBox = $('cats');
Object.values(CATS).forEach(c=>{
  const l=document.createElement('label'); l.className='opt';
  l.innerHTML=`<input type="checkbox" value="${c.key}">
    <span><span class="t">${c.short}</span><br><span class="d">${c.desc}</span></span>`;
  catBox.appendChild(l);
});
catBox.addEventListener('change', ()=>{
  $('btnNext').disabled = selectedCats().length===0;
});
function selectedCats(){
  return [...catBox.querySelectorAll('input:checked')].map(i=>i.value);
}

function openRulesScreen(){
  const cats = selectedCats();
  const anyRule = cats.includes('split') || cats.includes('hardSD');
  $('ruleDas').style.display = cats.includes('split') ? '' : 'none';
  $('ruleDecks').style.display = cats.includes('hardSD') ? '' : 'none';
  $('rulesHint').textContent = anyRule
    ? 'Table rules change some of the correct index numbers, so we pin them down before starting.'
    : 'No table rules apply to what you picked — just choose which entries to be asked.';
  refreshCellSummary();
  refreshPresetBar();
  show('rules');
}
$('btnNext').addEventListener('click', ()=>{
  editingPreset = null;          // the hand-picked path is not tied to a saved quiz
  openRulesScreen();
});

/* segmented controls */
let ruleSel = {decks:'1', das:'no'};
document.querySelectorAll('[data-seg]').forEach(seg=>{
  seg.addEventListener('click', e=>{
    const b = e.target.closest('button'); if(!b) return;
    seg.querySelectorAll('button').forEach(x=>x.classList.remove('on'));
    b.classList.add('on');
    ruleSel[seg.dataset.seg] = b.dataset.v;
  });
});
/* paint the segmented controls from ruleSel (used when a preset sets the rules) */
function syncSegUI(){
  document.querySelectorAll('[data-seg]').forEach(seg=>{
    const v = ruleSel[seg.dataset.seg];
    seg.querySelectorAll('button').forEach(b=>b.classList.toggle('on', b.dataset.v===v));
  });
}
$('btnBackSetup').addEventListener('click', ()=>show('setup'));
$('btnStart').addEventListener('click', startQuiz);

/* ---------------- cell picker: which table entries get asked ---------------- */
function currentRules(){ return {decks:ruleSel.decks, das:ruleSel.das}; }

function refreshCellSummary(){
  const {total, on} = countCells(selectedCats(), currentRules());
  const pill = $('cellSummary');
  pill.textContent = on===total ? `All ${total} entries on`
                   : on===0     ? 'Nothing selected — turn some back on'
                   :              `${on} of ${total} entries on`;
  pill.style.color = on===0 ? 'var(--bad)' : '';
  $('btnStart').disabled = (on === 0);
  $('btnCellsAllRules').classList.toggle('hide', on === total);
}

function setAllCells(on){
  eachCell(selectedCats(), currentRules(), (cat,hk,d)=>setCellOn(cat,hk,d,on));
  save();
}

function renderCellPicker(){
  const cats = selectedCats(), rules = currentRules();
  let html = '';
  cats.forEach(cat=>{
    const c = CATS[cat];
    let on = 0, total = 0;
    HAND_ROWS[cat].forEach(hk=>c.dealers.forEach(d=>{
      if(rawCell(cat,hk,d,rules) === undefined) return;
      total++; if(cellOn(cat,hk,d)) on++;
    }));
    const variant = (cat==='split') ? (rules.das==='yes' ? 'b · DAS' : 'a · No DAS') : '';
    html += `<div class="picktitle"><h3>${escapeHTML(c.name)} · Table ${c.table}${variant}</h3>
      <span class="pill">${on} of ${total} on</span></div><div class="pickwrap">`;
    html += `<table class="mx pick" data-cat="${cat}"><tr>`
      + '<th class="hdr corner" data-all="1" title="Flip the whole table">Hand<br>↘ all</th>'
      + c.dealers.map(d=>`<th class="hdr" data-col="${d}" title="Flip this dealer column">${d}</th>`).join('')
      + '</tr>';
    HAND_ROWS[cat].forEach(hk=>{
      html += `<tr><th class="hdr" data-row="${hk}" title="Flip this row">${rowLabel(cat,hk)}</th>`;
      c.dealers.forEach(d=>{
        const raw = rawCell(cat,hk,d,rules);
        if(raw === undefined){ html += '<td class="void"></td>'; return; }
        const cell = drawerCellRender(raw);
        html += `<td class="${cell.cls}${cellOn(cat,hk,d)?'':' off'}" data-row="${hk}" data-col="${d}">${cell.t}</td>`;
      });
      html += '</tr>';
    });
    html += '</table></div>';
  });
  html += '<div class="legend"><b>Legend:</b> S = stand · H = hit · P = split · ∗ = another table governs · '
        + 'a number = the true-count index. The composition exceptions — (8,8) and (7,7) vs 10 — follow the '
        + 'ordinary cell they belong to.</div>';
  $('cellTables').innerHTML = cats.length ? html : '<p class="hint">No tables selected.</p>';
  const {total, on} = countCells(cats, rules);
  $('cellCount').innerHTML = `<b>${on}</b> of <b>${total}</b> entries on`;
}

/* One delegated handler for cells, row headers, column headers and the corner.
   Group toggles are "anything still on → switch the lot off; already all off →
   switch the lot on". Everything starts on and the work is deselecting, so a
   click on a partly-off row/column means "drop the rest of it" — the opposite
   rule would resurrect cells you had just turned off one by one. */
$('cellTables').addEventListener('click', e=>{
  const el = e.target.closest('td,th');
  if(!el || el.classList.contains('void')) return;
  const table = el.closest('table.pick');
  if(!table) return;
  const cat = table.dataset.cat, rules = currentRules();
  const dealers = CATS[cat].dealers, rows = HAND_ROWS[cat];
  const dealerOf = v => dealers.find(d=>String(d)===v);
  const rowOf    = v => rows.find(hk=>String(hk)===v);
  const exists   = (hk,d) => rawCell(cat,hk,d,rules) !== undefined;

  let group = null;
  if(el.dataset.all){
    group = [];
    rows.forEach(hk=>dealers.forEach(d=>{ if(exists(hk,d)) group.push([hk,d]); }));
  }else if(el.tagName === 'TH' && el.dataset.row !== undefined){
    const hk = rowOf(el.dataset.row);
    group = dealers.filter(d=>exists(hk,d)).map(d=>[hk,d]);
  }else if(el.tagName === 'TH' && el.dataset.col !== undefined){
    const d = dealerOf(el.dataset.col);
    group = rows.filter(hk=>exists(hk,d)).map(hk=>[hk,d]);
  }else if(el.tagName === 'TD'){
    group = [[rowOf(el.dataset.row), dealerOf(el.dataset.col)]];
  }
  if(!group || !group.length) return;

  const anyOn = group.some(([hk,d])=>cellOn(cat,hk,d));
  group.forEach(([hk,d])=>setCellOn(cat,hk,d,!anyOn));
  save();
  renderCellPicker();
});

$('btnPickCells').addEventListener('click', ()=>{ renderCellPicker(); show('cells'); });
$('btnCellsDone').addEventListener('click', ()=>{ save(); refreshCellSummary(); show('rules'); });
$('btnCellsAll').addEventListener('click',  ()=>{ setAllCells(true);  renderCellPicker(); });
$('btnCellsNone').addEventListener('click', ()=>{ setAllCells(false); renderCellPicker(); });
$('btnCellsAllRules').addEventListener('click', ()=>{ setAllCells(true); refreshCellSummary(); });

/* ---------------- custom quizzes (saved named subsets) ---------------------
 * A preset is a snapshot of everything the options screen decides: the chosen
 * categories, the table rules, and the *off*-list restricted to those categories
 * (`off`, the same `cat|hand|dealer` keys as `state.cellsOff`). Storing the off
 * cells rather than the on ones keeps the "absence means on" convention, so a
 * preset picks up table cells added later just like the live selection does.
 *
 * Applying one writes through to the live `state.cellsOff` for its categories —
 * there is a single selection, and a preset is a way of restoring it by name.
 * `editingPreset` holds the id of the preset the options screen is currently
 * showing (null for a hand-picked run); it names the quiz in history and decides
 * whether "save" updates that preset or creates a new one.
 * ------------------------------------------------------------------------- */
let editingPreset = null;

function findPreset(id){ return (state.presets||[]).find(p=>p.id===id) || null; }
/* Drop categories that no longer exist, so an old preset still runs. */
function presetCats(p){ return p.cats.filter(c=>CATS[c] && HAND_ROWS[c]); }

function presetCounts(p){
  const off = new Set(p.off||[]);
  let total = 0, on = 0;
  eachCell(presetCats(p), p.rules, (cat,hk,d)=>{ total++; if(!off.has(cellKey(cat,hk,d))) on++; });
  return {total, on};
}
function offKeys(cats, rules){
  const off = [];
  eachCell(cats, rules, (cat,hk,d)=>{ if(!cellOn(cat,hk,d)) off.push(cellKey(cat,hk,d)); });
  return off;
}

/* Load a preset into the live selection (checkboxes, rules, cells). */
function applyPreset(p){
  const cats = presetCats(p);
  catBox.querySelectorAll('input').forEach(i=>i.checked = cats.includes(i.value));
  $('btnNext').disabled = cats.length === 0;
  ruleSel = {decks:(p.rules&&p.rules.decks)||'1', das:(p.rules&&p.rules.das)||'no'};
  syncSegUI();
  eachCell(cats, currentRules(), (cat,hk,d)=>setCellOn(cat,hk,d,true));   // clean slate…
  (p.off||[]).forEach(k=>{ state.cellsOff[k] = true; });                  // …then the saved holes
  editingPreset = p.id;
  save();
  return cats;
}

function presetSubtitle(p){
  const cats = presetCats(p);
  const {total, on} = presetCounts(p);
  const bits = [on===total ? `all ${total} entries` : `${on} of ${total} entries`];
  if(cats.includes('hardSD')) bits.push(p.rules.decks==='2' ? 'double deck' : 'single deck');
  if(cats.includes('split'))  bits.push(p.rules.das==='yes' ? 'DAS' : 'no DAS');
  const names = cats.map(c=>CATS[c].short).join(', ') || 'no tables left';
  return `${names} · ${bits.join(' · ')}`;
}

function renderPresets(){
  const ps = state.presets || [];
  $('customCard').classList.toggle('hide', ps.length === 0);
  $('customList').innerHTML = ps.map(p=>`<li>
      <div class="pinfo"><b>${escapeHTML(p.name)}</b>
        <span class="meta">${escapeHTML(presetSubtitle(p))}</span></div>
      <div class="row" style="gap:8px">
        <button class="btn" data-act="start" data-id="${p.id}">Start</button>
        <button class="btn ghost" data-act="edit" data-id="${p.id}">Edit…</button>
        <button class="btn ghost del" data-act="del" data-id="${p.id}" title="Delete this custom quiz">✕</button>
      </div></li>`).join('');
}

$('customList').addEventListener('click', e=>{
  const b = e.target.closest('button[data-act]'); if(!b) return;
  const p = findPreset(b.dataset.id); if(!p) return;
  if(b.dataset.act === 'del'){
    if(!confirm(`Delete the custom quiz “${p.name}”?`)) return;
    state.presets = state.presets.filter(x=>x.id!==p.id);
    if(editingPreset === p.id) editingPreset = null;
    save(); renderPresets();
    return;
  }
  const cats = applyPreset(p);
  if(!cats.length){ alert('This custom quiz has no tables left — edit or delete it.'); return; }
  if(b.dataset.act === 'edit'){ openRulesScreen(); return; }
  if(countCells(cats, currentRules()).on === 0){
    alert('Every entry in this custom quiz is switched off — edit it and turn some back on.');
    openRulesScreen(); return;
  }
  startQuiz();
});

/* The options screen doubles as the preset editor; the button says which it is. */
function refreshPresetBar(){
  const p = editingPreset ? findPreset(editingPreset) : null;
  $('btnSavePreset').textContent = p ? `Update “${p.name}”` : 'Save as custom quiz…';
  const note = $('presetNote');
  note.classList.toggle('hide', !p);
  if(p) note.textContent = 'Editing a saved quiz';
}

function suggestPresetName(cats){
  return cats.map(c=>CATS[c].short).join(' + ');
}

$('btnSavePreset').addEventListener('click', ()=>{
  const cats = selectedCats(), rules = currentRules();
  if(!cats.length){ alert('Pick at least one table first.'); return; }
  if(countCells(cats, rules).on === 0){
    alert('Every table entry is switched off — turn some back on before saving.'); return;
  }
  const editing = editingPreset ? findPreset(editingPreset) : null;
  const name = (prompt('Name this custom quiz:', editing ? editing.name : suggestPresetName(cats)) || '').trim();
  if(!name) return;

  const dupe = state.presets.find(p=>p.name.toLowerCase()===name.toLowerCase() && p!==editing);
  if(dupe && !confirm(`A custom quiz called “${dupe.name}” already exists. Replace it?`)) return;

  // renaming onto an existing name folds the two together rather than leaving a twin
  let target = dupe || editing;
  if(!target){ target = {id:'p'+Date.now(), createdAt:Date.now()}; state.presets.unshift(target); }
  if(dupe && editing && dupe !== editing) state.presets = state.presets.filter(p=>p!==editing);
  Object.assign(target, {name, cats, rules:{decks:rules.decks, das:rules.das}, off:offKeys(cats, rules)});

  editingPreset = target.id;
  save(); renderPresets(); refreshPresetBar();
  const note = $('presetNote');
  note.classList.remove('hide');
  note.textContent = `Saved as “${name}”`;
});

/* ---------------- QUIZ LIFECYCLE ---------------- */
function startQuiz(){
  const cats = selectedCats();
  const rules = {decks:ruleSel.decks, das:ruleSel.das};
  const queue = buildQueue(cats, rules);
  if(!queue.length){ alert('Every table entry is switched off — turn some back on first.'); return; }
  const preset = editingPreset ? findPreset(editingPreset) : null;
  state.current = {
    id: 'q'+Date.now(), createdAt: Date.now(),
    cats, rules, queue, pos:0, correct:0, wrong:0, results:[], elapsedMs:0,
    presetName: preset ? preset.name : null
  };
  save();
  show('quiz'); renderQuestion(); startTiming();
}

let answered = false;      // has the current question been answered?
let cmpState = 'gte';      // index comparator toggle

function curItem(){ const q=state.current; return q.queue[q.pos]; }

function renderQuestion(){
  const q = state.current, item = curItem();
  answered = false; cmpState = 'gte';
  const c = CATS[item.cat];

  $('qCat').textContent = c.name + '  ·  Table ' + c.table;
  $('qNum').textContent = q.pos+1;
  $('qTot').textContent = q.queue.length;
  $('qCorrect').textContent = q.correct;
  $('qWrong').textContent = q.wrong;
  $('qBar').style.width = (100*q.pos/q.queue.length)+'%';

  $('qPlayer').innerHTML = item.player.map(cardHTML).join('');
  $('qPlayerSub').textContent = item.playerSub;
  $('qDealer').innerHTML = cardHTML(String(item.dealer));

  // answer controls — the numpad hints spell out which key hits which button
  const noLabel = (c.key==='hardSD'||c.key==='softSD') ? 'Always Hit' : 'Never ' + c.verb.toLowerCase();
  $('aYes').innerHTML = escapeHTML('Always ' + c.yes) + ' <span class="kb">num /</span>';
  $('aNo').innerHTML  = escapeHTML(noLabel) + ' <span class="kb">num *</span>';
  $('idxLead').innerHTML = `Otherwise, ${c.verb.toLowerCase()} if&nbsp;TC`;
  $('cmpToggle').innerHTML = '&ge;';
  $('idxVal').value = '';
  setAnsEnabled(true);
  $('idxVal').focus();       // land in the index box so digits type straight in

  $('fb').className = 'feedback';
  $('btnNextQ').classList.add('hide');
  $('btnStop').classList.remove('hide');
  if(drawerOpen) renderDrawer();
}

function setAnsEnabled(on){
  ['aYes','aNo','aIdx','idxVal','cmpToggle'].forEach(id=>$(id).disabled=!on);
}

function cardHTML(rank){
  // pseudo-suit for flavor; A and face-less deck; color alternates by rank hash
  const suits = ['♠','♥','♦','♣'];
  let h=0; for(const ch of rank) h+=ch.charCodeAt(0);
  const s = suits[h % 4];
  const red = (s==='♥'||s==='♦');
  return `<div class="pcard${red?' red':''}">${rank}<span class="suit">${s}</span></div>`;
}

/* ---- answering ---- */
$('cmpToggle').addEventListener('click', ()=>{
  cmpState = cmpState==='gte' ? 'lt' : 'gte';
  $('cmpToggle').innerHTML = cmpState==='gte' ? '&ge;' : '&lt;';
});
$('aYes').addEventListener('click', ()=>submit({kind:'always',action:'yes'}));
$('aNo').addEventListener('click',  ()=>submit({kind:'always',action:'no'}));
$('aIdx').addEventListener('click', submitIndex);
/* the box is type=text (a number input reports '' for a lone '-', which breaks
   typing a negative index digit by digit), so keep it to sign + digits by hand */
$('idxVal').addEventListener('input', ()=>{
  const el = $('idxVal');
  const clean = el.value.replace(/[^0-9+-]/g,'').replace(/(?!^)[+-]/g,'');
  if(clean !== el.value) el.value = clean;
});
function submitIndex(){
  const raw = $('idxVal').value.trim().replace(/^\+/,'');
  if(!/^-?\d+$/.test(raw)){ $('idxVal').focus(); return; }
  submit({kind:'index', value:parseInt(raw,10), dir:cmpState});
}

/* ---- keyboard shortcuts: answer a decision question without the mouse ----
 *   numpad /  → left button (the "always <action>" answer)
 *   numpad *  → right button (the "never <action>" / "always hit" answer)
 *   \         → flip the ≥ / < comparator
 *   0-9 - +   → straight into the index box, wherever focus happens to be
 *   numpad ⏎  → submit the index
 *   ⏎         → next question (only once the current one has been graded)
 * The two Enters are kept distinct on purpose: plain ⏎ never submits, so
 * hammering it can't blow past the feedback for a question you got wrong.
 */
document.addEventListener('keydown', e=>{
  if(screens.quiz.classList.contains('hide')) return;
  if(e.metaKey || e.ctrlKey || e.altKey) return;
  const numEnter = (e.key === 'Enter' && e.code === 'NumpadEnter');

  if(answered){                       // graded: the only live key is "next"
    if(e.key === 'Enter' && !numEnter){ e.preventDefault(); $('btnNextQ').click(); }
    return;
  }
  // accept the main-row / and * too, so this works on a laptop without a numpad
  if(e.code === 'NumpadDivide'   || e.key === '/'){ e.preventDefault(); $('aYes').click(); return; }
  if(e.code === 'NumpadMultiply' || e.key === '*'){ e.preventDefault(); $('aNo').click();  return; }
  if(e.code === 'Backslash' || e.key === '\\'){ e.preventDefault(); $('cmpToggle').click(); return; }
  if(numEnter){ e.preventDefault(); submitIndex(); return; }
  if(e.key === 'Enter'){ e.preventDefault(); return; }   // nothing to advance to yet

  // With NumLock off the numpad digits arrive as ArrowLeft/Home/…, but the physical
  // code is still NumpadN — honour that, or half the numpad quietly stops typing.
  const np = /^Numpad([0-9])$/.exec(e.code || '');
  const ch = np ? np[1] : e.key;
  if(/^[0-9]$/.test(ch) || ch === '-' || ch === '+'){
    const inp = $('idxVal');
    if(document.activeElement === inp && e.key === ch) return;  // let it type natively
    e.preventDefault();                                          // otherwise place it ourselves
    if(document.activeElement !== inp){ inp.focus(); inp.value = ''; }
    if(ch !== '+') inp.value += ch;
  }
});

function submit(userAns){
  if(answered) return;
  answered = true;
  setAnsEnabled(false);
  const q = state.current, item = curItem();
  const ok = answersEqual(userAns, item.correct);
  if(ok) q.correct++; else q.wrong++;

  // record per-quiz result
  q.results.push({key:item.key, cat:item.cat, handKey:item.handKey, dealer:item.dealer,
    exc:item.exc, ok, given:phrase(item.cat,userAns), correct:phrase(item.cat,item.correct),
    hand:item.player.join(',')+' ('+item.playerSub+')'});

  // aggregate stats
  const s = state.stats[item.key] || (state.stats[item.key]={asked:0,correct:0,wrong:0});
  s.asked++; ok ? s.correct++ : s.wrong++;

  $('qCorrect').textContent = q.correct;
  $('qWrong').textContent = q.wrong;

  const fb = $('fb');
  fb.className = 'feedback show ' + (ok?'ok':'no');
  $('fbVerdict').textContent = ok ? 'Correct!' : 'Not quite.';
  $('fbExp').innerHTML = 'Answer: <b>'+escapeHTML(phrase(item.cat,item.correct))+'</b>';
  let note = '';
  if(item.correct.dir==='lt') note = 'Reversed special case: you take the action when the count is <em>below</em> the index.';
  if(item.note) note = (note?note+' ':'') + item.note;
  $('fbNote').innerHTML = note;

  $('btnNextQ').classList.remove('hide');
  $('btnStop').classList.add('hide');
  accrue(); save();   // fold in elapsed time so a mid-quiz reload keeps it
}

$('btnNextQ').addEventListener('click', ()=>{
  const q = state.current;
  q.pos++;
  if(q.pos >= q.queue.length){ finishQuiz(false); }
  else { save(); renderQuestion(); }
});

$('btnStop').addEventListener('click', ()=>{
  if(confirm('Stop this quiz? Your progress so far will be saved to history.')) finishQuiz(true);
});

function finishQuiz(stopped){
  accrue();                         // capture final stretch of active time
  sessionStart = null;
  if(tickTimer){ clearInterval(tickTimer); tickTimer = null; }
  const q = state.current;
  const answeredN = q.results.length;
  const durationMs = q.elapsedMs || 0;
  state.history.unshift({
    id:q.id, createdAt:q.createdAt, endedAt:Date.now(),
    cats:q.cats.slice(), rules:q.rules, presetName:q.presetName||null,
    total:q.queue.length, answered:answeredN, correct:q.correct, stopped,
    durationMs
  });
  const finished = q;               // keep for summary render
  state.current = null;
  save();
  renderSummary(finished, stopped);
  show('done');
}

/* ---------------- SUMMARY ---------------- */
function renderSummary(q, stopped){
  $('doneTitle').textContent = stopped ? 'Quiz stopped' : 'Quiz complete';
  const answeredN = q.results.length;
  const pct = answeredN ? Math.round(100*q.correct/answeredN) : 0;
  const dur = q.elapsedMs || 0;
  const perQ = answeredN ? Math.round(dur/answeredN/1000) : 0;
  $('doneStat').innerHTML = `
    <div class="box"><b>${answeredN}</b><span>of ${q.queue.length} answered</span></div>
    <div class="box"><b>${q.correct}</b><span>correct</span></div>
    <div class="box"><b>${answeredN-q.correct}</b><span>wrong</span></div>
    <div class="box"><b>${pct}%</b><span>accuracy</span></div>
    <div class="box"><b>${fmtDur(dur)}</b><span>time spent</span></div>
    <div class="box"><b>${perQ}s</b><span>per question</span></div>`;

  const missed = q.results.filter(r=>!r.ok);
  const wrap = $('missWrap'), tbl = $('missTable');
  if(missed.length===0){
    wrap.style.display = answeredN? '' : 'none';
    tbl.innerHTML = '<tr><td class="miss" style="color:var(--good)">No mistakes — clean run.</td></tr>';
  }else{
    wrap.style.display='';
    tbl.innerHTML = '<tr><th class="miss" style="text-align:left">Hand</th><th class="miss">Dealer</th>'
      +'<th class="miss" style="text-align:left">You said</th><th class="miss" style="text-align:left">Correct</th></tr>'
      + missed.map(r=>`<tr>
          <td class="miss">${escapeHTML(r.hand)}${r.exc?' <span class="pill">exc</span>':''}</td>
          <td class="miss" style="text-align:center">${r.dealer}</td>
          <td class="miss" style="color:var(--bad)">${escapeHTML(r.given)}</td>
          <td class="miss" style="color:var(--good)">${escapeHTML(r.correct)}</td></tr>`).join('');
  }
  renderHistory();
}

function historyItemHTML(h){
  const names = h.cats.map(c=>CATS[c].short).join(', ');
  const acc = h.answered ? Math.round(100*h.correct/h.answered) : 0;
  const time = (h.durationMs!=null) ? fmtDur(h.durationMs) : '—';
  const label = h.presetName ? escapeHTML(h.presetName)+' · '+names : names;
  return `<li><span><b>${new Date(h.createdAt).toLocaleString()}</b><br>
    <span class="meta">${label}</span></span>
    <span style="text-align:right">${h.correct}/${h.answered} right (${acc}%)<br>
    <span class="meta">${h.answered}/${h.total} done${h.stopped?' · stopped':''} · ⏱ ${time}</span></span></li>`;
}
function renderHistory(){
  const html = state.history.length
    ? state.history.slice(0,50).map(historyItemHTML).join('')
    : '<li>No quizzes yet.</li>';
  const done = $('histList'); if(done) done.innerHTML = html;
  const page = $('histListPage'); if(page) page.innerHTML = html;

  // summary line on the standalone history page
  const sm = $('histSummary');
  if(sm){
    if(!state.history.length){ sm.textContent=''; }
    else{
      const totalMs = state.history.reduce((a,h)=>a+(h.durationMs||0),0);
      sm.innerHTML = `${state.history.length} attempts · total time ⏱ <b>${fmtDur(totalMs)}</b>`;
    }
  }
}

$('btnAgain').addEventListener('click', ()=>{
  catBox.querySelectorAll('input').forEach(i=>i.checked=false);
  $('btnNext').disabled=true;
  $('resumeCard').style.display='none';
  editingPreset = null;
  renderPresets();
  show('setup');
});


/* ---------------- DRAWER (show the live table) ---------------- */
let drawerOpen=false;
$('btnTable').addEventListener('click', ()=>{ drawerOpen=true; renderDrawer(); openDrawer(true); });
$('drawerClose').addEventListener('click', ()=>{ drawerOpen=false; openDrawer(false); });
$('drawerBg').addEventListener('click', ()=>{ drawerOpen=false; openDrawer(false); });
function openDrawer(on){ $('drawer').classList.toggle('show',on); $('drawerBg').classList.toggle('show',on); }

function drawerCellRender(raw){
  if(raw===undefined) return {t:'',cls:''};
  if(raw && typeof raw==='object') return {t:'&lt;'+fmtTC(raw.v), cls:'p'};
  if(typeof raw==='number') return {t:fmtTC(raw), cls:'num'};
  if(raw==='P') return {t:'P', cls:'p'};
  if(raw==='S') return {t:'S', cls:'s'};
  if(raw==='H') return {t:'H', cls:'h'};
  if(raw==='*') return {t:'∗', cls:'h'};
  return {t:raw, cls:''};
}
function renderDrawer(){
  if(!state.current){ return; }
  const item = curItem(), cat=item.cat, c=CATS[cat], rules=state.current.rules;
  let variant='';
  if(cat==='split') variant = rules.das==='yes' ? ' (7.5b · DAS)' : ' (7.5a · No DAS)';
  $('drawerTitle').textContent = 'Table '+c.table+variant+' — '+c.name;

  const dealers=c.dealers;
  let html = '<table class="mx"><caption>Take the action ('+c.verb
    +') when the true count is at/over the number. Your current cell is highlighted.</caption><tr><th>Hand</th>'
    + dealers.map(d=>'<th>'+d+'</th>').join('') + '</tr>';
  HAND_ROWS[cat].forEach(hk=>{
    html += '<tr><th>'+rowLabel(cat,hk)+'</th>';
    dealers.forEach(d=>{
      const cell = drawerCellRender(rawCell(cat,hk,d,rules));
      const hl = (String(hk)===String(item.handKey) && d===item.dealer && !item.exc) ? ' hl':'';
      html += `<td class="${cell.cls}${hl}">${cell.t}</td>`;
    });
    html += '</tr>';
  });
  html += '</table>';

  // legend + notes
  let legend = '<div class="legend"><b>Legend:</b> S = stand · H = hit · P = split · ∗ = use another table · '
    +'a number = true-count index · &lt;N = split when the count is <em>below</em> N.';
  if(cat==='split') legend += '<br><b>Reversed:</b> (8,8) vs 10 and (3,3) vs 7 — split when the count is below the shown index.';
  if(cat==='surr')  legend += '<br><b>Exceptions:</b> (8,8) vs 10 surrender at +3; (7,7) vs 10 surrender at +2.';
  if(cat==='hardSD')legend += '<br><b>Exception:</b> (7,7) vs 10 stands at +1 (single deck) / +6 (double deck).';
  if(cat==='softDbl'||cat==='softSD') legend += '<br>Soft totals shown (e.g. 18 = A,7).';
  legend += '</div>';
  $('drawerBody').innerHTML = html + legend;
}
function rowLabel(cat,hk){
  if(cat==='split') return hk==='A' ? 'A,A' : (hk===10?'10,10':hk+','+hk);
  if(CATS[cat].handType==='soft'){ return 'A,'+(hk-11)+' ('+hk+')'; }
  return String(hk);
}

/* ============================================================================
 * RUNNING-COUNT DRILL — deal a deck two cards at a time, keep the count.
 *
 * Grading is deliberately silent until the deck is done: each answer is stored
 * and compared against the true running count at that step (so one slip does
 * not poison every later step), and the whole thing is scored on the summary.
 * ==========================================================================*/
const CARDS_PER_STEP = 2;

function countTotalSteps(c){ return Math.ceil(c.cards.length / c.per); }
function stepCards(c, i){ return c.cards.slice(i*c.per, i*c.per + c.per); }
/* True running count after step i (inclusive). */
function rcAfter(c, i){
  const upto = Math.min((i+1)*c.per, c.cards.length);
  let n = 0;
  for(let k=0;k<upto;k++) n += cardValue(c.cards[k].r);
  return n;
}
function deckCardHTML(card){
  const red = (card.s==='♥' || card.s==='♦');
  return `<div class="pcard${red?' red':''}">${card.r}<span class="suit">${card.s}</span></div>`;
}

/* ---- drill timer (same accumulate-on-event scheme as the index quiz) ---- */
let cSession = null, cTimer = null;
function cAccrue(){
  if(cSession != null && state.count){
    state.count.elapsedMs = (state.count.elapsedMs||0) + (Date.now() - cSession);
    cSession = Date.now();
  }
}
function cStartTiming(){
  if(!state.count) return;
  cSession = Date.now();
  if(!cTimer) cTimer = setInterval(cTick, 1000);
  cTick();
}
function cPauseTiming(){
  cAccrue(); cSession = null;
  if(cTimer){ clearInterval(cTimer); cTimer = null; }
  save();
}
function cTick(){
  cAccrue();
  const el = $('cTime');
  if(el && state.count) el.textContent = fmtClock(state.count.elapsedMs||0);
  save();
}

/* ---- lifecycle ---- */
function startCountDrill(){
  state.count = {
    id:'c'+Date.now(), createdAt:Date.now(),
    decks:1, per:CARDS_PER_STEP,
    cards:buildShuffledDeck(1),
    pos:0, answers:[], elapsedMs:0
  };
  save();
  show('count'); renderCountStep(); cStartTiming();
}

function renderCountStep(){
  const c = state.count, i = c.pos, tot = countTotalSteps(c);
  $('cNum').textContent = i+1;
  $('cTot').textContent = tot;
  $('cLeft').textContent = c.cards.length - i*c.per;
  $('cBar').style.width = (100*i/tot)+'%';
  $('cCards').innerHTML = stepCards(c,i).map(deckCardHTML).join('');
  $('cSeen').textContent = i===0
    ? 'Fresh deck — start from zero.'
    : `${i*c.per} cards already dealt.`;
  const inp = $('cVal');
  inp.value = ''; inp.disabled = false; inp.focus();
}

function submitCount(){
  const c = state.count;
  if(!c || c.pos >= countTotalSteps(c)) return;
  const raw = $('cVal').value.trim().replace(/^\+/,'');
  if(!/^-?\d+$/.test(raw)){ $('cVal').focus(); return; }   // ignore empty/garbage, keep the caret

  cAccrue();                                    // fold the think-time in first…
  const prior = c.answers.reduce((a,x)=>a+x.ms, 0);
  const ms = Math.max(0, (c.elapsedMs||0) - prior);   // …so per-step times sum to the total
  const truth = rcAfter(c, c.pos);
  const given = parseInt(raw, 10);
  c.answers.push({given, rc:truth, ok:given===truth, ms,
    cards:stepCards(c, c.pos).map(x=>x.r+x.s)});

  c.pos++;
  save();
  if(c.pos >= countTotalSteps(c)) finishCountDrill(false);
  else renderCountStep();                       // no verdict — straight to the next pair
}

function finishCountDrill(stopped){
  cAccrue(); cSession = null;
  if(cTimer){ clearInterval(cTimer); cTimer = null; }
  const c = state.count;
  const answered = c.answers.length;
  state.countHistory.unshift({
    id:c.id, createdAt:c.createdAt, endedAt:Date.now(),
    decks:c.decks, per:c.per, total:countTotalSteps(c),
    answered, correct:c.answers.filter(a=>a.ok).length,
    stopped, durationMs:c.elapsedMs||0
  });
  const finished = c;
  state.count = null;
  save();
  renderCountSummary(finished, stopped);
  show('countDone');
}

/* ---- summary ---- */
function renderCountSummary(c, stopped){
  const n = c.answers.length;
  const correct = c.answers.filter(a=>a.ok).length;
  const pct = n ? Math.round(100*correct/n) : 0;
  const dur = c.elapsedMs||0;
  const perStep = n ? (dur/n/1000) : 0;
  let streak = 0;
  for(const a of c.answers){ if(a.ok) streak++; else break; }

  $('cDoneTitle').textContent = stopped ? 'Count-down stopped'
    : (n && correct===n) ? 'Perfect count-down' : 'Count-down complete';
  $('cDoneStat').innerHTML = `
    <div class="box"><b>${correct}</b><span>of ${n} right</span></div>
    <div class="box"><b>${n-correct}</b><span>wrong</span></div>
    <div class="box"><b>${pct}%</b><span>accuracy</span></div>
    <div class="box"><b>${streak}</b><span>clean streak from the top</span></div>
    <div class="box"><b>${fmtDur(dur)}</b><span>${stopped?'time spent':'to count the deck'}</span></div>
    <div class="box"><b>${perStep.toFixed(1)}s</b><span>per pair</span></div>`;

  const note = $('cDoneNote');
  if(!n){
    note.textContent = 'No answers recorded.';
  }else if(stopped){
    note.innerHTML = `Stopped after ${n} of ${countTotalSteps(c)} pairs.`;
  }else{
    const last = c.answers[n-1];
    note.innerHTML = 'Omega II is a balanced count, so a full deck always counts down to <b>0</b>. '
      + (last.ok ? 'You landed on it.' : `You finished on <b>${fmtTC(last.given)}</b>.`);
  }

  let firstBad = c.answers.findIndex(a=>!a.ok);
  $('cStepTable').innerHTML =
    '<tr><th>#</th><th>Cards</th><th>Tags</th><th>You said</th><th>Count</th><th>Off by</th><th>Time</th></tr>'
    + c.answers.map((a,i)=>{
        const tags = a.cards.map(cd=>fmtTC(cardValue(cd.slice(0,-1)))).join(' · ');
        const off = a.given - a.rc;
        return `<tr class="${a.ok?'':'bad'}${i===firstBad?' first-bad':''}">
          <td>${i+1}</td>
          <td class="cardsm">${escapeHTML(a.cards.join('  '))}</td>
          <td class="meta" style="color:var(--muted)">${tags}</td>
          <td class="you ${a.ok?'ok':'bad'}">${fmtTC(a.given)}</td>
          <td class="rc">${fmtTC(a.rc)}</td>
          <td>${a.ok?'—':fmtTC(off)}</td>
          <td style="color:var(--muted)">${(a.ms/1000).toFixed(1)}s</td>
        </tr>`;
      }).join('');
  $('cStepTable').className = 'steps';

  renderCountHistory();
}

function countHistoryItemHTML(h){
  const acc = h.answered ? Math.round(100*h.correct/h.answered) : 0;
  const time = (h.durationMs!=null) ? fmtDur(h.durationMs) : '—';
  return `<li><span><b>${new Date(h.createdAt).toLocaleString()}</b><br>
    <span class="meta">${h.decks===1?'One deck':h.decks+' decks'} · ${h.per} cards per step</span></span>
    <span style="text-align:right">${h.correct}/${h.answered} right (${acc}%)<br>
    <span class="meta">${h.answered}/${h.total} pairs${h.stopped?' · stopped':''} · ⏱ ${time}</span></span></li>`;
}
function renderCountHistory(){
  const hist = state.countHistory || [];
  const html = hist.length
    ? hist.slice(0,50).map(countHistoryItemHTML).join('')
    : '<li>No count-downs yet.</li>';
  const a = $('cHistList');     if(a) a.innerHTML = html;
  const b = $('cHistListPage'); if(b) b.innerHTML = html;
  const sm = $('cHistSummary');
  if(sm){
    if(!hist.length){ sm.textContent = ''; }
    else{
      const totalMs = hist.reduce((t,h)=>t+(h.durationMs||0),0);
      const clean = hist.filter(h=>!h.stopped && h.answered && h.correct===h.answered).length;
      sm.innerHTML = `${hist.length} drill${hist.length===1?'':'s'} · ${clean} perfect · total time ⏱ <b>${fmtDur(totalMs)}</b>`;
    }
  }
}

/* ---- wiring ---- */
$('btnCount').addEventListener('click', startCountDrill);
$('btnCountAgain').addEventListener('click', startCountDrill);
$('btnCountMenu').addEventListener('click', ()=>show('setup'));
$('cSubmit').addEventListener('click', submitCount);
$('cVal').addEventListener('keydown', e=>{ if(e.key==='Enter'){ e.preventDefault(); submitCount(); } });
$('btnCountQuit').addEventListener('click', ()=>{
  if(confirm('Quit this count-down? What you have answered so far is saved to history.')) finishCountDrill(true);
});
$('btnCountResume').addEventListener('click', ()=>{
  $('countResumeCard').style.display='none';
  show('count'); renderCountStep(); cStartTiming();
});
$('btnCountDiscard').addEventListener('click', ()=>{
  finishCountDrill(true);
  $('countResumeCard').style.display='none';
  show('setup');
});
/* keep the drill fully keyboard-driven even if focus wanders off the input */
document.addEventListener('keydown', e=>{
  if(screens.count.classList.contains('hide')) return;
  if(document.activeElement === $('cVal')) return;
  if(e.metaKey || e.ctrlKey || e.altKey) return;
  if(e.key==='Enter' || /^[0-9+-]$/.test(e.key)) $('cVal').focus();
});

/* card-value reference on the setup card */
$('countVals').innerHTML = OMEGA2_GROUPS.map(g=>
  `<div class="vg ${g.v>0?'pos':g.v<0?'neg':'zero'}"><b>${fmtTC(g.v)}</b><span>${g.ranks.join(' ')}</span></div>`
).join('') + '<div class="vg zero"><b>A</b><span>side-counted</span></div>';

/* ---------------- history page nav ---------------- */
let historyReturn = 'setup';   // screen to return to from the history page
$('btnHistoryTop').addEventListener('click', ()=>{
  // find which screen is currently visible so Back returns there
  historyReturn = Object.keys(screens).find(k=>!screens[k].classList.contains('hide')) || 'setup';
  if(historyReturn === 'history') historyReturn = 'setup';
  if(historyReturn === 'quiz') pauseTiming();   // don't count time spent reading history
  if(historyReturn === 'count') cPauseTiming();
  renderHistory(); renderCountHistory();
  show('history');
});
$('btnHistBack').addEventListener('click', ()=>{
  show(historyReturn);
  if(historyReturn === 'quiz' && state.current) startTiming();
  if(historyReturn === 'count' && state.count) cStartTiming();
});

/* ---------------- misc ---------------- */
function escapeHTML(s){ return String(s).replace(/[&<>"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m])); }

$('btnReset').addEventListener('click', ()=>{
  if(confirm('Erase ALL saved progress, history, and stats?')){
    if(tickTimer){ clearInterval(tickTimer); tickTimer=null; } sessionStart=null;
    if(cTimer){ clearInterval(cTimer); cTimer=null; } cSession=null;
    state = blank(); save();
    catBox.querySelectorAll('input').forEach(i=>i.checked=false);
    $('btnNext').disabled=true;
    $('resumeCard').style.display='none';
    $('countResumeCard').style.display='none';
    editingPreset = null;
    renderHistory(); renderCountHistory(); renderPresets();
    show('setup');
  }
});

/* ---------------- boot: offer resume ---------------- */
$('btnResume').addEventListener('click', ()=>{
  // restore the rule selections into UI state
  ruleSel = {decks:state.current.rules.decks, das:state.current.rules.das};
  show('quiz'); renderQuestion(); startTiming();
});
$('btnDiscard').addEventListener('click', ()=>{
  // move the abandoned quiz to history as stopped, then clear
  finishQuiz(true);
  $('resumeCard').style.display='none';
  catBox.querySelectorAll('input').forEach(i=>i.checked=false);
  $('btnNext').disabled=true;
  editingPreset = null;
  show('setup');
});

(function boot(){
  renderHistory();
  renderCountHistory();
  renderPresets();
  if(state.current && state.current.queue && state.current.pos < state.current.queue.length){
    const q=state.current;
    const names = q.cats.map(c=>CATS[c].short).join(', ');
    $('resumeInfo').textContent = (q.presetName ? `“${q.presetName}” · ` : '')
      + `${q.results.length} of ${q.queue.length} answered · ${q.correct} right · categories: ${names}.`;
    $('resumeCard').style.display='';
  }
  const c = state.count;
  if(c && c.cards && c.pos < countTotalSteps(c)){
    $('countResumeInfo').textContent =
      `${c.pos} of ${countTotalSteps(c)} pairs answered · ${c.cards.length - c.pos*c.per} cards still in the deck.`;
    $('countResumeCard').style.display='';
  }
  show('setup');
})();
