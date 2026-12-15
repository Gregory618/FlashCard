const DATA_URL = './data/cards.json';
const SRS = window.SRS;
const PROGRESS_KEY = 'english-flashcard.progress.v2';
const LEGACY_PROGRESS_KEY = 'english-flashcard.progress.v1';
const DELETED_KEY = 'english-flashcard.deleted.v1';
let cards = [];
let allCards = [];
let deletedCardIds = [];
let progress = {};
let queue = [];
let currentIndex = 0;
let showingBack = false;
let deferredPrompt = null;
let loadError = null;
const $ = id => document.getElementById(id);

function saveDeletedCards(){ localStorage.setItem(DELETED_KEY, JSON.stringify(deletedCardIds)); }
function saveProgress(){ localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress)); }
function applyDeletedFilter(){ const removed = new Set(deletedCardIds); cards = allCards.filter(c => !removed.has(c.id)); }

// v1 进度粗化为 {stage, due, known, missed, lastReviewed}，且 due 用 toISOString 计算（UTC+8 下早一天）。
// 这里换算成 v2 结构，并按当前时区把旧 due 偏移校正回来。
function legacyIsoDate(d){
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).toISOString().slice(0, 10);
}
function migrateV1Progress(old){
  const out = {};
  if(!old || typeof old !== 'object') return out;
  const now = new Date();
  const shift = SRS.diffDays(SRS.todayStr(now), legacyIsoDate(now));
  Object.keys(old).forEach(id => {
    const p = old[id];
    if(!p || typeof p !== 'object') return;
    let due = typeof p.due === 'string' ? p.due : null;
    if(due && shift) due = SRS.addDays(due, shift);
    const known = Number(p.known) > 0 ? Math.floor(Number(p.known)) : 0;
    const missed = Number(p.missed) > 0 ? Math.floor(Number(p.missed)) : 0;
    out[id] = SRS.normalizeProgress({
      stage: p.stage,
      due: due,
      reviewCount: Number(p.reviewCount) || (known + missed),
      correctCount: Number(p.correctCount) || known,
      lastReviewedAt: p.lastReviewedAt || p.lastReviewed || null,
      lastResult: p.lastResult || (missed > 0 ? 'missed' : (known > 0 ? 'known' : null))
    });
  });
  return out;
}

function loadProgress(){
  progress = {};
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if(raw){
      const parsed = JSON.parse(raw);
      if(parsed && typeof parsed === 'object' && !Array.isArray(parsed)){
        Object.keys(parsed).forEach(id => { progress[id] = SRS.normalizeProgress(parsed[id]); });
      }
    } else {
      const legacy = localStorage.getItem(LEGACY_PROGRESS_KEY);
      if(legacy){ progress = migrateV1Progress(JSON.parse(legacy)); saveProgress(); }
    }
  } catch { progress = {}; }
  try {
    deletedCardIds = JSON.parse(localStorage.getItem(DELETED_KEY) || '[]');
    if(!Array.isArray(deletedCardIds)) deletedCardIds = [];
    deletedCardIds = deletedCardIds.filter(id => typeof id === 'string');
  } catch { deletedCardIds = []; }
}

function cardProgress(id){ return SRS.normalizeProgress(progress[id]); }
function isDue(c){ return SRS.isDue(progress[c.id], SRS.todayStr()); }
function dueCards(){ return cards.filter(isDue); }
function setDashboard(){
  const s = SRS.stats(cards, progress, SRS.todayStr());
  $('dueCount').textContent = s.due;
  $('reviewedCount').textContent = s.reviewed;
  $('totalCount').textContent = s.total;
}
function sortQueue(list){
  return [...list].sort((a,b)=>{
    const pa=cardProgress(a.id), pb=cardProgress(b.id);
    const da=pa.due||'0000-00-00', db=pb.due||'0000-00-00';
    if(da!==db) return da.localeCompare(db);
    const ka=pa.reviewCount-pa.correctCount, kb=pb.reviewCount-pb.correctCount;
    if(ka!==kb) return kb-ka;
    return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0);
  });
}
function buildQueue(){ queue = sortQueue(dueCards()); currentIndex = 0; showingBack = false; }
function deleteCard(id){
  const c=allCards.find(x=>x.id===id);
  if(!c || deletedCardIds.includes(id)) return;
  const ok=confirm('删除「'+c.word+'」？\n\n这会将它从本设备的复习和词库中移除，但不会修改 GitHub 上的共享词库。已有复习记录会保留。');
  if(!ok) return;
  deletedCardIds.push(id); saveDeletedCards(); applyDeletedFilter();
  queue=queue.filter(x=>x.id!==id);
  if(currentIndex>=queue.length) currentIndex=Math.max(0,queue.length-1);
  showingBack=false; setDashboard(); renderCard(); renderLibrary();
}
function renderCard(){
  const c=queue[currentIndex], has=Boolean(c);
  $('card').classList.toggle('hidden', !has);
  $('gradeBar').classList.toggle('hidden', !has || !showingBack);
  $('emptyState').classList.toggle('hidden', has);
  if(!has){ $('reviewMeta').textContent='今日没有到期卡片。'; return; }
  const p=cardProgress(c.id);
  $('progressLabel').textContent=(currentIndex+1)+' / '+queue.length;
  $('dueLabel').textContent=p.due ? '到期：'+p.due : '首次复习';
  $('word').textContent=c.word;
  $('example').textContent=c.example;
  $('meaning').textContent=c.meaning;
  $('memory').textContent=c.memory || '';
  $('memory').classList.toggle('hidden', !c.memory);
  const cardImage=$('memoryImage');
  cardImage.src=c.image || '';
  cardImage.classList.toggle('hidden', !c.image);
  $('memoryWrap').classList.toggle('hidden', !(c.memory || c.image));
  $('synonyms').textContent=c.synonyms || '';
  $('synonymsWrap').classList.toggle('hidden', !c.synonyms);
  $('notes').textContent=c.notes || '';
  $('notesWrap').classList.toggle('hidden', !c.notes);
  $('front').classList.toggle('hidden', showingBack);
  $('back').classList.toggle('hidden', !showingBack);
  $('flipBtn').textContent=showingBack?'查看单词':'点击翻卡';
  $('reviewMeta').textContent='还有 '+(queue.length-currentIndex)+' 张待复习';
}
function flip(){ if(!queue[currentIndex])return; showingBack=!showingBack; renderCard(); }
function grade(known){
  const c=queue[currentIndex]; if(!c || !showingBack)return;
  progress[c.id]=SRS.nextReview(progress[c.id], known, SRS.todayStr());
  saveProgress(); currentIndex++; showingBack=false; renderCard(); setDashboard();
}
function reviewToday(){ buildQueue(); $('reviewView').classList.remove('hidden'); $('libraryView').classList.add('hidden'); renderCard(); }
function showLibrary(){ $('reviewView').classList.add('hidden'); $('libraryView').classList.remove('hidden'); $('searchInput').focus(); renderLibrary(); }
function escapeHtml(s){ return String(s).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m])); }
function libraryItemHtml(c){
  let extra='';
  if(c.memory||c.image){
    extra+='<div class="memory-wrap"><div class="label">Memory</div>'+(c.memory?'<div class="memory">'+escapeHtml(c.memory)+'</div>':'')+(c.image?'<img class="memory-image" src="'+escapeHtml(c.image)+'" alt="Memory illustration">':'')+'</div>';
  }
  if(c.synonyms) extra+='<div class="memory-wrap"><div class="label">Synonyms &amp; related words</div><div class="detail">'+escapeHtml(c.synonyms)+'</div></div>';
  if(c.notes) extra+='<div class="memory-wrap"><div class="label">Usage notes</div><div class="detail">'+escapeHtml(c.notes)+'</div></div>';
  return '<article class="library-item"><div class="library-word">'+escapeHtml(c.word)+'</div><div class="library-example">'+escapeHtml(c.example)+'</div><div class="library-meaning">'+escapeHtml(c.meaning)+'</div>'+extra+'<button class="library-delete" type="button" data-delete-id="'+escapeHtml(c.id)+'">删除</button></article>';
}
function renderLibrary(){
  const q=$('searchInput').value.trim().toLowerCase();
  const list=cards.filter(c=>[c.word,c.example,c.meaning,c.memory,c.synonyms,c.notes].join(' ').toLowerCase().includes(q));
  $('libraryList').innerHTML=list.map(libraryItemHtml).join('')||'<div class="empty">没有找到匹配的卡片。</div>';
}
// 备份只含进度与删除清单，不含词库；词库始终以仓库 cards.json 为准。
function exportBackup(){
  const payload={app:'English FlashCard',schemaVersion:2,exportedAt:new Date().toISOString(),progress:progress,deletedCardIds:deletedCardIds};
  const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download='english-flashcard-progress-'+SRS.todayStr()+'.json';
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function importBackup(file){
  const data=JSON.parse(await file.text());
  if(!data||typeof data!=='object'||(!data.progress&&!Array.isArray(data.deletedCardIds))){
    throw new Error('不是有效的英语闪卡进度备份。');
  }
  // 旧版备份（含 cards 字段）只取其中的 progress 与 deletedCardIds；cards 一律忽略，不回滚词库。
  const incoming=data.progress&&typeof data.progress==='object'&&!Array.isArray(data.progress)?data.progress:{};
  Object.keys(incoming).forEach(id=>{
    const cand=SRS.normalizeProgress(incoming[id]);
    const cur=progress[id];
    if(!cur || String(cand.lastReviewedAt||'')>=String(cur.lastReviewedAt||'')) progress[id]=cand;
  });
  if(Array.isArray(data.deletedCardIds)){
    data.deletedCardIds.forEach(id=>{ if(typeof id==='string'&&!deletedCardIds.includes(id)) deletedCardIds.push(id); });
  }
  saveProgress();saveDeletedCards();applyDeletedFilter();setDashboard();buildQueue();renderCard();renderLibrary();
  alert('进度已合并导入。');
}
async function init(){
  loadProgress();
  try{
    const r=await fetch(DATA_URL,{cache:'no-cache'});
    if(!r.ok)throw new Error('HTTP '+r.status);
    const data=await r.json();
    allCards=Array.isArray(data.cards)?data.cards:[];
    applyDeletedFilter();
  }catch(e){
    loadError='卡片数据加载失败，请检查网络或重新加载。';
    console.error(e);allCards=[];cards=[];
  }
  setDashboard();buildQueue();renderCard();
  if(loadError)$('reviewMeta').textContent=loadError;
  $('flipBtn').addEventListener('click',flip);
  $('card').addEventListener('click',e=>{if(e.target.id!=='flipBtn')flip();});
  $('knownBtn').addEventListener('click',()=>grade(true));
  $('deleteBtn').addEventListener('click',()=>{const c=queue[currentIndex];if(c)deleteCard(c.id);});
  $('missedBtn').addEventListener('click',()=>grade(false));
  $('reviewBtn').addEventListener('click',reviewToday);
  $('libraryBtn').addEventListener('click',showLibrary);
  $('backToReviewBtn').addEventListener('click',reviewToday);
  $('resetSessionBtn').addEventListener('click',reviewToday);
  $('searchInput').addEventListener('input',renderLibrary);
  $('libraryList').addEventListener('click',e=>{const btn=e.target.closest('[data-delete-id]');if(btn)deleteCard(btn.dataset.deleteId);});
  $('exportBtn').addEventListener('click',exportBackup);
  $('importInput').addEventListener('change',e=>{
    const file=e.target.files[0];
    e.target.value='';
    if(file)importBackup(file).catch(err=>alert(err.message));
  });
  document.addEventListener('keydown',e=>{
    const t=e.target;
    if(t&&(/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(t.tagName)||t.isContentEditable))return;
    if(e.code==='Space'){e.preventDefault();flip();}
    else if(e.key==='1')grade(false);
    else if(e.key==='2')grade(true);
  });
  if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(console.warn);
}
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredPrompt=e;$('installBtn').classList.remove('hidden');});
$('installBtn').addEventListener('click',async()=>{if(!deferredPrompt)return;deferredPrompt.prompt();await deferredPrompt.userChoice;deferredPrompt=null;$('installBtn').classList.add('hidden');});
init();
