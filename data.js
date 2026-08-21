/* ============================================================================
 * Advanced Omega II strategy data — transcribed from Bryce Carlson,
 * "Blackjack for Blood", Chapter 7 (Tables 7.1–7.6). True-count indices.
 *
 * Cell encodings inside the raw matrices:
 *   'S'  stand      'H' hit/draw     'P' split
 *   '*'  decision governed by another table (never the category's own action)
 *    N   (a number) index: take the category's positive action if TC >= N
 *   {v:N, dir:'lt', alt:'stand'|'hit'}  reversed special: positive action if TC < N,
 *                                       otherwise do `alt`
 *
 * Dealer columns for most tables: 2,3,4,5,6,7,8,9,10,A
 * Surrender table columns:        8,9,10,A
 * ==========================================================================*/

const DEALERS = [2,3,4,5,6,7,8,9,10,'A'];
const SURR_DEALERS = [8,9,10,'A'];

/* Positive ("yes") action per category and its opposite ("no") label. */
const CATS = {
  hardSD: {
    key:'hardSD', name:'Standing vs. Drawing — Hard Hands', short:'Hard Stand / Hit',
    table:'7.1', yes:'Stand', no:'Hit', verb:'Stand', otherwise:'hit',
    handType:'hardTotal', dealers:DEALERS,
    desc:'For each hard total, at what count do you stand instead of hit?'
  },
  softSD: {
    key:'softSD', name:'Standing vs. Drawing — Soft Hands', short:'Soft Stand / Hit',
    table:'7.2', yes:'Stand', no:'Hit', verb:'Stand', otherwise:'hit',
    handType:'soft', dealers:DEALERS,
    desc:'Soft 17–19: stand or hit? (Doubling is asked separately.)'
  },
  hardDbl: {
    key:'hardDbl', name:'Doubling Down — Hard Hands', short:'Hard Double y/n',
    table:'7.3', yes:'Double', no:"Don't double", verb:'Double', otherwise:"don't double",
    handType:'hardTotal', dealers:DEALERS,
    desc:'Hard 8–11: do you double down?'
  },
  softDbl: {
    key:'softDbl', name:'Doubling Down — Soft Hands', short:'Soft Double y/n',
    table:'7.4', yes:'Double', no:"Don't double", verb:'Double', otherwise:"don't double",
    handType:'soft', dealers:DEALERS,
    desc:'Soft hands A,2–A,9: do you double down?'
  },
  surr: {
    key:'surr', name:'Late Surrender', short:'Surrender',
    table:'7.6', yes:'Surrender', no:"Don't surrender", verb:'Surrender', otherwise:"don't surrender",
    handType:'hardTotal', dealers:SURR_DEALERS,
    desc:'Late surrender vs. a strong up card?'
  },
  split: {
    key:'split', name:'Pair Splitting', short:'Splits',
    table:'7.5', yes:'Split', no:"Don't split", verb:'Split', otherwise:"don't split",
    handType:'pair', dealers:DEALERS,
    desc:'For each pair, do you split?'
  }
};

/* ---- Table 7.1 : Standing / Drawing, HARD (stand if TC >= idx) ---- */
const T_hardSD = {
  17:['S','S','S','S','S','S','S','S','S',-10],
  16:[-14,-17,-19,-22,-20, 15, 14,  7,  0, 14],
  15:[-10,-10,-14,-17,-17, 22, 21, 15,  6, 18],
  14:[ -6, -7,-10,-12,-12,'H','H','H', 15, 22],
  13:[ -1, -3, -5, -8, -8,'H','H','H','H','H'],
  12:[  5,  2,  0, -2, -2,'H','H','H','H','H'],
};

/* ---- Table 7.2 : Standing / Drawing, SOFT (stand if TC >= idx) ----
   Rows are soft totals: 19=(A,8) 18=(A,7) 17=(A,6). (A,9 soft 20 always stands.) */
const T_softSD = {
  19:['S','S','S','S','S','S','S','S','S','S'],
  18:['S','S','S','S','S','S',-22,'H','H',  0],   // A,7 vs A = 0 (1–2 decks)
  17:['H','H','H','H','H','H','H','H','H','H'],
};

/* ---- Table 7.3 : Doubling, HARD (double if TC >= idx; H = never) ---- */
const T_hardDbl = {
  11:[-17,-18,-19,-21,-23,-12, -9, -6, -6,  2],
  10:[-13,-15,-17,-19,-21,-10, -6, -2,  9,  8],
   9:[  4,  0, -3, -7, -9,  7, 17,'H','H','H'],
   8:['H', 17, 12,  7,  5,'H','H','H','H','H'],
};

/* ---- Table 7.4 : Doubling, SOFT (double if TC >= idx; S/H/* = never) ----
   Rows are soft totals: 20=(A,9) 19=(A,8) 18=(A,7) 17=(A,6) 16=(A,5) 15=(A,4) 14=(A,3) 13=(A,2) */
const T_softDbl = {
  20:['S', 16, 13, 10,  9,'S','S','S','S','S'],
  19:['S',  9,  6,  3,  2,'S','S','S','S','S'],
  18:[  2, -2, -8,-12,-12,'S','*','H','H','*'],
  17:[  2, -5, -9,-16,-19, 23,'H','H','H','H'],
  16:['H',  6, -3,-10,-16,'H','H','H','H','H'],
  15:['H',  8,  0, -7,-11,'H','H','H','H','H'],
  14:['H', 10,  2, -4, -8,'H','H','H','H','H'],
  13:['H', 11,  5,  0, -3,'H','H','H','H','H'],
};

/* ---- Table 7.6 : Late Surrender (surrender if TC >= idx). Cols 8,9,10,A ---- */
const T_surr = {
  17:['S','S', 23,'S'],
  16:[ 10,  2, -4, -1],   // hard 16 excluding (8,8); exception (8,8)v10 handled as extra
  15:[ 14,  6,  0,  5],
  14:[ 22, 12,  6, 10],   // hard 14 incl (7,7); exception (7,7)v10 handled as extra
  13:['H','H', 13,'*'],
};

/* ---- Table 7.5a : Splitting, NO DAS (split if TC >= idx) ---- */
const T_split_noDAS = {
  'A':[-18,-19,-20,-21,-22,-15,-14,-13,-13, -7],
 '10':['S', 15, 12,  9,  8,'S','S','S','S','S'],
  '9':[ -1, -5, -6,-10, -8, 15,'P','P','S', 12],
  '8':['P','P','P','P','P','P','P','P',{v:8,dir:'lt',alt:'stand'},'P'],
  '7':[-14,-18,-21,'P','P','P','*','*','*','*'],
  '6':[  4, -1, -4, -9,-12,'H','H','H','H','H'],
  '5':['*','*','*','*','*','*','*','*','*','*'],
  '4':['H','*','*','*','*','H','H','H','H','H'],
  '3':[ 14,  6,  0, -7,'P',{v:14,dir:'lt',alt:'hit'},'H','H','H','H'],
  '2':[ 13,  4, -5,-12,'P','P','H','H','H','H'],
};

/* ---- Table 7.5b : Splitting, DAS allowed (split if TC >= idx) ---- */
const T_split_DAS = {
  'A':[-18,-19,-20,-21,-22,-15,-14,-13,-13, -7],
 '10':['S', 15, 12,  9,  8,'S','S','S','S','S'],
  '9':[ -3, -7,-10,-11,-13,  8,'P','P','S',  9],
  '8':['P','P','P','P','P','P','P','P',{v:12,dir:'lt',alt:'stand'},'P'],
  '7':[-15,-18,-21,'P','P','P', -1,'*','*','*'],
  '6':[ -2, -6, -8,-12,-22,'H','H','H','H','H'],
  '5':['*','*','*','*','*','*','*','*','*','*'],
  '4':['H', 14,  7,  3,  0,'H','H','H','H','H'],
  '3':[ -3,-11,-15,-18,'P',{v:15,dir:'lt',alt:'hit'},'H','H','H','H'],
  '2':[ -7, -9,-13,-18,'P','P', 15,'H','H','H'],
};

/* Look up the raw cell for a category + hand-key + dealer, honoring rules. */
function rawCell(cat, handKey, dealer, rules){
  const di = CATS[cat].dealers.indexOf(dealer);
  if(di < 0) return undefined;
  let T;
  switch(cat){
    case 'hardSD': T = T_hardSD; break;
    case 'softSD': T = T_softSD; break;
    case 'hardDbl':T = T_hardDbl;break;
    case 'softDbl':T = T_softDbl;break;
    case 'surr':   T = T_surr;   break;
    case 'split':  T = (rules && rules.das==='yes') ? T_split_DAS : T_split_noDAS; break;
  }
  const rowKey = (cat==='split') ? handKey : Number(handKey);
  const row = T[rowKey];
  return row ? row[di] : undefined;
}

/* Normalize a raw cell into a canonical correct-answer object:
 *   {kind:'always', action:'yes'|'no'}
 *   {kind:'index', value:N, dir:'gte'|'lt', alt:'stand'|'hit'|null}
 * `cat` decides how letters map to yes/no. */
function normalize(cat, raw){
  if(raw && typeof raw === 'object'){        // reversed special
    return {kind:'index', value:raw.v, dir:raw.dir==='lt'?'lt':'gte', alt:raw.alt||null};
  }
  if(typeof raw === 'number'){
    return {kind:'index', value:raw, dir:'gte', alt:null};
  }
  // letter
  if(raw === 'P') return {kind:'always', action:'yes'};      // split only
  if(cat === 'hardSD' || cat === 'softSD'){
    return raw === 'S' ? {kind:'always',action:'yes'} : {kind:'always',action:'no'};
  }
  // doubling / surrender / split: S, H, * all mean "never do the positive action"
  return {kind:'always', action:'no'};
}

/* Human phrasing of a canonical answer for feedback. */
function phrase(cat, ans){
  const c = CATS[cat];
  if(ans.kind === 'always'){
    if(ans.action === 'yes') return 'Always ' + c.verb.toLowerCase();
    // "no" action
    if(cat === 'hardSD' || cat === 'softSD') return 'Always hit';
    return 'Never ' + c.verb.toLowerCase();
  }
  const cmp = ans.dir === 'lt' ? '<' : '≥';
  const other = ans.alt ? ans.alt : c.otherwise;
  return `${c.verb} if true count ${cmp} ${fmtTC(ans.value)}, otherwise ${other}`;
}

function fmtTC(n){ return (n>0?'+':'') + n; }

/* Compare a user answer to the correct one. */
function answersEqual(a, b){
  if(a.kind !== b.kind) return false;
  if(a.kind === 'always') return a.action === b.action;
  return a.value === b.value && a.dir === b.dir;
}

/* ============================================================================
 * Running-count drill — Advanced Omega II card tags.
 *
 * 4,5,6 = +2 · 2,3,7 = +1 · 8,A = 0 · 9 = −1 · 10,J,Q,K = −2
 * The ace is tagged 0 because Omega II side-counts aces; it is not part of the
 * running count. The tags are balanced, so a full deck always counts down to 0.
 * ==========================================================================*/
const OMEGA2 = {'2':1,'3':1,'4':2,'5':2,'6':2,'7':1,'8':0,'9':-1,
                '10':-2,'J':-2,'Q':-2,'K':-2,'A':0};
const RANKS = ['A','2','3','4','5','6','7','8','9','10','J','Q','K'];
const SUITS = ['♠','♥','♦','♣'];

/* For the reference chip row on the setup screen. */
const OMEGA2_GROUPS = [
  {v: 2, ranks:['4','5','6']},
  {v: 1, ranks:['2','3','7']},
  {v: 0, ranks:['8','A']},
  {v:-1, ranks:['9']},
  {v:-2, ranks:['10','J','Q','K']},
];

function cardValue(rank){ return OMEGA2[rank]; }

/* Fisher–Yates shuffled deck of {r:rank, s:suit}. */
function buildShuffledDeck(nDecks){
  const d = [];
  for(let k=0;k<(nDecks||1);k++) SUITS.forEach(s=>RANKS.forEach(r=>d.push({r,s})));
  for(let i=d.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [d[i],d[j]]=[d[j],d[i]]; }
  return d;
}
