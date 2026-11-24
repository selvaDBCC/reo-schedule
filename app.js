/* ═══════════════ CONFIG ═══════════════ */
const APP_VERSION='b5.16';
const SUPA_URL='https://oekgtocjtloptrjacmcu.supabase.co';
const SUPA_KEY='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9la2d0b2NqdGxvcHRyamFjbWN1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzYzMDM2NTAsImV4cCI6MjA5MTg3OTY1MH0.oioNTJ7qWraS0LR3DQcfFvQ9J6V28gbGrwsOEJ6jbk8';
const BUCKET='schedules';
// Admin is now gated by the login (DBCC session) — no separate in-app admin PIN. The old
// ADMIN_PIN constant was removed so no admin secret lives in the source.
const AUTH_FN=SUPA_URL+'/functions/v1/reo-auth';
const SEEDS=[
{name:"Marymede Catholic College Stage 5",levels:["GRD","GRD-L1","L1","L1-L2","L2"],areas:["BORED PIERS","COLUMNS","CONVENTIONAL STAIRS / SUSPENDED","LIFT BASE & PIT WALLS","PAD & STRIP FOOTINGS - EXTERNAL CANOPY","RAFT & PAD FOOTINGS","SCREED","SUSPENDED FLOOR"]},
{name:"Qudos Port Arlington",levels:["B1","B1-LOWER GRD","GRD","GRD-UPPER GRD","GRD-UPPER GRD (S041)","GRD-UPPER GRD (S042)","GRD-UPPER GRD (S043)","L1 (S051)","L1 (S052)","L1 - L2 (S051)","L1 - L2 (S052)","L1-L2","L2 (S056)","L2 (S057)","LOWER GRD","LOWER GRD - GRD (S036)","LOWER GRD - GRD (S037)","LOWER GRD - GRD (S038)","ROOF (S053)","ROOF (S061)","ROOF (S062)","UPPER GRD (S046)","UPPER GRD (S047)","UPPER GRD (S048)","UPPER GRD - L1","UPPER GRD - L1 (S046)","UPPER GRD - L1 (S047)"],areas:["CAPPING BEAM","COLUMNS","DINCEL WALLS","HOBS","INSITU WALLS","LSCAPE TERRACE BONDECK","PAD FOOTINGS","PAD FOOTINGS & PILE CAP","PILE CAP & BEAM","PILES","RC POOL","SHOTCRETE UNDERSPRAY","SHOTCRETE WALL","SOG & RAMP","STAIR & LIFT RAFT","STAIR LID","STAIRFORM STAIRS / SUSPENDED","SUSPENDED FLOOR","WET JOINTS"]},
{name:"Summerset Oakleigh",levels:["B1","B1-GRD","GRD","GRD - ILA","GRD - RACF","GRD-L1 - ILA","GRD-L1 - RACF","L1 - ILA","L1 - RACF","L1-L2 - ILA","L1-L2 - RACF","L2 - ILA","L2 - RACF","L2-ROOF - ILA","L2-ROOF - RACF","ROOF-RACF"],areas:["(OPTION 1) MATERIAL HOIST PAD","(OPTION 2) LOADING BAY PADS","COLUMNS","DOWN TURN WALL","LIFT BASE & PIT WALLS","PAD & STRIP FOOTINGS","PILE CAP","RAMP","RETAINING WALL FOOTINGS","SOG","STAIR RAFT","STAIRFORM STAIRS / SUSPENDED","SUSPENDED FLOOR"]},
{name:"Trinity Grammar School",levels:["GRD","GRD-L1","L1","PLANT PLATFORM"],areas:["COLUMNS","CONVENTIONAL STAIRS / SUSPENDED","FOOTINGS","LIFT BASE & PIT WALLS","RAFT SLAB","RETAINING WALLS","SUSPENDED FLOOR","TIERED SEATING","UPSTAND"]}];
const ST_CLS={'Not Ordered':'pill-notordered','Ordered':'pill-ordered','Scheduled':'pill-scheduled','Delivered':'pill-delivered','Cancelled':'pill-cancelled'};
const EMAIL_FOOTER_TEXT='\n\nIf these changes are not acceptable, please contact a DBCC representative immediately to resolve the matter.';
let sb=null;
function initSupabase(){
  if(sb)return sb;
  if(typeof supabase==='undefined')throw new Error('Supabase client library not loaded. Check your internet connection and refresh.');
  if(!SUPA_URL||!/^https?:\/\//.test(SUPA_URL))throw new Error('Invalid Supabase URL configuration: "'+SUPA_URL+'"');
  if(!SUPA_KEY)throw new Error('Missing Supabase key configuration.');
  sb=supabase.createClient(SUPA_URL,SUPA_KEY);
  return sb}
let projects=[],entries=[],emailContacts=[],pendingFile=null,pendingMarkups=[],editingId=null,adminUnlocked=false;
// b5.6 — Project reference files (marking plans, construction sequences, design notes, site photos)
let projectFiles=[];
// b5.3 multi-upload: each item = {id, file, splitRef, supDate, schedule, weight, drawing, extracted, status}
let multiUploadItems=[],multiUploadSeq=0;
let sortCol="created_at",sortAsc=false,userName=localStorage.getItem('reo_user_name')||'';
// Stage 3 auth: role/supplier come from the reo-auth Edge Function session (app_metadata on the JWT).
//   authRole: 'dbcc' | 'supplier'   authSupplier: 'ARC' | 'Aus Reo' | null   authCompany: 'DBCC' | 'ARC' | 'Aus Reo'
let authRole=null,authSupplier=null,authCompany=null;
function isDbcc(){return authRole==='dbcc'}
function isSupplier(){return authRole==='supplier'}
let currentEntryType='scheduled',selectedOrderId=null,selectedIds=new Set(),dpSelected={},pdfjsLoaded=false;

/* ═══ HELPERS ═══ */
function today(){return new Date().toISOString().slice(0,10)}
function fmtDate(d){if(!d)return '';const p=d.split('-');return p.length===3?`${p[2]}/${p[1]}/${p[0]}`:d}
// b5.14 — names can never become code. esc() makes any value safe as HTML text AND inside a quoted attribute: it now
// also escapes " and ' (before, a level / area / project name with a quote could close an attribute and run script in
// whoever's page showed it). Plain string work, no DOM, so tests/r1.test.mjs can check it in node.
const ESC_MAP={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
function esc(s){return (s==null?'':String(s)).replace(/[&<>"']/g,c=>ESC_MAP[c])}
// A data value handed to an inline handler: onclick="f(${jsArg(v)})". JSON.stringify turns it into a JavaScript
// literal, esc() keeps the attribute closed; the browser decodes the entities before running the handler, so f gets
// exactly v. Never put a data string into handler code any other way (no '${...}' quoting by hand).
function jsArg(v){return esc(JSON.stringify(v===undefined?null:v))}
// Links to stored files (schedules, markup plans, reference files) open only when they are http(s) links on the REO
// file store (this project's Supabase storage — every file link in the data is). javascript:, data:, another site or
// anything unreadable is refused: returns ''.
const FILE_ORIGIN=new URL(SUPA_URL).origin;
function safeUrl(u){
  if(typeof u!=='string'||!u.trim())return '';
  let p;try{p=new URL(u.trim())}catch(_){return ''}
  if(p.protocol!=='https:'&&p.protocol!=='http:')return '';
  if(p.origin!==FILE_ORIGIN)return '';
  return p.href}
// The attributes for an <a> to a stored file. A refused link is still shown, but goes nowhere and says why.
function fileLinkAttrs(u){const s=safeUrl(u);return s?`href="${esc(s)}" target="_blank" rel="noopener noreferrer"`:`title="This link isn't on the REO file store, so it won't open" aria-disabled="true"`}
function fmtSize(b){return b<1024?b+' B':b<1048576?(b/1024).toFixed(1)+' KB':(b/1048576).toFixed(1)+' MB'}
function closeOv(id){document.getElementById(id).classList.remove('show')}
function $(id){return document.getElementById(id)}
function hasMismatch(e){return e.our_delivery_date&&e.supplier_delivery_date&&e.our_delivery_date!==e.supplier_delivery_date&&!e.mismatch_resolved}

/* ═══ CHUNKED COMMENTS (b5.1) ═══
   Each comment column (aus_reo_comment, dbcc_comment) stores a JSON array of chunks:
     [{text, authors:[name1,name2], created_at, edited_at?}, ...]
   When a user adds a chunk: authors=[currentUser].
   When a user edits an existing chunk:
     - If they're already in authors → no change.
     - If they're not → append their name to authors (deduplicated, order preserved).
     - If text becomes empty → remove the chunk entirely.
   Cleared comments (everyone removed) → column set to null.
   b5.14 — these JSON columns (the two comment columns, foreman_notes, markup_plans) are written by other logins too:
   suppliers on their own jobs and the crew login (Site / Foreman). One odd value ("null", "x", "[null]", authors that
   aren't a list) used to throw while the dashboard drew — the entries table stayed blank for everyone, and every screen
   that could fix the row read it first, so only SQL could. parseChunks and parseMarkups are now the only readers:
   anything that isn't a list of objects reads as nothing, and each object's fields read as text. A save writes the
   cleaned list back, so the screen can repair the row. */
function asText(v){return typeof v==='string'?v:typeof v==='number'||typeof v==='boolean'?String(v):''}
// A JSON list of objects, or [] for anything else (not text, not JSON, not a list); items that aren't objects dropped.
function readJsonList(raw){
  if(!raw||typeof raw!=='string')return[];
  let a;try{a=JSON.parse(raw)}catch{return[]}
  return Array.isArray(a)?a.filter(x=>x!==null&&typeof x==='object'&&!Array.isArray(x)):[]}
function parseChunks(raw){
  return readJsonList(raw).map(c=>({...c,text:asText(c.text),authors:Array.isArray(c.authors)?c.authors.map(asText).filter(Boolean):[]}))}
// Markup plans: [{url, name, uploaded_by, date}, ...] — each of the four read as text.
function parseMarkups(raw){
  return readJsonList(raw).map(m=>({...m,url:asText(m.url),name:asText(m.name),uploaded_by:asText(m.uploaded_by),date:asText(m.date)}))}
function chunksToJson(chunks){return chunks.length?JSON.stringify(chunks):null}
// Plain-text rendering for tooltips, CSV, emails — joins chunks by newlines, includes authors.
function chunksToPlain(chunks){
  if(!chunks.length)return'';
  return chunks.map(c=>{const auth=Array.isArray(c.authors)?c.authors.join(' · '):'';return c.text+(auth?' ['+auth+']':'')}).join('\n');}
// HTML rendering for full display in popups / detail view. Each chunk on its own line with pill.
// Whitelist of safe URL schemes for markdown links. Prevents javascript: and data: injections.
function isSafeUrl(u){
  if(typeof u!=='string')return false;
  const t=u.trim().toLowerCase();
  return t.startsWith('http://')||t.startsWith('https://')||t.startsWith('mailto:');
}
// Convert a chunk's plain text into HTML with markdown-style [label](url) links resolved
// to real <a> tags. Escapes everything else. NEVER breaks the XSS defence — link text and
// URL are BOTH escaped, and unsafe URL schemes cause the link to fall through to plain text.
function renderChunkText(txt){
  if(!txt)return'';
  // Regex: [ label ] ( url )   — label is non-] chars, url is non-whitespace, non-)
  const parts=[];let last=0;
  const re=/\[([^\]]+)\]\(([^\s)]+)\)/g;let m;
  while((m=re.exec(txt))!==null){
    if(m.index>last)parts.push({t:'text',v:txt.slice(last,m.index)});
    parts.push({t:'link',label:m[1],url:m[2]});
    last=m.index+m[0].length;
  }
  if(last<txt.length)parts.push({t:'text',v:txt.slice(last)});
  return parts.map(p=>{
    if(p.t==='text')return esc(p.v).replace(/\n/g,'<br>');
    if(!isSafeUrl(p.url))return esc(p.label);// unsafe URL scheme → render as plain text
    return '<a href="'+esc(p.url)+'" target="_blank" rel="noopener noreferrer" style="color:var(--accent-dk);text-decoration:underline">'+esc(p.label)+'</a>';
  }).join('');
}
function chunksToHtml(chunks){
  if(!chunks.length)return'<span style="color:var(--muted);font-style:italic">No comments</span>';
  return chunks.map(c=>{
    const auth=Array.isArray(c.authors)?c.authors:[];
    const pill=auth.length?' <span class="cmt-pill">'+auth.map(esc).join(' · ')+'</span>':'';
    return '<div class="cmt-line">'+renderChunkText(c.text||'')+pill+'</div>'}).join('');}
// Dashboard cell — shorter preview (first chunk truncated), with the latest pill.
function chunksToCell(chunks){
  if(!chunks.length)return'<span style="color:#ccc">—</span>';
  // Show last chunk's text + pill for that chunk only — most recent is most relevant.
  const last=chunks[chunks.length-1];
  const auth=Array.isArray(last.authors)?last.authors:[];
  const pill=auth.length?' <span class="cmt-pill">'+esc(auth[auth.length-1])+'</span>':'';
  const text=String(last.text||'').slice(0,50)+(last.text&&last.text.length>50?'…':'');
  const more=chunks.length>1?' <span style="color:var(--muted);font-size:10px">(+'+(chunks.length-1)+')</span>':'';
  return esc(text)+pill+more;}
// Compute the new authors list for an edited chunk: existing authors + currentUser, deduplicated, order preserved.
function appendAuthor(existing,name){
  const arr=Array.isArray(existing)?existing.slice():[];
  if(!arr.includes(name))arr.push(name);
  return arr;}

// Days between a date string (yyyy-mm-dd) and today. Positive = past, negative = future.
function daysAgo(d){if(!d)return null;const ms=Date.now()-new Date(d).getTime();return Math.floor(ms/86400000)}

// Is the install overdue? Schedule attached, no install date recorded, not Cancelled, and the
// supplier delivery date passed by N+ days — regardless of whether it's been marked Delivered
// (installing happens after delivery, so Delivered-but-not-installed items must still count).
function isOverdueInstall(e){
  if(!e.file_url||e.installed_date||e.status==='Cancelled')return false;
  const d=daysAgo(e.supplier_delivery_date);
  return d!=null&&d>=(appSettings.overdue_install_days||3)}

// Is the delivery late? supplier_delivery_date has passed but status isn't "Delivered".
function isLateDelivery(e){
  if(!e.supplier_delivery_date||e.status==='Delivered'||e.status==='Cancelled')return false;
  const d=daysAgo(e.supplier_delivery_date);
  return d!=null&&d>0}
// b5.14: with pairs live, an Ad hoc entry with no level / area yet says who places it — the same one pill, its words only.
function getStatusPill(s,t,hold,unplaced){let h='';if(t==='loose')h='<span class="pill pill-loose">'+(pairsLive&&unplaced?'Ad hoc — DBCC will place it':'Ad Hoc')+'</span> ';h+='<span class="pill '+(ST_CLS[s]||'pill-notordered')+'">'+esc(s)+'</span>';if(hold)h+='<span class="pill pill-onhold">⏸ ON HOLD</span>';return h}
function parseAusDate(s){const p=s.split('/');if(p.length!==3)return null;let[d,m,y]=p;if(y.length===2)y='20'+y;return`${y}-${m.padStart(2,'0')}-${d.padStart(2,'0')}`}
async function auditLog(o){
  // Defensive: every audit row must have a name. If userName is somehow empty here, refuse to
  // write a blank-identifier row (would create an unattributed "?" event in Notifications) and
  // surface the prompt so the user fills it in. The caller's operation may have already
  // succeeded — that's a separate problem the UI gate above should be preventing.
  if(!userName||!userName.trim()){
    console.warn('[REO] auditLog blocked — no user name set. Operation:',o);
    try{$('nameOverlay').classList.add('show')}catch(_){}
    return new Error('No user name set');
  }
  const{error}=await sb.from('audit_log').insert({...o,user_identifier:userName});
  if(error)console.warn('[REO] auditLog insert failed:',error.message,o);
  return error;
}
function confirmDialog(title,msg,okLabel,okClass,onOk){
  $('confirmModal').innerHTML=`<h3>${esc(title)}<button class="modal-close" onclick="closeOv('confirmOv')">&times;</button></h3><p style="font-size:13px;color:var(--mid);margin-bottom:16px;line-height:1.5">${msg}</p><div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn btn-sec btn-sm" onclick="closeOv('confirmOv')">Cancel</button><button class="btn ${okClass||''} btn-sm" id="confirmOkBtn" style="width:auto">${esc(okLabel||'OK')}</button></div>`;
  $('confirmOv').classList.add('show');
  $('confirmOkBtn').onclick=()=>{closeOv('confirmOv');onOk()}}

/* ═══ INIT ═══ */
async function waitForSupabase(maxMs=8000){const start=Date.now();while(typeof supabase==='undefined'){if(Date.now()-start>maxMs)throw new Error('Supabase client library failed to load. Check your internet connection.');await new Promise(r=>setTimeout(r,100))}}
function isSiteViewMode(){try{return new URLSearchParams(location.search).get('view')==='site'}catch(_){return false}}
function isForemanViewMode(){try{return new URLSearchParams(location.search).get('view')==='foreman'}catch(_){return false}}
// Fetch version.json from the server with cache busting. If a newer version is available,
// force-reload the page with a cache-bypass query string so the browser fetches fresh app.js
// and index.html. This solves the "users have stale cached app.js" problem after a deploy.
//
// Loop protection: we set a sessionStorage flag before reloading. If the flag is already
// set and we STILL see a version mismatch, give up — something is misconfigured (e.g. CDN
// cache hasn't propagated, or version.json hasn't been updated). Better to load the stale
// version than to trap the user in an infinite reload.
async function checkForNewVersion(){
  // If we just reloaded for a version mismatch, don't loop. Clear the flag once we get past
  // the check successfully or once we've already retried once.
  if(sessionStorage.getItem('reo_version_reload_attempted')==='1'){
    sessionStorage.removeItem('reo_version_reload_attempted');
    return;
  }
  try{
    // Race a fetch against a 3-second timeout — we don't want to block the app on a slow network.
    const ctrl=new AbortController();
    const timeoutId=setTimeout(()=>ctrl.abort(),3000);
    const res=await fetch('version.json?_='+Date.now(),{cache:'no-store',signal:ctrl.signal});
    clearTimeout(timeoutId);
    if(!res.ok)return;
    const data=await res.json();
    if(!data||!data.version)return;
    if(data.version===APP_VERSION)return;
    // Version mismatch — set loop guard and reload with cache-bust query strings.
    console.log('[REO] Version mismatch. Have',APP_VERSION,'— server has',data.version,'— reloading.');
    sessionStorage.setItem('reo_version_reload_attempted','1');
    // Strip any existing ?v= or ?_= params and add a fresh cache-bust
    const url=new URL(location.href);
    url.searchParams.set('_v',data.version);
    url.searchParams.set('_t',Date.now());
    location.replace(url.toString());
    // Block here so the rest of init() doesn't run while we reload
    await new Promise(()=>{});
  }catch(e){
    // Network error, timeout, JSON parse error — fail silent. App still works on cached version.
    console.log('[REO] Version check skipped:',e.message);
  }
}

async function init(){
  // Show the version in the footer badge so anyone can verify what's running.
  const vb=$('versionBadge');if(vb)vb.textContent=APP_VERSION;
  // Check for new version FIRST, before doing anything else.
  // If a newer version is deployed, force-reload to bypass cache.
  // Has built-in loop protection: if we've already reloaded once this session and still
  // see a mismatch, give up and continue (something else is wrong, don't trap the user).
  await checkForNewVersion();
  try{await waitForSupabase();initSupabase()}catch(e){$('loadingScreen').innerHTML='<div style="text-align:center;padding:20px"><h2 style="color:var(--err)">Setup Error</h2><p style="color:var(--muted);font-size:13px">'+esc(e.message)+'</p><button class="btn btn-sm" onclick="location.reload()" style="width:auto;margin-top:12px">Retry</button></div>';return}
  // Site View (steel fixers — read-only, no login)
  if(isSiteViewMode()){
    try{
      await ensureCrewSession();
      await loadProjects();await loadEntries();
      populateSiteDropdowns();subscribeSiteRealtime();
      $('loadingScreen').style.display='none';
      $('nameOverlay').classList.remove('show');
      $('siteApp').style.display='block';
      renderSite();
    }catch(e){$('loadingScreen').innerHTML='<div style="text-align:center;padding:20px"><h2 style="color:var(--err)">Connection Error</h2><p style="color:var(--muted);font-size:13px">'+esc(e.message)+'</p><button class="btn btn-sm" onclick="location.reload()" style="width:auto;margin-top:12px">Retry</button></div>'}
    return}
  // Foreman View (site foreman — mark delivered + install dates, name required for audit)
  if(isForemanViewMode()){
    try{
      await ensureCrewSession();
      await loadProjects();await loadEntries();await loadDayLabour();
      populateForemanDropdowns();subscribeForemanRealtime();
      $('loadingScreen').style.display='none';
      $('nameOverlay').classList.remove('show');
      foremanName=localStorage.getItem('reo_foreman_name')||'';
      if(!foremanName){
        // Show the overlay; do NOT render the app yet. saveForemanName() will re-enter init().
        $('fmNameOverlay').classList.add('show');
        setTimeout(()=>{const ni=$('fmNameInput');if(ni)ni.focus()},80);
        return;
      }
      $('fmUserChip').textContent=foremanName;
      $('foremanApp').style.display='block';
      renderForeman();
      if(location.hash==='#report')openReportPage();   // b5.13: a reload on the report page stays on it
    }catch(e){$('loadingScreen').innerHTML='<div style="text-align:center;padding:20px"><h2 style="color:var(--err)">Connection Error</h2><p style="color:var(--muted);font-size:13px">'+esc(e.message)+'</p><button class="btn btn-sm" onclick="location.reload()" style="width:auto;margin-top:12px">Retry</button></div>'}
    return}
  // Login gate (company → PIN). Foreman/Site views returned above and are untouched.
  // ensureAuth() restores an existing session or shows the login overlay and returns false.
  if(!(await ensureAuth()))return;
  applyRolePermissions();   // set the role class NOW, before any data loads, so it can't be left stale
  $('userChip').textContent=userName+(authCompany?(' · '+authCompany):'');
  // Name gate — the dashboard is the only view that lets a user write changes (create entries,
  // upload schedules, send emails, cancel, etc.) so every audit row must have a name attached.
  // If localStorage doesn't have a name (cleared / new browser / incognito), show the prompt
  // and STOP here — do not load the dashboard until saveName() is called and re-enters init().
  if(!userName){
    $('loadingScreen').style.display='none';
    $('nameOverlay').classList.add('show');
    setTimeout(()=>{const ni=$('nameInput');if(ni)ni.focus()},80);
    return;
  }
  $('nameOverlay').classList.remove('show');
  try{
    await loadProjects();if(projects.length===0)await seedProjects();
    await loadEntries();await loadEmailContacts();await loadProjectSchedulers();
    await loadPeople();await loadAssignments();await loadAppSettings();
    await loadProjectFiles();
    populateDropdowns();subscribeRealtime();
    $('inpDate').value=today();$('inpLooseDate').value=today();
    $('loadingScreen').style.display='none';$('mainApp').style.display='block';
    setupDragDrop();renderDash();renderAdminProj();renderAdminProgram();renderAdminFixers();
    pairsModeShown=pairsLive;refreshLaHint();   // b5.14: the mode the screens were drawn in (onProjectsChanged redraws on a switch)
  }catch(e){$('loadingScreen').innerHTML='<div style="text-align:center;padding:20px"><h2 style="color:var(--err)">Connection Error</h2><p style="color:var(--muted);font-size:13px">'+esc(e.message)+'</p><button class="btn btn-sm" onclick="location.reload()" style="width:auto;margin-top:12px">Retry</button></div>'}}

function saveName(){const n=$('nameInput').value.trim();if(!n)return alert('Please enter your name');localStorage.setItem('reo_user_name',n);userName=n;$('nameOverlay').classList.remove('show');$('loadingScreen').style.display='flex';$('loadingScreen').innerHTML='<div class="spinner"></div><p style="color:var(--muted);font-size:13px">Loading your data...</p>';init()}

/* ═══ LOGIN GATE (Stage 3) — company → PIN → name, via the reo-auth Edge Function ═══
   Only the main dashboard is gated. The ?view=foreman / ?view=site paths return earlier in
   init() and are untouched. On success we store a real Supabase session on `sb`, so every
   subsequent query runs authenticated (which is what RLS keys off in Stage 5). */
async function ensureAuth(){
  // Restore an existing session (survives refresh) and derive role from the JWT's app_metadata.
  // Only DBCC / supplier sessions belong in the main app — a leftover 'crew' session (from the
  // Site/Foreman views on the same device) must NOT log someone into the dashboard.
  try{
    const{data:{session}}=await sb.auth.getSession();
    if(session&&session.user){
      const md=session.user.app_metadata||{};
      if(md.app_role==='dbcc'||md.app_role==='supplier'){
        authRole=md.app_role;authSupplier=md.supplier||null;
        authCompany=authRole==='dbcc'?'DBCC':(authSupplier||null);
        return true;
      }
      if(md.app_role==='crew'){try{await sb.auth.signOut()}catch(_){}}  // clear crew session before login
    }
  }catch(_){}
  // No valid session — show the login overlay and stop.
  $('loadingScreen').style.display='none';
  $('nameOverlay').classList.remove('show');
  $('loginOverlay').classList.add('show');
  return false;
}
// Site/Foreman views (no login UI): reuse an existing session, else silently sign in as the
// read-only "Site" crew account so they can read under RLS. Crew PIN 0000 is intentionally simple
// — the link isn't shared outside DBCC, and the crew role only ever reads schedules.
async function ensureCrewSession(){
  try{
    const{data:{session}}=await sb.auth.getSession();
    if(session&&session.user&&(session.user.app_metadata||{}).app_role)return true;
  }catch(_){}
  try{
    const res=await fetch(AUTH_FN,{method:'POST',headers:{'Authorization':'Bearer '+SUPA_KEY,'apikey':SUPA_KEY,'Content-Type':'application/json'},body:JSON.stringify({action:'login',company:'Site',pin:'0000',name:'Site'})});
    const j=await res.json();
    if(j.status==='ok'){await sb.auth.setSession(j.session);return true;}
  }catch(_){}
  return false;  // fall through — if RLS is off the anon read still works; if on, view will be empty
}
function pickCompany(c){
  authCompany=c;
  document.querySelectorAll('.login-role').forEach(b=>b.classList.toggle('sel',b.dataset.company===c));
  $('loginStep2').style.display='block';
  $('loginName').value=localStorage.getItem('reo_user_name')||'';
  $('loginErr').textContent='';
  setTimeout(()=>{const p=$('loginPin');if(p)p.focus()},50);
}
function fmtWait(s){s=Number(s)||0;return s<60?s+' seconds':Math.ceil(s/60)+' minute'+(Math.ceil(s/60)===1?'':'s')}
async function doLogin(){
  const err=$('loginErr'),btn=$('loginBtn');
  const pin=$('loginPin').value.trim(),name=$('loginName').value.trim();
  if(!authCompany){err.textContent='Pick who you are first.';return}
  if(!/^\d{4}$/.test(pin)){err.textContent='Enter your 4-digit PIN.';return}
  if(!name){err.textContent='Enter your name for the record.';return}
  btn.disabled=true;err.textContent='';
  try{
    const res=await fetch(AUTH_FN,{method:'POST',headers:{'Authorization':'Bearer '+SUPA_KEY,'apikey':SUPA_KEY,'Content-Type':'application/json'},body:JSON.stringify({action:'login',company:authCompany,pin,name})});
    const j=await res.json();
    if(j.status==='ok'){
      await sb.auth.setSession(j.session);
      authRole=j.app_role;authSupplier=j.supplier;authCompany=j.company;
      userName=name;localStorage.setItem('reo_user_name',name);
      $('loginPin').value='';$('loginOverlay').classList.remove('show');
      $('loadingScreen').style.display='flex';
      init();
    }else if(j.status==='invalid'){
      const left=Math.max(0,(j.freeTries||10)-(j.triesUsed||0));
      err.textContent='Incorrect PIN.'+((left>0&&left<=5)?(' '+left+' attempt'+(left===1?'':'s')+' left before a wait.'):'');
    }else if(j.status==='wait'){
      err.textContent='Too many attempts. Please wait '+fmtWait(j.wait)+', then try again.';
    }else if(j.status==='locked'){
      err.textContent='This login is locked after too many failed attempts. Contact DBCC to unlock it.';
    }else{
      err.textContent='Sign-in failed. Please try again.';
    }
  }catch(e){err.textContent='Network error — check your connection and try again.'}
  finally{btn.disabled=false}
}
async function doLogout(){
  try{await sb.auth.signOut()}catch(_){}
  authRole=authSupplier=authCompany=null;
  location.reload();
}

/* ═══ DATA ═══ */
// b5.14: a project also carries its Master-OPS link (hub_project_id, set only by the hub link) — the pairs screens use it.
// In the main app (not the Site / Foreman views) the level / area pairs are read with the projects (loadPairs).
async function loadProjects(){const{data,error}=await sb.from('projects').select('*').order('name');if(error)throw error;let rows=data.map(p=>({id:p.id,name:p.name,supplier:p.supplier||'Aus Reo',levels:p.levels?p.levels.split('||').filter(Boolean):[],areas:p.areas?p.areas.split('||').filter(Boolean):[],hubProjectId:p.hub_project_id||null,hubShortCode:p.hub_short_code||null,hubName:p.hub_name||null}));if(isSupplier())rows=rows.filter(p=>p.supplier===authSupplier);projects=rows;if(!isSiteViewMode()&&!isForemanViewMode())await loadPairs()}
async function seedProjects(){const rows=SEEDS.map(p=>({name:p.name,levels:p.levels.join('||'),areas:p.areas.join('||')}));await sb.from('projects').insert(rows);await loadProjects()}
async function loadEntries(){const{data,error}=await sb.from('entries').select('*').order('created_at',{ascending:false});if(error)throw error;let rows=data;if(isSupplier()){const mine=new Set(projects.map(p=>p.name));rows=rows.filter(e=>mine.has(e.project))}entries=rows;$('countNum').textContent=entries.length;if(pairsLive)afterEntriesLoaded()}

/* ═══ LEVEL / AREA PAIRS (b5.14) ═══
   Which level goes with which area on a job comes from Master-OPS Project Setup: REO migration 0012's project_pairs
   (active or retired — never deleted). The database guard (trigger entries_pair_guard) refuses an entry on a level /
   area that isn't an active pair of its job; it is switched on together with app_settings pairs_live = 'on' (0013).
   While pairs_live is anything but 'on' — or missing, before 0012 — the app behaves exactly as b5.13: no pairs are read
   and no screen changes. The pure helpers below are checked by tests/r2.test.mjs. */
let pairsLive=false,projectPairs=[],pairsModeShown=null,pairsChannel=null,projectsReloadTimer=null;
function pairsSwitchOn(v){return typeof v==='string'&&v.trim().toLowerCase()==='on'}
function blankName(v){return v==null||String(v).trim()===''}
// One delivery-grid cell, as a key no level / area name can be confused in (dpSelected's 'L||A' keys stay for b5.13).
function cellKey(level,area){return JSON.stringify([level==null?'':String(level),area==null?'':String(area)])}
function pairsOf(projectId,pairs){const id=Number(projectId);return (pairs||projectPairs).filter(p=>p.project_id===id)}
function activeOf(pairs){return pairs.filter(p=>p.status==='active')}
function byName(a,b){return a<b?-1:a>b?1:0}
// The order rule (REO migration 0012): a level's place = the smallest sort_order among its pairs, an area's place = the
// smallest among its pairs; no sort_order goes last; ties by name (code-point order, as the database's "C" collation).
function orderNames(pairs,field){
  const min=new Map();
  for(const p of pairs){const n=p[field],s=p.sort_order==null?null:Number(p.sort_order);
    if(!min.has(n))min.set(n,s);else{const m=min.get(n);if(s!=null&&(m==null||s<m))min.set(n,s)}}
  return[...min.keys()].sort((a,b)=>{const x=min.get(a),y=min.get(b);
    if(x!=null&&y!=null&&x!==y)return x-y;if(x==null&&y!=null)return 1;if(y==null&&x!=null)return -1;return byName(a,b)})}
// The levels a person may pick on a job: those with at least one active pair, in Master-OPS order.
function activeLevels(pairs){return orderNames(activeOf(pairs),'level')}
// The pair filter: the areas that go with one level on the job — its active pairs only, in Master-OPS order.
function areasForLevel(pairs,level){return orderNames(activeOf(pairs).filter(p=>p.level===level),'area')}
function isActivePairIn(pairs,level,area){return pairs.some(p=>p.status==='active'&&p.level===level&&p.area===area)}
// What the database guard (0012 entries_pair_guard) would say about a level / area, in its own words — checked here first
// so a person is told before anything is sent. The database still decides. null = fine.
function pairProblem(pairs,{level,area,entryType,wasPlaced}){
  const noL=blankName(level),noA=blankName(area);
  if(noL&&noA){
    if(wasPlaced)return "A placed entry can't be un-placed — move it to another level/area.";
    if(entryType!=='loose')return 'Pick a level and area — or send it as Ad hoc.';
    return null}
  if(noL||noA)return 'Pick both a level and an area, or leave both blank.';
  if(!isActivePairIn(pairs,level,area))return `${level} / ${area} isn't a level/area on this job — refresh, or send it as Ad hoc.`;
  return null}
// An ad hoc entry with no level and area yet — DBCC places it (in Master-OPS).
function isUnplaced(e){return !!e&&e.entry_type==='loose'&&blankName(e.level)&&blankName(e.area)}

// pairs_live is read with the projects (every load, realtime refresh and Refresh), so switching it on reaches an open
// page at its next refresh. Missing or anything but 'on' → off, and nothing else is read. On, but the pairs can't be
// read → the error goes up like a projects error (the pairs already on screen stay) — never a guess. Read in pages of
// 1,000: the database answers at most that many rows at a time and doesn't say when it stopped.
async function loadPairs(){
  let live;
  try{const{data,error}=await sb.from('app_settings').select('value').eq('key','pairs_live').maybeSingle();
    if(error)throw error;live=!!data&&pairsSwitchOn(data.value)}
  catch(e){console.warn('[REO] pairs_live not read — keeping it '+(pairsLive?'on':'off')+':',e&&e.message);live=pairsLive}
  if(!live){pairsLive=false;projectPairs=[];return}
  const rows=[];
  for(let from=0;;from+=1000){
    const{data,error}=await sb.from('project_pairs').select('id,project_id,level,area,sort_order,status,source').order('id').range(from,from+999);
    if(error)throw error;
    rows.push(...(data||[]));
    if(!data||data.length<1000)break}
  projectPairs=rows.map(r=>({id:Number(r.id),project_id:Number(r.project_id),level:r.level,area:r.area,sort_order:r.sort_order==null?null:Number(r.sort_order),status:r.status,source:r.source}));
  pairsLive=true}
// After the projects / pairs changed (realtime, Refresh, a save). Off: what b5.13 did — the project selects (they keep
// their picks) and the admin project list. On: the screens that list levels / areas follow the new lists too, keeping
// what was picked when it is still there. A switch of pairs_live itself redraws those screens in their other mode.
function onProjectsChanged(){
  const modeChanged=pairsModeShown!==null&&pairsModeShown!==pairsLive;
  pairsModeShown=pairsLive;
  populateDropdowns();
  if(adminUnlocked)renderProjList();
  if(modeChanged){redrawForPairsMode();return}
  if(!pairsLive)return;
  refreshEntryForm();refreshProgramViews();pfRefreshPickers()}
// The delivery grid and an open cell card follow the entries / pairs on screen (pairs live), keeping the grid's job,
// the ticked cells and everything the card holds.
function refreshProgramViews(){if(!pairsLive)return;if($('dpGridWrap')&&dpProject())renderPairGrid();if(cellCard)ccRenderSoft()}
function afterEntriesLoaded(){try{refreshProgramViews()}catch(e){console.warn('[REO] delivery grid refresh failed:',e&&e.message)}}
function redrawForPairsMode(){
  if(!pairsLive&&cellCard){cellCard=null;closeOv('cellCardOv')}   // the card is a pairs-live screen
  renderAdminProj();renderAdminProgram();onProjChange();refreshLaHint();renderDash();if(pairsLive)subscribePairs()}
// Many pairs rows change in one Master-OPS push: one reload for the burst.
function reloadProjectsSoon(){clearTimeout(projectsReloadTimer);projectsReloadTimer=setTimeout(()=>{loadProjects().then(onProjectsChanged).catch(e=>console.warn('[REO] projects / pairs refresh failed:',e&&e.message))},250)}
function subscribePairs(){if(!pairsLive||pairsChannel||!sb)return;pairsChannel=sb.channel('pp').on('postgres_changes',{event:'*',schema:'public',table:'project_pairs'},()=>reloadProjectsSoon()).subscribe()}

async function loadEmailContacts(){
  const{data,error}=await sb.from('email_contacts').select('*').order('sort_order',{ascending:true}).order('id',{ascending:true});
  if(error){emailContacts=[];return}emailContacts=data||[]}

// Stage 4 — scheduler routing. project_schedulers maps a project to one or more email_contacts
// (the scheduler[s] handling it). The email "To" default resolves through this per project.
let projectSchedulers=[];
async function loadProjectSchedulers(){
  const{data,error}=await sb.from('project_schedulers').select('*');
  if(error){projectSchedulers=[];return}projectSchedulers=data||[]}
// The supplier that owns a project (for labelling the supplier comment column per project).
function projectSupplier(name){const p=projects.find(pr=>pr.name===name);return (p&&p.supplier)||'Aus Reo'}
// Contacts assigned as scheduler(s) for a given project name.
function schedulersForProject(name){
  const ids=projectSchedulers.filter(s=>s.project_name===name).map(s=>s.contact_id);
  return emailContacts.filter(c=>ids.includes(c.id));
}
// Who an email about a job goes to, and where that address came from (from: 'schedulers' | 'default' | 'none'):
// the job's assigned scheduler(s) first; with none, the default contact — b5.14: only one of the job's OWN supplier.
// It used to take the one default contact whatever its supplier, so an ARC job with no scheduler went to Aus Reo's
// address. A job that isn't in the list has no known supplier: no address is guessed. No job at all (an email not
// about one job) keeps the old rule: the default contact.
function recipientsFor(projectName){
  if(!projectName){const def=emailContacts.find(c=>c.is_default);return{to:def?def.email:'',from:def?'default':'none',supplier:null}}
  const sched=schedulersForProject(projectName);
  const job=projects.find(p=>p.name===projectName),supplier=job?(job.supplier||'Aus Reo'):null;
  if(sched.length)return{to:sched.map(c=>c.email).join(', '),from:'schedulers',supplier};
  const def=supplier?emailContacts.find(c=>c.is_default&&(c.supplier||'Aus Reo')===supplier):null;
  return def?{to:def.email,from:'default',supplier}:{to:'',from:'none',supplier};
}
// Comma-joined default recipient(s) for an email about a project (the To the email dialog starts with).
function defaultRecipientsFor(projectName){return recipientsFor(projectName).to}

// b5.6 — Load project reference files. Includes superseded rows; UI filters them by default.
async function loadProjectFiles(){
  const{data,error}=await sb.from('project_files').select('*').order('project_name').order('uploaded_at',{ascending:false});
  if(error){console.warn('[REO] loadProjectFiles failed:',error.message);projectFiles=[];return}
  projectFiles=data||[];
}

// ═══ PEOPLE / ASSIGNMENTS / SETTINGS ═══
// Loaded lazily — first time the admin tab is opened. Falls back to empty/defaults on error
// so the rest of the app keeps working even before the b5.0 SQL migration has been run.
// b5.15 — the price reference printed on every order email, per supplier (Chris, 5 Nov 2026, a3). Stored as app_settings
// rows price_ref_ausreo / price_ref_arc (Admin → Accountability, DBCC only — Chris sets them); these are the words used
// while the row is empty. A supplier that is neither gets no price line.
const PRICE_REF_DEFAULTS={'Aus Reo':'Price as per quotation SQ000081216-2','ARC':'Price as per ARC price guide 1 Jul 2026'};
const PRICE_REF_KEYS={'Aus Reo':'price_ref_ausreo','ARC':'price_ref_arc'};
function priceRefFor(supplier,settings){const s=settings||appSettings,k=PRICE_REF_KEYS[supplier];
  const v=k&&s&&typeof s[k]==='string'?s[k].trim():'';return v||PRICE_REF_DEFAULTS[supplier]||''}
// b5.15 — the greeting on an order email names the job's scheduler(s) where the app knows them (Chris, 5 Nov 2026, a3-5):
// the contacts' labels are the only name it holds for a scheduler. None known → the supplier's name, as before.
function greetingFor(schedulers,supplier){
  const names=(schedulers||[]).map(c=>String((c&&c.label)||'').trim()).filter(Boolean);
  if(!names.length)return `Hi ${supplier||'team'},`;
  if(names.length===1)return `Hi ${names[0]},`;
  return `Hi ${names.slice(0,-1).join(', ')} and ${names[names.length-1]},`}
// b5.15 — Q7's rule for orders (Chris for Troy, 9 Nov 2026): no galvanised order goes out silently. A REO entry has no
// description field, so "GAL in the description" is read from what an item does carry: its split label / split reference,
// drawing reference, schedule, and a note when the caller has one. GAL, GALV, GALVANISED, GALVANIZED as words.
// ⚠ fidelity review F2 (9 Nov 2026): a cell card NEW order carries only its split label — a new placeholder has no
// schedule, drawing reference or note — so there the mark fires only when GAL is typed in the split label (a per-order
// "galvanised" tick is owed; Master-OPS DECISIONS #195).
const GAL_RE=/\bGALV?(ANISED|ANIZED)?\b/i;
function galvanisedItem(r,note){
  if(!r)return false;
  return [r.split,r.split_reference,r.drawing_reference,r.schedule,note].some(v=>v!=null&&GAL_RE.test(String(v)))}
// What the supplier reads on a galvanised NEW ORDERS line, and what the sender is told. The sender's words never go in
// the email body (they are DBCC's rule to itself).
const GAL_LINE=' — galvanised — price per your written quotation no. ______ (to be quoted on this order)';
function galWarning(name){return `Galvanised item ${name} — a written per-project price with its quote number is required before this goes out`}
let people=[],assignments=[],appSettings={overdue_install_days:3,price_ref_ausreo:'',price_ref_arc:''};
async function loadPeople(){
  try{const{data,error}=await sb.from('people').select('*').order('role',{ascending:true}).order('name');
    if(error)throw error;people=data||[]}catch(e){console.warn('[REO] loadPeople failed (run migration_b5.0.sql?):',e.message);people=[]}}
async function loadAssignments(){
  try{const{data,error}=await sb.from('project_assignments').select('*');
    if(error)throw error;assignments=data||[]}catch(e){console.warn('[REO] loadAssignments failed:',e.message);assignments=[]}}
async function loadAppSettings(){
  try{const{data,error}=await sb.from('app_settings').select('*');
    if(error)throw error;
    const map={};(data||[]).forEach(r=>{map[r.key]=r.value});
    appSettings={overdue_install_days:parseInt(map.overdue_install_days||'3',10)||3,
      price_ref_ausreo:String(map.price_ref_ausreo||''),price_ref_arc:String(map.price_ref_arc||'')}   // b5.15
  }catch(e){console.warn('[REO] loadAppSettings failed:',e.message);appSettings={overdue_install_days:3,price_ref_ausreo:'',price_ref_arc:''}}}
async function saveAppSetting(key,value){
  await sb.from('app_settings').upsert({key,value:String(value),updated_at:new Date().toISOString()},{onConflict:'key'});
  await loadAppSettings()}
// Helper: people assigned to a project (DBCC only — Aus Reo are tracked but not assigned)
function peopleForProject(name){
  const ids=assignments.filter(a=>a.project_name===name).map(a=>a.person_id);
  return people.filter(p=>p.role==='DBCC'&&ids.includes(p.id))}
function projectsForPerson(personId){
  return assignments.filter(a=>a.person_id===personId).map(a=>a.project_name)}
async function refreshAll(){
  await Promise.all([loadProjects(),loadEntries(),isForemanViewMode()?loadDayLabour():null]);
  if(isForemanViewMode()){populateForemanDropdowns();renderForeman();if(location.hash==='#report'||($('reportPage')&&$('reportPage').style.display==='block'))openReportPage();return}
  if(isSiteViewMode()){populateSiteDropdowns();renderSite();return}
  if(pairsLive||(pairsModeShown!==null&&pairsModeShown!==pairsLive)){onProjectsChanged();renderDash();return}   // b5.14
  populateDropdowns();renderDash()}
function subscribeRealtime(){
  sb.channel('e').on('postgres_changes',{event:'*',schema:'public',table:'entries'},()=>loadEntries().then(()=>{renderDash();renderActionRequired()})).subscribe();
  // b5.14: onProjectsChanged does what this did (selects + project list) and, with pairs live, keeps the other screens in step.
  sb.channel('p').on('postgres_changes',{event:'*',schema:'public',table:'projects'},()=>{if(pairsLive)reloadProjectsSoon();else loadProjects().then(onProjectsChanged)}).subscribe();
  subscribePairs();
  // Audit log realtime — when a new audit row appears, refresh the Notifications list
  // (only if the user is currently on that page, otherwise it'll refresh next time they switch).
  sb.channel('al').on('postgres_changes',{event:'INSERT',schema:'public',table:'audit_log'},()=>{
    const onNotif=$('pageNotif')&&$('pageNotif').classList.contains('active');
    if(onNotif)loadNotifications();
  }).subscribe();}

/* ═══ DROPDOWNS ═══ */
// b5.14: a projects refresh (realtime, Refresh) keeps what each select had picked when it still exists — it used to
// reset them all, which emptied the delivery-program project under an open grid and reset the filters.
function keepPick(sel,keep){if(keep&&[...sel.options].some(o=>o.value===keep))sel.value=keep}
function populateDropdowns(){
  const names=projects.map(p=>p.name);
  ['selProj','fProj','dpProj','nfProj'].forEach(id=>{const sel=$(id);if(!sel)return;const keep=sel.value;const f=sel.options[0]?.text||'';sel.innerHTML=`<option value="">${esc(f)}</option>`;names.forEach(n=>sel.appendChild(new Option(n,n)));keepPick(sel,keep)});
  const allL=new Set(),allA=new Set();projects.forEach(p=>{p.levels.forEach(l=>allL.add(l));p.areas.forEach(a=>allA.add(a))});
  const fL=$('fLevel'),kL=fL.value;fL.innerHTML='<option value="">All Levels</option>';[...allL].sort().forEach(l=>fL.appendChild(new Option(l,l)));keepPick(fL,kL);
  const fA=$('fArea'),kA=fA.value;fA.innerHTML='<option value="">All Areas</option>';[...allA].sort().forEach(a=>fA.appendChild(new Option(a,a)));keepPick(fA,kA)}

/* ═══ FORM: ENTRY TYPE ═══ */
function setEntryType(t){
  currentEntryType=t;selectedOrderId=null;
  $('typeSchedBtn').classList.toggle('active',t==='scheduled');
  $('typeLooseBtn').classList.toggle('active',t==='loose');
  $('looseSection').style.display=t==='loose'?'block':'none';
  $('orderListSection').style.display='none';
  $('uploadSection').style.display=t==='loose'?'block':'none';
  $('scheduleSection').style.display='none';
  $('markupSection').style.display='none';
  const mu=$('multiUploadSection');if(mu)mu.style.display='none';multiUploadItems=[];
  $('commentsSection').style.display=t==='loose'?'block':'none';
  $('submitBtn').style.display=t==='loose'?'block':'none';
  if(t==='loose')$('uploadStepLabel').textContent='③ Upload (Optional)';
  refreshLaHint();
  onLevelAreaChange()}

function onProjChange(){
  const p=$('selProj').value,lS=$('selLevel'),aS=$('selArea');
  const proj=projects.find(pr=>pr.name===p);
  if(pairsLive){entryPairFill('','');if(!proj){hideFormSteps();return}onLevelAreaChange();return}   // b5.14: level → area from the pairs
  if(!proj){lS.innerHTML='<option value="">Select project first</option>';lS.disabled=true;aS.innerHTML='<option value="">Select project first</option>';aS.disabled=true;hideFormSteps();return}
  lS.innerHTML='<option value="">Select level...</option>';proj.levels.forEach(l=>lS.appendChild(new Option(l,l)));lS.disabled=false;
  aS.innerHTML='<option value="">Select area...</option>';proj.areas.forEach(a=>aS.appendChild(new Option(a,a)));aS.disabled=false;
  onLevelAreaChange()}

/* b5.14 — New Entry with pairs live: pick the level, then the area list holds only the areas that go with that level on
   this job (its active pairs, in Master-OPS order). A level / area that isn't on the list can't be picked: a supplier
   sends it as Ad hoc (no level / area) and DBCC places it. Off: none of this runs (onProjChange above, b5.13). */
function entryPairFill(keepL,keepA){
  const lS=$('selLevel'),aS=$('selArea');if(!lS||!aS)return;
  const proj=projects.find(pr=>pr.name===$('selProj').value);
  if(!proj){lS.innerHTML='<option value="">Select project first</option>';lS.disabled=true;aS.innerHTML='<option value="">Select project first</option>';aS.disabled=true;refreshLaHint();return}
  const levels=activeLevels(pairsOf(proj.id));
  lS.innerHTML=levels.length?'<option value="">Select level...</option>'+levels.map(l=>`<option value="${esc(l)}">${esc(l)}</option>`).join(''):'<option value="">No levels from Master-OPS yet</option>';
  lS.disabled=!levels.length;
  lS.value=keepL&&levels.includes(keepL)?keepL:'';
  entryAreaFill(keepA);refreshLaHint()}
function entryAreaFill(keepA){
  const lS=$('selLevel'),aS=$('selArea');if(!lS||!aS)return;
  const proj=projects.find(pr=>pr.name===$('selProj').value),lv=lS.value;
  if(!proj||!lv){aS.innerHTML=`<option value="">${proj?'Pick a level first':'Select project first'}</option>`;aS.disabled=true;return}
  const areas=areasForLevel(pairsOf(proj.id),lv);
  aS.innerHTML='<option value="">Select area...</option>'+areas.map(a=>`<option value="${esc(a)}">${esc(a)}</option>`).join('');
  aS.disabled=false;
  aS.value=keepA&&areas.includes(keepA)?keepA:''}
function onEntryLevelChange(){if(pairsLive)entryAreaFill($('selArea').value);onLevelAreaChange()}
// The projects / pairs changed under an open form: the lists follow, the picks stay when they're still there, and the
// steps below are redrawn only if a pick had to go (an upload in progress keeps its place).
function refreshEntryForm(){
  const lS=$('selLevel'),aS=$('selArea'),pS=$('selProj');if(!lS||!aS||!pS)return;
  const before=[pS.value,lS.value,aS.value].join('\n');
  entryPairFill(lS.value,aS.value);
  if([pS.value,lS.value,aS.value].join('\n')===before)return;
  if(!pS.value){hideFormSteps();return}
  onLevelAreaChange()}
// The line under Level / Area (pairs live only): why nothing can be picked, the ad hoc rule, a supplier's way out.
function refreshLaHint(){
  const h=$('laHint');if(!h)return;
  const proj=pairsLive?projects.find(pr=>pr.name===$('selProj').value):null;
  if(!proj){h.innerHTML='';return}
  let s='';
  if(!activeOf(pairsOf(proj.id)).length)s+=`<div class="warn-msg" style="margin-top:0">${proj.hubProjectId?'No levels or areas from Master-OPS on this job yet':'Not linked to Master-OPS yet'} — nothing can be ordered.</div>`;
  if(currentEntryType==='loose')s+='<div class="hint">Pick both, or leave both blank — DBCC will place it.</div>';
  else if(isSupplier())s+='<div class="la-hint"><button type="button" class="link-btn" onclick="sendAsAdHoc()">Can\'t find the level / area? Send it as Ad hoc — DBCC will place it</button></div>';
  h.innerHTML=s}
// One click: the Ad hoc form with level and area left blank.
function sendAsAdHoc(){
  setEntryType('loose');
  const lS=$('selLevel');if(lS)lS.value='';
  entryAreaFill('');refreshLaHint();
  setTimeout(()=>{const d=$('inpLooseDesc');if(d)d.focus()},60)}

function hideFormSteps(){['orderListSection','uploadSection','scheduleSection','markupSection','commentsSection'].forEach(id=>$(id).style.display='none');$('submitBtn').style.display='none';selectedOrderId=null}

function onLevelAreaChange(){
  if(currentEntryType==='loose')return;
  const proj=$('selProj').value,level=$('selLevel').value,area=$('selArea').value;
  if(!proj){hideFormSteps();return}
  const matching=entries.filter(e=>e.project===proj&&e.entry_type==='scheduled'&&(!level||e.level===level)&&(!area||e.area===area));
  const sec=$('orderListSection'),content=$('orderListContent');
  if(matching.length===0){
    sec.style.display='block';
    let h=`<div class="warn-msg" style="margin-top:0">No orders found.${level&&area?' You can still submit — it will be flagged as <b>Unmatched</b>.':' Select level and area to narrow down.'}</div>`;
    if(level&&area){
      // Offer both single and multi-upload even when no placeholder exists yet.
      h+=`<div style="margin-top:14px;padding:12px 14px;background:#FFF8E7;border:1px solid #F0D785;border-radius:8px"><div style="font-size:12px;color:var(--gray-dk);margin-bottom:10px">Uploading one schedule, or splitting this delivery into several?</div><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-sec btn-sm" onclick="startUnmatchedEntry()" style="width:auto">Single upload</button><button class="btn btn-sm" onclick="startMultiUpload()" style="width:auto;background:var(--accent);color:#fff">⊕ Multi-upload (split delivery)</button></div></div>`;
    }
    content.innerHTML=h;
    return}
  sec.style.display='block';
  let html='<p style="font-size:12px;color:var(--muted);margin-bottom:10px">Orders for <b>'+esc(proj)+'</b>'+(level?' / '+esc(level):'')+(area?' / '+esc(area):'')+':</p>';
  matching.forEach(e=>{
    const has=!!e.schedule,can=!has&&e.status!=='Cancelled'&&e.status!=='Delivered';
    html+=`<div class="order-item${selectedOrderId===e.id?' selected':''}${can?'':' disabled'}" ${can?`onclick="selectOrder(${e.id})"`:''}><div class="order-item-info"><div class="oi-title">${esc(e.level||'—')} / ${esc(e.area||'—')}${e.split_reference?' <span style="color:var(--accent-dk)">('+esc(e.split_reference)+')</span>':''}</div><div class="oi-meta">DBCC Requested Delivery: ${fmtDate(e.our_delivery_date)||'Not set'} · ${esc(e.status)}${has?' · '+esc(e.schedule):''}</div></div><div>${has?'<span class="pill pill-scheduled">Has Schedule</span>':can?'<span class="pill pill-ordered">Attach →</span>':'<span class="pill pill-cancelled">'+esc(e.status)+'</span>'}</div></div>`});
  // Always offer an escape hatch: even when matching orders exist (e.g. all "Has Schedule"),
  // the user might need to create another entry — common case is when a single placeholder was
  // created but the actual delivery is being split into multiple parts and Aus Reo is uploading
  // separate schedules for each. This unmatched entry will be flagged with the orange ⚠ icon.
  if(level&&area){
    const allDone=matching.every(e=>!!e.schedule||e.status==='Cancelled'||e.status==='Delivered');
    const hint=allDone
      ? 'All matching orders already have a schedule. If this is a separate / split delivery, create a new unmatched entry below.'
      : 'None of these match? Create a new unmatched entry instead.';
    // Collect existing split refs in this Level/Area combo so the user can inherit one,
    // e.g. picking "Bottom reo" so the new entry is grouped with the right pour.
    const existingSplits=[...new Set(matching.map(e=>e.split_reference).filter(Boolean))];
    let splitPicker='';
    if(existingSplits.length){
      splitPicker=`<div style="margin-bottom:10px"><label style="display:block;font-size:11px;color:var(--gray-dk);font-weight:600;margin-bottom:4px">Split Reference (optional)</label>
        <select id="unmatchedSplitSel" onchange="onUnmatchedSplitChange()" style="width:100%;padding:7px 9px;border:1px solid var(--border);border-radius:6px;font-size:12px;background:#fff">
          <option value="">— None —</option>
          ${existingSplits.map(s=>`<option value="${esc(s)}">${esc(s)}</option>`).join('')}
          <option value="__custom__">Custom…</option>
        </select>
        <input type="text" id="unmatchedSplitCustom" placeholder="Type custom split reference (e.g. Bottom reo - Part 2)" style="display:none;margin-top:6px;width:100%;padding:7px 9px;border:1px solid var(--border);border-radius:6px;font-size:12px">
      </div>`;
    }else{
      splitPicker=`<div style="margin-bottom:10px"><label style="display:block;font-size:11px;color:var(--gray-dk);font-weight:600;margin-bottom:4px">Split Reference (optional)</label>
        <input type="text" id="unmatchedSplitCustom" placeholder="e.g. Top Reo, Bottom reo, Part 1 — leave blank if not split" style="width:100%;padding:7px 9px;border:1px solid var(--border);border-radius:6px;font-size:12px">
      </div>`;
    }
    html+=`<div style="margin-top:14px;padding:12px 14px;background:#FFF8E7;border:1px solid #F0D785;border-radius:8px"><div style="font-size:12px;color:var(--gray-dk);margin-bottom:10px">⚠ ${hint}</div>${splitPicker}<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-sec btn-sm" onclick="startUnmatchedEntry()" style="width:auto">Create new unmatched entry</button><button class="btn btn-sm" onclick="startMultiUpload()" style="width:auto;background:var(--accent);color:#fff">⊕ Multi-upload (split delivery)</button></div></div>`;
  }
  content.innerHTML=html}

// Toggle the custom-split text input visibility based on dropdown choice.
function onUnmatchedSplitChange(){
  const sel=$('unmatchedSplitSel'),inp=$('unmatchedSplitCustom');
  if(!sel||!inp)return;
  if(sel.value==='__custom__'){inp.style.display='block';inp.focus()}
  else{inp.style.display='none';inp.value=''}
}

// Read the chosen split reference (from the dropdown or the custom text input).
// Returns null if none.
function getUnmatchedSplitRef(){
  const sel=$('unmatchedSplitSel'),inp=$('unmatchedSplitCustom');
  if(sel&&sel.value&&sel.value!=='__custom__'&&sel.value!=='')return sel.value;
  if(inp&&inp.value.trim())return inp.value.trim();
  return null;
}

// Begin upload flow as an unmatched entry (no placeholder selected). Used when:
//  (a) no matching orders exist for the project/level/area combo, or
//  (b) matching orders exist but they all have schedules / are unsuitable, and the user
//      wants to add an additional entry — e.g. a split delivery they didn't pre-plan.
function startUnmatchedEntry(){
  selectedOrderId=null;
  // Capture the chosen split reference NOW so it persists through the upload flow.
  // (The dropdown lives in the order list area which doesn't get re-rendered, so this
  // is mostly belt-and-braces — but storing it in window state makes it clearly available
  // when the form is submitted.)
  window._unmatchedSplitRef=getUnmatchedSplitRef();
  $('uploadSection').style.display='block';$('uploadStepLabel').textContent='② Upload Schedule';
  $('detailsStepLabel').textContent='③ Schedule Details';
  $('commentsSection').style.display='block';$('submitBtn').style.display='block';
  if(pendingFile){$('scheduleSection').style.display='block';$('markupSection').style.display='block'}
  // Scroll the upload section into view so it's obvious the form has progressed
  setTimeout(()=>{const u=$('uploadSection');if(u)u.scrollIntoView({behavior:'smooth',block:'center'})},80);
}

/* ═══ MULTI-UPLOAD (b5.3) — split deliveries ═══
   Pick Project/Level/Area once, add multiple schedule PDFs. Each PDF:
     - gets its own extraction
     - gets its own split reference + supplier delivery date
     - becomes its own dashboard row
   The FIRST split fills the oldest empty placeholder for this Level/Area (if one exists);
   remaining splits create new unmatched rows. */
function startMultiUpload(){
  const proj=$('selProj').value,level=$('selLevel').value,area=$('selArea').value;
  if(!proj||!level||!area){alert('Select project, level and area first');return}
  // Hide the single-entry sections, show the multi-upload panel.
  ['orderListSection','uploadSection','scheduleSection','markupSection','commentsSection','submitBtn'].forEach(id=>{const el=$(id);if(el)el.style.display='none'});
  multiUploadItems=[];multiUploadSeq=0;
  $('multiUploadSection').style.display='block';
  // Count empty placeholders for context.
  const emptyPlaceholders=entries.filter(e=>e.project===proj&&e.level===level&&e.area===area&&!e.schedule&&e.status!=='Cancelled'&&e.status!=='Delivered');
  $('multiUploadHeader').innerHTML=`Splitting delivery for <b>${esc(proj)}</b> / ${esc(level)} / ${esc(area)}.`
    +(emptyPlaceholders.length?` The first PDF will fill the existing empty placeholder${emptyPlaceholders.length>1?' (oldest)':''}; the rest create new rows.`:` Each PDF creates a new row (flagged Unmatched).`);
  renderMultiUploadList();
  setTimeout(()=>{const u=$('multiUploadSection');if(u)u.scrollIntoView({behavior:'smooth',block:'start'})},80);
}

function cancelMultiUpload(){
  multiUploadItems=[];
  $('multiUploadSection').style.display='none';
  $('multiUploadErr').innerHTML='';
  onLevelAreaChange();// restore the order list view
}

async function addMultiFiles(fileList){
  const files=[...fileList].filter(f=>f.name.toLowerCase().endsWith('.pdf'));
  $('multiFileInp').value='';
  if(!files.length){alert('Please add PDF files only');return}
  for(const file of files){
    const item={id:++multiUploadSeq,file,splitRef:'',supDate:'',schedule:'',weight:'',drawing:'',extracted:null,status:'extracting'};
    multiUploadItems.push(item);
    renderMultiUploadList();
    // Run extraction for this file (async, updates the row when done).
    extractMultiItem(item);
  }
}

async function extractMultiItem(item){
  try{
    const ext=await doPdfExtract(item.file);
    if(ext._needsOcr){
      item.status='rejected';
      renderMultiUploadList();
      return;
    }
    item.extracted=ext;
    item.status='ready';
    // Pre-fill fields from extraction.
    if(ext.ctrlCode)item.schedule=ext.ctrlCode;
    if(ext.weight)item.weight=ext.weight;
    if(ext.drawing)item.drawing=ext.drawing;
    if(ext.shipDate){const iso=parseAusDate(ext.shipDate);if(iso)item.supDate=iso}
    renderMultiUploadList();
  }catch(e){
    item.status='error';item.errorMsg=e.message||'extraction failed';
    renderMultiUploadList();
  }
}

function updateMultiItem(id,field,value){
  const item=multiUploadItems.find(x=>x.id===id);if(!item)return;
  item[field]=value;
  // Don't re-render on every keystroke — just update the submit button state.
  refreshMultiSubmitState();
}

function removeMultiItem(id){
  multiUploadItems=multiUploadItems.filter(x=>x.id!==id);
  renderMultiUploadList();
}

function refreshMultiSubmitState(){
  const btn=$('multiSubmitBtn');if(!btn)return;
  const ready=multiUploadItems.filter(i=>i.status==='ready');
  // Submit enabled only if at least one ready item and none still extracting.
  const anyExtracting=multiUploadItems.some(i=>i.status==='extracting');
  btn.disabled=ready.length===0||anyExtracting;
  btn.textContent=ready.length>1?`Submit All (${ready.length})`:'Submit';
}

function renderMultiUploadList(){
  const w=$('multiUploadList');if(!w)return;
  if(!multiUploadItems.length){w.innerHTML='<div style="font-size:12px;color:var(--muted);font-style:italic;padding:8px 0">No files added yet. Use the box below to add schedule PDFs.</div>';refreshMultiSubmitState();return}
  w.innerHTML=multiUploadItems.map((item,idx)=>{
    let statusBadge='';
    if(item.status==='extracting')statusBadge='<span style="color:var(--accent-dk);font-size:11px">⏳ Reading PDF…</span>';
    else if(item.status==='ready')statusBadge='<span style="color:var(--success);font-size:11px">✓ Ready</span>';
    else if(item.status==='rejected')statusBadge='<span style="color:var(--err);font-size:11px">⚠ Image PDF — not usable</span>';
    else if(item.status==='error')statusBadge='<span style="color:var(--err);font-size:11px">Extraction failed</span>';
    const disabled=item.status==='rejected'?'opacity:.55':'';
    const fields=item.status==='rejected'
      ? `<div style="font-size:11px;color:var(--err);margin-top:6px">This PDF is an image (Print-to-PDF). Re-export using Save As PDF / Export as PDF and add it again.</div>`
      : `<div class="row2" style="margin-top:8px">
          <div class="fg" style="margin:0"><label style="font-size:11px">Schedule Number</label><input type="text" value="${esc(item.schedule)}" oninput="updateMultiItem(${item.id},'schedule',this.value)" style="font-family:'JetBrains Mono',monospace;font-size:12px;padding:6px 8px"></div>
          <div class="fg" style="margin:0"><label style="font-size:11px">Split Reference</label><input type="text" value="${esc(item.splitRef)}" oninput="updateMultiItem(${item.id},'splitRef',this.value)" placeholder="e.g. Part ${idx+1}" style="font-size:12px;padding:6px 8px"></div>
        </div>
        <div class="row2" style="margin-top:6px">
          <div class="fg" style="margin:0"><label style="font-size:11px">Production Delivery Date</label><input type="date" value="${esc(item.supDate)}" oninput="updateMultiItem(${item.id},'supDate',this.value)" style="font-size:12px;padding:6px 8px"></div>
          <div class="fg" style="margin:0"><label style="font-size:11px">Weight (T)</label><input type="number" step="0.001" value="${esc(item.weight)}" oninput="updateMultiItem(${item.id},'weight',this.value)" style="font-family:'JetBrains Mono',monospace;font-size:12px;padding:6px 8px"></div>
        </div>`;
    return `<div class="sel-item" style="${disabled}">
      <div class="sel-item-header">
        <div class="sel-item-title" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:60%">📄 ${esc(item.file.name)}</div>
        <div style="display:flex;align-items:center;gap:10px">${statusBadge}<button onclick="removeMultiItem(${item.id})" style="background:none;border:none;color:var(--err);cursor:pointer;font-size:16px;line-height:1">×</button></div>
      </div>
      ${fields}
    </div>`;
  }).join('');
  refreshMultiSubmitState();
}

async function submitMultiUpload(){
  const err=$('multiUploadErr');err.innerHTML='';
  const proj=$('selProj').value,level=$('selLevel').value,area=$('selArea').value;
  const ed=today();// submission date = today for all
  const ready=multiUploadItems.filter(i=>i.status==='ready');
  if(!ready.length){err.innerHTML='<div class="error-msg">No ready files to submit.</div>';return}
  if(pairsLive){const pj=projects.find(p=>p.name===proj);   // b5.14: new rows land on this level / area — it must be a pair of the job
    const why=pairProblem(pj?pairsOf(pj.id):[],{level,area,entryType:'scheduled',wasPlaced:false});
    if(why){err.innerHTML='<div class="error-msg">'+esc(why)+'</div>';return}}
  // Validate each ready item has a schedule number.
  for(const item of ready){
    if(!item.schedule.trim()){err.innerHTML='<div class="error-msg">Every schedule needs a Schedule Number. Check '+esc(item.file.name)+'.</div>';return}
  }
  const btn=$('multiSubmitBtn');btn.disabled=true;btn.textContent='Uploading…';
  try{
    // Find empty placeholders for this Level/Area — oldest first (by created_at ascending).
    let emptyPlaceholders=entries.filter(e=>e.project===proj&&e.level===level&&e.area===area&&!e.schedule&&e.status!=='Cancelled'&&e.status!=='Delivered')
      .sort((a,b)=>new Date(a.created_at||0)-new Date(b.created_at||0));
    let placeholderIdx=0;
    let created=0;
    for(const item of ready){
      const furl=await uploadFile(item.file,proj,level,area);
      const fname=item.file.name;
      const ex=item.extracted||{};
      const breakdown=extractionBreakdown(ex);
      const wt=item.weight?parseFloat(item.weight):null;
      const supD=item.supDate||null;
      const splitRef=item.splitRef.trim()||null;
      if(placeholderIdx<emptyPlaceholders.length){
        // Fill the existing empty placeholder.
        const ph=emptyPlaceholders[placeholderIdx];placeholderIdx++;
        const up={schedule:item.schedule.trim(),entry_date:ed,supplier_delivery_date:supD,file_url:furl,file_name:fname,status:'Scheduled',total_weight:wt,drawing_reference:item.drawing.trim()||null,split_reference:splitRef||ph.split_reference,...breakdown};
        if(ph.our_delivery_date&&supD&&ph.our_delivery_date!==supD)up.mismatch_resolved=false;
        const no=await writeEntry(ph.id,up);if(no)throw new Error('Not saved — '+no);
        await auditLog({entry_id:ph.id,action:'UPDATE',field_changed:'schedule_attached',new_value:`${item.schedule.trim()} (${fname}) [split upload]`});
      }else{
        // Create a new unmatched row.
        const{data,error}=await sb.from('entries').insert({project:proj,level,area,schedule:item.schedule.trim(),status:'Scheduled',entry_date:ed,file_url:furl,file_name:fname,entry_type:'scheduled',total_weight:wt,drawing_reference:item.drawing.trim()||null,supplier_delivery_date:supD,split_reference:splitRef,unmatched:true,...breakdown}).select().single();
        if(error)throw error;
        await auditLog({entry_id:data.id,action:'CREATE',new_value:`UNMATCHED: ${proj}/${level}${splitRef?' ('+splitRef+')':''}/${item.schedule.trim()} [split upload]`});
      }
      created++;
    }
    multiUploadItems=[];
    $('multiUploadSection').style.display='none';
    $('successOv').classList.add('show');
  }catch(e){
    err.innerHTML='<div class="error-msg">'+esc(e.message)+'</div>';
  }
  btn.disabled=false;refreshMultiSubmitState();
}

function selectOrder(id){
  selectedOrderId=id;onLevelAreaChange();
  $('uploadSection').style.display='block';$('uploadStepLabel').textContent='③ Upload Schedule';
  $('detailsStepLabel').textContent='④ Schedule Details';
  $('commentsSection').style.display='block';$('submitBtn').style.display='block';
  if(pendingFile){$('scheduleSection').style.display='block';$('markupSection').style.display='block'}}

/* ═══ DRAG & DROP ═══ */
function setupDragDrop(){
  const z=$('formDropZone');if(z){
    ['dragenter','dragover'].forEach(ev=>z.addEventListener(ev,e=>{e.preventDefault();z.classList.add('dragover')}));
    ['dragleave','drop'].forEach(ev=>z.addEventListener(ev,e=>{e.preventDefault();z.classList.remove('dragover')}));
    z.addEventListener('drop',e=>{if(e.dataTransfer.files.length)setFile(e.dataTransfer.files)})}
  const mz=$('markupDropZone');if(mz){
    ['dragenter','dragover'].forEach(ev=>mz.addEventListener(ev,e=>{e.preventDefault();mz.classList.add('dragover')}));
    ['dragleave','drop'].forEach(ev=>mz.addEventListener(ev,e=>{e.preventDefault();mz.classList.remove('dragover')}));
    mz.addEventListener('drop',e=>{if(e.dataTransfer.files.length)addMarkups(e.dataTransfer.files)})}
  const muz=$('multiDropZone');if(muz){
    ['dragenter','dragover'].forEach(ev=>muz.addEventListener(ev,e=>{e.preventDefault();muz.classList.add('dragover')}));
    ['dragleave','drop'].forEach(ev=>muz.addEventListener(ev,e=>{e.preventDefault();muz.classList.remove('dragover')}));
    muz.addEventListener('drop',e=>{if(e.dataTransfer.files.length)addMultiFiles(e.dataTransfer.files)})}}

function setFile(fl){
  if(!fl.length)return;pendingFile=fl[0];renderFile();$('fileInp').value='';
  $('scheduleSection').style.display='block';
  $('markupSection').style.display='block';
  if(pendingFile.name.toLowerCase().endsWith('.pdf'))extractPdfData(pendingFile)}

function renderFile(){
  if(!pendingFile){$('flist').innerHTML='';return}
  $('flist').innerHTML='<div class="fitem"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">📄 '+esc(pendingFile.name)+' <span style="color:var(--muted);font-size:11px">('+fmtSize(pendingFile.size)+')</span></span><button onclick="clearPendingFile()">×</button></div>'}
function clearPendingFile(){pendingFile=null;renderFile();$('extractInfo').innerHTML='';$('scheduleSection').style.display='none';$('markupSection').style.display='none'}

function addMarkups(fl){for(const f of fl)pendingMarkups.push(f);$('markupInp').value='';renderMarkupList()}
function removePendingMarkup(i){pendingMarkups.splice(i,1);renderMarkupList()}
function renderMarkupList(){
  $('mkList').innerHTML=pendingMarkups.map((f,i)=>`<div class="fitem mitem"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">📐 ${esc(f.name)} <span style="color:var(--muted);font-size:11px">(${fmtSize(f.size)})</span></span><button onclick="removePendingMarkup(${i})">×</button></div>`).join('')}

/* ═══ PDF EXTRACTION ═══ */
async function loadPdfJs(){if(pdfjsLoaded)return;return new Promise((res,rej)=>{const s=document.createElement('script');s.src='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';s.onload=()=>{pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';pdfjsLoaded=true;res()};s.onerror=rej;document.head.appendChild(s)})}

// Lazy-load Tesseract.js OCR engine. Only fired when a PDF has no text layer.
let tesseractLoaded=false;
async function loadTesseract(){if(tesseractLoaded)return;return new Promise((res,rej)=>{const s=document.createElement('script');s.src='https://cdnjs.cloudflare.com/ajax/libs/tesseract.js/5.0.5/tesseract.min.js';s.onload=()=>{tesseractLoaded=true;res()};s.onerror=rej;document.head.appendChild(s)})}

/* Number parsing helpers for Aus Reo PDFs (European decimals, thousands separators).
   parseReoNum: treats LAST separator (. or ,) as the decimal. Matches all observed values.
   parseReoInt: integer with any thousands separators stripped.
   parseReoDim: single-separator decimal (dimensions like 5.8, 0,3). */
function parseReoNum(s){if(s==null)return NaN;const str=String(s).trim();if(!str)return NaN;
  const ld=str.lastIndexOf('.'),lc=str.lastIndexOf(',');let di=-1;
  if(ld>=0&&lc>=0)di=Math.max(ld,lc);else if(lc>=0)di=lc;else if(ld>=0)di=ld;
  if(di<0)return parseFloat(str);
  const ip=str.slice(0,di).replace(/[.,\s]/g,''),dp=str.slice(di+1).replace(/[.,\s]/g,'');
  const v=parseFloat(ip+'.'+dp);return isNaN(v)?NaN:v}
function parseReoInt(s){if(s==null)return NaN;const v=parseInt(String(s).trim().replace(/[.,\s]/g,''),10);return isNaN(v)?NaN:v}
function parseReoDim(s){if(s==null)return NaN;const v=parseFloat(String(s).trim().replace(',','.'));return isNaN(v)?NaN:v}

// Run all the Aus Reo regex patterns on a text blob. Same logic regardless of source (native text or OCR).
// `allText` is the combined text from all pages; `pageOneText` is just page 1 (used for header fields where order matters).
function parseReoText(pageOneText, allText){
  const e={};let m;
  const t=pageOneText||'';
  const a=allText||pageOneText||'';
  // ── HEADER FIELDS — strict label-adjacent first, OCR-tolerant fallbacks after ──
  // Words that show up in Aus Reo letterheads but are NOT Ctrl Codes — guard against
  // OCR placing address text right after the "Ctrl Code:" colon.
  const FALSE_POS=new Set(['AUS','REO','PTY','LTD','ABN','NSW','VIC','QLD','TAS','ACT','PDF','GFB','REV','REF','PROJ','UNIT','PHONE','FAX','BOX','GST','TOTAL','EACH','MESH','BAR']);
  const looksLikeReoCodeFallback=v=>{
    if(v.length!==4)return false;
    if(!/[A-Z]/.test(v)||!/\d/.test(v))return false;
    if(FALSE_POS.has(v))return false;
    if(/^(NSW|VIC|QLD|WA|SA|TAS|NT|ACT)\d+$/.test(v))return false;
    if(/^ABN\d+$/.test(v))return false;
    // Reject Aus Reo product codes — they share the 4-char letter+digit pattern with Ctrl Codes.
    // RL57, RL58 (mesh / RL elevations), SL72/82/92/102 (square mesh), L8TM, 8TM3 (trench mesh).
    // None of the 13 known Aus Reo Ctrl Codes follow these patterns, so this is safe.
    if(/^RL\d/.test(v))return false;        // RL57, RL58, RL72, RL92, RL102 etc
    if(/^SL\d/.test(v))return false;        // SL52, SL62, SL72, SL82, SL92, SL102
    if(/TM\d/.test(v))return false;         // L8TM, 8TM3, L11TM, etc
    return true};
  // Anchor signals for an Aus Reo schedule. Used to gate the most aggressive (label-less) fallbacks.
  // Browser Tesseract garbles small labels more aggressively than CLI Tesseract, so we anchor on
  // multiple distinctive strings — generic Aus Reo / template strings, not data that varies per job
  // and not generic terms (e.g. "Sunshine North" — a real Melbourne suburb; "Total Weight: X Tonne"
  // — a generic format any rebar supplier could use). Any one of these suffices.
  const looksLikeAusReo=s=>/AUS\s*REO|ausreo|Reinforcement\s*Schedule|Reo\s*Schedule|Ctrl\s*Code|Ship\s*Date|Build\s*with\s*confidence|Bunnett\s*Street|Bar\s*Mark|BAR\s*SUMMARY|MISCELLANEOUS\s*PRODUCT\s*SUMMARY|Multiplier:/i.test(s);

  // Ctrl Code — strict label-adjacent (allows all-letter codes like UQYH/UXEH).
  m=t.match(/Ctrl\s*Code:\s*([A-Za-z0-9]+)/i);
  if(m&&/[A-Za-z]/.test(m[1])&&m[1].length>=3&&m[1].length<=5){
    const v=m[1].trim().toUpperCase();
    if(!FALSE_POS.has(v))e.ctrlCode=v;
  }
  // If strict regex hit a false-positive (OCR put address after colon), look further in same window.
  if(!e.ctrlCode){
    const idx=t.search(/Ctrl\s*Code:/i);
    if(idx>=0){
      const labelM=t.slice(idx).match(/Ctrl\s*Code:/i);
      const startAfter=idx+(labelM?labelM[0].length:10);
      const searchWindow=t.slice(startAfter,startAfter+300);
      const tokenRe=/\b([A-Za-z0-9]{3,5})\b/g;
      let cm;
      while((cm=tokenRe.exec(searchWindow))!==null){
        const v=cm[1].toUpperCase();
        if(!/[A-Za-z]/.test(cm[1]))continue;
        if(FALSE_POS.has(v))continue;
        if(/^(NSW|VIC|QLD|WA|SA|TAS|NT|ACT)\d+$/.test(v))continue;
        if(/^ABN\d+$/.test(v))continue;
        // Reject Aus Reo product codes (rectangular mesh, square mesh, trench mesh) so we
        // don't pick up "RL57" from a "Description: CC6. START RL57.700" elevation reference.
        if(/^RL\d/.test(v))continue;
        if(/^SL\d/.test(v))continue;
        if(/TM\d/.test(v))continue;
        if(v.length===4&&/\d/.test(v)&&/[A-Z]/.test(v)){e.ctrlCode=v;break}
        if(!e.ctrlCode)e.ctrlCode=v;
      }
    }
  }
  // Ship Date — strict
  m=t.match(/Ship\s*Date:\s*(\d{1,2}\/\d{1,2}\/\d{2,4})/i);if(m)e.shipDate=m[1].trim();
  m=t.match(/Drawing:\s*([A-Za-z0-9\-\s]+?)(?=\s{2,}|Bar|Desc|$)/i);if(m)e.drawing=m[1].trim();
  // Weight — primary source is the header "Wt: X T". The value sometimes sits on the line
  // AFTER the "Wt:" label (e.g. "Wt:\n...Jason Mahony 8,977 T"), so we also look at the
  // header block for a "<num> T" near a Sales Rep / Wt context.
  m=t.match(/Wt:\s*([\d.,]+)\s*T\b/i);
  if(m){const v=parseReoNum(m[1]);if(!isNaN(v))e.weight=v}
  if(e.weight==null){
    // "Total Weight: X Tonne" — but a schedule can contain misleading SUB-totals such as
    // "End varying set - Total Weight: 0,137 Tonne" in the body. The TRUE grand total is the
    // largest "Total Weight" value on the page, so collect them all and take the max.
    const totals=[];
    const twRe=/Total\s*Weight:\s*([\d.,]+)\s*Tonne/gi;let tw;
    while((tw=twRe.exec(a))!==null){const v=parseReoNum(tw[1]);if(!isNaN(v))totals.push(v)}
    if(totals.length)e.weight=Math.max(...totals);
  }
  if(e.weight==null){
    // Last resort: a standalone "<num> T" in the header block near the Sales Rep line.
    const hm=t.match(/Sales\s*Rep:[^\n]*?([\d.,]+)\s*T\b/i);
    if(hm){const v=parseReoNum(hm[1]);if(!isNaN(v))e.weight=v}
  }

  // ── OCR-FRIENDLY FALLBACKS ──
  // OCR can garble labels ("Ctri Code" instead of "Ctrl Code") or scatter values across the page.
  // These fallbacks use tolerant label-matching and Aus-Reo-shaped code detection.

  // Ctrl Code fallback 1 — tolerant label, then Aus-Reo-shaped 4-char code in nearby window
  if(!e.ctrlCode){
    // \b + \s+ (not \s*) between the two words — prevents matching "Concrete Construction"
    // (which contains C+...+C pattern). "Ctrl Code", "Ctri Code", "Cirl Code" still match.
    const labelRe=/\bC[a-z]{2,4}\s+C[a-z]{2,4}\s*[:;.]?/i;
    const lm=a.match(labelRe);
    if(lm){
      const idx=a.indexOf(lm[0]);
      const startAfter=idx+lm[0].length;
      const searchWindow=a.slice(startAfter,startAfter+300);
      const tokenRe=/\b([A-Z0-9]{4})\b/g;
      let cm;
      while((cm=tokenRe.exec(searchWindow))!==null){
        const v=cm[1].toUpperCase();
        if(looksLikeReoCodeFallback(v)){e.ctrlCode=v;break}
      }
    }
  }
  // Ctrl Code fallback 2 — no recognisable label. Only if doc smells like Aus Reo.
  if(!e.ctrlCode&&looksLikeAusReo(a)){
    const head=a.slice(0,1500);
    const tokenRe=/\b([A-Z0-9]{4})\b/g;
    let cm;
    while((cm=tokenRe.exec(head))!==null){
      const v=cm[1].toUpperCase();
      if(looksLikeReoCodeFallback(v)){e.ctrlCode=v;break}
    }
  }
  // Ship Date fallback — tolerant label
  if(!e.shipDate){
    // \b + \s+ between the two words — prevents matching "Schedule" (a single word that
    // happens to contain S+...+d). "Ship Date", "Shlp Date", "Shio Dote" still match.
    const labelRe=/\bS[a-z]{2,4}\s+D[a-z]{2,4}\s*[:;.]?/i;
    const lm=a.match(labelRe);
    if(lm){
      const idx=a.indexOf(lm[0]);
      const searchWindow=a.slice(idx,idx+300);
      const sm=searchWindow.match(/(\d{1,2}\/\d{1,2}\/\d{2,4})/);
      if(sm)e.shipDate=sm[1];
    }
  }
  // Ship Date fallback 2 — no recognisable label. Only run if doc smells like Aus Reo (gates it
  // away from non-Aus-Reo PDFs that happen to contain dates).
  // Excludes "Last Activity" timestamp at the bottom of page 1 (Aus Reo footer).
  if(!e.shipDate&&looksLikeAusReo(a)){
    const headText=t||a.slice(0,2000);
    const cleaned=headText.replace(/Last\s*Activity[\s\S]{0,80}/gi,' ');
    const dm=cleaned.match(/\b(\d{1,2}\/\d{1,2}\/\d{2,4})\b/);
    if(dm)e.shipDate=dm[1];
  }
  // Weight fallback — allow space inside "W t" (OCR artefact) and "We" as Tesseract misread.
  // Also gated on Aus Reo signal: OneSteel/competitor schedules can contain "Wt: X T" too.
  if(e.weight==null&&looksLikeAusReo(a)){
    m=a.match(/\bW\s*[te]\s*:?\s*([\d.,]+)\s*T(?:onne)?\b/i);
    if(m){const v=parseReoNum(m[1]);if(!isNaN(v))e.weight=v}}
  // Decide whether to continue with deeper extraction (BAR SUMMARY / mesh / trench).
  // Continue if: (a) we found a Ctrl Code, OR (b) the doc clearly smells like Aus Reo via
  // distinctive anchors. The (b) path lets us still extract bar weight / mesh / dates from
  // OCR'd schedules even when browser Tesseract garbles the actual Ctrl Code text.
  if(!e.ctrlCode&&!looksLikeAusReo(a)){
    if(typeof console!=='undefined'&&console.log){
      console.log('[REO PARSE] no ctrl code, no Aus Reo signal — skipping',{
        textLen:a.length,
        hasCtrlLabel:/Ctrl\s*Code/i.test(a),
        hasAusReoSignal:looksLikeAusReo(a),
        allDates:(a.match(/\d{1,2}\/\d{1,2}\/\d{2,4}/g)||[]).slice(0,8),
        first400:a.slice(0,400)
      });
    }
    return e;
  }
  // ════════════════════════════════════════════════════════════════════════════════
  // SELF-CHECKING EXTRACTION (b5.5) — full document understanding + reconciliation.
  // Reads BAR SUMMARY, SPIRAL WEIGHT SUMMARY (both reinforcement), MISCELLANEOUS PRODUCT
  // SUMMARY (accessories), and the body line items. Deducts starter bars (-SB marks) from
  // the invoiceable bar weight. Reconciles (Bar + Spiral + Misc) against stated Total Weight.
  // ════════════════════════════════════════════════════════════════════════════════
  // reoNum2 — Aus Reo mixes decimal separators: "0,137" (comma) and "0.137" (dot), and uses
  // dots/commas as thousands separators inconsistently. Treat the LAST separator as the decimal.
  const reoNum2=s=>{
    if(s==null)return NaN;let str=String(s).trim();if(!str)return NaN;
    if(/[.,]/.test(str)){
      const lc=str.lastIndexOf(','),ld=str.lastIndexOf('.');const dp=Math.max(lc,ld);
      const ip=str.slice(0,dp).replace(/[.,]/g,'');const dec=str.slice(dp+1).replace(/[^\d]/g,'');
      str=ip+'.'+dec;
    }
    const v=parseFloat(str);return isNaN(v)?NaN:v;
  };
  // Read the TOTAL tonne from a named summary section, bounded so SPIRAL/MISC don't bleed into BAR.
  const sectionTotal=(name,tonneGroup)=>{
    const start=a.search(new RegExp(name,'i'));if(start<0)return null;
    const rest=a.slice(start+name.length);
    const nextHdr=rest.search(/(?:BAR|SPIRAL\s*WEIGHT|MISCELLANEOUS\s*PRODUCT)\s*SUMMARY/i);
    const section=nextHdr>=0?rest.slice(0,nextHdr):rest;
    const mm2=section.match(new RegExp('TOTAL\\s+'+tonneGroup,'i'));
    return mm2?reoNum2(mm2[1]):null;
  };
  // BAR / SPIRAL: "TOTAL <items> <pieces> <tonne>" — items/pieces may use . or , as separators.
  const barSummary=sectionTotal('BAR SUMMARY','[\\d.,]+\\s+[\\d.,]+\\s+([\\d.,]+)');
  const spiralSummary=sectionTotal('SPIRAL WEIGHT SUMMARY','[\\d.,]+\\s+[\\d.,]+\\s+([\\d.,]+)');
  const miscSummary=sectionTotal('MISCELLANEOUS PRODUCT SUMMARY','([\\d.,]+)');

  // ── Body line items: starter bars + bar fallback ──
  // STARTER BAR DETECTION (broad, per Selva's confirmed rule at b5.6.5):
  //   • Mark contains "SB" as a distinct token — bounded by separators (-, _, /) or by the start
  //     or end of the mark. Catches: -SB, -SB1, -SB2, SB-, _SB, /SB, SB1, standalone SB. Does NOT
  //     catch letters that only happen to include "SB" (USB1, MSB4, SBW-1) because those don't
  //     have SB as a bounded token.
  //   • OR the notes/description column contains the word "STARTER" (case-insensitive).
  //   • OR the notes/description column contains the word "SB" as a distinct token
  //     (case-insensitive), e.g. "PRECAST SB", "COLUMN SB".
  // Any of these three signals is sufficient. A matched body line is counted exactly once.
  // Case-insensitive throughout (mark uppercase-normalised, description matched case-insensitively).
  const STARTER_MARK_RE=/(?:^|[-_/])SB\d*(?:$|[-_/])/i;   // bounded SB in the bar mark
  const STARTER_DESC_RE=/\bstarter\b/i;                    // "STARTER" as a word in the line
  // b5.10: notes-column SB must be a whitespace-bounded word ("PRECAST SB"), not the tail of another
  // mark quoted in the notes ("LAP WITH GW-SB" is a slab bar lapping a starter, not a starter).
  const STARTER_DESC_SB_RE=/(?:^|\s)SB(?:\s|$)/i;
  // b5.10: DEDUCTION SWITCH — off; Troy 2026-10-15: flag for internal discussion, Chris decides. Master-OPS deducts starters on some schedules (Qudos core
  // footings, Summerset columns) and NOT on others (Qudos pad-footing column starters CC1-SB, Marymede
  // U28U). Until the rule is confirmed, starters are DETECTED and reported in reconReason but not
  // subtracted from bar weight (= what live native uploads already do, since the old scan never fired).
  const DEDUCT_STARTERS=false;
  // b5.10: the native (pdf.js) text has NO newlines — getPdfNativeText joins every item with ' ' —
  // so the old per-line scan (`a.split('\n')` + ^…$) never matched a body line and starters were
  // never deducted on native uploads. Scan for body rows by token pattern instead, which works for
  // both native (single-line) and OCR (multi-line) text. Summary tables are cut out first so their
  // "N12 4 546 1.327" rows can't be read as bar marks.
  //   <mark> <Nxx/Yxx/Rxx> <qty> <length> [notes] <tonne, 3 decimals>
  // Notes may not run into the next row (negative lookahead) and never cross a newline (OCR text).
  const bodyText=a.replace(/(?:BAR|SPIRAL\s*WEIGHT|MISCELLANEOUS\s*PRODUCT)\s*SUMMARY[\s\S]*?TOTAL(?:\s+[\d.,]+)+/gi,' ');
  const ROW_RE=/(?:^|\s)([A-Za-z0-9][A-Za-z0-9.\-_/]*)\s+([NRY]\d{1,2})[A-Z]*\s+(\d+)\s+(\d+)\s+((?:(?!\s[A-Za-z0-9][A-Za-z0-9.\-_/]*\s+[NRY]\d{1,2}\s+\d)[^\n]){0,120}?)\s*(\d+[.,]\d{3})(?=\s|$)/g;
  let bodyStarter=0,starterCount=0,bodyBarSum=0,bodyBarFound=false;const starterMarks=[];
  let bm;ROW_RE.lastIndex=0;
  while((bm=ROW_RE.exec(bodyText))!==null){
    const mark=bm[1].toUpperCase(),notes=bm[5]||'',tonne=reoNum2(bm[6]);
    if(isNaN(tonne)||tonne<=0)continue;
    const markIsStarter=STARTER_MARK_RE.test(mark);
    const descIsStarter=STARTER_DESC_RE.test(notes)||STARTER_DESC_SB_RE.test(notes);
    if(markIsStarter||descIsStarter){bodyStarter+=tonne;starterCount++;starterMarks.push(mark)}
    bodyBarSum+=tonne;bodyBarFound=true;
  }

  // ── Reinforcement bar weight (before starter deduction) ──
  // Prefer the authoritative BAR SUMMARY (+ SPIRAL). Fall back to summed body bar line items
  // for small orders that have no BAR SUMMARY (e.g. 2DD7). The fallback excludes accessories.
  // b5.10: SPIRAL WEIGHT SUMMARY (PT anti-burst spirals, "PT1 N10 … EACH END") is NOT bar for
  // fixing — Master-OPS excludes it on every schedule that has one (8/8). Kept out of barWeight,
  // reported in reconReason, still counted in the Total-Weight reconciliation below.
  // STOCK-ONLY orders (no BAR SUMMARY, e.g. "…-STOCK ONLY"): the bars are 6 m stock lengths
  // (N16S6 "Bar D500N N16 6m") and corner bars (CNB16L66) listed in the MISCELLANEOUS summary.
  // Those ARE the reinforcement on such an order, so sum them as bar weight.
  const stockBars=()=>{
    const start=a.search(/MISCELLANEOUS\s*PRODUCT\s*SUMMARY/i);if(start<0)return null;
    const rest=a.slice(start);const end=rest.search(/\bTOTAL\b/i);const sec=end>=0?rest.slice(0,end):rest;
    const re=/\b(N\d{1,2}S\d+|CNB\d+[A-Z0-9]*)\s+[\d.,]+\s+Each\s+([\d.,]+)/gi;let s=0,f=false,mm;
    while((mm=re.exec(sec))!==null){const v=reoNum2(mm[2]);if(!isNaN(v)){s+=v;f=true}}
    return f?Math.round(s*1000)/1000:null;
  };
  let barReoTotal=null;
  if(barSummary!=null){
    barReoTotal=barSummary;
  }else if(spiralSummary!=null){
    barReoTotal=0;
  }else if(stockBars()!=null){
    barReoTotal=stockBars();e.stockBarWeight=barReoTotal;
  }else if(bodyBarFound){
    // No summary — sum genuine reinforcing-bar line items, excluding accessories & mesh/trench.
    let s=0,found=false;
    const liRe=/\b([A-Z]{1,4}\d+[A-Z0-9]*)\s+(\d+(?:\.\d+)?)\s+Each\s+([^\n]*?)\s+([\d.]+)\s*(?:\n|$)/gi;
    let li;
    while((li=liRe.exec(a))!==null){
      const code=li[1].toUpperCase(),desc=(li[3]||''),tonne=reoNum2(li[4]);
      if(isNaN(tonne)||tonne<=0)continue;
      if(/^(SL|RL)\d/.test(code))continue;
      if(/TM\d/.test(code))continue;
      if(/chair|tie\s*wire|tie-wire|spacer|joining\s*tape|tape|membrane|film|plastic|delivery|cartage|grease|stool|trestle|\bclip\b|belt\s*pack|dowel/i.test(desc))continue;
      if(/^(SOG|PTBC|PCF|BC|TW|DEL|PBFB|PBF|SPC|JT|DWB|DWL)\d*/i.test(code))continue;
      const isBarCode=/^[NYR]\d/.test(code);
      const isBarDesc=/\bBar\s+D?500|deformed|round\s*bar|\bN\d{2}\b/i.test(desc)&&!/chair/i.test(desc);
      if(isBarCode||isBarDesc){s+=tonne;found=true}
    }
    if(found)barReoTotal=Math.round(s*1000)/1000;
  }

  // ── MESH (SL/RL) sum of qty × width × length, handling split text layout ──
  let meshSqm=0,meshFound=false;
  const meshReInline=/\b((?:SL|RL)\d+[A-Z]*)\s+([\d.,]+)\s+Each\s+(?:Square|Rectangular|Reinforcing)?\s*Mesh\s+(?:(?:SL|RL)\d+[A-Z]*\s+)?effective\s*area\s*([\d.,]+)\s*[xX]\s*([\d.,]+)\s*m/gi;
  let mm3,inlineMatched=false;
  while((mm3=meshReInline.exec(a))!==null){
    const qty=parseReoInt(mm3[2]),w=parseReoDim(mm3[3]),l=parseReoDim(mm3[4]);
    if(!isNaN(qty)&&!isNaN(w)&&!isNaN(l)){meshSqm+=qty*w*l;meshFound=true;inlineMatched=true}}
  if(!inlineMatched){
    const codeRe=/\b((?:SL|RL)\d+[A-Z]*)\s+(\d+)\s+Each/gi;let cm2;
    while((cm2=codeRe.exec(a))!==null){
      const qty=parseReoInt(cm2[2]);
      const win=a.slice(Math.max(0,cm2.index-90),cm2.index+130);
      if(!/mesh|effective\s*area/i.test(win))continue;
      const dim=win.match(/([\d.]+)\s*[xX]\s*([\d.]+)\s*m\b/);
      if(dim){const w=parseReoDim(dim[1]),l=parseReoDim(dim[2]);if(!isNaN(qty)&&!isNaN(w)&&!isNaN(l)){meshSqm+=qty*w*l;meshFound=true}}
    }
  }
  // ── TRENCH MESH (TM) sum of qty × longest dimension ──
  let trenchLm=0,trenchFound=false;
  const trenchRe=/\b([A-Z]*\d*TM\d+[A-Z]*)\s+([\d.,]+)\s+Each\s+Trench\s*Mesh\s+(?:\d+mm\s+)?([\d.,]+)\s*[xX]\s*([\d.,]+)\s*m/gi;
  let tr;while((tr=trenchRe.exec(a))!==null){
    const qty=parseReoInt(tr[2]),aa=parseReoDim(tr[3]),bb=parseReoDim(tr[4]);
    if(!isNaN(qty)&&!isNaN(aa)&&!isNaN(bb)){trenchLm+=qty*Math.max(aa,bb);trenchFound=true}}

  // ── Final invoiceable figures ──
  const starterFound=starterCount>0?Math.round(bodyStarter*1000)/1000:null;
  e.starterWeight=DEDUCT_STARTERS?starterFound:null;   // UI shows starter_weight as a "−" deduction
  if(barReoTotal!=null){
    // Bar weight feeding invoicing EXCLUDES starter bars (we fix those, not the steel fixers).
    const barForFixing=Math.round((barReoTotal-(DEDUCT_STARTERS?bodyStarter:0))*1000)/1000;
    e.barWeight=barForFixing;
  }
  if(meshFound)e.meshSqm=Math.round(meshSqm*100)/100;
  if(trenchFound)e.trenchLm=Math.round(trenchLm*100)/100;

  // ── RECONCILIATION (sanity check) ──
  // Compare (Bar summary + Spiral + Misc) against the stated Total Weight. If they don't match
  // within 0.01T, flag the row for review. Starter % safety net flags when starters > 50%.
  if(e.weight!=null&&(barSummary!=null||spiralSummary!=null||miscSummary!=null)){
    const components=(barSummary||0)+(spiralSummary||0)+(miscSummary||0);
    const diff=Math.round((e.weight-components)*1000)/1000;
    e.reconDiff=diff;
    e.reconStatus=Math.abs(diff)<=0.01?'reconciled':'review';
    if(e.reconStatus==='review')e.reconReason='Totals do not match (diff '+diff+'T)';
    if(spiralSummary)e.reconReason=(e.reconReason?e.reconReason+'; ':'')+'Spiral '+spiralSummary.toFixed(3)+'T excluded from bar';
  }else{
    // Nothing to reconcile against (no summaries, or no total) — leave status null per spec.
    e.reconStatus=null;
  }
  // b5.10: Troy 2026-10-15 — starters and mixed processed+stock orders are flagged for INTERNAL
  // DISCUSSION (Chris decides the rule); nothing is deducted or added until then. Flagging = 'review'.
  if(!DEDUCT_STARTERS&&starterFound){
    e.reconStatus='review';
    e.reconReason=(e.reconReason?e.reconReason+'; ':'')+'Starters '+starterFound.toFixed(3)+'T detected ['+starterMarks.join(', ')+'] — NOT deducted, for internal discussion';
  }
  if(e.stockBarWeight!=null)e.reconReason=(e.reconReason?e.reconReason+'; ':'')+'Stock-only order: bar = stock lengths '+e.stockBarWeight.toFixed(3)+'T';
  const mixedStock=barSummary!=null?stockBars():null;
  if(mixedStock){
    e.reconStatus='review';
    e.reconReason=(e.reconReason?e.reconReason+'; ':'')+'Mixed order: bar summary + stock lengths '+mixedStock.toFixed(3)+'T NOT included in bar — for internal discussion';
  }
  // Starter > 50% safety net (independent of reconciliation).
  if(e.weight&&e.starterWeight!=null&&e.starterWeight>0.5*e.weight){
    e.reconStatus='review';
    e.reconReason=(e.reconReason?e.reconReason+'; ':'')+'Starter bars exceed 50% of total';
  }

  // Diagnostic — compact single line.
  if(typeof console!=='undefined'&&console.log){
    console.log('[REO PARSE]',e.ctrlCode||'?','wt='+(e.weight??'-'),'bar='+(e.barWeight??'-'),'starter='+(e.starterWeight??'-'),'mesh='+(e.meshSqm??'-'),'trench='+(e.trenchLm??'-'),'recon='+(e.reconStatus||'none')+(e.reconDiff?('/'+e.reconDiff):''));
  }
  return e}

// Get text from a PDF using its native text layer. Returns {pageOneText, allText, hasText, numPages}.
// Build the DB column object for an extraction result, including b5.5 reconciliation fields.
// Used by all upload paths so the schema stays consistent.
function extractionBreakdown(ex){
  ex=ex||{};
  return {
    bar_weight: ex.barWeight!=null?ex.barWeight:null,
    mesh_sqm: ex.meshSqm!=null?ex.meshSqm:null,
    trench_mesh_lm: ex.trenchLm!=null?ex.trenchLm:null,
    starter_weight: ex.starterWeight!=null?ex.starterWeight:null,
    recon_status: ex.reconStatus||null,
    recon_diff: ex.reconDiff!=null?ex.reconDiff:null,
    recon_reason: ex.reconReason||null,
    recon_reviewed: false,
    recon_reviewed_by: null,
    extraction_method: ex._extractionMethod||null
  };
}

async function getPdfNativeText(file){
  await loadPdfJs();const buf=await file.arrayBuffer();const pdf=await pdfjsLib.getDocument({data:buf}).promise;
  const pageTexts=[];let allText='';
  for(let i=1;i<=pdf.numPages;i++){try{const pp=await pdf.getPage(i);const tt=await pp.getTextContent();const txt=tt.items.map(x=>x.str).join(' ');pageTexts.push(txt);allText+=' '+txt}catch(_){pageTexts.push('')}}
  return {pageOneText:pageTexts[0]||'',allText:allText.trim(),hasText:allText.trim().length>50,numPages:pdf.numPages,pdf}}

// Render each page of a PDF to a canvas image, then OCR each. Returns combined text.
// `onProgress(pageNum, totalPages, stage)` called during work so UI can update.
async function getPdfOcrText(file,onProgress){
  await loadPdfJs();await loadTesseract();
  const buf=await file.arrayBuffer();const pdf=await pdfjsLib.getDocument({data:buf}).promise;
  const total=pdf.numPages;
  const pageTexts=[];
  // Single Tesseract worker reused across pages — much faster than recreating
  if(onProgress)onProgress(0,total,'init');
  const worker=await window.Tesseract.createWorker('eng');
  try{
    for(let i=1;i<=total;i++){
      if(onProgress)onProgress(i,total,'render');
      const pg=await pdf.getPage(i);
      // 2x scale = better OCR accuracy at the cost of a bit more memory.
      const viewport=pg.getViewport({scale:2});
      const canvas=document.createElement('canvas');canvas.width=viewport.width;canvas.height=viewport.height;
      const ctx=canvas.getContext('2d');
      await pg.render({canvasContext:ctx,viewport}).promise;
      if(onProgress)onProgress(i,total,'ocr');
      const{data}=await worker.recognize(canvas);
      pageTexts.push(data.text||'');
      // Free the canvas — important when iterating 50+ pages
      canvas.width=0;canvas.height=0;
    }
  }finally{await worker.terminate()}
  return {pageOneText:pageTexts[0]||'',allText:pageTexts.join(' ').trim(),numPages:total}}

// Main entry point. Tries native text first; if PDF is image-only, returns _needsOcr=true
// for the caller to decide whether to invoke OCR (so UI can show the warning first).
/* ═══ ARC PARSER (b5.8) ═══
   ARC schedules are a different format from Aus Reo: one PDF per product type (REO/MESH/DOWEL/ACCS/
   BEAM), a "Total Tonnes" in the header, and a per-row Mass column. Same RULES carry over — deduct
   starters, exclude accessories/mesh from bar weight — just read ARC's columns. Returns the SAME
   shape as parseReoText (ctrlCode/weight/drawing/barWeight/meshSqm/trenchLm/starterWeight/recon*). */
function looksLikeArc(t){
  t=t||'';
  if(/Ctrl Code/i.test(t)||/BAR SUMMARY/i.test(t))return false; // that's Aus Reo
  let s=0;
  if(/Total Tonnes/i.test(t))s++;
  if(/Max\.?\s*Sling Weight/i.test(t))s++;
  if(/Supply Site/i.test(t))s++;
  if(/Prod Code/i.test(t))s++;
  if(/No distribution allowed/i.test(t))s++;
  if(/Bar Mark\s+Product\s+No\.Off/i.test(t)||/Sundry items/i.test(t)||/\bMeshes\b/i.test(t))s++;
  return s>=3;
}
// [ARC STARTER RULE — PROVISIONAL, pending ARC confirmation] A bar is a starter if its Bar Mark /
// comment carries an SB token or "STARTER", OR it sits in an ARC element named "STARTER ..." (ARC
// groups starter bars under such elements, e.g. "STARTER STAIR"). Isolated so it's a one-spot change.
function arcRowIsStarter(mark,comment){
  const m=String(mark||''),c=String(comment||'');
  return /(?:^|[-_/])SB\d*(?:$|[-_/])/i.test(m)||/\bstarter\b/i.test(c)||/\bSB\b/i.test(c);
}
function parseArcText(pageOneText,allText){
  const t=allText||pageOneText||'';
  const e={_arc:true};
  const tot=t.match(/Total Tonnes\s+([\d.]+)/i);
  e.weight=tot?parseFloat(tot[1]):null;                    // total_weight
  e.ctrlCode=(t.match(/\b(JLF\d+)\b/)||[])[1]||null;       // schedule id (ARC prod code)
  const dwg=(t.match(/DWG NO\.:\s*(.+?)\s+REV/i)||[])[1];
  e.drawing=dwg?dwg.trim():null;
  const type=/Sundry items/i.test(t)?'accessory':(/\bMeshes\b/i.test(t)?'mesh':(/Bar Mark\s+Product\s+No\.Off/i.test(t)?'bar':'unknown'));
  e._arcType=type;
  if(type==='bar'){
    const ROW=/(\S+)\s+(\d+)\s+(\d+)\s+(\d+\.\d+)\s+(.*?)((?:CB|SL)[NRY]\d+)\s+([A-Z0-9]+)\s+(\d+)/g;
    let sum=0,starter=0;const starters=[];
    t.split(/Element\s*:/).forEach(seg=>{
      const elemStarter=/\bstarter\b/i.test(seg.slice(0,200));  // element name/comment near segment top
      let m;ROW.lastIndex=0;
      while((m=ROW.exec(seg))){const mass=parseFloat(m[4]);sum+=mass;
        if(elemStarter||arcRowIsStarter(m[1],m[5].trim())){starter+=mass;starters.push(m[1]);}}
    });
    const total=e.weight!=null?e.weight:sum;
    e.barWeight=Math.round((total-starter)*1000)/1000;
    e.starterWeight=starter>0?Math.round(starter*1000)/1000:null;
    e.meshSqm=null;e.trenchLm=null;
    if(e.weight!=null){
      e.reconDiff=Math.round((sum-e.weight)*1000)/1000;
      e.reconStatus=Math.abs(e.reconDiff)<=0.03?'reconciled':'review';
      let r='ARC bar: header '+e.weight.toFixed(3)+'T';
      if(starter>0)r+=' − '+starter.toFixed(3)+'T starter ['+starters.join(', ')+'] (PROVISIONAL — confirm ARC rule)';
      if(e.reconStatus==='review')r+=' · ⚠ rows '+sum.toFixed(3)+'T ≠ header — verify';
      e.reconReason=r;
    }
    if(starter>0)e.reconStatus='review'; // force human review whenever a (provisional) starter deduction happened
  }else if(type==='mesh'){
    const ME=/(\d+)\s+SHT\s+(\d+\.\d+)\s+((?:SL|RL)\d+)/g;let sq=0,m;while((m=ME.exec(t)))sq+=parseInt(m[1],10)*14.4;
    e.barWeight=0;e.starterWeight=null;e.meshSqm=sq>0?Math.round(sq*10)/10:null;e.trenchLm=null;
    e.reconStatus=null;e.reconDiff=null;e.reconReason='ARC mesh — '+(e.meshSqm||0)+' m² (est. @14.4 m²/sheet); no bar weight';
  }else if(type==='accessory'){
    e.barWeight=0;e.starterWeight=null;e.meshSqm=null;e.trenchLm=null;
    e.reconStatus=null;e.reconDiff=null;e.reconReason='ARC accessories/dowels — excluded from bar weight';
  }else{
    e.barWeight=null;e.starterWeight=null;e.meshSqm=null;e.trenchLm=null;
    e.reconStatus='review';e.reconReason='ARC schedule — product type not recognised; verify manually';
  }
  return e;
}

async function doPdfExtract(file){
  const native=await getPdfNativeText(file);
  if(!native.hasText){return {_needsOcr:true,_numPages:native.numPages,_extractionMethod:null}}
  const parsed=looksLikeArc(native.allText)?parseArcText(native.pageOneText,native.allText):parseReoText(native.pageOneText,native.allText);
  parsed._extractionMethod='native';
  return parsed}

// Run OCR on a PDF and return parsed fields. Caller must supply a progress callback for the UI.
async function doPdfOcrExtract(file,onProgress){
  const ocr=await getPdfOcrText(file,onProgress);
  const parsed=looksLikeArc(ocr.allText)?parseArcText(ocr.pageOneText,ocr.allText):parseReoText(ocr.pageOneText,ocr.allText);
  parsed._extractionMethod='ocr';
  return parsed}

// Apply extracted fields to the New Entry form and update the info panel.
function applyExtractedToForm(ext){
  if(ext.ctrlCode)$('inpSched').value=ext.ctrlCode;
  if(ext.weight)$('inpWeight').value=ext.weight;
  if(ext.drawing)$('inpDrawing').value=ext.drawing;
  if(ext.shipDate){const iso=parseAusDate(ext.shipDate);if(iso)$('inpSupDate').value=iso}}

function buildExtractionSummary(ext){
  const ff=[];
  if(ext.ctrlCode)ff.push('Schedule: <b>'+esc(ext.ctrlCode)+'</b>');
  if(ext.weight)ff.push('Wt: <b>'+ext.weight+'T</b>');
  if(ext.shipDate)ff.push('Ship: <b>'+esc(ext.shipDate)+'</b>');
  if(ext.drawing)ff.push('Drawing: <b>'+esc(ext.drawing)+'</b>');
  if(ext.barWeight!=null)ff.push('Bars: <b>'+ext.barWeight+'T</b>');
  if(ext.meshSqm!=null)ff.push('Mesh: <b>'+ext.meshSqm+'m²</b>');
  if(ext.trenchLm!=null)ff.push('Trench: <b>'+ext.trenchLm+'LM</b>');
  return ff}

async function extractPdfData(file){
  const info=$('extractInfo');info.innerHTML='<div class="info-msg">Reading PDF...</div>';
  try{
    const ext=await doPdfExtract(file);
    // Image-only PDF — REJECT. We used to auto-OCR these, but browser Tesseract is too unreliable
    // for the steel-fixers extraction we need (bar weight, mesh, trench mesh). Force the user to
    // re-export from their scheduling software using "Save As PDF" / "Export as PDF" instead of
    // "Print to PDF". Aus Reo's scheduling software supports both — they just need to use the right one.
    if(ext._needsOcr){
      info.innerHTML=`
<div class="error-msg" style="margin-top:8px;line-height:1.5">
  <div style="font-weight:700;margin-bottom:6px">⚠ This PDF can't be used — it's an image, not a real PDF</div>
  <div style="font-size:13px;margin-bottom:8px">It looks like this file was made using <b>"Print to PDF"</b>, which turns each page into an image. We can't reliably extract bar weight, mesh, or trench mesh data from image-only PDFs.</div>
  <div style="font-size:13px;margin-bottom:8px"><b>Please re-export the schedule from your scheduling software using "Save As PDF" or "Export as PDF"</b> (not "Print to PDF"), and upload that version instead.</div>
  <div style="font-size:12px;color:var(--gray-dk)">If you're not sure how to do this, ask your IT support or check your scheduling software's export options.</div>
</div>`;
      // Clear the pending file so the user can't proceed with this upload
      pendingFile=null;renderFile();
      $('scheduleSection').style.display='none';$('markupSection').style.display='none';
      return}
    // Native text extraction succeeded
    applyExtractedToForm(ext);
    const ff=buildExtractionSummary(ext);
    info.innerHTML=ff.length
      ? `<div class="success-msg" style="margin-top:8px">Extracted: ${ff.join(' · ')}</div>`
      : '<div class="warn-msg" style="margin-top:8px">Could not detect schedule data. Please fill in the fields manually.</div>';
    pendingFile._extracted=ext;
  }catch(e){
    console.error(e);
    info.innerHTML='<div class="warn-msg" style="margin-top:8px">Extraction failed: '+esc(e.message||'unknown error')+'</div>'}}

async function uploadFile(file,project,level,area){
  const safe=file.name.replace(/[^a-zA-Z0-9._-]/g,'_'),ts=Date.now()+'_'+Math.floor(Math.random()*9999);
  const folder=[project,level||'_',area||'_'].map(s=>s.replace(/[^a-zA-Z0-9._-]/g,'_')).join('/');
  const path=`${folder}/${ts}_${safe}`;
  const{error}=await sb.storage.from(BUCKET).upload(path,file,{upsert:false});if(error)throw error;
  return sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl}

/* ═══ SUBMIT ═══ */
async function submitEntry(){
  const err=$('formErr'),info=$('formInfo');err.innerHTML='';info.innerHTML='';
  const project=$('selProj').value,level=$('selLevel').value,area=$('selArea').value,comments=$('inpComm').value.trim();
  if(!project)return err.innerHTML='<div class="error-msg">Select a project</div>';
  // b5.14 (pairs live): a new entry's level / area must be one of the job's pairs (or both blank for Ad hoc) — said here in
  // the database guard's own words before anything is uploaded. Attaching to a placeholder doesn't move it, so no check.
  if(pairsLive&&(currentEntryType==='loose'||!selectedOrderId)){
    const pj=projects.find(p=>p.name===project);
    const why=pairProblem(pj?pairsOf(pj.id):[],{level,area,entryType:currentEntryType,wasPlaced:false});
    if(why)return err.innerHTML='<div class="error-msg">'+esc(why)+'</div>'}
  const btn=$('submitBtn');btn.disabled=true;btn.textContent='Saving...';
  try{
    if(currentEntryType==='loose'){
      const desc=$('inpLooseDesc').value.trim(),ed=$('inpLooseDate').value;
      if(!desc)throw new Error('Enter a description');if(!ed)throw new Error('Select a date');
      let furl=null,fname=null;
      if(pendingFile){info.innerHTML='<div class="info-msg">Uploading...</div>';furl=await uploadFile(pendingFile,project,level,area);fname=pendingFile.name}
      // Ad Hoc orders are often real schedules (small/loose deliveries). If a PDF was uploaded and
      // extracted, save the schedule code + weight breakdown so Steel Fixers picks them up too.
      const ex=pendingFile&&pendingFile._extracted||{};
      const looseSchedule=ex.ctrlCode||null;
      const looseWeight=ex.weight!=null?ex.weight:null;
      const breakdown=extractionBreakdown(ex);
      const{data,error}=await sb.from('entries').insert({project,level:level||null,area:area||null,schedule:looseSchedule,status:'Not Ordered',entry_date:ed,comments:desc+(comments?'\n'+comments:''),file_url:furl,file_name:fname,entry_type:'loose',total_weight:looseWeight,drawing_reference:ex.drawing||null,...breakdown}).select().single();
      if(error)throw error;
      await auditLog({entry_id:data.id,action:'CREATE',new_value:`LOOSE: ${project}/${level||'-'}/${area||'-'}${looseSchedule?' ('+looseSchedule+')':''}`});
    }else{
      const schedule=$('inpSched').value.trim(),ed=$('inpDate').value,supD=$('inpSupDate').value||null;
      const weight=$('inpWeight').value||null,drawing=$('inpDrawing').value.trim()||null;
      if(!schedule)throw new Error('Enter schedule number');if(!ed)throw new Error('Select submission date');
      let furl=null,fname=null;
      if(pendingFile){info.innerHTML='<div class="info-msg">Uploading schedule...</div>';furl=await uploadFile(pendingFile,project,level,area);fname=pendingFile.name}
      let mkNew=[];
      if(pendingMarkups.length){
        info.innerHTML='<div class="info-msg">Uploading markup plans...</div>';
        for(const f of pendingMarkups){try{const u=await uploadFile(f,project+'/_markups',level,area);mkNew.push({url:u,name:f.name,uploaded_by:userName,date:today()})}catch(_){}}}
      // Pull extracted weight breakdown from the PDF (if any)
      const ex=pendingFile&&pendingFile._extracted||{};
      const breakdown=extractionBreakdown(ex);
      if(selectedOrderId){
        const entry=entries.find(e=>e.id===selectedOrderId);
        const existing=parseMarkups(entry.markup_plans);
        const combined=[...existing,...mkNew];
        const up={schedule,entry_date:ed,supplier_delivery_date:supD,file_url:furl,file_name:fname,status:'Scheduled',total_weight:weight?parseFloat(weight):null,drawing_reference:drawing,comments:comments||entry.comments,...breakdown};
        if(combined.length)up.markup_plans=JSON.stringify(combined);
        if(entry.our_delivery_date&&supD&&entry.our_delivery_date!==supD)up.mismatch_resolved=false;
        const no=await writeEntry(selectedOrderId,up);if(no)throw new Error('Not saved — '+no);
        await auditLog({entry_id:selectedOrderId,action:'UPDATE',field_changed:'schedule_attached',new_value:`${schedule} (${fname||'no file'})`});
      }else{
        // For unmatched entries, capture the user's split_reference choice. Read the dropdown /
        // custom-text input at SUBMIT TIME so that picking the dropdown after clicking the
        // "Create new unmatched entry" button still works. Falls back to the value captured at
        // button-click time (window._unmatchedSplitRef) in case the order list got re-rendered
        // (e.g. user changed level/area after starting the unmatched flow) and the dropdown is gone.
        const splitRef=getUnmatchedSplitRef()||window._unmatchedSplitRef||null;
        const{data,error}=await sb.from('entries').insert({project,level:level||null,area:area||null,schedule,status:'Scheduled',entry_date:ed,comments:comments||null,file_url:furl,file_name:fname,entry_type:'scheduled',total_weight:weight?parseFloat(weight):null,drawing_reference:drawing,supplier_delivery_date:supD,split_reference:splitRef,markup_plans:mkNew.length?JSON.stringify(mkNew):null,unmatched:true,...breakdown}).select().single();
        if(error)throw error;
        await auditLog({entry_id:data.id,action:'CREATE',new_value:`UNMATCHED: ${project}/${level||'-'}${splitRef?' ('+splitRef+')':''}/${schedule}`});
        // Clear the captured split ref so it doesn't leak into the next submission
        window._unmatchedSplitRef=null;
      }}
    info.innerHTML='';$('successOv').classList.add('show');
  }catch(e){err.innerHTML='<div class="error-msg">'+esc(e.message)+'</div>'}
  btn.disabled=false;btn.textContent='Submit Entry'}

function resetForm(){
  $('selProj').value='';$('inpSched').value='';$('inpDate').value=today();$('inpLooseDate').value=today();
  $('inpLooseDesc').value='';$('inpComm').value='';$('inpSupDate').value='';$('inpWeight').value='';
  $('inpDrawing').value='';pendingFile=null;pendingMarkups=[];selectedOrderId=null;
  multiUploadItems=[];const mu=$('multiUploadSection');if(mu)mu.style.display='none';
  $('flist').innerHTML='';$('mkList').innerHTML='';$('formErr').innerHTML='';$('formInfo').innerHTML='';$('extractInfo').innerHTML='';
  onProjChange();setEntryType('scheduled')}

/* ═══ DASHBOARD ═══ */
function getFiltered(){
  let list=entries.slice();
  const fp=$('fProj').value,fl=$('fLevel').value,fa=$('fArea').value,fs=$('fStatus').value,ft=$('fType').value,fm=$('fMismatch').value,fh=$('fHold').value,fq=$('fSearch').value.toLowerCase().trim();
  if(fp)list=list.filter(e=>e.project===fp);if(fl)list=list.filter(e=>e.level===fl);if(fa)list=list.filter(e=>e.area===fa);
  if(fs)list=list.filter(e=>e.status===fs);if(ft)list=list.filter(e=>e.entry_type===ft);
  if(fh==='hold')list=list.filter(e=>e.on_hold);if(fh==='nohold')list=list.filter(e=>!e.on_hold);
  if(fm==='mismatch')list=list.filter(e=>hasMismatch(e));if(fm==='unmatched')list=list.filter(e=>e.unmatched);
  if(fq)list=list.filter(e=>[e.schedule,e.project,e.level,e.area,e.comments,chunksToPlain(parseChunks(e.aus_reo_comment)),chunksToPlain(parseChunks(e.dbcc_comment)),e.drawing_reference].some(f=>(f||'').toLowerCase().includes(fq)));
  list.sort((a,b)=>{let va=a[sortCol]||'',vb=b[sortCol]||'';
    if(['entry_date','created_at','our_delivery_date','supplier_delivery_date'].includes(sortCol)){va=new Date(va||0);vb=new Date(vb||0);return sortAsc?va-vb:vb-va}
    if(sortCol==='total_weight'){va=parseFloat(va)||0;vb=parseFloat(vb)||0;return sortAsc?va-vb:vb-va}
    return sortAsc?String(va).localeCompare(String(vb)):String(vb).localeCompare(String(va))});return list}

// Compact dashboard cell showing the foreman's progress % (colour-coded) + a 📝 with the site notes on hover.
function foremanCell(e){
  const pct=e.progress_pct;
  const notes=parseChunks(e.foreman_notes);
  if(pct==null && !notes.length)return '<span style="color:#ccc">—</span>';
  const color=pct>=100?'#2E7D32':(pct>0?'#1565C0':'#999');
  const pctTxt=pct!=null?`<b style="color:${color}">${pct}%</b>`:'';
  const noteIcon=notes.length?` <span title="${esc(chunksToPlain(notes))}" style="cursor:help">📝${notes.length}</span>`:'';
  return pctTxt+noteIcon||'<span style="color:#ccc">—</span>';
}

function renderDash(){
  const all=entries,f=getFiltered(),mc=all.filter(e=>hasMismatch(e)).length,hc=all.filter(e=>e.on_hold).length;
  $('statsArea').innerHTML=[{n:all.length,l:"Total",c:"var(--accent-dk)"},{n:all.filter(e=>e.status==="Not Ordered").length,l:"Not Ordered",c:"var(--gray)"},{n:all.filter(e=>e.status==="Ordered").length,l:"Ordered",c:"var(--info)"},{n:all.filter(e=>e.status==="Scheduled").length,l:"Scheduled",c:"var(--accent-dk)"},{n:all.filter(e=>e.status==="Delivered").length,l:"Delivered",c:"var(--success)"},{n:hc,l:"⏸ On Hold",c:"var(--warn)"},{n:mc,l:"⚠ Mismatches",c:"var(--warn)"}].map(s=>`<div class="stat"><div class="stat-n" style="color:${s.c}">${s.n}</div><div class="stat-l">${s.l}</div></div>`).join('');
  updateBulkBar();
  const w=$('dashTable');
  if(!f.length){w.innerHTML=`<div class="empty"><p>${all.length===0?'No entries yet.':'No matches.'}</p></div>`;return}
  const ar=c=>sortCol===c?(sortAsc?' ▲':' ▼'):'';
  const allCk=f.every(e=>selectedIds.has(e.id));
  w.innerHTML=`<table><thead><tr><th class="no-sort" style="width:36px"><input type="checkbox" ${allCk?'checked':''} onchange="toggleAll(this.checked)"></th><th onclick="tSort('project')">Project${ar('project')}</th><th onclick="tSort('level')">Level${ar('level')}</th><th onclick="tSort('area')">Area${ar('area')}</th><th onclick="tSort('schedule')">Schedule${ar('schedule')}</th><th onclick="tSort('total_weight')">Wt${ar('total_weight')}</th><th onclick="tSort('status')">Status${ar('status')}</th><th class="date-col" onclick="tSort('our_delivery_date')">DBCC Requested Delivery Date${ar('our_delivery_date')}</th><th class="date-col" onclick="tSort('entry_date')">Scheduler Entry Date${ar('entry_date')}</th><th class="date-col" onclick="tSort('supplier_delivery_date')">Production Delivery Date${ar('supplier_delivery_date')}</th><th class="no-sort" title="Foreman progress % + site notes">Progress</th><th class="no-sort">Schedule File</th><th class="no-sort">Markup Plans</th><th class="no-sort" style="max-width:120px">${esc(isSupplier()?authSupplier:'Supplier')} Comments</th><th class="no-sort" style="max-width:120px">DBCC Comments</th><th class="no-sort">Actions</th></tr></thead><tbody>${f.map(e=>{
    const mm=hasMismatch(e),cn=e.status==='Cancelled',mp=parseMarkups(e.markup_plans);
    return`<tr class="${cn?'cancelled':''}${e.on_hold?' on-hold':''}${mm?' mismatch':''}" ondragover="event.preventDefault();this.classList.add('drag-over')" ondragleave="this.classList.remove('drag-over')" ondrop="handleRowDrop(event,${e.id});this.classList.remove('drag-over')">
<td class="td-check"><input type="checkbox" ${selectedIds.has(e.id)?'checked':''} onchange="toggleSel(${e.id},this.checked)"></td>
<td class="proj-td" title="${esc(e.project)}">${esc(e.project)}${e.unmatched?'<span class="unmatched-icon" title="No placeholder existed">⚠</span>':''}</td>
<td>${esc(e.level||'—')}${e.split_reference?' <span style="font-size:10px;color:var(--accent-dk);font-weight:600">('+esc(e.split_reference)+')</span>':''}</td>
<td title="${esc(e.area||'')}">${esc(e.area||'—')}</td>
<td class="sched-td">${e.schedule?esc(e.schedule):'<span style="color:#ccc">—</span>'}${e.extraction_method==='ocr'?' <span class="ocr-badge" title="Extracted via OCR — verify values">🔍</span>':''}</td>
<td>${e.total_weight?`<span class="weight-td" onclick="editWeight(${e.id})">${e.total_weight}T</span>`:`<span style="color:#ccc;cursor:pointer" onclick="editWeight(${e.id})">—</span>`}</td>
<td>${getStatusPill(e.status,e.entry_type,e.on_hold,isUnplaced(e))}</td>
<td class="${mm?'mismatch-date':''}" style="white-space:nowrap;font-size:11px">${fmtDate(e.our_delivery_date)||'<span style="color:#ccc">—</span>'}</td>
<td style="white-space:nowrap;font-size:11px">${fmtDate(e.entry_date)||'—'}</td>
<td class="${mm?'mismatch-date':''}" style="white-space:nowrap;font-size:11px">${fmtDate(e.supplier_delivery_date)||'<span style="color:#ccc">—</span>'}${mm?'<span class="mismatch-icon" title="Dates mismatch">⚠️</span>':''}</td>
<td style="white-space:nowrap;font-size:11px">${foremanCell(e)}</td>
<td>${e.file_url?`<a class="att-link" ${fileLinkAttrs(e.file_url)}>📄 ${esc((e.file_name||'').slice(0,14))}</a>`:`<button class="action-btn" onclick="uploadScheduleFile(${e.id})" style="color:var(--accent-dk);font-size:10px">+ Upload</button>`}</td>
<td>${mp.length?`<button class="att-link markup-link" onclick="viewMarkups(${e.id})">📐 ${mp.length}</button>`:''}<button class="action-btn" onclick="uploadMarkup(${e.id})" style="font-size:10px;color:var(--info)">+📐</button></td>
<td class="comment-td" onclick="editChunkComment(${e.id},'aus_reo')" title="${esc(chunksToPlain(parseChunks(e.aus_reo_comment)))}"><div class="comment-preview">${chunksToCell(parseChunks(e.aus_reo_comment))}</div></td>
<td class="comment-td" onclick="editChunkComment(${e.id},'dbcc')" title="${esc(chunksToPlain(parseChunks(e.dbcc_comment)))}"><div class="comment-preview">${chunksToCell(parseChunks(e.dbcc_comment))}${rowFilesBadge(e)}</div></td>
<td><div class="action-cell">
${e.status!=='Cancelled'?`<span class="hold-toggle${e.on_hold?' on':''}" onclick="toggleHold(${e.id})" title="Toggle On Hold"><span class="hold-slider"></span></span>`:''}
<button class="action-btn view" onclick="showDetail(${e.id})">View</button>
${e.status!=='Delivered'&&e.status!=='Cancelled'?`<button class="action-btn deliver" onclick="markDelivered(${e.id})" title="Mark as delivered">✓</button>`:''}
${e.status!=='Cancelled'&&e.status!=='Delivered'?`<button class="action-btn cancel" onclick="cancelEntry(${e.id})" title="Cancel this order">✗</button>`:''}
${e.status==='Cancelled'?`<button class="action-btn reinstate" onclick="reinstateEntry(${e.id})" title="Reinstate (undo cancel)">↺</button>`:''}
${mm?`<button class="action-btn resolve" onclick="resolveMismatch(${e.id})" title="Resolve date mismatch">Fix</button><button class="action-btn mail" onclick="openMismatchEmail(${e.id})" title="Email supplier about the date mismatch">✉</button>`:''}
${cn?'':`<button class="action-btn mail dbcc-only" onclick="openOrderDateEmail(${e.id})" title="Send delivery-date email to supplier">📅✉</button>`}
</div></td></tr>`}).join('')}</tbody></table>`}

function tSort(c){if(sortCol===c)sortAsc=!sortAsc;else{sortCol=c;sortAsc=true}renderDash()}

/* ═══ SELECTION ═══ */
function toggleSel(id,ck){if(ck)selectedIds.add(id);else selectedIds.delete(id);updateBulkBar();renderDash()}
function toggleAll(ck){getFiltered().forEach(e=>{if(ck)selectedIds.add(e.id);else selectedIds.delete(e.id)});updateBulkBar();renderDash()}
function clearSel(){selectedIds.clear();updateBulkBar();renderDash()}
function updateBulkBar(){const n=selectedIds.size;$('bulkBar').classList.toggle('show',n>0);$('bulkCount').textContent=n+' selected'}

async function bulkDownload(type){
  const sel=entries.filter(e=>selectedIds.has(e.id)),files=[];let refused=0;
  // b5.14: only links on the REO file store are opened or fetched (safeUrl); any other link is counted and skipped.
  const add=(u,name)=>{const s=safeUrl(u);if(s)files.push({url:s,name});else refused++};
  sel.forEach(e=>{
    if((type==='schedules'||type==='all')&&e.file_url)add(e.file_url,`sched_${e.schedule||e.id}.${(e.file_name||'pdf').split('.').pop()}`);
    if(type==='markups'||type==='all')parseMarkups(e.markup_plans).forEach((m,i)=>add(m.url,`markup_${e.id}_${i}.${(m.name||'pdf').split('.').pop()}`))});
  if(refused)alert(refused+' file link'+(refused===1?' is':'s are')+" not on the REO file store and won't be downloaded.");
  if(!files.length)return alert('No files');
  if(files.length===1){window.open(files[0].url,'_blank');return}
  try{const zip=new JSZip();$('bulkCount').textContent='Downloading...';
    for(const f of files){try{const r=await fetch(f.url);zip.file(f.name.replace(/[^a-zA-Z0-9._-]/g,'_'),await r.blob())}catch(e){}}
    const blob=await zip.generateAsync({type:'blob'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`reo-files-${today()}.zip`;a.click();$('bulkCount').textContent=selectedIds.size+' selected';
  }catch(e){alert('Failed: '+e.message)}}

/* ═══ ON HOLD TOGGLE ═══ */
async function toggleHold(id){
  const e=entries.find(x=>x.id===id);if(!e)return;
  if(e.on_hold){
    // Turning OFF — no prompt
    const no=await writeEntry(id,{on_hold:false});
    if(no){alert('Hold not released — '+no);await loadEntries();renderDash();return}
    await auditLog({entry_id:id,action:'ON_HOLD',field_changed:'on_hold',old_value:'true',new_value:'false'});
    await loadEntries();renderDash();
  }else{
    // Turning ON — ask about notification
    confirmDialog('Put on Hold?',`Put <b>${esc(e.project)}</b> / ${esc(e.level||'—')} / ${esc(e.area||'—')}${e.schedule?' ('+esc(e.schedule)+')':''} on hold?<br><br>You'll be asked if you want to send a notification email.`,'Put On Hold','btn-dark',async()=>{
      const no=await writeEntry(id,{on_hold:true,previous_status:e.status});
      if(no){alert('Not put on hold — '+no);await loadEntries();renderDash();return}
      await auditLog({entry_id:id,action:'ON_HOLD',field_changed:'on_hold',old_value:'false',new_value:'true'});
      await loadEntries();renderDash();
      // Then prompt for email
      setTimeout(()=>confirmDialog('Send Notification?','Send an email notification about this hold?','Send Email','',()=>openHoldEmail(id)),200);
    })}}

/* ═══ ROW DRAG-DROP ATTACH ═══ */
function handleRowDrop(event,id){event.preventDefault();const f=event.dataTransfer.files;if(!f.length)return;openAttachModal(id,f[0])}

function openAttachModal(id,file){
  const e=entries.find(x=>x.id===id);if(!e)return;window._attFile=file;window._attExt={};
  $('detailModal').innerHTML=`<h3>Attach Schedule<button class="modal-close" onclick="closeOv('detailOv')">&times;</button></h3>
<div class="info-msg" style="margin-top:0;margin-bottom:14px">Attaching <b>${esc(file.name)}</b> to: <b>${esc(e.project)}</b> / ${esc(e.level||'—')} / ${esc(e.area||'—')}${e.split_reference?' ('+esc(e.split_reference)+')':''}</div>
<div class="fg"><label>Schedule Number <span class="req">*</span></label><input type="text" id="att_sched" style="font-family:'JetBrains Mono',monospace"></div>
<div class="row2"><div class="fg"><label>Production Delivery Date <span class="req">*</span></label><input type="date" id="att_supD"></div><div class="fg"><label>Scheduler Entry Date <span class="req">*</span></label><input type="date" id="att_subD" value="${today()}"></div></div>
<div class="row2"><div class="fg"><label>Weight (T)</label><input type="number" step="0.001" id="att_wt" style="font-family:'JetBrains Mono',monospace"></div><div class="fg"><label>Drawing Reference</label><input type="text" id="att_draw"></div></div>
<div id="att_info"></div><div id="att_err"></div>
<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px"><button class="btn btn-sec btn-sm" onclick="closeOv('detailOv')">Cancel</button><button class="btn btn-sm" onclick="confirmAttach(${id})" id="att_btn" style="width:auto">Attach</button></div>`;
  $('detailOv').classList.add('show');
  // Auto-extract for PDFs (with OCR fallback for image-only PDFs)
  if(file.name.toLowerCase().endsWith('.pdf'))runAttachExtraction(file)}

async function runAttachExtraction(file){
  const info=$('att_info');if(!info)return;
  info.innerHTML='<div class="info-msg">Reading PDF...</div>';
  try{
    const ext=await doPdfExtract(file);
    // Image-only PDF — REJECT (see comment in extractPdfData for rationale).
    if(ext._needsOcr){
      info.innerHTML=`
<div class="error-msg" style="margin-top:8px;line-height:1.5">
  <div style="font-weight:700;margin-bottom:6px">⚠ This PDF can't be used — it's an image, not a real PDF</div>
  <div style="font-size:13px;margin-bottom:8px">It looks like this file was made using <b>"Print to PDF"</b>, which turns each page into an image. We can't reliably extract bar weight, mesh, or trench mesh data from image-only PDFs.</div>
  <div style="font-size:13px;margin-bottom:8px"><b>Please re-export the schedule from your scheduling software using "Save As PDF" or "Export as PDF"</b> (not "Print to PDF"), and upload that version instead.</div>
  <div style="font-size:12px;color:var(--gray-dk)">Close this dialog, re-export the file properly, and try attaching again.</div>
</div>`;
      // Disable the Attach button so user cannot save with this image-only file
      window._attFile=null;window._attExt={};
      const btn=$('att_btn');if(btn){btn.disabled=true;btn.textContent='Re-export PDF first'}
      return}
    window._attExt=ext;
    applyExtractedToAttach(ext);
    const ff=buildExtractionSummary(ext);
    info.innerHTML=ff.length
      ? '<div class="success-msg" style="margin-top:8px">'+ff.join(' · ')+'</div>'
      : '<div class="warn-msg" style="margin-top:8px">Could not detect schedule data. Please fill in fields manually.</div>';
  }catch(e){
    console.error(e);
    info.innerHTML='<div class="warn-msg" style="margin-top:8px">Extraction failed: '+esc(e.message||'unknown error')+'</div>'}}

function applyExtractedToAttach(ext){
  if(ext.ctrlCode)$('att_sched').value=ext.ctrlCode;
  if(ext.shipDate){const iso=parseAusDate(ext.shipDate);if(iso)$('att_supD').value=iso}
  if(ext.weight)$('att_wt').value=ext.weight;
  if(ext.drawing)$('att_draw').value=ext.drawing}

async function confirmAttach(id){
  const err=$('att_err');err.innerHTML='';
  if(!window._attFile)return err.innerHTML='<div class="error-msg">No valid file to attach. Please re-export your PDF and try again.</div>';
  const s=$('att_sched').value.trim(),sd=$('att_supD').value,sub=$('att_subD').value,wt=$('att_wt').value,dr=$('att_draw').value.trim();
  if(!s)return err.innerHTML='<div class="error-msg">Schedule required</div>';
  if(!sd)return err.innerHTML='<div class="error-msg">Production delivery date required</div>';
  if(!sub)return err.innerHTML='<div class="error-msg">Scheduler entry date required</div>';
  const btn=$('att_btn');btn.disabled=true;btn.textContent='Uploading...';
  try{const e=entries.find(x=>x.id===id),file=window._attFile,ex=window._attExt||{};
    const furl=await uploadFile(file,e.project,e.level,e.area);
    const up={schedule:s,entry_date:sub,supplier_delivery_date:sd,file_url:furl,file_name:file.name,status:'Scheduled',total_weight:wt?parseFloat(wt):null,drawing_reference:dr||null,...extractionBreakdown(ex)};
    if(e.our_delivery_date&&sd!==e.our_delivery_date)up.mismatch_resolved=false;
    const no=await writeEntry(id,up);if(no)throw new Error('Not attached — '+no);
    await auditLog({entry_id:id,action:'UPDATE',field_changed:'schedule_attached',new_value:s});
    closeOv('detailOv');await loadEntries();renderDash();
  }catch(e){err.innerHTML='<div class="error-msg">'+esc(e.message)+'</div>'}btn.disabled=false;btn.textContent='Attach'}

function uploadScheduleFile(id){
  const inp=document.createElement('input');inp.type='file';inp.accept='.pdf,.dwg,.xlsx,.xls,.doc,.docx,.jpg,.jpeg,.png';
  inp.onchange=()=>{if(inp.files.length)openAttachModal(id,inp.files[0])};inp.click()}

/* ═══ STATUS ACTIONS ═══ */
// b5.14 — a change to an entry counts only when the database changed exactly that row. A refusal (a database rule, a
// lost connection) comes back as an error; a row this login may not change, or one deleted meanwhile, comes back as
// "no rows" — not an error. Returns null when it saved, otherwise words a person can act on. History lines are
// written only after null (they used to be written even when the database had refused the change).
// b5.14 (the cell card): `guard` = {column: value the person saw} — the update lands only while those still hold, so a
// change made meanwhile (someone else, another tab) is never written over.
async function writeEntry(id,patch,guard){
  try{
    let q=sb.from('entries').update(patch).eq('id',id);
    for(const[k,v]of Object.entries(guard||{}))q=v==null?q.is(k,null):q.eq(k,v);
    const{data,error}=await q.select('id');
    if(error)return refusalWords(error);
    if(!data||!data.length)return guard?"the entry changed meanwhile (or was deleted) — it now shows as it is; check it and try again.":"the entry wasn't changed — it may have been deleted, or this login can't change it. Refresh and try again.";
    return null}
  catch(e){return refusalWords(e)}}
async function markDelivered(id){const e=entries.find(x=>x.id===id);if(!e)return;
  confirmDialog('Mark Delivered?',`Mark "${esc(e.schedule||e.project)}" as delivered?`,'Mark Delivered','',async()=>{
    const no=await writeEntry(id,{status:'Delivered',on_hold:false});
    if(no){alert('Not marked delivered — '+no);await loadEntries();renderDash();return}
    await auditLog({entry_id:id,action:'UPDATE',field_changed:'status',old_value:e.status,new_value:'Delivered'});
    await loadEntries();renderDash()})}

// b5.14: fromCard = cancelled from the delivery grid's cell card — the same dialog, reason and comment column; the card
// is told when it landed (its one email lists the cancellation with the reason) or why it didn't.
function cancelEntry(id,fromCard){const e=entries.find(x=>x.id===id);if(!e)return;
  $('cancelModal').innerHTML=`<h3>Cancel Entry<button class="modal-close" onclick="closeOv('cancelOv')">&times;</button></h3><p style="font-size:13px;color:var(--mid);margin-bottom:14px">Cancel "${esc(e.schedule||e.project)}"?</p><div class="fg"><label>Reason <span class="req">*</span></label><textarea id="cancelR"></textarea></div><div id="cancelErr"></div><div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px"><button class="btn btn-sec btn-sm" onclick="closeOv('cancelOv')">Keep</button><button class="btn btn-err btn-sm" id="cancelBtn" onclick="doCancel(${id},${jsArg(!!fromCard)})">Cancel Entry</button></div>`;
  $('cancelOv').classList.add('show')}
async function doCancel(id,fromCard){const r=$('cancelR').value.trim();if(!r)return $('cancelErr').innerHTML='<div class="error-msg">Reason required</div>';
  const e=entries.find(x=>x.id===id);
  if(!e){$('cancelErr').innerHTML='<div class="error-msg">This entry is no longer in the list — it may have been deleted. Close this and refresh.</div>';return}
  // Record the cancellation reason as a comment chunk in the actor's own column (DBCC vs Supplier),
  // attributed to whoever cancelled it — so the reason shows on the dashboard, not just the audit log.
  const col=isSupplier()?'aus_reo_comment':'dbcc_comment';
  const chunks=parseChunks(e[col]);
  chunks.push({text:'Cancelled: '+r,authors:[userName],created_at:new Date().toISOString()});
  const btn=$('cancelBtn');if(btn)btn.disabled=true;
  const no=await writeEntry(id,{status:'Cancelled',cancel_reason:r,on_hold:false,[col]:chunksToJson(chunks)});
  if(btn)btn.disabled=false;
  if(no){$('cancelErr').innerHTML='<div class="error-msg">Not cancelled — '+esc(no)+'</div>';if(fromCard)ccNoteFailure(`Cancelling ${ccLoc({level:e.level,area:e.area,split:e.split_reference})}${e.schedule?' · '+e.schedule:''}`,no,'cancel:'+id);return}
  await auditLog({entry_id:id,action:'CANCEL',field_changed:'status',old_value:e.status,new_value:'Cancelled: '+r});
  if(fromCard)ccAfterCancel(e,r);
  closeOv('cancelOv');await loadEntries();renderDash()}

function reinstateEntry(id){const e=entries.find(x=>x.id===id);if(!e)return;
  confirmDialog('Reinstate Entry?','Reinstate this cancelled entry?','Reinstate','',async()=>{
    let ns='Not Ordered';if(e.file_url||e.schedule)ns='Scheduled';else if(e.our_delivery_date)ns='Ordered';
    const no=await writeEntry(id,{status:ns,cancel_reason:null});
    if(no){alert('Not reinstated — '+no);await loadEntries();renderDash();return}
    await auditLog({entry_id:id,action:'REINSTATE',field_changed:'status',old_value:'Cancelled',new_value:ns});
    await loadEntries();renderDash()})}

function resolveMismatch(id){
  confirmDialog('Resolve Mismatch?','Mark the date mismatch as resolved? The two dates remain different, but will no longer be flagged.','Resolve','',async()=>{
    const no=await writeEntry(id,{mismatch_resolved:true,mismatch_resolved_by:userName,mismatch_resolved_at:new Date().toISOString()});
    if(no){alert('Mismatch not marked resolved — '+no);await loadEntries();renderDash();return}
    await auditLog({entry_id:id,action:'MISMATCH_RESOLVED',field_changed:'mismatch_resolved',new_value:'true'});
    await loadEntries();renderDash()})}

/* ═══ WEIGHT / COMMENT / MARKUP ═══ */
function editWeight(id){const e=entries.find(x=>x.id===id);if(!e)return;
  $('weightModal').innerHTML=`<h3>Weight<button class="modal-close" onclick="closeOv('weightOv')">&times;</button></h3><div class="fg"><label>Tonnes</label><input type="number" step="0.001" id="wInp" value="${esc(e.total_weight||'')}" style="font-family:'JetBrains Mono',monospace"></div><div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px"><button class="btn btn-sec btn-sm" onclick="closeOv('weightOv')">Cancel</button><button class="btn btn-sm" onclick="saveWeight(${id})" style="width:auto">Save</button></div>`;$('weightOv').classList.add('show')}
async function saveWeight(id){const v=$('wInp').value;const e=entries.find(x=>x.id===id);
  const no=await writeEntry(id,{total_weight:v?parseFloat(v):null});
  if(no){alert('Weight not saved — '+no);return}
  await auditLog({entry_id:id,action:'UPDATE',field_changed:'total_weight',old_value:String((e&&e.total_weight)||''),new_value:v||''});
  closeOv('weightOv');await loadEntries();renderDash()}

function editComment(id){const e=entries.find(x=>x.id===id);if(!e)return;
  $('commentModal').innerHTML=`<h3>Comment<button class="modal-close" onclick="closeOv('commentOv')">&times;</button></h3><div class="fg"><textarea id="cmtInp" rows="4">${esc(e.comments||'')}</textarea></div><div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px"><button class="btn btn-sec btn-sm" onclick="closeOv('commentOv')">Cancel</button><button class="btn btn-sm" onclick="saveCmt(${id})" style="width:auto">Save</button></div>`;$('commentOv').classList.add('show')}
async function saveCmt(id){const v=$('cmtInp').value.trim();const e=entries.find(x=>x.id===id);
  const no=await writeEntry(id,{comments:v||null});
  if(no){alert('Comment not saved — '+no);return}
  await auditLog({entry_id:id,action:'UPDATE',field_changed:'comments',old_value:(e&&e.comments)||'',new_value:v||''});
  closeOv('commentOv');await loadEntries();renderDash()}

/* ═══ b5.1 — chunked comment editor ═══
   Used for both Aus Reo Comments and DBCC Comments. Each chunk is editable in-place.
   When user saves: any chunk whose text changed gets currentUser appended to its authors list.
   The "Add to comment" textarea creates a new chunk authored by currentUser.
   Clear-all wipes the entire column. */
function editChunkComment(id,col){
  // col = 'aus_reo' or 'dbcc'
  const e=entries.find(x=>x.id===id);if(!e)return;
  const colName=col==='aus_reo'?'aus_reo_comment':'dbcc_comment';
  const colLabel=col==='aus_reo'?(projectSupplier(e.project)+' Comments'):'DBCC Comments';
  const chunks=parseChunks(e[colName]);
  // Render existing chunks as textareas (one per chunk) so they can be edited individually.
  const chunkHtml=chunks.map((c,i)=>{
    const auth=Array.isArray(c.authors)?c.authors:[];
    const pillHtml=auth.length?'<div class="cmt-pill-row">'+auth.map(esc).map(n=>'<span class="cmt-pill">'+n+'</span>').join('')+'</div>':'';
    return`<div class="chunk-edit-row" data-i="${i}">
      <textarea class="chunk-edit-text" rows="2" data-original="${esc(c.text||'')}">${esc(c.text||'')}</textarea>
      ${pillHtml}
    </div>`;
  }).join('');
  const intro=chunks.length
    ? `<p style="font-size:11px;color:var(--muted);margin-bottom:10px">Edit a line below to update it. Empty a line to delete it. Your name will be added to any line you change.</p>`
    : `<p style="font-size:11px;color:var(--muted);margin-bottom:10px">No comments yet. Add one below.</p>`;
  $('commentModal').innerHTML=`<h3>${esc(colLabel)} <span style="font-size:11px;color:var(--muted);font-weight:normal">— ${esc(e.project)} / ${esc(e.level||'—')} / ${esc(e.area||'—')}</span><button class="modal-close" onclick="closeOv('commentOv')">&times;</button></h3>
${intro}
<div id="chunkList">${chunkHtml}</div>
<div class="fg" style="margin-top:14px;border-top:1px solid var(--border);padding-top:14px">
  <label style="display:block;margin-bottom:4px;font-size:12px;font-weight:600;color:var(--gray-dk)">Add new comment</label>
  <textarea id="newChunkInp" rows="3" placeholder="Type your comment..."></textarea>
  <div style="margin-top:6px"><button class="btn btn-sec btn-sm" onclick="pfAttachToComment(${id})" style="width:auto;font-size:11px;padding:5px 10px">📎 Attach reference file</button></div>
</div>
<div style="display:flex;gap:8px;justify-content:space-between;margin-top:14px">
  <button class="btn btn-err btn-sm" onclick="clearChunkComment(${id},${jsArg(col)})" style="width:auto" ${chunks.length?'':'disabled'}>Clear All</button>
  <div style="display:flex;gap:8px"><button class="btn btn-sec btn-sm" onclick="closeOv('commentOv')">Cancel</button><button class="btn btn-sm" onclick="saveChunkComment(${id},${jsArg(col)})" style="width:auto">Save</button></div>
</div>`;
  $('commentOv').classList.add('show');
  setTimeout(()=>{const ta=$('newChunkInp');if(ta)ta.focus()},80)}

async function saveChunkComment(id,col){
  const e=entries.find(x=>x.id===id);if(!e)return;
  const colName=col==='aus_reo'?'aus_reo_comment':'dbcc_comment';
  const old=parseChunks(e[colName]);
  // 1. Walk existing chunks: keep those still non-empty; if text changed, append currentUser.
  const updated=[];
  document.querySelectorAll('#chunkList .chunk-edit-row').forEach(row=>{
    const i=parseInt(row.getAttribute('data-i'),10);
    const orig=old[i];if(!orig)return;
    const ta=row.querySelector('.chunk-edit-text');
    const newText=(ta.value||'').trim();
    if(!newText)return;// removed
    const changed=newText!==(orig.text||'').trim();
    const newAuthors=changed?appendAuthor(orig.authors,userName):orig.authors;
    const c={text:newText,authors:newAuthors,created_at:orig.created_at};
    if(changed)c.edited_at=new Date().toISOString();
    updated.push(c);
  });
  // 2. New chunk from "Add new comment" box, if any.
  const newText=($('newChunkInp').value||'').trim();
  if(newText){updated.push({text:newText,authors:[userName],created_at:new Date().toISOString()})}
  // 3. Persist.
  const newJson=chunksToJson(updated);
  const no=await writeEntry(id,{[colName]:newJson});
  if(no){alert('Comment not saved — '+no);return}
  await auditLog({entry_id:id,action:'UPDATE',field_changed:colName,old_value:chunksToPlain(old).slice(0,200),new_value:chunksToPlain(updated).slice(0,200)});
  closeOv('commentOv');await loadEntries();renderDash();}

function clearChunkComment(id,col){
  const _e=entries.find(x=>x.id===id);
  const colName=col==='aus_reo'?'aus_reo_comment':'dbcc_comment';
  const colLabel=col==='aus_reo'?((_e?projectSupplier(_e.project):'Supplier')+' Comments'):'DBCC Comments';
  confirmDialog(`Clear all ${colLabel}?`,'This will remove every line in this column. Audit log captures who cleared it. This cannot be undone.','Clear All','btn-err',async()=>{
    const e=entries.find(x=>x.id===id);if(!e)return;
    const old=parseChunks(e[colName]);
    const no=await writeEntry(id,{[colName]:null});
    if(no){alert('Comments not cleared — '+no);return}
    await auditLog({entry_id:id,action:'UPDATE',field_changed:colName+'_cleared',old_value:chunksToPlain(old).slice(0,200),new_value:'(cleared)'});
    closeOv('commentOv');await loadEntries();renderDash();
  });
}

function uploadMarkup(id){const inp=document.createElement('input');inp.type='file';inp.accept='.pdf,.jpg,.jpeg,.png,.dwg';inp.multiple=true;
  inp.onchange=async()=>{if(!inp.files.length)return;try{const e=entries.find(x=>x.id===id);
    const mp=parseMarkups(e.markup_plans);
    for(const file of inp.files){const furl=await uploadFile(file,e.project+'/_markups',e.level,e.area);mp.push({url:furl,name:file.name,uploaded_by:userName,date:today()})}
    const no=await writeEntry(id,{markup_plans:JSON.stringify(mp)});
    if(no){alert("The file uploaded, but it wasn't added to the entry — "+no);await loadEntries();renderDash();return}
    await auditLog({entry_id:id,action:'UPDATE',field_changed:'markup_plans',new_value:'Added '+inp.files.length+' file(s)'});
    await loadEntries();renderDash();}catch(e){alert('Failed: '+e.message)}};inp.click()}

function viewMarkups(id){const e=entries.find(x=>x.id===id);if(!e)return;const mp=parseMarkups(e.markup_plans);
  $('markupModal').innerHTML=`<h3>Markup Plans<button class="modal-close" onclick="closeOv('markupOv')">&times;</button></h3><p style="font-size:12px;color:var(--muted);margin-bottom:12px">${esc(e.project)} / ${esc(e.level||'')} / ${esc(e.area||'')}</p>${mp.map((m,i)=>`<div class="fitem mitem"><a ${fileLinkAttrs(m.url)} style="color:var(--info);text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">📐 ${esc(m.name)}</a> <span style="color:var(--muted);font-size:10px">by ${esc(m.uploaded_by||'?')}</span><button onclick="removeMarkup(${id},${i})">×</button></div>`).join('')}${!mp.length?'<p style="color:var(--muted);padding:14px 0">None yet.</p>':''}<button class="btn btn-sec btn-sm" onclick="uploadMarkup(${id});closeOv('markupOv')" style="margin-top:12px">+ Add Markup</button>`;$('markupOv').classList.add('show')}
async function removeMarkup(id,idx){
  confirmDialog('Remove Markup?','Remove this markup plan?','Remove','btn-err',async()=>{
    const e=entries.find(x=>x.id===id);const mp=parseMarkups(e.markup_plans);mp.splice(idx,1);
    const no=await writeEntry(id,{markup_plans:mp.length?JSON.stringify(mp):null});
    if(no){alert('Markup plan not removed — '+no);await loadEntries();renderDash();return}
    await auditLog({entry_id:id,action:'UPDATE',field_changed:'markup_plans',old_value:'Removed'});
    await loadEntries();renderDash();closeOv('markupOv')})}

/* ═══ DETAIL ═══ */
function showDetail(id){const e=entries.find(x=>x.id===id);if(!e)return;const mm=hasMismatch(e),mp=parseMarkups(e.markup_plans);
  $('detailModal').innerHTML=`<h3>Entry Details<button class="modal-close" onclick="closeOv('detailOv')">&times;</button></h3>
${e.entry_type==='loose'?'<span class="pill pill-loose" style="margin-bottom:12px;display:inline-block">'+(pairsLive&&isUnplaced(e)?'Ad hoc — DBCC will place it':'Ad Hoc')+'</span> ':''}
${e.on_hold?'<span class="pill pill-onhold" style="margin-bottom:12px;display:inline-block;margin-left:0">⏸ ON HOLD</span>':''}
${e.unmatched?'<div class="warn-msg" style="margin-top:0;margin-bottom:12px">⚠ Unmatched entry — no placeholder existed when submitted</div>':''}
<div class="drow"><div class="dlbl">Project</div><div class="dval">${esc(e.project)}</div></div>
<div class="drow"><div class="dlbl">Level</div><div class="dval">${esc(e.level||'—')}${e.split_reference?' ('+esc(e.split_reference)+')':''}</div></div>
<div class="drow"><div class="dlbl">Area</div><div class="dval">${esc(e.area||'—')}</div></div>
<div class="drow"><div class="dlbl">Schedule</div><div class="dval" style="font-family:'JetBrains Mono',monospace">${esc(e.schedule||'—')}</div></div>
<div class="drow"><div class="dlbl">Drawing</div><div class="dval">${esc(e.drawing_reference||'—')}</div></div>
<div class="drow"><div class="dlbl">Weight</div><div class="dval">${e.total_weight?e.total_weight+' T':'—'}</div></div>
<div class="drow"><div class="dlbl">Status</div><div class="dval">${getStatusPill(e.status,e.entry_type,e.on_hold,isUnplaced(e))}</div></div>
${e.cancel_reason?`<div class="drow"><div class="dlbl">Cancel Reason</div><div class="dval" style="color:var(--err)">${esc(e.cancel_reason)}</div></div>`:''}
<div class="drow"><div class="dlbl">DBCC Requested Delivery Date</div><div class="dval">${fmtDate(e.our_delivery_date)||'—'}</div></div>
<div class="drow"><div class="dlbl">Scheduler Entry Date</div><div class="dval">${fmtDate(e.entry_date)||'—'}</div></div>
<div class="drow"><div class="dlbl">Production Delivery Date</div><div class="dval">${fmtDate(e.supplier_delivery_date)||'—'}${mm?' ⚠️':''}</div></div>
<div class="drow"><div class="dlbl">Progress</div><div class="dval">${e.progress_pct!=null?e.progress_pct+'%':'—'}${e.installed_date?' · installed '+fmtDate(e.installed_date):''}</div></div>
<div class="drow"><div class="dlbl">Site Notes</div><div class="dval">${(function(){const n=parseChunks(e.foreman_notes);return n.length?n.map(c=>esc(c.text)+' <span style="color:var(--muted);font-size:11px">— '+esc((c.authors||[]).join(', '))+'</span>').join('<br>'):'—'})()}</div></div>
<div class="drow"><div class="dlbl">${esc(projectSupplier(e.project))} Comments</div><div class="dval">${chunksToHtml(parseChunks(e.aus_reo_comment))}</div></div>
<div class="drow"><div class="dlbl">DBCC Comments</div><div class="dval">${chunksToHtml(parseChunks(e.dbcc_comment))}</div></div>
<div class="drow"><div class="dlbl">Schedule File</div><div class="dval">${e.file_url?`<a class="att-link" ${fileLinkAttrs(e.file_url)}>📄 ${esc(e.file_name)}</a>`:'None'}</div></div>
<div class="drow"><div class="dlbl">Markup Plans</div><div class="dval">${mp.length?mp.map(m=>`<a class="att-link markup-link" ${fileLinkAttrs(m.url)}>📐 ${esc(m.name)}</a>`).join(' '):'None'}</div></div>
<div style="margin-top:20px;display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap">
${e.status!=='Cancelled'&&e.status!=='Delivered'?`<button class="btn btn-err btn-sm" onclick="closeOv('detailOv');cancelEntry(${e.id})">Cancel</button>`:''}
${e.status==='Cancelled'?`<button class="btn btn-sec btn-sm" onclick="closeOv('detailOv');reinstateEntry(${e.id})">Reinstate</button>`:''}
<button class="btn btn-sec btn-sm" onclick="closeOv('detailOv');openEditEntry(${e.id})">Edit</button>
${['Scheduled','Ordered'].includes(e.status)?`<button class="btn btn-sm" style="width:auto;background:var(--success)" onclick="closeOv('detailOv');markDelivered(${e.id})">✓ Delivered</button>`:''}
${adminUnlocked?`<button class="btn btn-err btn-sm" onclick="deleteEntry(${e.id})">Delete</button>`:''}
</div>`;$('detailOv').classList.add('show')}

/* ═══ EDIT ═══
   b5.14 — the Edit dialog never writes what the person didn't change.
   • An entry's own project / level / area is always one of the choices — marked when the job's list doesn't have it —
     so it can never show (and then save) as "None" (the hazard found on 4 Nov).
   • A snapshot of the entry is taken when the dialog opens; Save sends ONLY the fields the person changed.
   • Save re-reads the entry first: if anything the dialog shows (or its status rules read) changed underneath, it says
     "this entry changed while you were editing — reload" and saves nothing. The update itself is conditional on those
     values still holding, so nothing can slip in between the check and the write. */
const EDIT_FIELDS=['project','level','area','schedule','entry_date','our_delivery_date','supplier_delivery_date','drawing_reference','total_weight','split_reference'];
const EDIT_GUARD=[...EDIT_FIELDS,'status','entry_type'];
const EDIT_FIELD_NAMES={project:'Project',level:'Level',area:'Area',schedule:'Schedule',entry_date:'Scheduler entry date',our_delivery_date:'DBCC requested delivery date',supplier_delivery_date:'Production delivery date',drawing_reference:'Drawing reference',total_weight:'Weight',split_reference:'Split reference',status:'Status',entry_type:'Type'};
let editSnap=null;   // {id, row: the entry when the dialog opened, form: the dialog's values when it opened}

// <option>s: an optional blank choice, then the picked value itself when the list doesn't have it (marked, never
// dropped), then the list. `pick` is the selected one.
function editOptions(list,pick,blankLabel,offListNote){
  pick=pick==null?'':String(pick);
  let h=blankLabel!=null?`<option value=""${pick===''?' selected':''}>${esc(blankLabel)}</option>`:'';
  if(pick!==''&&!list.includes(pick))h+=`<option value="${esc(pick)}" selected>${esc(pick)} — ${esc(offListNote)}</option>`;
  return h+list.map(v=>`<option value="${esc(v)}"${v===pick?' selected':''}>${esc(v)}</option>`).join('')}
// Level / Area choices for the job picked in the dialog. On the entry's own job its own level / area are always there;
// on another job, what's picked stays only if that job has it (else the entry's own, if that job has it, else None).
function editLevelAreaHtml(pn,opening){
  if(pairsLive)return editPairHtml(pn,opening);   // b5.14
  const s=editSnap,p=projects.find(x=>x.name===pn),ownJob=pn===s.row.project;
  const choose=(selId,list,orig)=>{const cur=opening?'':($(selId)?$(selId).value:'');
    if(cur&&list.includes(cur))return cur;
    if(ownJob)return orig==null?'':orig;
    return orig&&list.includes(orig)?orig:''};
  const lv=p?p.levels:[],ar=p?p.areas:[];
  return{level:editOptions(lv,choose('ed_level',lv,s.row.level),'None',"not on this job's list"),
         area:editOptions(ar,choose('ed_area',ar,s.row.area),'None',"not on this job's list")}}
function onEditProjChange(){const la=editLevelAreaHtml($('ed_proj').value,false);$('ed_level').innerHTML=la.level;$('ed_area').innerHTML=la.area}
/* b5.14 — the Edit dialog with pairs live. Level: the job's levels that have an active pair. Area: only the areas that go
   with the level picked. The entry's own level / area is always there and picked when the dialog opens — marked "no
   longer on this job in Master-OPS" when its pair was retired (it can still be saved unchanged: dates, status…), so an
   entry Master-OPS moved away from never shows as blank. Blank is "None" only for an Ad hoc entry not placed yet;
   for a placed entry it reads "Pick …" (a placed entry can't be un-placed). */
function editPairHtml(pn,opening){
  const s=editSnap,p=projects.find(x=>x.name===pn),ownJob=pn===s.row.project;
  const pairs=p?pairsOf(p.id):[],levels=activeLevels(pairs);
  const ownL=s.row.level==null?'':String(s.row.level),ownA=s.row.area==null?'':String(s.row.area);
  const unplaced=blankName(ownL)&&blankName(ownA);
  const cur=id=>opening?null:($(id)?$(id).value:null);
  const curL=cur('ed_level'),curA=cur('ed_area');
  let lv;
  if(curL!=null&&(levels.includes(curL)||(ownJob&&curL===ownL)||curL===''))lv=curL;
  else if(ownJob)lv=ownL;
  else lv=levels.includes(ownL)?ownL:'';
  const areas=lv?areasForLevel(pairs,lv):[],ownShown=ownJob&&lv===ownL;
  let ar;
  if(curA!=null&&curA!==''&&(areas.includes(curA)||(ownShown&&curA===ownA)))ar=curA;
  else if(ownShown)ar=ownA;
  else ar=areas.includes(ownA)?ownA:'';
  const retiredL=ownJob&&pairs.some(x=>x.level===ownL&&x.status==='retired');
  const retiredPair=ownJob&&pairs.some(x=>x.level===ownL&&x.area===ownA&&x.status==='retired');
  return{level:editOptions(levels,lv,unplaced?'None':'Pick a level…',retiredL?'no longer on this job in Master-OPS':"not on this job's list"),
         area:editOptions(areas,ar,unplaced?'None':(lv?'Pick an area…':'Pick a level first'),retiredPair?'no longer on this job in Master-OPS':"not on this job's list")}}
function onEditLevelChange(){if(!pairsLive)return;const la=editLevelAreaHtml($('ed_proj').value,false);$('ed_area').innerHTML=la.area}
// Save's pre-check (pairs live): a changed job / level / area must be a pair of the job — the guard's own words. An
// unchanged one passes even on a retired pair, as in the database.
// b5.15 (Chris, 5 Nov 2026, a4): a blank Ad hoc entry is placed in Master-OPS, never from this dialog — the selects are
// disabled with these words, and Save refuses even when they are re-enabled by hand. The database guard still decides.
const ADHOC_PLACE_WORDS='Complete this in Master-OPS — an ad hoc item is placed on REO Schedules there (the lobby → Place ad hoc), and the next pull brings it here.';
function editPairProblem(row,form){
  const same=(a,b)=>(a==null?'':String(a))===(b==null?'':String(b));
  if(same(form.project,row.project)&&same(form.level,row.level)&&same(form.area,row.area))return null;
  if(isUnplaced(row)&&!(blankName(form.level)&&blankName(form.area)))return ADHOC_PLACE_WORDS;   // b5.15 a4
  const p=projects.find(x=>x.name===form.project);
  return pairProblem(p?pairsOf(p.id):[],{level:form.level,area:form.area,entryType:row.entry_type,wasPlaced:!blankName(row.level)&&!blankName(row.area)})}
function readEditForm(){return{project:$('ed_proj').value,level:$('ed_level').value,area:$('ed_area').value,schedule:$('ed_sched').value.trim(),entry_date:$('ed_date').value,our_delivery_date:$('ed_ourD').value,supplier_delivery_date:$('ed_supD').value,drawing_reference:$('ed_draw').value.trim(),total_weight:$('ed_wt').value.trim(),split_reference:$('ed_split').value.trim()}}
// What Save sends: only the fields the person changed (the dialog now vs when it opened), plus the status / mismatch
// rules those changes trigger, judged on `cur` — the entry as the database holds it. Pure (tests/r1.test.mjs).
function editPatch(cur,form0,form1,supplier){
  const changed=EDIT_FIELDS.filter(k=>form1[k]!==form0[k]&&!(supplier&&k==='our_delivery_date'));   // suppliers never change DBCC's date
  const patch={};
  for(const k of changed){const v=form1[k];patch[k]=v===''?null:k==='total_weight'?(isNaN(parseFloat(v))?null:parseFloat(v)):v}
  const next={...cur,...patch};
  if(changed.includes('our_delivery_date')||changed.includes('schedule')){
    let st=cur.status;
    if(cur.status==='Not Ordered'&&next.our_delivery_date)st='Ordered';
    if((cur.status==='Not Ordered'||cur.status==='Ordered')&&next.schedule)st='Scheduled';
    if(st!==cur.status)patch.status=st}
  if((changed.includes('our_delivery_date')||changed.includes('supplier_delivery_date'))&&next.our_delivery_date&&next.supplier_delivery_date&&next.our_delivery_date!==next.supplier_delivery_date)patch.mismatch_resolved=false;
  return{changed,patch}}
function sameDbValue(a,b){return(a==null&&b==null)||(a!=null&&b!=null&&String(a)===String(b))}
// Words a person can act on for a refused or failed database call. NET_WORDS = the connection failed: the request may
// still have reached the database (an answer lost on the way back), so the cell card looks before it says "not saved".
const NET_WORDS="couldn't reach the database — check the connection and try again.";
function refusalWords(e){
  const m=String((e&&e.message)||e||'').trim();
  if(!m||/failed to fetch|networkerror|network request failed|load failed/i.test(m))return NET_WORDS;
  return 'the database refused it: '+m}
/* b5.15 (Chris, 5 Nov 2026, a5) — the refusal names the fields that changed and who changed them, from the entry's own
   history rows (audit_log: one row per field per save, with the login that saved it). Only rows written since the
   dialog opened (less a minute of clock slack) count — an older row is an earlier change, not the one that got in the
   way. A supplier login can't read audit_log (reo-schedule-db 0004: suppliers insert only; DBCC reads it), so the read
   sits inside try/catch and a refused or empty read is normal: the field then reads "changed meanwhile" — a supplier
   never sees who, only DBCC does. With no field named (the conditional update landed nowhere), the fresh history rows
   say which fields moved. Pure: editConflictWords (tests/b515.test.mjs). */
const EDIT_HISTORY_SLACK_MS=60*1000;
function whenWords(iso,now){const d=new Date(iso);if(isNaN(d))return '';const n=now||new Date();
  const hm=`${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
  return d.toDateString()===n.toDateString()?hm:`${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')} ${hm}`}
function editConflictWords(fields,history,since,now){
  const rows=(Array.isArray(history)?history:[]).filter(h=>h&&typeof h==='object'&&h.field_changed)
    .sort((a,b)=>new Date(b.created_at||0)-new Date(a.created_at||0));   // newest first
  const sinceMs=since?new Date(since).getTime()-EDIT_HISTORY_SLACK_MS:NaN;
  const fresh=rows.filter(h=>isNaN(sinceMs)||new Date(h.created_at||0).getTime()>=sinceMs);
  let list=(fields||[]).slice();
  if(!list.length)list=[...new Set(fresh.map(h=>h.field_changed).filter(f=>EDIT_FIELD_NAMES[f]))];
  const parts=list.map(f=>{const h=fresh.find(x=>x.field_changed===f),who=h?String(h.user_identifier||'').trim():'',when=h?whenWords(h.created_at,now):'';
    return `${EDIT_FIELD_NAMES[f]||f} (${who?`by ${who}${when?', '+when:''}`:'changed meanwhile'})`});
  return parts.length?`This entry changed while you were editing — ${parts.join(', ')}. Nothing was saved.`:'This entry changed while you were editing. Nothing was saved.'}
async function showEditConflict(id,fields){
  let history=null;
  try{const{data,error}=await sb.from('audit_log').select('field_changed,user_identifier,created_at').eq('entry_id',id).order('created_at',{ascending:false}).limit(30);
    history=error?null:(data||null)}catch(e){history=null}   // refused (a supplier) or failed: normal — "changed meanwhile"
  const since=editSnap&&editSnap.id===id?editSnap.openedAt:null;
  $('edErr').innerHTML=`<div class="error-msg">${esc(editConflictWords(fields,history,since))}<div style="margin-top:8px"><button class="btn btn-sec btn-sm" onclick="reloadEditEntry(${id})" style="width:auto">Reload the entry</button></div></div>`}
// b5.15 (a5): what the person typed survives "Reload the entry" — kept here while the entry reloads, written back into
// the rebuilt dialog by openEditEntry (NOT saved: Save still sends only what differs from the reloaded entry).
let editKeep=null;   // {id, typed: the dialog's values when Reload was pressed, shown: its values when it had opened}
const EDIT_INPUT_IDS={project:'ed_proj',level:'ed_level',area:'ed_area',schedule:'ed_sched',entry_date:'ed_date',our_delivery_date:'ed_ourD',supplier_delivery_date:'ed_supD',drawing_reference:'ed_draw',total_weight:'ed_wt',split_reference:'ed_split'};
// The fields to write back: the person changed them (typed ≠ what the dialog showed when it opened) AND the reloaded
// entry doesn't already hold the typed value (then there is nothing to keep). A field the person never touched is never
// re-applied over another login's change. Never the job / level / area of an unplaced row (a4 places it in Master-OPS).
function editReapply(typed,shown,reloaded,row){
  if(!typed||!shown||!reloaded)return [];
  return EDIT_FIELDS.filter(k=>typed[k]!==shown[k]&&typed[k]!==reloaded[k]&&!(isUnplaced(row)&&['project','level','area'].includes(k)))}
async function reloadEditEntry(id){
  editKeep=editSnap&&editSnap.id===id&&editSnap.form?{id,typed:readEditForm(),shown:editSnap.form}:null;   // b5.15 a5
  await loadEntries();renderDash();
  if(entries.some(x=>x.id===id))openEditEntry(id);else{editKeep=null;closeOv('editOv');alert('This entry is no longer there — it may have been deleted.')}}

function openEditEntry(id){const e=entries.find(x=>x.id===id);if(!e)return;
  editSnap={id,row:JSON.parse(JSON.stringify(e)),form:null,openedAt:new Date().toISOString()};   // openedAt: b5.15 a5 (history since)
  // Build the "Danger Zone" section that lets the user surgically delete:
  //   - the attached schedule only (schedule file + extracted data — keeps markup plans)
  //   - individual markup plans (one at a time, no impact on schedule)
  // Both kept separate so you can fix one without nuking the other.
  const mp=parseMarkups(e.markup_plans);
  const hasSchedule=!!(e.file_url||e.schedule);
  const hasMarkups=mp.length>0;
  let dangerSection='';
  if(hasSchedule||hasMarkups){
    dangerSection=`<div style="margin-top:18px;padding:12px 14px;background:#FFF8E7;border:1px solid #F0D785;border-radius:8px">
      <div style="font-size:12px;font-weight:700;color:var(--gray-dk);margin-bottom:8px">⚠ Danger Zone</div>`;
    if(hasSchedule){
      dangerSection+=`<div style="margin-bottom:${hasMarkups?'12':'0'}px;padding-bottom:${hasMarkups?'12':'0'}px;${hasMarkups?'border-bottom:1px solid #F0D785':''}">
        <div style="font-size:12px;font-weight:600;color:var(--gray-dk);margin-bottom:4px">Schedule</div>
        <div style="font-size:11px;color:var(--muted);margin-bottom:6px">${esc(e.schedule||e.file_name||'attached schedule')}</div>
        <p style="font-size:11px;color:var(--muted);margin-bottom:8px;line-height:1.4">Clears the schedule file, schedule number, supplier date, drawing reference, and weight breakdown (bar / mesh / trench). Markup plans are NOT affected.</p>
        <button class="btn btn-err btn-sm" onclick="removeScheduleFromEntry(${id})" style="width:auto">Delete schedule only</button>
      </div>`;
    }
    if(hasMarkups){
      dangerSection+=`<div>
        <div style="font-size:12px;font-weight:600;color:var(--gray-dk);margin-bottom:6px">Markup Plans (${mp.length})</div>
        <p style="font-size:11px;color:var(--muted);margin-bottom:8px;line-height:1.4">Click × to remove a single file. The schedule is NOT affected.</p>
        ${mp.map((m,i)=>`<div style="display:flex;align-items:center;gap:8px;padding:6px 8px;background:#fff;border:1px solid #EFE8DA;border-radius:6px;margin-bottom:6px">
          <a ${fileLinkAttrs(m.url)} style="flex:1;color:var(--info);font-size:12px;text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(m.name)}">📐 ${esc(m.name)}</a>
          <span style="color:var(--muted);font-size:10px;white-space:nowrap">by ${esc(m.uploaded_by||'?')}</span>
          <button class="btn btn-err btn-sm" onclick="removeMarkupFromEdit(${id},${i})" style="width:auto;padding:3px 9px;font-size:11px;flex-shrink:0" title="Delete this markup file">×</button>
        </div>`).join('')}
      </div>`;
    }
    dangerSection+='</div>';
  }
  const la=editLevelAreaHtml(e.project,true);
  // b5.14: once an entry is made only DBCC changes its job, level or area (Selva Q2). REO 0012's protect rules refuse a
  // supplier's change from the day 0012 is applied — before pairs_live is on — so the dialog never offers it to them.
  const laLock=isSupplier()?' disabled':'';
  // b5.15 (a4): with pairs live a blank Ad hoc entry's level / area are placed in Master-OPS — for every login the two
  // selects are disabled (the job can still be changed: it stays Ad hoc there). A placed entry edits as b5.14.
  const adhocLock=!laLock&&pairsLive&&isUnplaced(e)?' disabled':'';
  $('editModal').innerHTML=`<h3>Edit Entry<button class="modal-close" onclick="closeOv('editOv')">&times;</button></h3>
<div class="fg"><label>Project</label><select id="ed_proj"${laLock}>${editOptions(projects.map(p=>p.name),e.project,e.project?null:'— no project —','not in the project list')}</select></div>
<div class="row2"><div class="fg"><label>Level</label><select id="ed_level"${laLock||adhocLock}>${la.level}</select></div><div class="fg"><label>Area</label><select id="ed_area"${laLock||adhocLock}>${la.area}</select></div></div>
${laLock?'<div class="hint" style="margin:-6px 0 10px">Only DBCC can change the job, level or area once an entry is made — ask DBCC.</div>':adhocLock?`<div class="hint" id="ed_adhoc_hint" style="margin:-6px 0 10px">${esc(ADHOC_PLACE_WORDS)}</div>`:''}
<div class="row2"><div class="fg"><label>Schedule</label><input type="text" id="ed_sched" value="${esc(e.schedule||'')}" style="font-family:'JetBrains Mono',monospace"></div><div class="fg"><label>Scheduler Entry Date</label><input type="date" id="ed_date" value="${esc(e.entry_date||'')}"></div></div>
<div class="row2"><div class="fg"><label>DBCC Requested Delivery Date${isSupplier()?' <span style="font-weight:400;color:var(--muted);font-size:11px">(DBCC only)</span>':''}</label><input type="date" id="ed_ourD" value="${esc(e.our_delivery_date||'')}"${isSupplier()?' disabled title="Only DBCC can change the DBCC requested delivery date"':''}></div><div class="fg"><label>Production Delivery Date</label><input type="date" id="ed_supD" value="${esc(e.supplier_delivery_date||'')}"></div></div>
<div class="row2"><div class="fg"><label>Drawing Reference</label><input type="text" id="ed_draw" value="${esc(e.drawing_reference||'')}"></div><div class="fg"><label>Weight (T)</label><input type="number" step="0.001" id="ed_wt" value="${esc(e.total_weight??'')}" style="font-family:'JetBrains Mono',monospace"></div></div>
<div class="fg"><label>Split Reference</label><input type="text" id="ed_split" value="${esc(e.split_reference||'')}"></div>
<div class="info-msg" style="margin-top:8px;font-size:12px;background:#F0F5FF;border-color:#C7D2FE;color:var(--info)">💡 Comments are now edited directly on the dashboard — click the Supplier Comments or DBCC Comments cell on the row.</div>
${dangerSection}
<div id="ed_kept"></div>
<div id="edErr"></div>
<div style="margin-top:16px;display:flex;gap:8px;justify-content:flex-end"><button class="btn btn-sec btn-sm" onclick="closeOv('editOv')">Cancel</button><button class="btn btn-sm" id="edSaveBtn" onclick="saveEdit(${id})" style="width:auto">Save</button></div>`;
  $('editOv').classList.add('show');
  $('ed_proj').onchange=onEditProjChange;
  $('ed_level').onchange=onEditLevelChange;   // b5.14: with pairs live the areas follow the level (off: nothing happens)
  editSnap.form=readEditForm();   // what the dialog showed — Save compares against this
  if(editKeep&&editKeep.id===id){   // b5.15 a5: the values typed before "Reload the entry" go back in — not saved yet
    const keep=editKeep;editKeep=null;
    const kept=editReapply(keep.typed,keep.shown,editSnap.form,editSnap.row);
    for(const k of kept){const el=$(EDIT_INPUT_IDS[k]);if(!el||el.disabled)continue;el.value=keep.typed[k];
      if(k==='project')onEditProjChange();else if(k==='level')onEditLevelChange()}   // the level / area lists follow the job / level
    const now=readEditForm(),held=kept.filter(k=>now[k]===keep.typed[k]);   // a select with no such option drops it — not listed
    if(held.length)$('ed_kept').innerHTML=`<div class="hint" style="margin-top:8px">Your typed values are kept (not saved yet): ${esc(held.map(k=>EDIT_FIELD_NAMES[k]).join(', '))}</div>`}
  if(editKeep)editKeep=null}

function removeScheduleFromEntry(id){
  const e=entries.find(x=>x.id===id);if(!e)return;
  confirmDialog(
    'Remove Schedule?',
    'This will clear the schedule file, schedule number, supplier date, drawing reference, and weight breakdown for:<br><br><b>'+esc(e.project)+'</b> / '+esc(e.level||'—')+' / '+esc(e.area||'—')+(e.schedule?' · '+esc(e.schedule):'')+'<br><br>Markup plans, comments, and dispute status will be kept. The placeholder entry will remain so a new schedule can be attached. This cannot be undone.',
    'Remove Schedule',
    'btn-err',
    async()=>{
      const newStatus=e.our_delivery_date?'Ordered':'Not Ordered';
      // Clear schedule fields and the extraction breakdown. Explicitly DO NOT clear:
      //   markup_plans, sf_comment, sf_dispute, installed_date — those survive a re-upload.
      // Also clear extraction_method so the 🔍 OCR badge disappears with the old data.
      const no=await writeEntry(id,{
        schedule:null,file_url:null,file_name:null,
        supplier_delivery_date:null,drawing_reference:null,total_weight:null,
        bar_weight:null,mesh_sqm:null,trench_mesh_lm:null,
        starter_weight:null,recon_status:null,recon_diff:null,recon_reason:null,recon_reviewed:false,recon_reviewed_by:null,
        extraction_method:null,
        status:newStatus,mismatch_resolved:true
      });
      if(no){alert('Schedule not removed — '+no);return}
      await auditLog({entry_id:id,action:'UPDATE',field_changed:'schedule_removed',old_value:e.schedule||e.file_name||'',new_value:'cleared'});
      closeOv('editOv');await loadEntries();renderDash()})}

// Remove a single markup plan from inside the Edit modal. Re-opens the modal afterwards
// so the user can continue editing or remove additional markups without re-navigating.
async function removeMarkupFromEdit(id,idx){
  const e=entries.find(x=>x.id===id);if(!e)return;
  const mp=parseMarkups(e.markup_plans);
  if(idx<0||idx>=mp.length)return;
  const fileName=mp[idx].name||'(unnamed)';
  confirmDialog(
    'Remove Markup?',
    'Remove this markup plan?<br><br><b>📐 '+esc(fileName)+'</b><br><br>The schedule and other markup plans will not be affected. This cannot be undone.',
    'Remove',
    'btn-err',
    async()=>{
      mp.splice(idx,1);
      const no=await writeEntry(id,{markup_plans:mp.length?JSON.stringify(mp):null});
      if(no){alert('Markup plan not removed — '+no);return}
      await auditLog({entry_id:id,action:'UPDATE',field_changed:'markup_plans',old_value:'Removed: '+fileName,new_value:mp.length+' remaining'});
      await loadEntries();renderDash();
      // Re-open the edit modal so further markups can be removed in one go
      openEditEntry(id);
    })}

async function saveEdit(id){const err=$('edErr');err.innerHTML='';
  const snap=editSnap;
  if(!snap||snap.id!==id||!snap.form){err.innerHTML='<div class="error-msg">This window is out of date — close it and open the entry again. Nothing was saved.</div>';return}
  const form1=readEditForm();
  if(!editPatch(snap.row,snap.form,form1,isSupplier()).changed.length){closeOv('editOv');return}   // nothing changed — nothing to send
  if(!form1.project){err.innerHTML='<div class="error-msg">Pick a project.</div>';return}
  if(pairsLive){const why=editPairProblem(snap.row,form1);if(why){err.innerHTML='<div class="error-msg">'+esc(why)+'</div>';return}}   // b5.14
  const btn=$('edSaveBtn');if(btn){btn.disabled=true;btn.textContent='Saving…'}
  try{
    // 1. Re-read the entry. If anything the dialog shows or its rules read changed since it opened, save nothing.
    const{data:cur,error:rErr}=await sb.from('entries').select('*').eq('id',id).maybeSingle();
    if(rErr){err.innerHTML=`<div class="error-msg">Couldn't check the entry before saving — ${esc(refusalWords(rErr))} Nothing was saved.</div>`;return}
    if(!cur){err.innerHTML='<div class="error-msg">This entry is no longer there — it may have been deleted. Nothing was saved.</div>';return}
    const moved=EDIT_GUARD.filter(k=>!sameDbValue(cur[k],snap.row[k]));
    if(moved.length){await showEditConflict(id,moved);return}
    // 2. Only the person's changes (+ the status rules they trigger), judged on the entry as it is now.
    const{changed,patch}=editPatch(cur,snap.form,form1,isSupplier());
    // 3. One conditional update: it lands only while the guarded fields still hold what the dialog showed.
    let q=sb.from('entries').update(patch).eq('id',id);
    for(const k of EDIT_GUARD){const v=snap.row[k];q=v==null?q.is(k,null):q.eq(k,v)}
    const{data:done,error}=await q.select('id');
    if(error){err.innerHTML=`<div class="error-msg">Not saved — ${esc(refusalWords(error))}</div>`;return}
    if(!done||!done.length){await showEditConflict(id,[]);return}
    // 4. History — one line per field that changed (and the status a rule moved), written only now the save landed.
    const hist=[...changed,...(patch.status?['status']:[])].map(k=>({entry_id:id,action:'UPDATE',field_changed:k,old_value:String(cur[k]??''),new_value:String(patch[k]??''),user_identifier:userName}));
    const{error:hErr}=await sb.from('audit_log').insert(hist);
    if(hErr)console.warn('[REO] saveEdit: saved, but the history line failed:',hErr.message);
    closeOv('editOv');editSnap=null;await loadEntries();renderDash();
    // Prompt for delivery date change notification
    if(changed.includes('our_delivery_date')){
      const oldD=cur.our_delivery_date||'',newD=patch.our_delivery_date||'';
      setTimeout(()=>confirmDialog('Delivery Date Changed','DBCC requested delivery date changed from <b>'+(esc(fmtDate(oldD))||'not set')+'</b> to <b>'+(esc(fmtDate(newD))||'not set')+'</b>.<br><br>Send notification email?','Send Email','',()=>openDateChangeEmail(id,oldD,newD)),200)}
  }finally{if(btn){btn.disabled=false;btn.textContent='Save'}}}

async function deleteEntry(id){
  if(!adminUnlocked)return;
  confirmDialog('Delete Permanently?','This cannot be undone. Delete this entry?','Delete','btn-err',async()=>{
    const e=entries.find(x=>x.id===id);
    // b5.14: the history line only after the database really removed the row (see writeEntry).
    let no=null;
    try{const{data,error}=await sb.from('entries').delete().eq('id',id).select('id');
      if(error)no=refusalWords(error);
      else if(!data||!data.length)no="the entry wasn't deleted — it may already be gone, or this login can't delete it. Refresh and try again."}
    catch(err){no=refusalWords(err)}
    if(no){alert('Not deleted — '+no);await loadEntries();renderDash();return}
    if(e)await auditLog({entry_id:id,action:'DELETE',old_value:`${e.project}/${e.schedule||'LOOSE'}`});
    closeOv('detailOv');await loadEntries();renderDash()})}

/* ═══ EMAIL DRAFTS ═══ */
// b5.14 — opts (the cell card only; every other caller passes none and nothing changes): files = the reference files to
// offer (the card puts the ticked ones in the body itself, so it passes []), onSent = told once "Open in Email" opened it.
let emailAfterSend=null;
// b5.15: what the dialog was opened with, for the copy-across panel — count = emailCount() of an order email, gal = the
// galvanised items' names (Q7's rule for orders: the sender is warned; the supplier reads only the price line).
let emailOpts={count:null,gal:[]};
// b5.14: Chrome and Edge on Windows drop a mailto: link much over 2,000 characters without a word — the email app never
// opens, and nothing says so. Above MAILTO_MAX the dialog doesn't open it and doesn't record it as sent: it shows the
// email to copy across (emailHeld) and records it — and tells the cell card — only when the person says it was sent.
const MAILTO_MAX=1900;
let emailHeld=null;
function mailtoUrl(to,sub,body,cc){let u=`mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(sub)}`;if(body!=null)u+=`&body=${encodeURIComponent(body)}`;if(cc)u+=`&cc=${encodeURIComponent(cc)}`;return u}
function emailAuditNote(to,cc,sub,nFiles){return 'To: '+to+(cc?' · CC: '+cc:'')+' — '+sub+(nFiles?` · ${nFiles} ref doc${nFiles===1?'':'s'} attached`:'')}
function emailModal(subject,body,entryId,auditContext,projectName,opts){
  emailAfterSend=opts&&typeof opts.onSent==='function'?opts.onSent:null;
  emailOpts={count:opts&&opts.count&&opts.count.n?opts.count:null,gal:opts&&Array.isArray(opts.gal)?opts.gal.slice():[]};   // b5.15
  emailHeld=null;
  // Resolve the project so the To field can default to that project's scheduler(s).
  let pname=projectName;
  if(!pname&&entryId){const e=entries.find(x=>x.id===entryId);if(e)pname=e.project;}
  const rc=recipientsFor(pname),toVal=rc.to;
  // b5.14: when the To isn't the job's own scheduler, say so under it (an empty To is refused by sendEmail).
  const toWhy=!pname||rc.from==='schedulers'?''
    :rc.from==='default'?`No scheduler is set for this job, so this is the default ${esc(rc.supplier)} contact.`
    :rc.supplier?`No ${esc(rc.supplier)} address is saved for this job — type it here.`:'No address is saved for this job — type it here.';
  // CC list = every saved contact not already in the To line.
  const toSet=new Set(toVal.split(',').map(s=>s.trim().toLowerCase()).filter(Boolean));
  const others=emailContacts.filter(c=>!toSet.has((c.email||'').toLowerCase()));
  const ccCheckboxes=others.length
    ? `<div style="display:flex;flex-direction:column;gap:6px;background:var(--input);border:1px solid var(--border);border-radius:6px;padding:10px 12px">${others.map((c,i)=>`<label style="display:flex;align-items:center;gap:8px;font-size:12px;color:var(--gray-dk);cursor:pointer"><input type="checkbox" class="em_cc_box" data-email="${esc(c.email)}" style="width:auto"> <b>${esc(c.label)}</b> <span style="color:var(--muted);font-family:'JetBrains Mono',monospace;font-size:11px">${esc(c.email)}</span></label>`).join('')}</div>`
    : '<p style="font-size:11px;color:var(--muted);margin:0;font-style:italic">No additional contacts saved. Add them in Admin → Email Contacts.</p>';
  // b5.6 — reference file attachments (as clickable links in the email body).
  // Two paths for figuring out which project's files to show:
  //   1) entryId given (per-row emails like mismatch/date-change/on-hold) — resolve project from
  //      that entry AND filter to what's relevant to this row (project-wide + matching level/area).
  //      Files pre-ticked because they're specifically relevant to this row.
  //   2) projectName given (bulk emails covering many entries, e.g. bulk order created) — show
  //      ALL of that project's non-superseded files, un-ticked, so the user picks what to include.
  // Both paths render the same "📎 Reference Documents" checkbox list.
  let filesHtml='';
  let files=[],preTick=true;
  if(opts&&Array.isArray(opts.files)){files=opts.files;preTick=false}
  else if(entryId){
    const e=entries.find(x=>x.id===entryId);
    if(e)files=projectFilesFor(e.project,e.level,e.area,{scope:'row'});
  }else if(projectName){
    // Bulk email — show everything for the project. Not pre-ticked (user decides which apply).
    files=projectFilesFor(projectName,null,null,{scope:'all'}).filter(f=>!f.superseded);
    preTick=false;
  }
  if(files.length){
    const emptyState=preTick?'':'';
    const helperText=preTick
      ? '(tick to include as links in the email body)'
      : '(optional — tick any files you want to include as links in the email body)';
    filesHtml=`<div class="fg"><label>📎 Reference Documents <span style="font-weight:400;color:var(--muted);font-size:11px">${helperText}</span></label>
      <div style="display:flex;flex-direction:column;gap:5px;background:var(--input);border:1px solid var(--border);border-radius:6px;padding:10px 12px;max-height:180px;overflow:auto">
      ${files.map(f=>{
        const cat=FILE_CATEGORIES.find(c=>c.id===f.category);const icon=cat?cat.icon:'📎';
        const loc=f.scope==='level_area'?` <span style="color:#E65100;font-size:11px">(${esc(f.level)}/${esc(f.area)})</span>`:' <span style="color:#2E7D32;font-size:11px">(project-wide)</span>';
        return `<label style="display:flex;align-items:center;gap:8px;font-size:12px;color:var(--gray-dk);cursor:pointer;font-weight:400"><input type="checkbox" class="em_file_box" data-url="${esc(safeUrl(f.file_url))}" data-label="${esc(f.label)}" style="width:auto"${preTick?' checked':''}> ${icon} <b>${esc(f.label)}</b>${loc}</label>`;
      }).join('')}
      </div></div>`;
  }
  $('emailModal').innerHTML=`<h3>Send Email<button class="modal-close" onclick="closeOv('emailOv')">&times;</button></h3>
<div id="emForm">
<div class="fg"><label>To</label><input type="email" id="em_to" value="${esc(toVal)}" placeholder="Email address">${toWhy?`<div class="hint" id="em_to_why">${toWhy}</div>`:''}</div>
<div class="fg"><label>CC <span style="font-weight:400;color:var(--muted);font-size:11px">(tick to include, or add custom below)</span></label>${ccCheckboxes}<input type="text" id="em_cc_extra" placeholder="Add another email (optional)" style="margin-top:6px"></div>
<div class="fg"><label>Subject</label><input type="text" id="em_sub" value="${esc(subject)}"></div>
${filesHtml}${emailGalHtml(emailOpts.gal)}
<div class="fg"><label>Message</label><textarea id="em_body" rows="12" style="font-size:13px">${esc(body)}</textarea></div>
<p style="font-size:11px;color:var(--muted);margin-top:4px">Clicking Send will open your default email app (Outlook, Gmail, etc.) with the message pre-filled. Review and hit Send in your email app.</p>
<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px"><button class="btn btn-sec btn-sm" onclick="closeOv('emailOv')">Cancel</button><button class="btn btn-purple btn-sm" onclick="sendEmail(${jsArg(entryId==null?null:entryId)},${jsArg(auditContext)})" style="width:auto">✉ Open in Email</button></div>
</div><div id="emLong"></div>`;$('emailOv').classList.add('show')}

function openMismatchEmail(id){const e=entries.find(x=>x.id===id);if(!e)return;
  const subject=`Date Mismatch — ${e.project} / ${e.level||''} / ${e.area||''}`;
  const body=`Hi,\n\nThere is a date mismatch on the following schedule:\n\nProject: ${e.project}\nLevel: ${e.level||'—'} / Area: ${e.area||'—'}${e.split_reference?' ('+e.split_reference+')':''}\nSchedule: ${e.schedule||'—'}\n\nDBCC Requested Delivery Date: ${fmtDate(e.our_delivery_date)||'Not set'}\nProduction Delivery Date: ${fmtDate(e.supplier_delivery_date)||'Not set'}\n\nPlease confirm the correct date.${EMAIL_FOOTER_TEXT}\n\nRegards,\n${userName}\nDebono Bros Concreting`;
  emailModal(subject,body,id,'mismatch')}

function openDateChangeEmail(id,oldD,newD){const e=entries.find(x=>x.id===id);if(!e)return;
  const subject=`Delivery Date Change — ${e.project} / ${e.level||''} / ${e.area||''}`;
  const body=`Hi,\n\nOur DBCC requested delivery date has been updated for the following:\n\nProject: ${e.project}\nLevel: ${e.level||'—'} / Area: ${e.area||'—'}${e.split_reference?' ('+e.split_reference+')':''}\nSchedule: ${e.schedule||'—'}\n\nPrevious Date: ${fmtDate(oldD)||'Not set'}\nNew Date: ${fmtDate(newD)||'Not set'}\n\nPlease confirm receipt and the revised production delivery date.${EMAIL_FOOTER_TEXT}\n\nRegards,\n${userName}\nDebono Bros Concreting`;
  emailModal(subject,body,id,'date_change')}

function openHoldEmail(id){const e=entries.find(x=>x.id===id);if(!e)return;
  const subject=`ON HOLD — ${e.project} / ${e.level||''} / ${e.area||''}`;
  const body=`Hi,\n\nThe following schedule has been placed ON HOLD:\n\nProject: ${e.project}\nLevel: ${e.level||'—'} / Area: ${e.area||'—'}${e.split_reference?' ('+e.split_reference+')':''}\nSchedule: ${e.schedule||'—'}\nDBCC Requested Delivery Date: ${fmtDate(e.our_delivery_date)||'Not set'}\n\nPlease pause any processing on this item until further notice. We will confirm when the hold is lifted.${EMAIL_FOOTER_TEXT}\n\nRegards,\n${userName}\nDebono Bros Concreting`;
  emailModal(subject,body,id,'on_hold')}

// Manual re-open of the delivery-date email for one row (DBCC). For when the auto-popup on a
// date change was missed — no need to change the date and change it back.
function openOrderDateEmail(id){const e=entries.find(x=>x.id===id);if(!e)return;
  const subject=`Delivery Date — ${e.project} / ${e.level||''} / ${e.area||''}`;
  const body=`Hi,\n\nPlease confirm delivery against our DBCC requested delivery date for the following:\n\nProject: ${e.project}\nLevel: ${e.level||'—'} / Area: ${e.area||'—'}${e.split_reference?' ('+e.split_reference+')':''}\nSchedule: ${e.schedule||'—'}\n\nDBCC Requested Delivery Date: ${fmtDate(e.our_delivery_date)||'Not set'}\n\nPlease confirm receipt and your production delivery date.${EMAIL_FOOTER_TEXT}\n\nRegards,\n${userName}\nDebono Bros Concreting`;
  emailModal(subject,body,id,'date_change');}

// Manual re-open of the bulk "orders created" email for the project chosen in the dashboard
// Project filter (DBCC). For when the popup at order-creation time was missed.
function openBulkOrderEmailForFilter(){
  // If specific rows are ticked, draft the order email for just those; otherwise use the project filter.
  if(selectedIds&&selectedIds.size>0){
    const rows=entries.filter(e=>selectedIds.has(e.id)&&e.status!=='Cancelled');
    if(!rows.length)return alert('The ticked rows are all cancelled — nothing to email.');
    const projs=[...new Set(rows.map(e=>e.project))];
    if(projs.length>1)return alert('Your ticked rows span '+projs.length+' projects (different suppliers). Tick rows from a single project, or clear the selection and use the Project filter.');
    openOrderCreatedEmail(rows,projs[0]);
    return;
  }
  const pn=$('fProj').value;
  if(!pn)return alert('Tick the rows you want, OR pick a single project in the Project filter, then click Order Email.');
  const rows=entries.filter(e=>e.project===pn&&e.our_delivery_date&&e.status!=='Cancelled');
  if(!rows.length)return alert('No entries with a DBCC requested delivery date for '+pn+'.');
  openOrderCreatedEmail(rows,pn);
}

async function sendEmail(id,context){
  const to=$('em_to').value.trim(),sub=$('em_sub').value.trim();
  let body=$('em_body').value.trim();
  if(!to)return alert('Enter recipient');
  // Gather CC list from checkboxes + manual extra
  const ccEmails=[];
  document.querySelectorAll('.em_cc_box:checked').forEach(b=>{const e=b.getAttribute('data-email');if(e)ccEmails.push(e)});
  const extra=($('em_cc_extra')&&$('em_cc_extra').value||'').trim();
  if(extra)ccEmails.push(extra);
  const cc=ccEmails.join(',');
  // b5.6 — Append reference file links (mailto can't carry actual attachments, so we include
  // clickable Supabase Storage URLs the recipient can open in their browser).
  const files=[];
  document.querySelectorAll('.em_file_box:checked').forEach(b=>{
    const u=b.getAttribute('data-url'),l=b.getAttribute('data-label');
    if(u&&l)files.push({url:u,label:l});
  });
  if(files.length){
    body+='\n\n─── Reference documents ───\n'+files.map(f=>`• ${f.label}: ${f.url}`).join('\n');
  }
  const url=mailtoUrl(to,sub,body,cc);
  // b5.14: too long for the browser to hand over — show it to copy across; nothing is opened or recorded yet.
  if(url.length>MAILTO_MAX){emailHold({id,context,to,cc,sub,body,nFiles:files.length,len:url.length,count:emailOpts.count,gal:emailOpts.gal});return}
  // IMPORTANT: log the audit entry BEFORE opening the mailto URL.
  // Some browsers (mobile especially) suspend or unfocus the page when mailto: triggers
  // the OS email handler, which can drop the audit log insert if it runs after.
  // Doing the insert first guarantees the notification timeline gets the entry.
  try{await auditLog({entry_id:id,action:'EMAIL_SENT',field_changed:context,new_value:emailAuditNote(to,cc,sub,files.length)})}
  catch(e){console.warn('[REO] email audit log failed:',e.message)}
  window.open(url,'_blank');
  closeOv('emailOv');
  const after=emailAfterSend;emailAfterSend=null;   // b5.14: the cell card hears that its one email was opened
  if(after)try{after('opened')}catch(e){console.warn('[REO] after-email step failed:',e&&e.message)}}
// The email to copy across by hand (too long for a mailto: link): To, CC, Subject and the message, each with Copy;
// "Open a new email" opens one with To / CC / Subject only when that much still fits. Back returns to the dialog as it
// was typed; "I've sent it" records it (EMAIL_SENT) and tells the cell card — the only way this email counts as sent.
// b5.15 (Chris, 5 Nov 2026, a2): the panel starts with the order count ("This email: 3 orders — 2 new, 1 cancelled"), shows
// the galvanised warning for the sender, and has "Copy all" — To, CC, Subject and the message in one copy (emailAllText).
function emailGalHtml(gal){return gal&&gal.length?`<div class="warn-msg em-gal">${gal.map(n=>esc(galWarning(n))).join('<br>')}</div>`:''}
function emailHold(h){
  const form=$('emForm'),box=$('emLong');if(!box)return;
  emailHeld=h;if(form)form.style.display='none';
  const canOpen=mailtoUrl(h.to,h.sub,null,h.cc).length<=MAILTO_MAX;
  const countLine=h.count&&h.count.n?`<p class="em-count"><b>This email: ${esc(h.count.n)} order${h.count.n===1?'':'s'}</b> — ${esc(h.count.parts)}</p>`:'';
  box.innerHTML=`<div class="warn-msg em-long-why">This email is too long for the browser to hand to your email app (${h.len.toLocaleString('en-AU')} characters — about 2,000 is the most it passes on), so it has <b>not</b> been opened and is not recorded as sent. Copy it across instead:</div>
${countLine}${emailGalHtml(h.gal)}
<ol class="em-steps"><li>Press <b>Copy all</b> (To, Subject and the message in one go) — or copy each part below.</li><li>${canOpen?'Press <b>Open a new email</b> — To, CC and Subject are filled in — and paste the message in.':'Start a new email, paste the To and Subject across from here, and paste the message in.'}</li><li>Send it, then press <b>I've sent it</b> here.</li></ol>
<div class="fg"><label>To</label><div class="em-copy"><input type="text" id="emL_to" value="${esc(h.to)}" readonly><button class="btn btn-sec btn-sm" onclick="emailCopy('emL_to')">Copy</button></div></div>
${h.cc?`<div class="fg"><label>CC</label><div class="em-copy"><input type="text" id="emL_cc" value="${esc(h.cc)}" readonly><button class="btn btn-sec btn-sm" onclick="emailCopy('emL_cc')">Copy</button></div></div>`:''}
<div class="fg"><label>Subject</label><div class="em-copy"><input type="text" id="emL_sub" value="${esc(h.sub)}" readonly><button class="btn btn-sec btn-sm" onclick="emailCopy('emL_sub')">Copy</button></div></div>
<div class="fg"><label>Message</label><textarea id="emL_body" rows="12" readonly style="font-size:13px">${esc(h.body)}</textarea></div>
<div id="emL_msg"></div>
<div class="em-actions"><button class="btn btn-sec btn-sm" onclick="emailLongBack()">Back</button><button class="btn btn-sec btn-sm" onclick="emailCopyAll()">Copy all</button><button class="btn btn-sec btn-sm" onclick="emailCopy('emL_body')">Copy the message</button>${canOpen?'<button class="btn btn-sec btn-sm" onclick="emailOpenShort()">Open a new email</button>':''}<button class="btn btn-purple btn-sm" onclick="emailLongSent()">I've sent it</button></div>`}
const EMAIL_COPY_WHAT={emL_to:['to','The To address'],emL_cc:['cc','The CC addresses'],emL_sub:['sub','The subject'],emL_body:['body','The message']};
// Puts `text` on the clipboard; `id` = the box to select for the older-browser fallback. true when it is copied.
async function clipboardPut(text,id){
  let ok=false;
  try{await navigator.clipboard.writeText(text||'');ok=true}catch(_){ok=false}
  if(!ok&&id)try{const el=$(id);el.focus();el.select();ok=!!document.execCommand('copy')}catch(_){ok=false}   // older browsers
  return ok}
function emailCopySaid(say,ok,what){
  if(say)say.innerHTML=ok?`<div class="success-msg">${what} is copied — paste it into your email.</div>`
    :`<div class="warn-msg">The browser wouldn't copy it. Select it above and press Ctrl+C (⌘C on a Mac), then paste it into your email.</div>`}
async function emailCopy(id){
  const h=emailHeld,w=EMAIL_COPY_WHAT[id],say=$('emL_msg');if(!h||!w)return;
  emailCopySaid(say,await clipboardPut(h[w[0]]||'',id),w[1])}
// b5.15 — the whole email as one text to paste (pure): To, CC (only when set), Subject, a blank line, the message.
function emailAllText(h){return `To: ${h.to||''}\n${h.cc?`CC: ${h.cc}\n`:''}Subject: ${h.sub||''}\n\n${h.body||''}`}
async function emailCopyAll(){
  const h=emailHeld,say=$('emL_msg');if(!h)return;
  emailCopySaid(say,await clipboardPut(emailAllText(h),'emL_body'),'Everything (To, Subject and the message)')}
function emailOpenShort(){const h=emailHeld;if(h)window.open(mailtoUrl(h.to,h.sub,null,h.cc),'_blank')}
function emailLongBack(){emailHeld=null;const form=$('emForm'),box=$('emLong');if(box)box.innerHTML='';if(form)form.style.display=''}
async function emailLongSent(){
  const h=emailHeld;if(!h)return;emailHeld=null;
  try{await auditLog({entry_id:h.id,action:'EMAIL_SENT',field_changed:h.context,new_value:emailAuditNote(h.to,h.cc,h.sub,h.nFiles)+' · copied across by hand (too long to open from the browser)'})}
  catch(e){console.warn('[REO] email audit log failed:',e.message)}
  closeOv('emailOv');
  const after=emailAfterSend;emailAfterSend=null;
  if(after)try{after('copied')}catch(e){console.warn('[REO] after-email step failed:',e&&e.message)}}

/* ═══ EXPORT ═══ */
function exportCSV(){const d=getFiltered();if(!d.length)return alert('No data');
  const h=['Project','Level','Area','Split','Schedule','Drawing','Weight','Status','On Hold','Type','DBCC Requested Delivery Date','Scheduler Entry Date','Production Delivery Date','Installed','Progress %','Site Notes','Supplier Comments','DBCC Comments','File'];
  const rows=d.map(e=>[e.project,e.level||'',e.area||'',e.split_reference||'',e.schedule||'',e.drawing_reference||'',e.total_weight||'',e.status,e.on_hold?'Yes':'',e.entry_type,e.our_delivery_date||'',e.entry_date||'',e.supplier_delivery_date||'',e.installed_date||'',e.progress_pct!=null?e.progress_pct:'',chunksToPlain(parseChunks(e.foreman_notes)),chunksToPlain(parseChunks(e.aus_reo_comment))||e.comments||'',chunksToPlain(parseChunks(e.dbcc_comment))||'',e.file_name||'']);
  const csv=[h,...rows].map(r=>r.map(c=>`"${String(c||'').replace(/"/g,'""')}"`).join(',')).join('\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download=`reo-${today()}.csv`;a.click()}

/* ═══ ROLE PERMISSIONS (Stage 3) ═══
   DBCC sees everything and skips the inner admin PIN (already authenticated at login).
   Suppliers see only their own projects/entries; Admin + Notifications tabs are hidden,
   and they cannot open those pages even by other means. Finer per-row restrictions
   (e.g. cannot edit our_delivery_date, cannot send date-change emails) are tagged
   .dbcc-only and hidden via CSS for body.role-supplier. */
function applyRolePermissions(){
  document.body.classList.remove('role-dbcc','role-supplier');
  document.body.classList.add(isDbcc()?'role-dbcc':'role-supplier');
  if(isDbcc()){
    adminUnlocked=true;
    const pg=$('pinGate'),ac=$('adminContent');
    if(pg)pg.style.display='none';
    if(ac)ac.style.display='block';
  }else{
    adminUnlocked=false;
  }
}
function goForeman(){location.href='?view=foreman'}
function goSite(){location.href='?view=site'}

/* ═══ NAV ═══ */
function showPage(p){
  // Suppliers can't reach Admin (Notifications is allowed — scoped to their own projects by RLS).
  if(isSupplier()&&p==='admin')p='dash';
  document.querySelectorAll('.page').forEach(el=>el.classList.remove('active'));
  document.querySelectorAll('.nav-tab').forEach(el=>el.classList.remove('active'));
  $({form:'pageForm',dash:'pageDash',notif:'pageNotif',admin:'pageAdmin'}[p]).classList.add('active');
  $({form:'tabForm',dash:'tabDash',notif:'tabNotif',admin:'tabAdmin'}[p]).classList.add('active');
  if(p==='form'){
    // Refresh today's date — fixes the issue where the value was set at init time and never updated
    const inpD=$('inpDate'),inpL=$('inpLooseDate');
    if(inpD&&!editingId)inpD.value=today();
    if(inpL&&!editingId)inpL.value=today()}
  if(p==='dash')renderDash();
  if(p==='notif')loadNotifications();
  if(p==='admin'&&adminUnlocked)showAdminSub('proj')}

/* ═══ NOTIFICATIONS TAB ═══ */
const NOTIF_ACTIONS=['CREATE','UPDATE','CANCEL','REINSTATE','EMAIL_SENT','ON_HOLD','MISMATCH_RESOLVED','BULK_CREATE'];
const DELIVERY_FIELDS=['our_delivery_date','supplier_delivery_date','status','schedule_attached'];

async function loadNotifications(){
  const el=$('notifList');el.innerHTML='<div class="empty"><p>Loading...</p></div>';
  // Determine which actions to fetch based on the active type filter. When a specific filter
  // is selected we query the DB for JUST that action type — otherwise the 500-row limit (which
  // loads the 500 most-recent events of ALL types) would hide older emails / mismatches / bulk
  // creates behind a wall of more-frequent UPDATE rows. This was the "filters show nothing" bug.
  const ft=$('nfType')?$('nfType').value:'';
  let q=sb.from('audit_log').select('*').order('created_at',{ascending:false}).limit(500);
  if(ft==='SCHEDULE_UPLOAD'){
    // Schedule uploads = UPDATE/schedule_attached OR CREATE (unmatched). Fetch both action types,
    // then narrow to schedule-upload rows in renderNotif via isScheduleUpload().
    q=sb.from('audit_log').select('*').in('action',['UPDATE','CREATE']).order('created_at',{ascending:false}).limit(500);
  }else if(ft){
    q=sb.from('audit_log').select('*').eq('action',ft).order('created_at',{ascending:false}).limit(500);
  }else{
    q=sb.from('audit_log').select('*').in('action',NOTIF_ACTIONS).order('created_at',{ascending:false}).limit(500);
  }
  const{data,error}=await q;
  if(error){el.innerHTML='<div class="empty"><p>Error loading notifications</p></div>';return}
  window._notifData=data;renderNotif()}

// Action-Required pinned section at the top of the Notifications tab.
// Lists currently-actionable items: mismatches, unmatched, overdue installs, late deliveries.
// Hidden when there's nothing to action.
function renderActionRequired(){
  const card=$('actionRequiredCard'),list=$('actionRequiredList'),cnt=$('arCount');
  if(!card||!list)return;
  const mismatches=entries.filter(e=>hasMismatch(e)&&e.status!=='Cancelled');
  const unmatched=entries.filter(e=>e.unmatched&&e.status!=='Cancelled');
  const lateDel=entries.filter(e=>isLateDelivery(e));
  const overdueInst=entries.filter(e=>isOverdueInstall(e));
  const total=mismatches.length+unmatched.length+lateDel.length+overdueInst.length;
  if(total===0){card.style.display='none';return}
  card.style.display='block';
  cnt.textContent=total+' total';
  // Helper to render a row showing project / level / area / schedule
  const row=e=>{
    const ctx=`<b>${esc(e.project)}</b> / ${esc(e.level||'—')} / ${esc(e.area||'—')}${e.split_reference?' <span style="color:var(--accent-dk);font-size:11px">('+esc(e.split_reference)+')</span>':''}${e.schedule?' · <span style="font-family:\'JetBrains Mono\',monospace;font-size:11px;color:var(--accent-dk)">'+esc(e.schedule)+'</span>':''}`;
    return `<div onclick="showDetail(${e.id})" style="display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:6px;cursor:pointer;font-size:12px;line-height:1.4;border:1px solid #f0ebe1;margin-bottom:5px;background:#fff" onmouseover="this.style.background='#FEF6E5'" onmouseout="this.style.background='#fff'"><div style="flex:1">${ctx}</div></div>`;
  };
  let html='';
  if(mismatches.length){
    html+=`<div style="margin-bottom:14px"><div style="font-size:12px;font-weight:600;color:var(--warn-dk);margin-bottom:6px">⚠ ${mismatches.length} mismatched (date conflict needs reconciling)</div>`;
    mismatches.slice(0,5).forEach(e=>{
      const days=daysAgo(e.entry_date)||0;
      html+=row(e).replace('</div></div>',`</div><span style="font-size:11px;color:var(--muted);white-space:nowrap">${days}d open</span></div>`);
    });
    if(mismatches.length>5)html+=`<div style="font-size:11px;color:var(--muted);padding:4px 10px"><a onclick="showPage('dash');setTimeout(()=>{const f=document.getElementById('fM');if(f){f.value='mismatch';f.dispatchEvent(new Event('change'))}},80)" style="color:var(--accent-dk);cursor:pointer;text-decoration:underline">+${mismatches.length-5} more — view in Dashboard</a></div>`;
    html+='</div>';
  }
  if(unmatched.length){
    html+=`<div style="margin-bottom:14px"><div style="font-size:12px;font-weight:600;color:#cc7a00;margin-bottom:6px">⚠ ${unmatched.length} unmatched (schedule uploaded with no placeholder)</div>`;
    unmatched.slice(0,5).forEach(e=>{
      const days=daysAgo(e.entry_date)||0;
      html+=row(e).replace('</div></div>',`</div><span style="font-size:11px;color:var(--muted);white-space:nowrap">${days}d open</span></div>`);
    });
    if(unmatched.length>5)html+=`<div style="font-size:11px;color:var(--muted);padding:4px 10px"><a onclick="showPage('dash');setTimeout(()=>{const f=document.getElementById('fM');if(f){f.value='unmatched';f.dispatchEvent(new Event('change'))}},80)" style="color:var(--accent-dk);cursor:pointer;text-decoration:underline">+${unmatched.length-5} more — view in Dashboard</a></div>`;
    html+='</div>';
  }
  if(lateDel.length){
    html+=`<div style="margin-bottom:14px"><div style="font-size:12px;font-weight:600;color:var(--err);margin-bottom:6px">⚠ ${lateDel.length} late delivery (supplier date passed, not marked Delivered)</div>`;
    lateDel.slice(0,5).forEach(e=>{
      const days=daysAgo(e.supplier_delivery_date)||0;
      html+=row(e).replace('</div></div>',`</div><span style="font-size:11px;color:var(--err);white-space:nowrap;font-weight:600">${days}d late</span></div>`);
    });
    if(lateDel.length>5)html+=`<div style="font-size:11px;color:var(--muted);padding:4px 10px">+${lateDel.length-5} more — view in Dashboard</div>`;
    html+='</div>';
  }
  if(overdueInst.length){
    const N=appSettings.overdue_install_days||3;
    html+=`<div><div style="font-size:12px;font-weight:600;color:#7a4d00;margin-bottom:6px">⏱ ${overdueInst.length} overdue install (more than ${N} days since delivery, not marked installed)</div>`;
    overdueInst.slice(0,5).forEach(e=>{
      const days=daysAgo(e.supplier_delivery_date)||0;
      html+=row(e).replace('</div></div>',`</div><span style="font-size:11px;color:#7a4d00;white-space:nowrap;font-weight:600">${days}d ago</span></div>`);
    });
    if(overdueInst.length>5)html+=`<div style="font-size:11px;color:var(--muted);padding:4px 10px">+${overdueInst.length-5} more</div>`;
    html+='</div>';
  }
  list.innerHTML=html;
}

function renderNotif(){
  // Always refresh the action-required pinned section first.
  renderActionRequired();
  const data=window._notifData||[];const el=$('notifList');
  const ft=$('nfType').value,fp=$('nfProj').value,fq=$('nfSearch').value.toLowerCase().trim();
  // Build entry map for project lookup
  const em={};entries.forEach(e=>em[e.id]=e);
  // Helper: is this audit log entry a schedule upload?
  // Two cases: UPDATE/schedule_attached (attach to existing placeholder) or CREATE with
  // new_value starting "UNMATCHED:" (a fresh entry created via the unmatched-upload flow).
  const isScheduleUpload=a=>(a.action==='UPDATE'&&a.field_changed==='schedule_attached')||(a.action==='CREATE'&&typeof a.new_value==='string'&&a.new_value.startsWith('UNMATCHED:'));
  let list=data.slice();
  if(ft==='SCHEDULE_UPLOAD'){
    // Pseudo-filter — not a single action type, matches both attach + unmatched-create.
    list=list.filter(isScheduleUpload);
  }else if(ft){
    list=list.filter(a=>a.action===ft);
  }
  // Only keep UPDATE actions that are delivery-related (skip noise like comment edits)
  list=list.filter(a=>a.action!=='UPDATE'||DELIVERY_FIELDS.includes(a.field_changed)||!a.field_changed);
  if(fp)list=list.filter(a=>{const e=em[a.entry_id];return e&&e.project===fp});
  if(fq)list=list.filter(a=>{const e=em[a.entry_id];const hay=[a.action,a.field_changed,a.old_value,a.new_value,a.user_identifier,e?e.project:'',e?e.level:'',e?e.area:''].join(' ').toLowerCase();return hay.includes(fq)});
  if(!list.length){el.innerHTML='<div class="empty"><p>No notifications match.</p></div>';return}
  el.innerHTML=list.map(a=>{
    const e=em[a.entry_id];const ctx=e?`<b>${esc(e.project)}</b> / ${esc(e.level||'—')} / ${esc(e.area||'—')}${e.schedule?' <span style="font-family:\'JetBrains Mono\',monospace;color:var(--accent-dk)">'+esc(e.schedule)+'</span>':''}`:'';
    let icon='update',iconChar='✎',msg='';
    if(a.action==='CREATE'){
      // Distinguish a "schedule was uploaded as unmatched" from other creates so the user
      // can scan for upload events at a glance. The new_value string is set in the submit
      // handler to "UNMATCHED: project/level (split)/SCHEDULE_CODE".
      if(typeof a.new_value==='string'&&a.new_value.startsWith('UNMATCHED:')){
        icon='create';iconChar='📎';
        const sched=a.new_value.split('/').pop()||'';
        msg=`Schedule uploaded (unmatched): <b>${esc(sched)}</b> — ${ctx}`;
      }else{
        icon='create';iconChar='+';
        msg=`New entry created — ${ctx}`;
      }
    }
    else if(a.action==='BULK_CREATE'){icon='create';iconChar='⚡';msg=`<b>Bulk create:</b> ${esc(a.new_value)}`}
    else if(a.action==='UPDATE'&&a.field_changed==='our_delivery_date'){icon='update';iconChar='📅';msg=`DBCC requested delivery date changed from <b>${esc(fmtDate(a.old_value))||'not set'}</b> to <b>${esc(fmtDate(a.new_value))||'not set'}</b> — ${ctx}`}
    else if(a.action==='UPDATE'&&a.field_changed==='supplier_delivery_date'){icon='update';iconChar='📅';msg=`Production delivery date changed from <b>${esc(fmtDate(a.old_value))||'not set'}</b> to <b>${esc(fmtDate(a.new_value))||'not set'}</b> — ${ctx}`}
    else if(a.action==='UPDATE'&&a.field_changed==='schedule_attached'){icon='create';iconChar='📎';msg=`Schedule attached: <b>${esc(a.new_value)}</b> — ${ctx}`}
    else if(a.action==='UPDATE'&&a.field_changed==='status'){icon='update';iconChar='⇄';msg=`Status changed from <b>${esc(a.old_value)}</b> to <b>${esc(a.new_value)}</b> — ${ctx}`}
    else if(a.action==='UPDATE'){icon='update';iconChar='✎';msg=`Updated <b>${esc(a.field_changed||'entry')}</b> — ${ctx}`}
    else if(a.action==='CANCEL'){icon='cancel';iconChar='✗';msg=`<b>Cancelled</b> — ${ctx}${a.new_value?' <span style="color:var(--muted)">('+esc(a.new_value)+')</span>':''}`}
    else if(a.action==='REINSTATE'){icon='resolve';iconChar='↺';msg=`<b>Reinstated</b> — ${ctx}`}
    else if(a.action==='EMAIL_SENT'){icon='email';iconChar='✉';msg=`<b>Email sent</b> — ${esc(a.new_value)}${ctx?' — '+ctx:''}`}
    else if(a.action==='ON_HOLD'){icon='hold';iconChar='⏸';msg=`<b>${a.new_value==='true'?'Put ON HOLD':'Hold released'}</b> — ${ctx}`}
    else if(a.action==='MISMATCH_RESOLVED'){icon='resolve';iconChar='✓';msg=`<b>Mismatch resolved</b> — ${ctx}`}
    const t=new Date(a.created_at).toLocaleString('en-AU');
    return `<div class="notif-item"><div class="notif-icon ${icon}">${iconChar}</div><div class="notif-body"><div class="notif-time">${t}<span class="audit-user">${esc(a.user_identifier||'?')}</span></div><div class="notif-msg">${msg}</div></div></div>`}).join('')}

/* ═══ ADMIN ═══ */
// Admin is unlocked by the DBCC login (applyRolePermissions). This legacy gate is only reachable
// by an already-authenticated DBCC session, so it just reveals the panel — no PIN.
function checkPin(){if(!isDbcc())return;adminUnlocked=true;$('pinGate').style.display='none';$('adminContent').style.display='block';showAdminSub('proj')}
// "Lock" now means sign out (the login is the gate).
function lockAdmin(){doLogout()}
// b5.16 (MASTER.docx): People, Project Assignments and Accountability are gone from the admin tabs — who works a job is in
// Master-OPS now. Their render functions stay unreachable until a cleanup; their tables are untouched.
function showAdminSub(s){['proj','files','program','fixers','people','assign','account','contacts','security','audit'].forEach(t=>{
  const tab=$('at'+t.charAt(0).toUpperCase()+t.slice(1));if(tab)tab.classList.toggle('active',t===s);
  const panel=$('admin'+t.charAt(0).toUpperCase()+t.slice(1));if(panel)panel.style.display=t===s?'block':'none'});
  if(s==='proj')renderAdminProj();if(s==='files')renderAdminFiles();if(s==='program')renderAdminProgram();if(s==='fixers')renderAdminFixers();
  if(s==='people')renderAdminPeople();if(s==='assign')renderAdminAssign();if(s==='account')renderAdminAccount();
  if(s==='contacts')renderAdminContacts();if(s==='security')renderAdminSecurity();if(s==='audit')loadAuditLog()}

/* ═══ ADMIN: LOGINS & SECURITY (Stage 4) ═══
   Break-in report + PIN management. All server-verified DBCC-only in the reo-auth Edge Function. */
async function authFnCall(action,payload){
  const{data:{session}}=await sb.auth.getSession();
  const tok=session?session.access_token:SUPA_KEY;
  const res=await fetch(AUTH_FN,{method:'POST',headers:{'Authorization':'Bearer '+tok,'apikey':SUPA_KEY,'Content-Type':'application/json'},body:JSON.stringify({action,...payload})});
  return res.json();
}
function fmtDateTime(iso){if(!iso)return'';const d=new Date(iso);if(isNaN(d))return esc(iso);return d.toLocaleString('en-AU',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'})}
async function renderAdminSecurity(){
  const el=$('adminSecurity');if(!el)return;
  el.innerHTML='<div class="card"><p style="color:var(--muted);font-size:13px">Loading…</p></div>';
  let st,at;
  try{[st,at]=await Promise.all([authFnCall('status',{}),authFnCall('attempts',{limit:100})]);}
  catch(e){el.innerHTML='<div class="card"><p style="color:var(--err)">Could not load security data: '+esc(e.message)+'</p></div>';return}
  const order={'DBCC':0,'Aus Reo':1,'ARC':2};
  const companies=((st&&st.companies)||[]).slice().sort((a,b)=>(order[a.company]??9)-(order[b.company]??9));
  const pinRows=companies.map(c=>{
    const lockedPill=c.manually_locked
      ? '<span class="pill" style="background:#FDECEA;color:#C62828;font-size:10px;padding:2px 8px">LOCKED</span>'
      : '<span class="pill" style="background:#E8F5E9;color:#2E7D32;font-size:10px;padding:2px 8px">Active</span>';
    const unlockBtn=c.manually_locked?`<button class="btn btn-err btn-sm" onclick="doUnlock(${jsArg(c.company)})" style="width:auto">Unlock</button>`:'';
    return `<div class="proj-item"><div class="proj-item-info"><h4>${esc(c.company)} ${lockedPill}</h4><div class="sum">${c.supplier?('Supplier login · '+esc(c.supplier)):'DBCC admin login'}</div></div><div class="proj-actions"><button class="btn btn-sec btn-sm" onclick="promptSetPin(${jsArg(c.company)})" style="width:auto">Change PIN</button>${unlockBtn}</div></div>`;
  }).join('');
  const attempts=(at&&at.attempts)||[];
  const failCount=attempts.filter(a=>!a.success).length;
  const rows=attempts.map(a=>`<tr><td style="white-space:nowrap;font-size:11px">${fmtDateTime(a.created_at)}</td><td>${esc(a.company||'')}</td><td>${esc(a.name||'')}</td><td>${a.success?'<span style="color:#2E7D32;font-weight:600">✓ success</span>':'<span style="color:#C62828;font-weight:600">✗ failed</span>'}</td><td style="font-family:'JetBrains Mono',monospace;font-size:11px">${esc(a.ip||'')}</td></tr>`).join('');
  el.innerHTML=`
    <div class="card" style="margin-bottom:18px"><h3 style="font-size:15px;font-weight:700;margin-bottom:6px;color:var(--gray-dk)">Company PINs</h3>
      <p style="font-size:12px;color:var(--muted);margin-bottom:12px">Change a login PIN, or unlock a company locked out after too many failed attempts. Changing a PIN also clears its lockout.</p>
      <div class="proj-list">${pinRows||'<div class="empty">No companies</div>'}</div></div>
    <div class="card"><h3 style="font-size:15px;font-weight:700;margin-bottom:6px;color:var(--gray-dk)">Login Attempts <span style="font-weight:400;color:var(--muted);font-size:12px">— recent ${attempts.length}, ${failCount} failed</span></h3>
      <p style="font-size:12px;color:var(--muted);margin-bottom:10px">A burst of failed attempts on one company is a sign someone's guessing a PIN.</p>
      <div class="tscroll"><table><thead><tr><th>When</th><th>Company</th><th>Name</th><th>Result</th><th>IP</th></tr></thead><tbody>${rows||'<tr><td colspan="5" style="color:var(--muted);padding:12px">No login attempts logged yet.</td></tr>'}</tbody></table></div>
      <div style="margin-top:12px"><button class="btn btn-ghost btn-sm" onclick="renderAdminSecurity()" style="width:auto">Refresh</button></div></div>`;
}
function promptSetPin(company){
  const p=prompt('New 4-digit PIN for '+company+':');
  if(p==null)return;
  if(!/^\d{4}$/.test(p.trim()))return alert('PIN must be exactly 4 digits.');
  authFnCall('set-pin',{targetCompany:company,newPin:p.trim()}).then(r=>{
    if(r&&r.status==='ok'){alert(company+' PIN updated.');renderAdminSecurity();}
    else alert('Failed to update PIN: '+((r&&r.error)||'unknown error'));
  });
}
function doUnlock(company){
  confirmDialog('Unlock '+company+'?','This clears the failed-attempt lockout so '+esc(company)+' can sign in again.','Unlock','',()=>{   // confirmDialog escapes the title itself
    authFnCall('unlock',{targetCompany:company}).then(r=>{
      if(r&&r.status==='ok')renderAdminSecurity();
      else alert('Failed to unlock: '+((r&&r.error)||'unknown error'));
    });
  });
}

/* ═══ ADMIN: PROJECTS ═══ */
// b5.14 — a job's supplier decides which supplier login can see it (its entries, files and pairs), and once the job is
// linked to Master-OPS the REO database (0012) refuses any change to its name or supplier from a login here. So the
// supplier is an explicit choice when a job is added (it used to start on Aus Reo), and the words say what is true:
// Master-OPS sets a linked job's levels and areas, not its name or supplier. 0012's refusal says the same words.
const LINKED_JOB_WORDS="A linked job's levels and areas come from Master-OPS (Project Setup). Its name and supplier are fixed once it is linked. Changing either is a planned database step: ask Selva.";
const SUPPLIER_NEEDED='Choose the supplier — it decides which supplier can see this job.';
const SUPPLIER_SELECT_HTML='<select id="newProjSupplier"><option value="">Choose supplier…</option><option value="Aus Reo">Aus Reo</option><option value="ARC">ARC</option></select>';
function renderAdminProj(){
  if(pairsLive)return renderAdminProjPairs();   // b5.14 (below)
  $('adminProj').innerHTML=`<div class="card" style="margin-bottom:18px"><h3 style="font-size:15px;font-weight:700;margin-bottom:14px;color:var(--gray-dk)" id="aFormTitle">Add New Project</h3><div class="row2"><div class="fg"><label>Project Name</label><input type="text" id="newProjName" placeholder="e.g. New School Stage 2"></div><div class="fg"><label>Supplier</label>${SUPPLIER_SELECT_HTML}</div></div><div class="row2"><div class="fg"><label>Levels <span style="font-weight:400;color:var(--muted);font-size:11px">(one per line)</span></label><textarea id="newLevels" rows="6" style="font-family:'JetBrains Mono',monospace;font-size:12px"></textarea></div><div class="fg"><label>Areas <span style="font-weight:400;color:var(--muted);font-size:11px">(one per line)</span></label><textarea id="newAreas" rows="6" style="font-family:'JetBrains Mono',monospace;font-size:12px"></textarea></div></div><div style="display:flex;gap:10px;margin-top:14px"><button class="btn btn-sm" onclick="saveProject()" id="saveProjBtn" style="width:auto">Add Project</button><button class="btn btn-sec btn-sm" onclick="cancelPE()" id="cancelPE" style="display:none;width:auto">Cancel</button></div><div id="projErr"></div></div><div class="card"><h3 style="font-size:15px;font-weight:700;margin-bottom:12px;color:var(--gray-dk)">Projects (<span id="projCount">${projects.length}</span>)</h3><div class="proj-list" id="projList"></div></div>`;renderProjList()}

function renderProjList(){$('projCount').textContent=projects.length;
  $('projList').innerHTML=projects.length?projects.map(p=>{
    const sched=schedulersForProject(p.name);
    const schedTxt=sched.length?('Scheduler(s): '+sched.map(c=>esc(c.label)).join(', ')):'<span style="color:var(--muted)">No scheduler assigned</span>';
    const isArc=(p.supplier==='ARC');
    const supBadge=`<span class="pill" style="background:${isArc?'#E3F2FD':'#FFF3E0'};color:${isArc?'#1565C0':'#E65100'};font-size:10px;padding:2px 8px;margin-left:6px">${esc(p.supplier||'Aus Reo')}</span>`;
    if(pairsLive)return projItemPairsHtml(p,supBadge,schedTxt);   // b5.14: its link to Master-OPS and its pairs
    return `<div class="proj-item"><div class="proj-item-info"><h4>${esc(p.name)}${supBadge}</h4><div class="counts"><b>${p.levels.length}</b> levels · <b>${p.areas.length}</b> areas</div><div class="sum">${schedTxt}</div></div><div class="proj-actions"><button class="btn btn-sec btn-sm" onclick="openSchedulerModal(${p.id})">Schedulers</button><button class="btn btn-sec btn-sm" onclick="editProj(${p.id})">Edit</button><button class="btn btn-err btn-sm" onclick="deleteProj(${p.id})">Delete</button></div></div>`;
  }).join(''):'<div class="empty">No projects</div>'}

// Assign scheduler contact(s) to a project (Stage 4). DBCC-only (lives in the Projects admin).
function openSchedulerModal(projectId){
  const p=projects.find(pr=>pr.id===projectId);if(!p)return;
  const sup=p.supplier||'Aus Reo';
  const supplierContacts=emailContacts.filter(c=>(c.supplier||'Aus Reo')===sup);
  const assigned=new Set(schedulersForProject(p.name).map(c=>c.id));
  const list=supplierContacts.length
    ? supplierContacts.map(c=>`<label style="display:flex;align-items:center;gap:8px;font-size:13px;color:var(--gray-dk);cursor:pointer;padding:6px 0"><input type="checkbox" class="sched_box" data-id="${c.id}" ${assigned.has(c.id)?'checked':''} style="width:auto"> <b>${esc(c.label)}</b> <span style="color:var(--muted);font-family:'JetBrains Mono',monospace;font-size:11px">${esc(c.email)}</span></label>`).join('')
    : `<p style="font-size:12px;color:var(--muted)">No ${esc(sup)} contacts yet. Add them in Admin → Email Contacts (tag their supplier).</p>`;
  $('schedModal').innerHTML=`<h3>Schedulers — ${esc(p.name)}<button class="modal-close" onclick="closeOv('schedOv')">&times;</button></h3>
    <p style="font-size:12px;color:var(--muted);margin-bottom:12px">Pick the ${esc(sup)} scheduler(s) for this project. Their emails auto-fill the To field on order &amp; date-change emails for this project.</p>
    <div style="max-height:300px;overflow:auto;border:1px solid var(--border);border-radius:6px;padding:8px 12px">${list}</div>
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px"><button class="btn btn-sec btn-sm" onclick="closeOv('schedOv')">Cancel</button><button class="btn btn-sm" onclick="saveSchedulers(${p.id})" style="width:auto">Save</button></div>`;
  $('schedOv').classList.add('show');
}
async function saveSchedulers(projectId){
  const p=projects.find(pr=>pr.id===projectId);if(!p)return;
  const ids=[...document.querySelectorAll('.sched_box:checked')].map(b=>Number(b.dataset.id));
  await sb.from('project_schedulers').delete().eq('project_name',p.name);
  if(ids.length){const{error}=await sb.from('project_schedulers').insert(ids.map(id=>({project_name:p.name,contact_id:id})));if(error){alert('Save failed: '+error.message);return}}
  await auditLog({action:'SCHEDULER_ASSIGN',field_changed:p.name,new_value:ids.length+' scheduler(s)'});
  await loadProjectSchedulers();closeOv('schedOv');renderProjList();
}

function editProj(id){if(pairsLive)return editProjPairs(id);const p=projects.find(pr=>pr.id===id);if(!p)return;editingId=id;$('aFormTitle').textContent='Edit Project';$('newProjName').value=p.name;if($('newProjSupplier'))$('newProjSupplier').value=p.supplier||'Aus Reo';$('newLevels').value=p.levels.join('\n');$('newAreas').value=p.areas.join('\n');$('saveProjBtn').textContent='Save';$('cancelPE').style.display='inline-block'}
function cancelPE(){if(pairsLive)return cancelPEPairs();editingId=null;$('aFormTitle').textContent='Add New Project';$('newProjName').value='';if($('newProjSupplier'))$('newProjSupplier').value='';$('newLevels').value='';$('newAreas').value='';$('saveProjBtn').textContent='Add Project';$('cancelPE').style.display='none';$('projErr').innerHTML=''}

async function saveProject(){if(pairsLive)return saveProjectPairs();const err=$('projErr');err.innerHTML='';
  const name=$('newProjName').value.trim(),levels=$('newLevels').value.split('\n').map(s=>s.trim()).filter(Boolean),areas=$('newAreas').value.split('\n').map(s=>s.trim()).filter(Boolean);
  if(!name)return err.innerHTML='<div class="error-msg">Name required</div>';
  const supplier=($('newProjSupplier')&&$('newProjSupplier').value)||'';
  if(!supplier)return err.innerHTML='<div class="error-msg">'+esc(SUPPLIER_NEEDED)+'</div>';
  const data={name,supplier,levels:levels.join('||'),areas:areas.join('||')};
  if(editingId){const old=projects.find(p=>p.id===editingId);const{error}=await sb.from('projects').update(data).eq('id',editingId);if(error)return err.innerHTML='<div class="error-msg">'+esc(error.message)+'</div>';
    await auditLog({action:'PROJECT_EDIT',field_changed:name,old_value:`${old.name} (${old.levels.length}L)`,new_value:`${name} (${levels.length}L)`});
  }else{if(projects.find(p=>p.name.toLowerCase()===name.toLowerCase()))return err.innerHTML='<div class="error-msg">Already exists</div>';
    const{error}=await sb.from('projects').insert(data);if(error)return err.innerHTML='<div class="error-msg">'+esc(error.message)+'</div>';
    await auditLog({action:'PROJECT_ADD',new_value:`${name} (${levels.length}L/${areas.length}A)`})}
  cancelPE();await loadProjects();populateDropdowns();renderProjList()}

function deleteProj(id){const p=projects.find(pr=>pr.id===id);if(!p)return;
  confirmDialog('Delete Project?','Delete "'+esc(p.name)+'"? Existing entries will not be affected.','Delete','btn-err',async()=>{
    // b5.14: the history line only after the database really removed the job (it wrote "deleted" even when refused —
    // and from REO 0012 a job with level / area pairs can't be deleted at all).
    let no=null;
    try{const{data,error}=await sb.from('projects').delete().eq('id',id).select('id');
      if(error)no=projectRefusal(error);
      else if(!data||!data.length)no="the job wasn't deleted — it may already be gone, or this login can't delete it. Refresh and try again."}
    catch(e){no=refusalWords(e)}
    if(no){alert('Not deleted — '+no);await loadProjects();populateDropdowns();renderProjList();return}
    await auditLog({action:'PROJECT_DELETE',old_value:p.name});
    await loadProjects();populateDropdowns();renderProjList()})}
// A refused project change in words: a job's pairs keep it (0012: pairs are never deleted), names are unique.
function projectRefusal(e){
  const code=e&&e.code;
  if(code==='23503')return "this job has level / area pairs (or other records) that point at it, so it can't be deleted — it stays.";
  if(code==='23505')return 'another job already has that name.';
  return refusalWords(e)}

/* b5.14 — the project editor with pairs live. A job linked to Master-OPS shows its name and lists read-only: its levels
   and areas come from Master-OPS Project Setup; its name and supplier are fixed once it is linked — nothing in
   Master-OPS sets them, and the REO database (0012's projects lock) refuses a change from any login here, so changing
   either is a planned database step (LINKED_JOB_WORDS). A new job is just a name and a supplier, the supplier chosen
   on purpose: no Levels / Areas boxes — its pairs arrive once it is linked (the new-job checklist's "REO add + link"
   step). An unlinked job keeps its supplier editable, and its name while nothing is filed under it (entries and pairs
   find their job by it). */
function renderAdminProjPairs(){
  $('adminProj').innerHTML=`<div class="card" style="margin-bottom:18px"><h3 style="font-size:15px;font-weight:700;margin-bottom:14px;color:var(--gray-dk)" id="aFormTitle">Add New Project</h3><div class="row2"><div class="fg"><label>Project Name</label><input type="text" id="newProjName" placeholder="e.g. New School Stage 2"></div><div class="fg"><label>Supplier</label>${SUPPLIER_SELECT_HTML}</div></div><div id="projPairsBox">${projPairsBoxHtml(null)}</div><div style="display:flex;gap:10px;margin-top:14px"><button class="btn btn-sm" onclick="saveProject()" id="saveProjBtn" style="width:auto">Add Project</button><button class="btn btn-sec btn-sm" onclick="cancelPE()" id="cancelPE" style="display:none;width:auto">Cancel</button></div><div id="projErr"></div></div><div class="card"><h3 style="font-size:15px;font-weight:700;margin-bottom:12px;color:var(--gray-dk)">Projects (<span id="projCount">${projects.length}</span>)</h3><div class="proj-list" id="projList"></div></div>`;renderProjList()}
// What a job's levels / areas are and where they come from (null = a new job).
function projPairsBoxHtml(p){
  if(!p)return '<div class="info-msg" style="margin-top:2px">Levels and areas come from Master-OPS once the job is linked to it (the new-job checklist\'s “REO add + link” step). Until then nothing can be ordered on it. Choose the supplier with care: it decides which supplier can see the job, and it is fixed once the job is linked.</div>';
  const pairs=pairsOf(p.id),act=activeOf(pairs),ret=pairs.filter(x=>x.status==='retired');
  const lv=orderNames(act,'level');
  const list=lv.length?`<ul class="proj-pairs">${lv.map(l=>`<li><b>${esc(l)}</b> — ${areasForLevel(act,l).map(esc).join(' · ')}</li>`).join('')}</ul>`:'';
  const retired=ret.length?`<div class="proj-pairs-ret">No longer on this job in Master-OPS: ${ret.map(x=>esc(x.level+' / '+x.area)).join(' · ')}</div>`:'';
  if(p.hubProjectId)return `<div class="info-msg" style="margin-top:2px"><b>Linked to Master-OPS${p.hubShortCode?' ('+esc(p.hubShortCode)+')':''}.</b> ${LINKED_JOB_WORDS}${act.length?'':' No level / area pairs have arrived yet — nothing can be ordered.'}${list}${retired}</div>`;
  if(act.length)return `<div class="info-msg" style="margin-top:2px"><b>Not linked to Master-OPS.</b> Its level / area ${act.length===1?'pair is':'pairs are'} REO-only (set by a migration):${list}${retired}</div>`;
  return '<div class="warn-msg" style="margin-top:2px"><b>Not linked to Master-OPS yet — nothing can be ordered.</b> Its levels and areas come from Master-OPS once it is linked (the new-job checklist\'s “REO add + link” step).</div>'}
function projItemPairsHtml(p,supBadge,schedTxt){
  const pairs=pairsOf(p.id),act=activeOf(pairs).length,ret=pairs.length-act;
  const link=p.hubProjectId?`<span class="pill pill-linked" title="Linked to Master-OPS — its levels and areas come from Project Setup there">Master-OPS${p.hubShortCode?' · '+esc(p.hubShortCode):''}</span>`:'<span class="pill pill-unlinked">Not linked to Master-OPS</span>';
  const counts=act?`<b>${act}</b> level / area pair${act===1?'':'s'}${ret?` · ${ret} no longer on the job`:''}`:'<span style="color:var(--warn)">Nothing can be ordered yet — no level / area pairs</span>';
  const del=pairs.length||p.hubProjectId?'':`<button class="btn btn-err btn-sm" onclick="deleteProj(${p.id})">Delete</button>`;
  return `<div class="proj-item"><div class="proj-item-info"><h4>${esc(p.name)}${supBadge}${link}</h4><div class="counts">${counts}</div><div class="sum">${schedTxt}</div></div><div class="proj-actions"><button class="btn btn-sec btn-sm" onclick="openSchedulerModal(${p.id})">Schedulers</button><button class="btn btn-sec btn-sm" onclick="editProj(${p.id})">${p.hubProjectId?'View':'Edit'}</button>${del}</div></div>`}
function editProjPairs(id){
  const p=projects.find(pr=>pr.id===id);if(!p)return;editingId=id;
  const linked=!!p.hubProjectId,filed=entries.some(e=>e.project===p.name)||pairsOf(p.id).length>0;
  const nm=$('newProjName'),sup=$('newProjSupplier');
  $('aFormTitle').textContent=linked?'Project — linked to Master-OPS':'Edit Project';
  nm.value=p.name;nm.disabled=linked||filed;nm.title=linked?LINKED_JOB_WORDS:filed?'Entries or pairs are filed under this name, so it stays as it is':'';
  sup.value=p.supplier||'Aus Reo';sup.disabled=linked;sup.title=linked?LINKED_JOB_WORDS:'';
  $('projPairsBox').innerHTML=projPairsBoxHtml(p)+(!linked&&filed?'<div class="hint">The name stays as it is: entries and pairs are filed under it.</div>':'');
  const save=$('saveProjBtn');save.textContent='Save';save.style.display=linked?'none':'';
  const c=$('cancelPE');c.style.display='inline-block';c.textContent=linked?'Close':'Cancel';
  $('projErr').innerHTML=''}
function cancelPEPairs(){
  editingId=null;$('aFormTitle').textContent='Add New Project';
  const nm=$('newProjName'),sup=$('newProjSupplier');nm.value='';nm.disabled=false;nm.title='';sup.value='';sup.disabled=false;sup.title='';
  $('projPairsBox').innerHTML=projPairsBoxHtml(null);
  const save=$('saveProjBtn');save.textContent='Add Project';save.style.display='';
  const c=$('cancelPE');c.style.display='none';c.textContent='Cancel';
  $('projErr').innerHTML=''}
async function saveProjectPairs(){
  const err=$('projErr');err.innerHTML='';
  const name=$('newProjName').value.trim(),supplier=($('newProjSupplier')&&$('newProjSupplier').value)||'';
  const say=w=>{err.innerHTML='<div class="error-msg">'+esc(w)+'</div>'};
  if(editingId){
    const old=projects.find(p=>p.id===editingId);
    if(!old)return say('This job is no longer in the list — refresh.');
    if(old.hubProjectId)return say(LINKED_JOB_WORDS);
    if(!supplier)return say(SUPPLIER_NEEDED);
    const data={};
    if(!$('newProjName').disabled&&name!==old.name){
      if(!name)return say('Name required');
      if(projects.some(p=>p.id!==old.id&&p.name.toLowerCase()===name.toLowerCase()))return say('Another job already has that name.');
      data.name=name}
    if(supplier!==old.supplier)data.supplier=supplier;
    if(!Object.keys(data).length){cancelPE();return}
    let no=null;
    try{const{data:done,error}=await sb.from('projects').update(data).eq('id',old.id).select('id');
      if(error)no=projectRefusal(error);else if(!done||!done.length)no="the job wasn't changed — it may have been removed, or this login can't change it. Refresh and try again."}
    catch(e){no=refusalWords(e)}
    if(no)return say('Not saved — '+no);
    await auditLog({action:'PROJECT_EDIT',field_changed:data.name||old.name,old_value:`${old.name} · ${old.supplier}`,new_value:`${data.name||old.name} · ${data.supplier||old.supplier}`});
  }else{
    if(!name)return say('Name required');
    if(!supplier)return say(SUPPLIER_NEEDED);
    if(projects.find(p=>p.name.toLowerCase()===name.toLowerCase()))return say('Already exists');
    let no=null;
    try{const{error}=await sb.from('projects').insert({name,supplier,levels:'',areas:''});if(error)no=projectRefusal(error)}
    catch(e){no=refusalWords(e)}
    if(no)return say('Not added — '+no);
    await auditLog({action:'PROJECT_ADD',new_value:`${name} (not linked to Master-OPS yet)`})}
  cancelPE();await loadProjects();onProjectsChanged()}

/* ═══ ADMIN: PROJECT FILES (b5.6) ═══
   Reference documents (marking plans, construction sequences, design notes, site photos).
   Uploaded by DBCC admins (Selva/Marc/Troy/Chris/Daniel), visible to all users.
   Files can be project-wide or level+area-specific. Supersession preserves history. */
const FILE_CATEGORIES=[
  {id:'marking_plan',       label:'Marking Plan',        icon:'📐'},
  {id:'construction_sequence',label:'Construction Sequence',icon:'🏗️'},
  {id:'design_notes',       label:'Design Notes',         icon:'📝'},
  {id:'site_photo',         label:'Site Photo',           icon:'📷'},
  {id:'other',              label:'Other',                icon:'📎'}
];
const FILE_BUCKET='project-files';
let pfShowSuperseded=false; // toggle for admin view

function fileCategoryLabel(id){const c=FILE_CATEGORIES.find(x=>x.id===id);return c?c.icon+' '+c.label:id}

// Return the list of files for a project, optionally filtered to a level/area and hiding superseded.
// scope='project' returns only project-wide docs; scope='row' returns project-wide + this row's matching level/area.
function projectFilesFor(projectName,level,area,{includeSuperseded=false,scope='row'}={}){
  return projectFiles.filter(f=>{
    if(f.project_name!==projectName)return false;
    if(!includeSuperseded&&f.superseded)return false;
    if(scope==='project')return f.scope==='project';
    if(scope==='row'){
      if(f.scope==='project')return true;
      return f.level===level&&f.area===area;
    }
    return true;// scope='all'
  });
}

// ── Admin management screen ──
function renderAdminFiles(){
  const el=$('adminFiles');if(!el)return;
  el.innerHTML=`
    <div class="card" style="margin-bottom:18px">
      <h3 style="font-size:15px;font-weight:700;margin-bottom:12px;color:var(--gray-dk)">Upload Reference Document</h3>
      <div class="row2">
        <div class="fg"><label>Project</label><select id="pfProj" onchange="pfOnProjChange()"><option value="">Choose project…</option>${projects.map(p=>`<option value="${esc(p.name)}">${esc(p.name)}</option>`).join('')}</select></div>
        <div class="fg"><label>Category</label><select id="pfCat">${FILE_CATEGORIES.map(c=>`<option value="${c.id}">${c.icon} ${c.label}</option>`).join('')}</select></div>
      </div>
      <div class="fg" style="margin-top:10px"><label>Scope</label>
        <div style="display:flex;gap:14px;flex-wrap:wrap">
          <label style="display:flex;gap:6px;align-items:center;cursor:pointer;font-weight:400;color:var(--text);margin-bottom:0"><input type="radio" name="pfScope" value="project" checked onchange="pfOnScopeChange()"> Project-wide</label>
          <label style="display:flex;gap:6px;align-items:center;cursor:pointer;font-weight:400;color:var(--text);margin-bottom:0"><input type="radio" name="pfScope" value="level_area" onchange="pfOnScopeChange()"> Specific level + area</label>
        </div>
      </div>
      <div class="row2" id="pfScopeFields" style="display:none;margin-top:6px">
        <div class="fg"><label>Level</label><select id="pfLevel" onchange="pfOnLevelChange()"><option value="">Choose level…</option></select></div>
        <div class="fg"><label>Area</label><select id="pfArea"><option value="">Choose area…</option></select></div>
      </div>
      <div class="fg" style="margin-top:10px"><label>Friendly Label <span style="font-weight:400;color:var(--muted);font-size:11px">(shown to users, e.g. "L2 Marking Plan v2")</span></label><input type="text" id="pfLabel" placeholder="e.g. L2 Marking Plan v2"></div>
      <div class="fg" style="margin-top:10px"><label>File</label>
        <div class="fzone" id="pfDropZone" onclick="document.getElementById('pfFileInp').click()">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#7A7A7A" stroke-width="1.5" style="margin-bottom:8px"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
          <p><strong>Drop a file here</strong> or <span style="text-decoration:underline;color:var(--accent-dk)">click to choose</span> — PDF or image (up to 50 MB)</p>
          <p id="pfFileName" style="font-size:12px;margin-top:4px;color:var(--accent-dk);font-weight:600"></p>
          <input type="file" id="pfFileInp" accept=".pdf,.jpg,.jpeg,.png,.gif,.webp" onchange="pfOnFileSelect(this.files)">
        </div>
      </div>
      <div class="fg" style="margin-top:10px">
        <label style="display:flex;gap:6px;align-items:center;cursor:pointer;font-weight:400;color:var(--text);margin-bottom:0"><input type="checkbox" id="pfSuperseding"> This supersedes an existing file (choose which below after selecting project)</label>
      </div>
      <div class="fg" id="pfSupersedeWrap" style="display:none;margin-top:6px">
        <label>Supersedes</label>
        <select id="pfSupersedes"><option value="">Choose the file being replaced…</option></select>
      </div>
      <div style="display:flex;gap:10px;margin-top:14px;align-items:center">
        <button class="btn btn-sm" onclick="pfUpload()" id="pfUploadBtn" style="width:auto">Upload File</button>
        <button class="btn btn-sec btn-sm" onclick="pfResetForm()" style="width:auto">Reset</button>
        <div id="pfUploadInfo" style="flex:1"></div>
      </div>
      <div id="pfUploadErr"></div>
    </div>

    <div class="card">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;gap:8px;flex-wrap:wrap">
        <h3 style="font-size:15px;font-weight:700;color:var(--gray-dk);margin:0">All Reference Files (<span id="pfCount">0</span>)</h3>
        <label style="display:flex;gap:6px;align-items:center;cursor:pointer;font-weight:400;font-size:12px;color:var(--muted);margin:0"><input type="checkbox" id="pfShowSuper" ${pfShowSuperseded?'checked':''} onchange="pfToggleSuperseded(this.checked)"> Show superseded (history)</label>
      </div>
      <div id="pfList"></div>
    </div>`;
  pfResetForm();
  renderAdminFilesList();
  // Wire drag-and-drop on the drop zone (same pattern as formDropZone / multiDropZone).
  // Done here rather than in setupDragDrop() because this zone is rendered dynamically each
  // time the user opens the Files tab, not once at page load.
  const dz=$('pfDropZone');if(dz){
    ['dragenter','dragover'].forEach(ev=>dz.addEventListener(ev,e=>{e.preventDefault();dz.classList.add('dragover')}));
    ['dragleave','drop'].forEach(ev=>dz.addEventListener(ev,e=>{e.preventDefault();dz.classList.remove('dragover')}));
    dz.addEventListener('drop',e=>{if(e.dataTransfer.files.length)pfOnFileSelect(e.dataTransfer.files)});
  }
}

function pfOnProjChange(){
  if(pairsLive){pfFillPairs('','');pfRefreshSupersedeOptions();return}   // b5.14: level → area from the job's pairs
  const proj=$('pfProj').value;
  // Populate level/area dropdowns for that project
  const p=projects.find(x=>x.name===proj);
  const lSel=$('pfLevel'),aSel=$('pfArea');
  if(lSel){lSel.innerHTML='<option value="">Choose level…</option>'+(p?p.levels.map(l=>`<option>${esc(l)}</option>`).join(''):'')}
  if(aSel){aSel.innerHTML='<option value="">Choose area…</option>'+(p?p.areas.map(a=>`<option>${esc(a)}</option>`).join(''):'')}
  // Refresh supersede-target dropdown
  pfRefreshSupersedeOptions();
}
/* b5.14 — Files with pairs live: a level + area reference file is tagged with one of the job's pairs — pick the level,
   the areas are that level's. (The database doesn't guard file tags; reference files only.) */
function pfFillPairs(keepL,keepA){
  const lSel=$('pfLevel'),aSel=$('pfArea'),pS=$('pfProj');if(!lSel||!aSel||!pS)return;
  const p=projects.find(x=>x.name===pS.value),pairs=p?pairsOf(p.id):[],levels=activeLevels(pairs);
  lSel.innerHTML='<option value="">'+(p&&!levels.length?'No levels from Master-OPS yet':'Choose level…')+'</option>'+levels.map(l=>`<option value="${esc(l)}">${esc(l)}</option>`).join('');
  lSel.value=keepL&&levels.includes(keepL)?keepL:'';
  const areas=lSel.value?areasForLevel(pairs,lSel.value):[];
  aSel.innerHTML='<option value="">'+(lSel.value?'Choose area…':'Pick a level first')+'</option>'+areas.map(a=>`<option value="${esc(a)}">${esc(a)}</option>`).join('');
  aSel.disabled=!lSel.value;
  aSel.value=keepA&&areas.includes(keepA)?keepA:''}
function pfOnLevelChange(){if(!pairsLive)return;const a=$('pfArea');pfFillPairs($('pfLevel').value,a?a.value:'')}
// The projects / pairs changed while the Files form is open: its lists follow, keeping the picks still there.
function pfRefreshPickers(){
  const pS=$('pfProj');if(!pS||!pairsLive)return;
  const keep=pS.value;pS.innerHTML='<option value="">Choose project…</option>'+projects.map(p=>`<option value="${esc(p.name)}">${esc(p.name)}</option>`).join('');keepPick(pS,keep);
  const l=$('pfLevel'),a=$('pfArea');pfFillPairs(l?l.value:'',a?a.value:'')}
function pfOnScopeChange(){
  const scope=document.querySelector('input[name="pfScope"]:checked').value;
  $('pfScopeFields').style.display=scope==='level_area'?'flex':'none';
  pfRefreshSupersedeOptions();
}
function pfRefreshSupersedeOptions(){
  const proj=$('pfProj').value;const wrap=$('pfSupersedeWrap');const sel=$('pfSupersedes');const chk=$('pfSuperseding');
  if(!proj){wrap.style.display='none';chk.checked=false;return}
  const opts=projectFilesFor(proj,null,null,{scope:'all'}).filter(f=>!f.superseded);
  sel.innerHTML='<option value="">Choose the file being replaced…</option>'+opts.map(f=>{
    const loc=f.scope==='level_area'?` (${esc(f.level)}/${esc(f.area)})`:' (project-wide)';
    return `<option value="${f.id}">${esc(fileCategoryLabel(f.category))} — ${esc(f.label)}${loc}</option>`;
  }).join('');
  wrap.style.display=chk.checked?'block':'none';
}

function pfOnFileSelect(files){
  const f=files&&files[0];if(!f)return;
  $('pfFileName').textContent='📄 '+f.name;
  window._pfPendingFile=f;
  // If no label typed yet, seed a suggestion from the filename
  if(!$('pfLabel').value.trim()){
    const stem=f.name.replace(/\.[a-z0-9]+$/i,'').replace(/[_-]+/g,' ');
    $('pfLabel').value=stem;
  }
}

function pfResetForm(){
  const els=['pfProj','pfCat','pfLabel','pfLevel','pfArea','pfSupersedes'];
  els.forEach(id=>{const e=$(id);if(e)e.value=e.tagName==='SELECT'?'':''});
  const cat=$('pfCat');if(cat)cat.value='marking_plan';
  const projRadio=document.querySelector('input[name="pfScope"][value="project"]');if(projRadio)projRadio.checked=true;
  $('pfScopeFields').style.display='none';
  $('pfFileName').textContent='';$('pfFileInp').value='';
  window._pfPendingFile=null;
  const chk=$('pfSuperseding');if(chk)chk.checked=false;
  $('pfSupersedeWrap').style.display='none';
  $('pfUploadErr').innerHTML='';$('pfUploadInfo').innerHTML='';
}

function pfToggleSuperseded(v){pfShowSuperseded=v;renderAdminFilesList()}

// Wire the supersedes-checkbox to show/hide the dropdown
document.addEventListener('change',e=>{
  if(e.target&&e.target.id==='pfSuperseding'){
    $('pfSupersedeWrap').style.display=e.target.checked?'block':'none';
  }
});

async function pfUpload(){
  const err=$('pfUploadErr'),info=$('pfUploadInfo');err.innerHTML='';info.innerHTML='';
  const proj=$('pfProj').value;
  const cat=$('pfCat').value;
  const scope=document.querySelector('input[name="pfScope"]:checked').value;
  const label=$('pfLabel').value.trim();
  const level=scope==='level_area'?$('pfLevel').value:null;
  const area=scope==='level_area'?$('pfArea').value:null;
  const file=window._pfPendingFile;
  const supersedes=$('pfSuperseding').checked?parseInt($('pfSupersedes').value,10)||null:null;
  if(!proj){err.innerHTML='<div class="error-msg">Choose a project</div>';return}
  if(!label){err.innerHTML='<div class="error-msg">Enter a friendly label</div>';return}
  if(!file){err.innerHTML='<div class="error-msg">Choose a file</div>';return}
  if(scope==='level_area'&&(!level||!area)){err.innerHTML='<div class="error-msg">Choose level and area for level+area-specific files</div>';return}
  if(pairsLive&&scope==='level_area'){const p=projects.find(x=>x.name===proj);   // b5.14: one of the job's pairs
    if(!p||!isActivePairIn(pairsOf(p.id),level,area)){err.innerHTML=`<div class="error-msg">${esc(level)} / ${esc(area)} isn't a level / area on this job in Master-OPS — pick it from the list (refresh if it was just added there).</div>`;return}}
  if($('pfSuperseding').checked&&!supersedes){err.innerHTML='<div class="error-msg">Choose the file being superseded, or untick the box</div>';return}
  const btn=$('pfUploadBtn');btn.disabled=true;info.innerHTML='<div class="info-msg">Uploading…</div>';
  try{
    // Upload to project-files bucket
    const safe=file.name.replace(/[^a-zA-Z0-9._-]/g,'_'),ts=Date.now()+'_'+Math.floor(Math.random()*9999);
    const folder=proj.replace(/[^a-zA-Z0-9._-]/g,'_');
    const path=`${folder}/${ts}_${safe}`;
    const{error:upErr}=await sb.storage.from(FILE_BUCKET).upload(path,file,{upsert:false});
    if(upErr)throw upErr;
    const publicUrl=sb.storage.from(FILE_BUCKET).getPublicUrl(path).data.publicUrl;
    // Insert row
    const{data,error:insErr}=await sb.from('project_files').insert({
      project_name:proj,category:cat,scope,level,area,label,
      file_url:publicUrl,file_name:file.name,uploaded_by:userName||'Unknown'
    }).select().single();
    if(insErr)throw insErr;
    // If superseding, mark the old row
    if(supersedes){
      const{error:supErr}=await sb.from('project_files').update({
        superseded:true,superseded_by_id:data.id,superseded_at:new Date().toISOString()
      }).eq('id',supersedes);
      if(supErr)console.warn('[REO] supersede update failed:',supErr.message);
      await auditLog({action:'UPDATE',field_changed:'project_file_superseded',new_value:`Superseded file #${supersedes} with new #${data.id} (${proj}/${label})`});
    }
    await auditLog({action:'CREATE',field_changed:'project_file',new_value:`${proj}/${label} [${cat}${scope==='level_area'?', '+level+'/'+area:''}]`});
    info.innerHTML='<div class="info-msg" style="background:var(--success-lt);color:var(--success);border-color:var(--success-lt)">✓ Uploaded</div>';
    pfResetForm();await loadProjectFiles();renderAdminFilesList();
  }catch(e){
    // Clear the "Uploading…" bar so it doesn't stay stuck when something goes wrong.
    info.innerHTML='';
    const msg=e.message||String(e)||'Upload failed';
    // Detect the most common setup mistake — the storage bucket hasn't been created yet
    // (the SQL migration adds the table, but the bucket must be created via the Supabase dashboard).
    if(/bucket.*not.*found|not.*found.*bucket|Bucket not found/i.test(msg)){
      err.innerHTML='<div class="error-msg"><b>Supabase Storage bucket "project-files" not found.</b><br>Create it in the Supabase dashboard: Storage → New bucket → name <b>project-files</b>, public, then add anon-open policies. See migration_b5.6.sql for full steps.</div>';
    }else if(/policy|permission|not authorized|unauthorized|row-level security/i.test(msg)){
      err.innerHTML='<div class="error-msg"><b>Storage policy error:</b> '+esc(msg)+'<br>The bucket exists but doesn\'t have anon-open SELECT/INSERT policies. Add them in Storage → project-files → Policies.</div>';
    }else{
      err.innerHTML='<div class="error-msg">'+esc(msg)+'</div>';
    }
    console.warn('[REO] pfUpload error:',e);
  }
  btn.disabled=false;
}

function renderAdminFilesList(){
  const w=$('pfList');if(!w)return;
  const visible=projectFiles.filter(f=>pfShowSuperseded||!f.superseded);
  $('pfCount').textContent=visible.length;
  if(!visible.length){w.innerHTML='<div style="font-size:12px;color:var(--muted);font-style:italic;padding:12px">No files yet. Upload the first one above.</div>';return}
  // Group by project → category
  const byProj={};visible.forEach(f=>{(byProj[f.project_name]=byProj[f.project_name]||[]).push(f)});
  const sortedProjects=Object.keys(byProj).sort();
  w.innerHTML=sortedProjects.map(proj=>{
    const files=byProj[proj].slice().sort((a,b)=>{
      // project scope first, then by category, then by uploaded date desc
      if(a.scope!==b.scope)return a.scope==='project'?-1:1;
      if(a.category!==b.category)return a.category.localeCompare(b.category);
      return new Date(b.uploaded_at)-new Date(a.uploaded_at);
    });
    return `<div style="margin-bottom:18px;border:1px solid var(--border);border-radius:8px;overflow:hidden">
      <div style="padding:10px 14px;background:#FAFAF8;border-bottom:1px solid var(--border);font-weight:600;color:var(--gray-dk);font-size:13px">${esc(proj)} <span style="font-weight:400;color:var(--muted);font-size:11px">(${files.length} file${files.length===1?'':'s'})</span></div>
      <div>${files.map(f=>renderPfRow(f)).join('')}</div>
    </div>`;
  }).join('');
}

function renderPfRow(f){
  const cat=FILE_CATEGORIES.find(c=>c.id===f.category);
  const catBadge=cat?`<span style="display:inline-block;background:var(--accent-lt);color:var(--accent-dk);padding:2px 8px;border-radius:10px;font-size:10px;font-weight:600">${cat.icon} ${cat.label}</span>`:esc(f.category);
  const scopeBadge=f.scope==='project'
    ? '<span style="display:inline-block;background:#E8F5E9;color:#2E7D32;padding:2px 8px;border-radius:10px;font-size:10px;font-weight:600">Project-wide</span>'
    : `<span style="display:inline-block;background:#FFF3E0;color:#E65100;padding:2px 8px;border-radius:10px;font-size:10px;font-weight:600">${esc(f.level)} / ${esc(f.area)}</span>`;
  const supBadge=f.superseded?'<span style="display:inline-block;background:#F5F5F5;color:#999;padding:2px 8px;border-radius:10px;font-size:10px;font-weight:600;text-decoration:line-through">Superseded</span>':'';
  const uploaded=new Date(f.uploaded_at).toLocaleDateString('en-AU',{day:'2-digit',month:'2-digit',year:'2-digit'});
  return `<div style="padding:10px 14px;border-top:1px solid var(--border);display:flex;align-items:center;gap:10px;flex-wrap:wrap${f.superseded?';opacity:.65':''}">
    <div style="flex:1;min-width:250px">
      <div style="font-weight:600;color:var(--text);font-size:13px;margin-bottom:3px"><a ${fileLinkAttrs(f.file_url)} style="color:var(--accent-dk);text-decoration:none" title="${esc(f.file_name)}">${esc(f.label)}</a></div>
      <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:3px">${catBadge}${scopeBadge}${supBadge}</div>
      <div style="font-size:11px;color:var(--muted)">By ${esc(f.uploaded_by)} on ${uploaded}</div>
    </div>
    <button class="btn btn-err btn-sm" onclick="pfDelete(${f.id})" style="width:auto;font-size:11px;padding:5px 10px">Delete</button>
  </div>`;
}

function pfDelete(id){
  const f=projectFiles.find(x=>x.id===id);if(!f)return;
  confirmDialog('Delete file?','Delete "'+esc(f.label)+'" from '+esc(f.project_name)+'? The file will be removed from storage and cannot be recovered. Any comments or emails that linked to it will show a broken link.','Delete','btn-err',async()=>{
    // Try to remove from storage (best-effort; row deletion happens regardless)
    try{
      const url=f.file_url;const idx=url.indexOf('/'+FILE_BUCKET+'/');
      if(idx>=0){const path=url.slice(idx+FILE_BUCKET.length+2);await sb.storage.from(FILE_BUCKET).remove([decodeURIComponent(path)])}
    }catch(e){console.warn('[REO] storage remove failed:',e.message)}
    await sb.from('project_files').delete().eq('id',id);
    await auditLog({action:'CANCEL',field_changed:'project_file',old_value:`${f.project_name}/${f.label}`,new_value:'deleted'});
    await loadProjectFiles();renderAdminFilesList();
  });
}

// ── Dashboard badge (b5.6) — small 📎 indicator on rows whose project has reference files.
//    Filtered to what's relevant to THIS row (project-wide + matching level/area).
//    stopPropagation on the click so it doesn't also open the comment editor. ──
function rowFilesBadge(e){
  const files=projectFilesFor(e.project,e.level,e.area,{scope:'row'});
  if(!files.length)return '';
  // b5.14: project / level / area reach the handler through jsArg — a quote in a name can't end the string or the attribute.
  return ` <span class="pf-row-badge" title="${files.length} reference file${files.length===1?'':'s'} available — click to view" onclick="event.stopPropagation();openProjectFilesViewer(${jsArg(e.project)},${jsArg(e.level||null)},${jsArg(e.area||null)})">📎 ${files.length}</span>`;
}

// ── File viewer modal — for a given project + optional level/area context. ──
function openProjectFilesViewer(project,level,area){
  const files=projectFilesFor(project,level,area,{scope:'row'});
  const projectWide=files.filter(f=>f.scope==='project');
  const specific=files.filter(f=>f.scope==='level_area');
  const contextLine=level&&area
    ? `<p style="font-size:12px;color:var(--muted);margin-bottom:14px">Showing files for <b>${esc(project)}</b> — project-wide docs plus anything specific to ${esc(level)} / ${esc(area)}.</p>`
    : `<p style="font-size:12px;color:var(--muted);margin-bottom:14px">Showing all files for <b>${esc(project)}</b>.</p>`;
  const renderGroup=(title,arr)=>{
    if(!arr.length)return '';
    // Group by category
    const byCat={};arr.forEach(f=>{(byCat[f.category]=byCat[f.category]||[]).push(f)});
    const cats=FILE_CATEGORIES.filter(c=>byCat[c.id]);
    return `<div style="margin-bottom:16px">
      <div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.5px;color:var(--gray-dk);margin-bottom:8px;padding-bottom:4px;border-bottom:1px solid var(--border)">${title}</div>
      ${cats.map(c=>`<div style="margin-bottom:8px">
        <div style="font-size:11px;color:var(--muted);margin-bottom:4px">${c.icon} ${c.label}</div>
        ${byCat[c.id].map(f=>{
          const loc=f.scope==='level_area'?` <span style="font-size:10px;color:#E65100">(${esc(f.level)}/${esc(f.area)})</span>`:'';
          const date=new Date(f.uploaded_at).toLocaleDateString('en-AU',{day:'2-digit',month:'2-digit',year:'2-digit'});
          return `<div style="padding:6px 10px;background:#FAFAF8;border:1px solid var(--border);border-radius:6px;margin-bottom:4px;display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <a ${fileLinkAttrs(f.file_url)} style="flex:1;min-width:200px;color:var(--accent-dk);font-weight:600;text-decoration:none;font-size:13px" title="${esc(f.file_name)}">📄 ${esc(f.label)}${loc}</a>
            <span style="font-size:11px;color:var(--muted)">${esc(f.uploaded_by)} · ${date}</span>
          </div>`;
        }).join('')}
      </div>`).join('')}
    </div>`;
  };
  const body=(!files.length)
    ?'<div style="padding:20px;text-align:center;color:var(--muted);font-size:13px">No reference files uploaded for this project yet.</div>'
    :(renderGroup('Project-wide',projectWide)+renderGroup('Level/Area specific',specific));
  $('viewerModal').innerHTML=`<h3>📎 Reference Files<button class="modal-close" onclick="closeOv('viewerOv')">&times;</button></h3>
    ${contextLine}
    ${body}
    <div style="display:flex;justify-content:flex-end;margin-top:14px"><button class="btn btn-sec btn-sm" onclick="closeOv('viewerOv')" style="width:auto">Close</button></div>`;
  $('viewerOv').classList.add('show');
}

// ── Helper: insert file links into the active comment textarea. ──
// Used inside the comment editor (editChunkComment modal). Shows a picker of
// project files relevant to the entry, ticked files get appended as markdown
// links to the "Add new comment" textarea. Existing chunk textareas are left alone.
function pfAttachToComment(entryId){
  const e=entries.find(x=>x.id===entryId);if(!e)return;
  const files=projectFilesFor(e.project,e.level,e.area,{scope:'row'});
  if(!files.length){
    alert('No reference files uploaded for '+e.project+' yet. Add them under Admin → Project Files.');
    return;
  }
  const byCat={};files.forEach(f=>{(byCat[f.category]=byCat[f.category]||[]).push(f)});
  const cats=FILE_CATEGORIES.filter(c=>byCat[c.id]);
  const html=cats.map(c=>`<div style="margin-bottom:10px"><div style="font-size:11px;color:var(--muted);font-weight:600;margin-bottom:4px">${c.icon} ${c.label}</div>${byCat[c.id].map(f=>{
    const loc=f.scope==='level_area'?` <span style="color:#E65100;font-size:11px">(${esc(f.level)}/${esc(f.area)})</span>`:'';
    return `<label style="display:flex;gap:8px;align-items:center;padding:6px 10px;background:#FAFAF8;border:1px solid var(--border);border-radius:6px;margin-bottom:4px;cursor:pointer;font-weight:400;color:var(--text)">
      <input type="checkbox" class="pf-att-box" data-url="${esc(safeUrl(f.file_url))}" data-label="${esc(f.label)}">
      <span style="flex:1;font-size:13px">${esc(f.label)}${loc}</span>
    </label>`;
  }).join('')}</div>`).join('');
  // Reuse the weightModal as a lightweight picker
  $('weightModal').innerHTML=`<h3>Attach Reference Files<button class="modal-close" onclick="closeOv('weightOv')">&times;</button></h3>
    <p style="font-size:12px;color:var(--muted);margin-bottom:12px">Tick files to insert as links into your comment.</p>
    ${html}
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px">
      <button class="btn btn-sec btn-sm" onclick="closeOv('weightOv')" style="width:auto">Cancel</button>
      <button class="btn btn-sm" onclick="pfConfirmAttach()" style="width:auto">Insert</button>
    </div>`;
  $('weightOv').classList.add('show');
}

function pfConfirmAttach(){
  const picked=[];
  document.querySelectorAll('.pf-att-box:checked').forEach(b=>{
    const url=b.getAttribute('data-url');if(!url)return;   // b5.14: a link that isn't on the REO file store isn't inserted
    picked.push({url,label:b.getAttribute('data-label')});
  });
  if(!picked.length){closeOv('weightOv');return}
  // Markdown-style link syntax that chunksToHtml renders as a real link
  const md=picked.map(p=>`[📎 ${p.label}](${p.url})`).join('  ');
  const ta=$('newChunkInp');if(ta){
    const cur=ta.value.trim();
    ta.value=cur?(cur+'\n'+md):md;
    ta.focus();
  }
  closeOv('weightOv');
}



/* ═══ ADMIN: DELIVERY PROGRAM ═══ */
function renderAdminProgram(){
  if(pairsLive)return renderPairProgram();   // b5.14: the grid from the job's level / area pairs (below)
  $('adminProgram').innerHTML=`<div class="card" style="margin-bottom:20px"><div class="fg"><label>Select Project</label><select id="dpProj" onchange="onDpProjChange()"><option value="">Choose...</option>${projects.map(p=>`<option>${esc(p.name)}</option>`).join('')}</select></div></div><div id="dpContent" style="display:none"><div class="card" style="margin-bottom:20px"><div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;flex-wrap:wrap;gap:8px"><div><h3 style="font-size:15px;font-weight:700;color:var(--gray-dk);margin-bottom:2px">Level / Area Grid</h3><p style="font-size:12px;color:var(--muted)">Tick empty cells to create placeholders. Click a green cell with a number to add another (e.g. for split pours).</p></div><div style="display:flex;gap:6px"><button class="btn btn-ghost btn-sm" onclick="dpSelectAll()">Select All</button><button class="btn btn-ghost btn-sm" onclick="dpClearAll()">Clear</button></div></div><div class="grid-wrap" id="dpGridWrap"></div></div><div id="dpSelArea" style="display:none"><div class="card"><h3 style="font-size:15px;font-weight:700;color:var(--gray-dk);margin-bottom:4px">Selected (<span id="dpSelCount">0</span>)</h3><p style="font-size:12px;color:var(--muted);margin-bottom:14px">Set splits and per-delivery dates.</p><div id="dpSelList"></div><button class="btn" onclick="dpCreate()" id="dpCreateBtn">Create Placeholder Entries</button><div id="dpErr"></div><div id="dpSuc"></div></div></div></div>`}

function onDpProjChange(){dpSelected={};if(pairsLive){dpPick={multi:false,ticks:new Set()};dpHideBanner()}const p=$('dpProj').value;$('dpContent').style.display=p?'block':'none';if(p)renderDpGrid()}
function renderDpGrid(){if(pairsLive)return renderPairGrid();const pn=$('dpProj').value,proj=projects.find(p=>p.name===pn);if(!proj)return;
  const pe=entries.filter(e=>e.project===pn);
  let h='<table class="grid-table"><thead><tr><th class="corner-th">Level \\ Area</th>';
  proj.areas.forEach(a=>{h+=`<th class="area-th" title="${esc(a)}">${esc(a)}</th>`});
  h+='</tr></thead><tbody>';
  proj.levels.forEach(lv=>{h+=`<tr><td class="level-td">${esc(lv)}</td>`;
    proj.areas.forEach(ar=>{const k=lv+'||'+ar,ex=pe.filter(e=>e.level===lv&&e.area===ar),ck=dpSelected[k];
      // Existing cell — clickable to ADD MORE placeholders (split pours, additional parts).
      // Empty cell — clickable to create FIRST placeholder.
      // 'add-more' class layered on 'has-entry' shows that the user is adding another to existing.
      let cls='grid-cell';
      let inner='';
      let title='';
      if(ex.length){
        cls+=' has-entry';
        if(ck)cls+=' add-more';
        inner=ck?String(ex.length+ck.splits.length):String(ex.length);
        title=ck?`${ex.length} exist · adding ${ck.splits.length} more`:`${ex.length} placeholder${ex.length>1?'s':''} exist · click to add another`;
      }else{
        if(ck)cls+=' checked';
        title=ck?'Selected — click to deselect':'Click to create a placeholder';
      }
      h+=`<td><div class="${cls}" onclick="toggleDp(${jsArg(k)})" title="${esc(title)}">${inner}</div></td>`});h+='</tr>'});
  h+='</tbody></table>';$('dpGridWrap').innerHTML=h;renderDpSel()}

function toggleDp(k){if(dpSelected[k])delete dpSelected[k];else dpSelected[k]={splits:[{label:'',date:''}]};renderDpGrid()}
function dpSelectAll(){const pn=$('dpProj').value,proj=projects.find(p=>p.name===pn);if(!proj)return;
  const pe=entries.filter(e=>e.project===pn);proj.levels.forEach(lv=>{proj.areas.forEach(ar=>{const k=lv+'||'+ar;if(!pe.some(e=>e.level===lv&&e.area===ar)&&!dpSelected[k])dpSelected[k]={splits:[{label:'',date:''}]}})});renderDpGrid()}
function dpClearAll(){dpSelected={};renderDpGrid()}

function renderDpSel(){const keys=Object.keys(dpSelected);$('dpSelArea').style.display=keys.length?'block':'none';
  if(!keys.length)return;const total=keys.reduce((s,k)=>s+dpSelected[k].splits.length,0);$('dpSelCount').textContent=total;
  const pn=$('dpProj').value,pe=entries.filter(e=>e.project===pn);
  let html='';keys.sort().forEach(k=>{const[lv,ar]=k.split('||'),sel=dpSelected[k];
    // How many placeholders already exist for this Level/Area? Used to show a hint and to
    // suggest sensible default split labels for the new ones being added.
    const existCount=pe.filter(e=>e.level===lv&&e.area===ar).length;
    const titleSuffix=existCount?` <span style="font-size:11px;color:var(--accent-dk);font-weight:600">(adding to ${existCount} existing)</span>`:'';
    // b5.14: the level||area key reaches every handler through jsArg (it used to be quoted by hand, so a " or \ in a
    // level / area name broke out of the handler).
    html+=`<div class="sel-item"><div class="sel-item-header"><div class="sel-item-title">${esc(lv)} / ${esc(ar)}${titleSuffix}</div><div class="sel-item-controls"><button onclick="dpRemSplit(${jsArg(k)})">−</button><span>${sel.splits.length}</span><button onclick="dpAddSplit(${jsArg(k)})">+</button><button onclick="dpRemoveCell(${jsArg(k)})" style="color:var(--err);border-color:#f5c6c6">×</button></div></div>`;
    sel.splits.forEach((sp,i)=>{
      // Placeholder text for the label input. If we're adding to existing, suggest the next Part number.
      const ph=existCount>0?'Part '+(existCount+i+1)+' (recommended)':(sel.splits.length>1?'Part '+(i+1):'No split');
      html+=`<div class="split-row"><input type="text" value="${esc(sp.label)}" placeholder="${esc(ph)}" onchange="dpSetSplit(${jsArg(k)},${i},'label',this.value)"><input type="date" value="${esc(sp.date||'')}" onchange="dpSetSplit(${jsArg(k)},${i},'date',this.value)">${sel.splits.length>1?`<button class="remove-split" onclick="dpRemoveSplitRow(${jsArg(k)},${i})">×</button>`:'<span style="width:24px"></span>'}</div>`});
    html+='</div>'});$('dpSelList').innerHTML=html}
function dpSetSplit(k,i,field,v){const s=dpSelected[k]&&dpSelected[k].splits[i];if(s&&(field==='label'||field==='date'))s[field]=v}
function dpRemoveCell(k){delete dpSelected[k];renderDpGrid()}
function dpRemoveSplitRow(k,i){if(!dpSelected[k])return;dpSelected[k].splits.splice(i,1);renderDpSel()}

function dpAddSplit(k){if(!dpSelected[k])return;const n=dpSelected[k].splits.length;
  // Auto-label existing splits as Part 1, Part 2... when adding a second
  if(n===1&&!dpSelected[k].splits[0].label)dpSelected[k].splits[0].label='Part 1';
  dpSelected[k].splits.push({label:'Part '+(n+1),date:''});renderDpSel()}
function dpRemSplit(k){if(!dpSelected[k]||dpSelected[k].splits.length<=1)return;dpSelected[k].splits.pop();renderDpSel()}

async function dpCreate(){const err=$('dpErr'),suc=$('dpSuc');err.innerHTML='';suc.innerHTML='';
  const pn=$('dpProj').value,keys=Object.keys(dpSelected);if(!keys.length)return err.innerHTML='<div class="error-msg">Select combinations</div>';
  // b5.14: never placeholders on no job — the project list can change under an open grid (a job removed elsewhere).
  if(!pn||!projects.some(p=>p.name===pn))return err.innerHTML='<div class="error-msg">Pick the project again — the project list changed. Nothing was created.</div>';
  const btn=$('dpCreateBtn');btn.disabled=true;btn.textContent='Creating...';const bid='b_'+Date.now();
  try{const rows=[];keys.forEach(k=>{const[lv,ar]=k.split('||');dpSelected[k].splits.forEach((sp,i)=>{
    rows.push({project:pn,level:lv,area:ar,schedule:null,status:sp.date?'Ordered':'Not Ordered',entry_type:'scheduled',our_delivery_date:sp.date||null,split_reference:dpSelected[k].splits.length>1?(sp.label||'Part '+(i+1)):(sp.label||null),order_batch_id:bid})})});
    const{error}=await sb.from('entries').insert(rows);if(error)throw error;
    await auditLog({action:'BULK_CREATE',new_value:`${rows.length} placeholders for ${pn}`});
    dpSelected={};await loadEntries();renderDpGrid();suc.innerHTML=`<div class="success-msg">Created ${rows.length} entries!</div>`;
    // If any of these rows had an Ordered Delivery Date set, offer to notify
    const datedRows=rows.filter(r=>r.our_delivery_date);
    if(datedRows.length){setTimeout(()=>confirmDialog('Notify Aus Reo','You set DBCC requested delivery dates for <b>'+datedRows.length+'</b> '+(datedRows.length===1?'entry':'entries')+'.<br><br>Send notification email?','Send Email','',()=>openOrderCreatedEmail(datedRows,pn)),200)}
  }catch(e){err.innerHTML='<div class="error-msg">'+esc(e.message)+'</div>'}
  btn.disabled=false;btn.textContent='Create Placeholder Entries'}

// The bulk "orders created" email (pure part: orderCreatedEmail). b5.15 (Chris, 5 Nov 2026, a2 / a3): the same greeting,
// count line, price reference, confirm-each-line close and galvanised mark as the cell card's email — NEW ORDERS only.
function orderCreatedEmail(rows,projectName,{supplier,schedulers,priceRef,sender}={}){
  const isBulk=rows.length>1;
  const subject=isBulk
    ? `Orders Created — ${projectName} (${rows.length} entries)`
    : `Order Created — ${projectName} / ${rows[0].level||''} / ${rows[0].area||''}`;
  const lines=rows.map(r=>{const loc=`${r.level||'—'} / ${r.area||'—'}${r.split_reference?' ('+r.split_reference+')':''}`;return `${r.project} / ${loc} — ${fmtDate(r.our_delivery_date)||'TBC'}${galvanisedItem(r)?GAL_LINE:''}`});
  const gal=rows.filter(r=>galvanisedItem(r)).map(r=>`${r.level||'—'} / ${r.area||'—'}${r.split_reference?' ('+r.split_reference+')':''}`);
  const intro=isBulk
    ? `The following DBCC requested delivery dates have been set:`
    : `A DBCC requested delivery date has been set for the following:`;
  const count=emailCount({created:rows,dates:[],cancels:[]});
  const ref=priceRef===undefined?priceRefFor(supplier):priceRef;
  const body=`${greetingFor(schedulers,supplier)}\n\n${emailCountLine(count)}\n\n${intro}\n\nNEW ORDERS — DBCC requested delivery date\n${lines.map(s=>'• '+s).join('\n')}${ref?`\n${ref}`:''}\n\n${emailConfirmLine(true)}${EMAIL_FOOTER_TEXT}\n\nRegards,\n${sender||userName}\nDebono Bros Concreting`;
  return{subject,body,count,gal}}
function openOrderCreatedEmail(rows,projectName){
  const supplier=projectSupplier(projectName);
  const m=orderCreatedEmail(rows,projectName,{supplier,schedulers:schedulersForProject(projectName),sender:userName});
  emailModal(m.subject,m.body,null,'order_created',projectName,{count:m.count,gal:m.gal})}

/* ═══ DELIVERY PROGRAM — the grid from the job's level / area pairs (b5.14, pairs live only) ═══
   Rows = levels, columns = areas, in Master-OPS order (the order rule). A cell is:
     active  — a pair of the job: green; with a count when it already has entries. Click → its cell card.
     retired — a pair Master-OPS took off the job that still has entries: amber with the count — "no longer on this job
               in Master-OPS — move these"; nothing new can be ordered there.
     orphan  — entries on a level / area that was never a pair of the job (only data written around the guard): amber.
     none    — not a pair: grey; a click says "LEVEL / AREA isn't on this job in Master-OPS — add it there in Project
               Setup".
   Entries with no level and area (Ad hoc, waiting for DBCC to place them) are listed under the grid — never dropped.
   "Select several" ticks cells for one card; "Select all green" ticks every pair. The level column and the header row
   stay put while the grid scrolls (.grid-table). Pure parts (gridModel, pairGridHtml) are checked by tests/r2. */
let dpPick={multi:false,ticks:new Set()};
function gridModel(proj,pairs,projEntries){
  const cells=new Map();
  const get=(level,area)=>{const k=cellKey(level,area);let c=cells.get(k);if(!c){c={key:k,level,area,pair:null,entries:[],count:0,state:'none'};cells.set(k,c)}return c};
  for(const p of pairs)get(p.level,p.area).pair=p;
  const unplaced=[];
  for(const e of projEntries){if(blankName(e.level)||blankName(e.area))unplaced.push(e);else get(e.level,e.area).entries.push(e)}
  const shown=[];
  for(const c of cells.values()){
    c.count=c.entries.length;
    c.state=c.pair&&c.pair.status==='active'?'active':c.count?(c.pair?'retired':'orphan'):'none';
    if(c.state!=='none')shown.push(c)}
  // The order rule over the pairs on screen (active + retired that still have entries); names only orphans carry go last.
  const ruled=shown.filter(c=>c.pair).map(c=>c.pair);
  const lv=orderNames(ruled,'level'),ar=orderNames(ruled,'area');
  const extra=(have,field)=>[...new Set(shown.filter(c=>!c.pair).map(c=>c[field]))].filter(n=>!have.includes(n)).sort(byName);
  const levels=[...lv,...extra(lv,'level')],areas=[...ar,...extra(ar,'area')];
  const cell=(level,area)=>cells.get(cellKey(level,area))||{key:cellKey(level,area),level,area,pair:null,entries:[],count:0,state:'none'};
  return{levels,areas,cell,cells:[...cells.values()],unplaced,
    linked:!!(proj&&proj.hubProjectId),hasPairs:pairs.length>0,activeCount:shown.filter(c=>c.state==='active').length}}
function cellTitle(c){
  const where=`${c.level} / ${c.area}`,n=c.count,ents=n+' entr'+(n===1?'y':'ies');
  if(c.state==='active')return n?`${where} — ${ents}. Click to open its card.`:`${where} — on this job. Click to order.`;
  if(c.state==='retired')return `${where} — no longer on this job in Master-OPS — move these (${ents}). Nothing new can be ordered here.`;
  if(c.state==='orphan')return `${where} isn't on this job in Master-OPS — move these (${ents}).`;
  return `${where} isn't on this job in Master-OPS — add it there in Project Setup.`}
// The grid itself (pure). Every name reaches the page escaped, as data attributes — never inside handler code.
function pairGridHtml(m,ticks){
  if(!m.levels.length||!m.areas.length)return '';
  let h='<table class="grid-table pair-grid"><thead><tr><th class="corner-th">Level \\ Area</th>';
  m.areas.forEach(a=>{h+=`<th class="area-th" title="${esc(a)}">${esc(a)}</th>`});
  h+='</tr></thead><tbody>';
  m.levels.forEach(lv=>{
    h+=`<tr><td class="level-td" title="${esc(lv)}">${esc(lv)}</td>`;
    m.areas.forEach(ar=>{
      const c=m.cell(lv,ar),ticked=!!(ticks&&ticks.has(c.key));
      const cls='grid-cell '+(c.state==='active'?'pair'+(c.count?' has-entry':''):c.state==='none'?'not-pair':'retired')+(ticked?' ticked':'');
      h+=`<td><div class="${cls}" data-level="${esc(lv)}" data-area="${esc(ar)}" data-state="${esc(c.state)}" title="${esc(cellTitle(c))}" role="button" tabindex="0">${c.count||''}</div></td>`});
    h+='</tr>'});
  return h+'</tbody></table>'}
function dpProject(){const s=$('dpProj');return s?projects.find(p=>p.name===s.value)||null:null}
function dpModel(proj){return gridModel(proj,pairsOf(proj.id),entries.filter(e=>e.project===proj.name))}
function renderPairProgram(){
  const keep=$('dpProj')?$('dpProj').value:'';
  const legend='<div class="dp-legend"><span><i class="grid-cell pair"></i>On this job — click to order</span><span><i class="grid-cell pair has-entry">2</i>Has orders</span><span><i class="grid-cell retired">1</i>No longer on this job in Master-OPS — move these</span><span><i class="grid-cell not-pair"></i>Not on this job</span></div>';
  $('adminProgram').innerHTML=`<div class="card" style="margin-bottom:20px"><div class="fg"><label>Select Project</label><select id="dpProj" onchange="onDpProjChange()"><option value="">Choose...</option>${projects.map(p=>`<option value="${esc(p.name)}">${esc(p.name)}</option>`).join('')}</select></div></div><div id="dpContent" style="display:none"><div class="card" style="margin-bottom:20px"><div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;flex-wrap:wrap;gap:8px"><div><h3 style="font-size:15px;font-weight:700;color:var(--gray-dk);margin-bottom:2px">Level / Area Grid</h3><p style="font-size:12px;color:var(--muted)">Green cells are this job's level / area pairs from Master-OPS Project Setup. Click one to open its card — order, dates, files, comments, cancel — with one email at the end. Select several to do many at once.</p></div><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn btn-ghost btn-sm" id="dpMultiBtn" onclick="dpToggleMulti()">Select several</button><button class="btn btn-ghost btn-sm" onclick="dpSelectAllGreen()">Select all green</button><button class="btn btn-ghost btn-sm" onclick="dpClearTicks()">Clear</button></div></div>${legend}<div id="dpNotice"></div><div id="dpBanner"></div><div class="grid-wrap" id="dpGridWrap"></div><div id="dpPickBar"></div><div id="dpUnplaced"></div></div></div>`;
  const sel=$('dpProj');keepPick(sel,keep);
  const w=$('dpGridWrap');w.onclick=dpGridClick;w.onkeydown=dpGridKey;
  if(sel.value){$('dpContent').style.display='block';renderPairGrid()}}
function renderPairGrid(){
  const w=$('dpGridWrap');if(!w)return;
  const proj=dpProject();if(!proj){const c=$('dpContent');if(c)c.style.display='none';return}
  const m=dpModel(proj);
  for(const k of [...dpPick.ticks]){const[l,a]=JSON.parse(k);if(m.cell(l,a).state==='none')dpPick.ticks.delete(k)}   // a pair that left can't stay ticked
  $('dpNotice').innerHTML=dpNoticeHtml(m);
  w.innerHTML=pairGridHtml(m,dpPick.ticks);
  $('dpPickBar').innerHTML=dpPickBarHtml();
  $('dpUnplaced').innerHTML=dpUnplacedHtml(m);
  const b=$('dpMultiBtn');if(b){b.classList.toggle('active',dpPick.multi);b.textContent=dpPick.multi?'✓ Selecting several':'Select several'}}
function dpNoticeHtml(m){
  if(m.activeCount)return '';
  if(!m.linked&&!m.hasPairs)return '<div class="warn-msg" style="margin:0 0 10px"><b>Not linked to Master-OPS yet — nothing can be ordered.</b> This job\'s levels and areas come from Master-OPS once it is linked (the new-job checklist\'s “REO add + link” step).</div>';
  return '<div class="warn-msg" style="margin:0 0 10px"><b>No levels or areas from Master-OPS on this job yet — nothing can be ordered.</b> They come from Master-OPS Project Setup.</div>'}
function dpPickBarHtml(){
  if(!dpPick.multi)return '';
  const n=dpPick.ticks.size;
  return `<div class="dp-pickbar"><span>${n?`<b>${n}</b> cell${n===1?'':'s'} ticked`:'Tick the cells you want, then open one card for all of them.'}</span>${n?'<button class="btn btn-sm" onclick="dpOpenTicked()" style="width:auto;margin:0">Open card</button>':''}</div>`}
function dpUnplacedHtml(m){
  const n=m.unplaced.length;if(!n)return '';
  const rows=m.unplaced.map(e=>`<li><span class="cc-sched">${esc(e.schedule||'(no schedule)')}</span> ${getStatusPill(e.status,e.entry_type,e.on_hold,isUnplaced(e))} <span class="dp-un-meta">${esc(fmtDate(e.entry_date)||'')}${!isUnplaced(e)?' — only one of level / area is set':''}</span> <button class="action-btn view" onclick="showDetail(${e.id})">View</button></li>`).join('');
  return `<details class="dp-unplaced"><summary>${n} entr${n===1?'y':'ies'} on this job ${n===1?'has':'have'} no level / area yet — Ad hoc items are placed by DBCC in Master-OPS</summary><ul>${rows}</ul></details>`}
function dpGridClick(ev){const el=ev.target&&ev.target.closest?ev.target.closest('.grid-cell[data-level]'):null;if(el)dpCellPress(el.getAttribute('data-level'),el.getAttribute('data-area'))}
function dpGridKey(ev){if(ev.key!=='Enter'&&ev.key!==' ')return;const el=ev.target&&ev.target.closest?ev.target.closest('.grid-cell[data-level]'):null;if(!el)return;ev.preventDefault();dpCellPress(el.getAttribute('data-level'),el.getAttribute('data-area'))}
// A cell pressed: grey → the banner; otherwise its card (or, while selecting several, a tick).
function dpCellPress(level,area){
  const proj=dpProject();if(!proj)return;
  const c=dpModel(proj).cell(level,area);
  if(c.state==='none'){dpShowBanner(level,area);return}
  dpHideBanner();
  if(dpPick.multi){if(dpPick.ticks.has(c.key))dpPick.ticks.delete(c.key);else dpPick.ticks.add(c.key);renderPairGrid();return}
  openCellCard([{level,area}])}
function dpShowBanner(level,area){const b=$('dpBanner');if(b)b.innerHTML=`<div class="warn-msg dp-banner"><span><b>${esc(level)} / ${esc(area)}</b> isn't on this job in Master-OPS — add it there in Project Setup.</span><button class="modal-close" onclick="dpHideBanner()" title="Close">&times;</button></div>`}
function dpHideBanner(){const b=$('dpBanner');if(b)b.innerHTML=''}
function dpToggleMulti(){dpPick.multi=!dpPick.multi;if(!dpPick.multi)dpPick.ticks.clear();renderPairGrid()}
function dpSelectAllGreen(){const proj=dpProject();if(!proj)return;dpPick.multi=true;for(const c of dpModel(proj).cells)if(c.state==='active')dpPick.ticks.add(c.key);renderPairGrid()}
function dpClearTicks(){dpPick.ticks.clear();renderPairGrid()}
function dpOpenTicked(){const cells=[...dpPick.ticks].map(k=>{const[level,area]=JSON.parse(k);return{level,area}});if(cells.length)openCellCard(cells)}

/* ═══ THE CELL CARD (b5.14 — pairs live, DBCC only: never for a supplier or crew login) ═══
   One card for the cells clicked or ticked. A section per cell: its entries — schedule, the orange split reference,
   status, DBCC requested date, production date, files, comments — with, on each: change the DBCC requested date,
   attach a schedule / markup, add a comment, cancel (a reason is needed: the dashboard's cancel dialog and comment
   column). Each of those saves on its own press; a refused one says why where it happened and is listed in the card.
   Order: new placeholders per green cell (split labels; one DBCC requested date for all, or one each).
   "Create + email" makes the placeholders, then opens ONE email (the existing email dialog, to the job's schedulers)
   built from everything saved in the card: new orders with a date, DBCC requested dates changed (old → new),
   cancellations with their reasons, and the reference files ticked. Anything that failed to save is left out and
   listed. The card keeps its own job — it never reads the page's project select again, and refuses an empty one.
   Hold, reinstate and date mismatches stay on the Dashboard. */
let cellCard=null;
function openCellCard(cells){
  if(!pairsLive||!isDbcc())return;
  const proj=dpProject();if(!proj)return;
  const m=dpModel(proj),seen=new Set(),list=[];
  for(const c of cells||[]){const x=m.cell(c.level,c.area);if(x.state==='none'||seen.has(x.key))continue;seen.add(x.key);list.push(x)}
  if(!list.length)return;
  const li=new Map(m.levels.map((l,i)=>[l,i])),ai=new Map(m.areas.map((a,i)=>[a,i]));
  list.sort((x,y)=>(li.get(x.level)-li.get(y.level))||(ai.get(x.area)-ai.get(y.area)));
  const orders={};for(const x of list)if(x.state==='active'&&!x.count)orders[x.key]=[{label:'',date:''}];   // an empty green cell: one placeholder ready
  cellCard={project:proj.name,supplier:proj.supplier||'Aus Reo',cells:list.map(x=>({level:x.level,area:x.area,key:x.key})),orders,dateMode:'all',allDate:'',
    log:{created:[],dates:[],cancels:[]},failed:[],files:new Set(),dateDraft:{},dateBase:{},notes:{},open:new Set(list.length<=4?list.map(x=>x.key):[]),msg:'',stale:false,
    busy:false,saving:new Set(),   // busy: "Create + email" is running; saving: the entries whose date is being saved
    lost:{}};   // saves whose answer never came back ('date:'+id / 'cell:'+key): the next press looks before it writes
  renderCellCard();$('cellCardOv').classList.add('show')}
function ccModel(){const cc=cellCard,proj=cc&&cc.project?projects.find(p=>p.name===cc.project):null;return proj?dpModel(proj):null}
function ccLoc(r){return `${r.level||'—'} / ${r.area||'—'}${r.split?' ('+r.split+')':''}`}
function renderCellCard(){
  const cc=cellCard,box=$('cellCardModal');if(!cc||!box)return;
  cc.stale=false;
  const n=cc.cells.length;
  box.innerHTML=`<h3><span>${esc(cc.project)} <span class="cc-sub">${n} level / area cell${n===1?'':'s'} · ${esc(cc.supplier)}</span></span><button class="modal-close" onclick="ccClose()">&times;</button></h3><div id="ccCells">${ccCellsHtml()}</div><div id="ccOrder">${ccOrderHtml()}</div><div id="ccSend">${ccSendHtml()}</div>`}
function ccRefresh(){const box=$('cellCardModal'),s=box?box.scrollTop:0;renderCellCard();if(box)box.scrollTop=s}
// Entries changed elsewhere (realtime): redraw — but never under someone working in the card; then once they leave it.
function ccRenderSoft(){
  const cc=cellCard,box=$('cellCardModal');if(!cc||!box)return;
  const a=document.activeElement;
  if(a&&a!==box&&box.contains&&box.contains(a)){
    if(!cc.stale){cc.stale=true;
      const later=ev=>{if(box.contains(ev.relatedTarget))return;box.removeEventListener('focusout',later);setTimeout(()=>{if(cellCard&&cellCard.stale)ccRenderSoft()},0)};
      box.addEventListener('focusout',later)}
    return}
  ccRefresh()}
function ccCellsHtml(){
  const cc=cellCard,m=ccModel();
  if(!m)return '<div class="error-msg">This job is no longer in the list — close the card and refresh. Nothing can be saved from it.</div>';
  return cc.cells.map(c=>{
    const x=m.cell(c.level,c.area),where=`${esc(c.level)} / ${esc(c.area)}`;
    const badge=x.state==='active'?'<span class="cc-badge ok">On this job</span>':x.state==='none'?'<span class="cc-badge off">Not on this job in Master-OPS</span>':'<span class="cc-badge warn">No longer on this job in Master-OPS</span>';
    const warn=x.state==='retired'||x.state==='orphan'?`<div class="warn-msg cc-warn">${where} is no longer on this job in Master-OPS — move these entries to a level / area that is (Move…). Nothing new can be ordered here.</div>`
      :x.state==='none'?`<div class="warn-msg cc-warn">${where} isn't on this job in Master-OPS any more — nothing can be ordered here.</div>`:'';
    const es=x.entries.slice().sort(svSort);
    const rows=es.length?`<div class="cc-scroll"><table class="cc-table"><thead><tr><th>Schedule</th><th>Status</th><th>DBCC requested delivery</th><th>Production delivery</th><th>Files</th><th>Comments</th><th></th></tr></thead><tbody>${es.map(e=>ccEntryRowHtml(e,x.state)).join('')}</tbody></table></div>`:'<p class="cc-none">No entries here yet.</p>';
    const files=projectFilesFor(cc.project,c.level,c.area,{scope:'row'}).filter(f=>f.scope==='level_area');
    const fh=files.length?`<div class="cc-files"><span>Reference files for this level / area — tick to put the link in the email:</span>${files.map(ccFileTickHtml).join('')}</div>`:'';
    return `<details class="cc-cell"${cc.open.has(c.key)?' open':''} data-key="${esc(c.key)}" ontoggle="ccToggleOpen(this)"><summary><span class="cc-where">${where}</span>${badge}<span class="cc-count">${es.length} entr${es.length===1?'y':'ies'}</span></summary>${warn}${rows}${fh}</details>`}).join('')}
function ccToggleOpen(el){const cc=cellCard;if(!cc||!el)return;const k=el.getAttribute('data-key');if(el.open)cc.open.add(k);else cc.open.delete(k)}
function ccFileTickHtml(f){return `<label class="cc-file"><input type="checkbox" onchange="ccTickFile(${f.id},this.checked)"${cellCard&&cellCard.files.has(f.id)?' checked':''}> <a ${fileLinkAttrs(f.file_url)}>${esc(f.label)}</a></label>`}
function ccEntryRowHtml(e,state){
  const cc=cellCard,done=e.status==='Cancelled',mm=hasMismatch(e);
  const mp=parseMarkups(e.markup_plans);
  const own=e.our_delivery_date||'',draft=Object.prototype.hasOwnProperty.call(cc.dateDraft,e.id)?cc.dateDraft[e.id]:own;
  const canDate=!done&&e.status!=='Delivered',saving=cc.saving.has(e.id);   // saving: read-only, "Saving…", whatever redraws the card
  const lost=!!cc.lost['date:'+e.id];   // an answer that never came back: Save stays pressable to settle it, even with the date shown
  const sched=`<span class="cc-sched">${e.schedule?esc(e.schedule):'—'}</span>${e.split_reference?` <span class="cc-split">(${esc(e.split_reference)})</span>`:''}`;
  const date=canDate?`<div class="cc-daterow"><input type="date" class="cc-date" id="ccDate_${e.id}" value="${esc(draft)}" oninput="ccDateDraft(${e.id},this.value)"${saving?' readonly':''}><button class="action-btn cc-save" id="ccDateBtn_${e.id}" onclick="ccSaveDate(${e.id})"${saving||(draft===own&&!lost)?' disabled':''}>${saving?'Saving…':'Save date'}</button></div>`:`<span>${fmtDate(own)||'—'}</span>`;
  const note=cc.notes[e.id]?`<div class="cc-msg">${cc.notes[e.id]}</div>`:'';
  const prod=`${fmtDate(e.supplier_delivery_date)||'—'}${mm?' <span class="mismatch-icon" title="The two dates differ — handled on the Dashboard">⚠️</span>':''}`;
  const sfile=e.file_url?`<a class="att-link" ${fileLinkAttrs(e.file_url)}>📄 ${esc((e.file_name||'Schedule').slice(0,18))}</a>`:(done?'':`<button class="action-btn" onclick="uploadScheduleFile(${e.id})" title="Attach the schedule">+ Schedule</button>`);
  const mk=(mp.length?`<button class="att-link markup-link" onclick="viewMarkups(${e.id})" title="Markup plans">📐 ${mp.length}</button>`:'')+(done?'':`<button class="action-btn" onclick="uploadMarkup(${e.id})" title="Attach a markup plan" style="color:var(--info)">+📐</button>`);
  const cmts=parseChunks(e.dbcc_comment),scmts=parseChunks(e.aus_reo_comment);
  const cm=`<div class="cc-cmt" title="${esc(chunksToPlain(cmts))}">DBCC: ${chunksToCell(cmts)}</div><div class="cc-cmt" title="${esc(chunksToPlain(scmts))}">${esc(projectSupplier(e.project))}: ${chunksToCell(scmts)}</div><button class="action-btn" onclick="editChunkComment(${e.id},'dbcc')">+ Comment</button>`;
  const act=(done?`<span class="cc-reason">${esc(e.cancel_reason?'Cancelled: '+e.cancel_reason:'Cancelled')}</span>`:e.status!=='Delivered'?`<button class="action-btn cancel" onclick="cancelEntry(${e.id},true)" title="Cancel this order — a reason is needed">✗ Cancel</button>`:'')
    +(state!=='active'?` <button class="action-btn" onclick="openEditEntry(${e.id})" title="Move it to a level / area that is on this job">Move…</button>`:'');
  return `<tr class="${done?'cc-done':''}"><td>${sched}</td><td>${getStatusPill(e.status,e.entry_type,e.on_hold,isUnplaced(e))}</td><td>${date}${note}</td><td>${prod}</td><td>${sfile} ${mk}</td><td>${cm}</td><td>${act}</td></tr>`}
function ccOrderHtml(){
  const cc=cellCard,m=ccModel();if(!m)return '';
  const act=cc.cells.map(c=>m.cell(c.level,c.area)).filter(x=>x.state==='active');
  if(!act.length)return '<div class="cc-order"><h4>Order</h4><p class="cc-none">Nothing can be ordered here — no longer on this job in Master-OPS.</p></div>';
  // While "Create + email" runs nothing here can change: a label typed into a placeholder being made would be lost.
  const run=cc.busy?' disabled':'';
  let h=`<div class="cc-order"><h4>Order — new placeholders</h4><div class="cc-datemode"><label><input type="radio" name="ccDateMode"${cc.dateMode==='all'?' checked':''} onchange="ccSetDateMode('all')"${run}> One DBCC requested delivery date for all:</label><input type="date" id="ccAllDate" value="${esc(cc.allDate)}" oninput="ccSetAllDate(this.value)"${cc.dateMode==='all'&&!cc.busy?'':' disabled'}><label><input type="radio" name="ccDateMode"${cc.dateMode==='each'?' checked':''} onchange="ccSetDateMode('each')"${run}> A date for each placeholder</label></div>`;
  for(const x of act){
    const list=cc.orders[x.key]||[],lock=ccOrdersLocked(cc,x.key),ro=lock?' readonly':'',off=lock?' disabled':'';
    h+=`<div class="sel-item"><div class="sel-item-header"><div class="sel-item-title">${esc(x.level)} / ${esc(x.area)}${x.count?` <span style="font-size:11px;color:var(--accent-dk);font-weight:600">(adding to ${x.count} existing)</span>`:''}</div><div class="sel-item-controls"><button onclick="ccAddOrder(${jsArg(x.key)})" title="Add a placeholder"${off}>+</button></div></div>`;
    if(cc.lost['cell:'+x.key])h+=`<div class="cc-msg cc-err">${esc(CC_LOST_CELL_NOTE)}</div>`;
    list.forEach((sp,i)=>{
      const ph=x.count>0?'Part '+(x.count+i+1)+' (recommended)':(list.length>1?'Part '+(i+1):'No split');
      const d=cc.dateMode==='each'?`<input type="date" value="${esc(sp.date)}" oninput="ccSetOrder(${jsArg(x.key)},${i},'date',this.value)"${ro}>`:`<span class="cc-alldate">${cc.allDate?fmtDate(cc.allDate):'no date'}</span>`;
      h+=`<div class="split-row"><input type="text" value="${esc(sp.label)}" placeholder="${esc(ph)}" oninput="ccSetOrder(${jsArg(x.key)},${i},'label',this.value)"${ro}>${d}<button class="remove-split" onclick="ccRemoveOrder(${jsArg(x.key)},${i})" title="Remove this placeholder"${off}>×</button></div>`});
    if(!list.length)h+='<div class="cc-none">No new placeholder — press + to order one here.</div>';
    h+='</div>'}
  return h+'</div>'}
function ccSendHtml(){
  const cc=cellCard,m=ccModel();
  const plan=m?ccPlanRows(cc.cells.map(c=>c.key),cc.orders,k=>{const[l,a]=JSON.parse(k);return m.cell(l,a)},cc.dateMode,cc.allDate):{groups:[],refused:[]};
  const rows=plan.groups.flatMap(g=>g.rows),dated=rows.filter(r=>r.our_delivery_date).length;
  const L=cellCardLines(cc.log),saved=L.created.length+L.dates.length+L.cancels.length;
  // Where the To comes from, said as it is: the job's own scheduler(s), else the default contact of the job's supplier,
  // else none (the email then opens with To empty, which sendEmail refuses until an address is typed).
  const rc=recipientsFor(cc.project),to=rc.to,sup=esc(rc.supplier||cc.supplier);
  const toLine=rc.from==='schedulers'?`<p class="cc-to">To the job's scheduler${to.includes(',')?'s':''}: <b>${esc(to)}</b></p>`
    :rc.from==='default'?`<p class="cc-to warn-msg">No scheduler is set for this job (Admin → Projects → Schedulers), so it goes to the default ${sup} contact: <b>${esc(to)}</b></p>`
    :`<p class="cc-to warn-msg">No ${sup} address is saved for this job — set its schedulers (Admin → Projects → Schedulers), or type the address in the email.</p>`;
  const pf=projectFilesFor(cc.project,null,null,{scope:'project'});
  const li=a=>a.map(s=>`<li>${esc(s)}</li>`).join('');
  let h=`<div class="cc-send"><h4>One email to ${esc(cc.supplier)}</h4>${toLine}`;
  if(pf.length)h+=`<div class="cc-files"><span>Project-wide reference files — tick to put the link in the email:</span>${pf.map(ccFileTickHtml).join('')}</div>`;
  h+='<ul class="cc-sum">';
  h+=rows.length?`<li><b>${rows.length}</b> new placeholder${rows.length===1?'':'s'} to create — ${dated} with a DBCC requested date go in the email${rows.length-dated?`, ${rows.length-dated} without one don't (Not Ordered)`:''}</li>`:'<li>No new placeholders to create</li>';
  if(saved)h+=`<li>Saved in this card — goes in the email:<ul>${li(L.created.map(s=>'New: '+s))}${li(L.dates.map(s=>'Date: '+s))}${li(L.cancels.map(s=>'Cancelled: '+s))}</ul>${L.gal.length?`<div class="warn-msg cc-gal">${L.gal.map(n=>esc(galWarning(n))).join('<br>')}</div>`:''}</li>`;   // b5.15: Q7's rule for orders, for the sender
  const nf=ccTickedFiles().length;if(nf)h+=`<li><b>${nf}</b> reference file${nf===1?'':'s'} ticked</li>`;
  h+='</ul>';
  if(cc.failed.length)h+=`<div class="error-msg cc-failed"><b>Not saved — left out of the email:</b><ul>${cc.failed.map(f=>`<li>${esc(f.what)} — ${esc(f.words)}</li>`).join('')}</ul></div>`;
  if(cc.msg)h+=cc.msg;
  // While anything in the card is saving the button reads "Saving…" — whatever redraws the card meanwhile (a typed
  // label, a ticked file, a realtime refresh) — so it can't run twice, and the email waits for a date being saved.
  const busy=ccSaving(cc),label=busy?'Saving…':rows.length?`Create ${rows.length} + email`:'Email the changes',can=!busy&&(rows.length>0||saved>0);
  h+=`<p class="cc-note">Hold, reinstate and date mismatches stay on the Dashboard.</p><div class="cc-actions"><button class="btn btn-sec btn-sm" onclick="ccClose()" style="width:auto;margin:0">Close</button><button class="btn btn-sm" id="ccSendBtn" onclick="ccCreateAndEmail()" style="width:auto;margin:0"${can?'':' disabled'}>${esc(label)}</button></div></div>`;
  return h}
function ccRefreshOrder(){const o=$('ccOrder');if(o)o.innerHTML=ccOrderHtml();ccRefreshSend()}
function ccRefreshSend(){const s=$('ccSend');if(s)s.innerHTML=ccSendHtml()}
// The Order section can't change while "Create + email" runs (its boxes are drawn read-only, and these refuse too) —
// nor can a cell whose last try lost its answer: its next try must be the same placeholders, so a look that finds the
// first try's rows settles them exactly (nothing typed since is taken off as "made").
function ccOrdersLocked(cc,key){return !!(cc&&(cc.busy||cc.lost['cell:'+key]))}
function ccAddOrder(key){const cc=cellCard;if(!cc||ccOrdersLocked(cc,key))return;const list=cc.orders[key]||(cc.orders[key]=[]),n=list.length;
  if(n===1&&!list[0].label)list[0].label='Part 1';   // as the b5.13 grid: a second one turns the pair into Part 1, Part 2
  list.push({label:n?'Part '+(n+1):'',date:cc.dateMode==='each'?cc.allDate:''});ccRefreshOrder()}
function ccRemoveOrder(key,i){const cc=cellCard;if(!cc||!cc.orders[key]||ccOrdersLocked(cc,key))return;cc.orders[key].splice(i,1);if(!cc.orders[key].length)delete cc.orders[key];ccRefreshOrder()}
function ccSetOrder(key,i,field,v){const cc=cellCard,s=cc&&cc.orders[key]&&cc.orders[key][i];if(s&&(field==='label'||field==='date')&&!ccOrdersLocked(cc,key)){s[field]=v;ccRefreshSend()}}
function ccSetDateMode(mode){const cc=cellCard;if(!cc||cc.busy||(mode!=='all'&&mode!=='each'))return;
  if(mode==='each'&&cc.dateMode!=='each')for(const l of Object.values(cc.orders))for(const s of l)if(!s.date)s.date=cc.allDate;
  cc.dateMode=mode;ccRefreshOrder()}
function ccSetAllDate(v){const cc=cellCard;if(!cc||cc.busy)return;cc.allDate=v;document.querySelectorAll('#ccOrder .cc-alldate').forEach(x=>{x.textContent=v?fmtDate(v):'no date'});ccRefreshSend()}
function ccTickFile(id,on){const cc=cellCard;if(!cc)return;if(on)cc.files.add(id);else cc.files.delete(id);ccRefreshSend()}
function ccTickedFiles(){const cc=cellCard;if(!cc)return[];return projectFiles.filter(f=>cc.files.has(f.id)&&f.project_name===cc.project).map(f=>({id:f.id,label:f.label,url:f.file_url}))}
// A save in the card that didn't land is listed under "Not saved — left out of the email", one line per thing — `key`
// names it ('cell:' + a cell's key for its new placeholders, 'date:' / 'cancel:' + an entry id). A retry that fails again
// replaces its line (listed once, with the latest words); one that lands takes the line off — it is in the email now.
function ccNoteFailure(what,words,key){const cc=cellCard;if(!cc)return;ccAddFailure(cc,what,words,key);ccRefreshSend()}
function ccAddFailure(cc,what,words,key){const k=key==null?what:key;cc.failed=cc.failed.filter(f=>f.key!==k);cc.failed.push({what,words,key:k})}
function ccClearFailure(cc,key){cc.failed=cc.failed.filter(f=>f.key!==key)}
// Something in the card is being saved: "Create + email" running, or an entry's date.
function ccSaving(cc){return !!(cc&&(cc.busy||(cc.saving&&cc.saving.size)))}
const CC_STILL_SAVING='<div class="warn-msg">Still saving — close the card once it has finished.</div>';
// A save whose answer never came back (the connection dropped after the request left): the database may have saved
// it. The card says so, keeps the try on record (cc.lost), and the next press reads the database first — a date that is
// already there is counted as saved (history, email); placeholders already made are counted as made, never made twice.
const CC_LOST_DATE="the connection dropped before the database answered, so the card can't tell if it was saved. Press Save date again once you're back online — it looks first, and never saves it twice.";
const CC_LOST_CELL="the connection dropped before the database answered, so the card can't tell if they were made. Press the button again once you're back online — it looks first, and never makes them twice.";
const CC_LOST_CELL_NOTE="The connection dropped before the database answered — these may already be made. Press the button below again: it looks first, so they are never made twice. They can't be changed until then.";
// One entry's date and status straight from the database: the row; null when it is gone; undefined when it can't be read.
async function ccReadDate(id){
  try{const{data,error}=await sb.from('entries').select('id,our_delivery_date,status').eq('id',id).maybeSingle();return error?undefined:(data||null)}
  catch(_){return undefined}}
// A cell's rows from one try, found by its batch: the rows ([] when none); undefined when they can't be read.
async function ccLookCell(cc,c,bid){
  try{const{data,error}=await sb.from('entries').select('id,level,area,split_reference,our_delivery_date,status').eq('order_batch_id',bid).eq('project',cc.project).eq('level',c.level).eq('area',c.area);
    return error?undefined:(data||[])}
  catch(_){return undefined}}
// After a save: the page's entries again. A lost connection here leaves the list as it was (the save itself has
// already said what happened) instead of stopping the card part-way.
async function ccReload(){try{await loadEntries()}catch(e){console.warn('[REO] entries reload failed:',e&&e.message)}renderDash()}
// A run's own placeholders leave the card once made (or refused for good); anything else on the cell stays.
function ccTakeOrders(cc,key,mine){const left=(cc.orders[key]||[]).filter(sp=>!(mine||[]).includes(sp));if(left.length)cc.orders[key]=left;else delete cc.orders[key]}
function ccLogMade(cc,rows){for(const r of rows)cc.log.created.push({id:r.id,level:r.level,area:r.area,split:r.split_reference||null,date:r.our_delivery_date||null})}
// The rows the Order section will insert (pure): per green cell, one row per placeholder — the b5.13 grid's rule for
// split labels (one placeholder: its label or none; several: their labels, else Part 1, Part 2 …) and the date mode.
// A cell that is no longer an active pair is refused, never moved somewhere else.
function ccPlanRows(keys,orders,cellOf,dateMode,allDate){
  const groups=[],refused=[];
  for(const key of keys){
    const list=orders[key];if(!list||!list.length)continue;
    const x=cellOf(key),[lv,ar]=JSON.parse(key);
    if(!x||x.state!=='active'){refused.push({key,level:lv,area:ar,n:list.length,words:`${lv} / ${ar} is no longer on this job in Master-OPS — nothing was created there.`});continue}
    groups.push({key,level:x.level,area:x.area,rows:list.map((sp,i)=>{
      const date=(dateMode==='all'?allDate:sp.date)||null,label=String(sp.label||'').trim();
      return{level:x.level,area:x.area,schedule:null,status:date?'Ordered':'Not Ordered',entry_type:'scheduled',our_delivery_date:date,
        split_reference:list.length>1?(label||'Part '+(i+1)):(label||null)}})})}
  return{groups,refused}}
// What the card has saved and not emailed yet (pure, on the card's log). A requested-date change on a placeholder this
// card made (not emailed yet) just moves its date; one made twice keeps its first "old"; a change back to where it
// started drops out. A cancellation replaces any date change of the same entry, and cancelling a placeholder this card
// made before its email went means the supplier never hears of it.
function ccLogDate(log,e,oldD,newD){
  const c=log.created.find(r=>r.id===e.id);if(c){c.date=newD||null;return}
  const i=log.dates.findIndex(r=>r.id===e.id);
  if(i>=0){const r=log.dates[i];r.new=newD||'';if((r.old||'')===r.new)log.dates.splice(i,1);return}
  log.dates.push({id:e.id,level:e.level,area:e.area,split:e.split_reference||null,schedule:e.schedule||null,old:oldD||'',new:newD||''})}
function ccLogCancel(log,e,reason){
  const i=log.created.findIndex(r=>r.id===e.id);if(i>=0){log.created.splice(i,1);return}
  log.dates=log.dates.filter(r=>r.id!==e.id);
  log.cancels.push({id:e.id,level:e.level,area:e.area,split:e.split_reference||null,schedule:e.schedule||null,reason})}
function ccAfterCancel(e,reason){const cc=cellCard;if(!cc||e.project!==cc.project)return;ccLogCancel(cc.log,e,reason);
  delete cc.notes[e.id];delete cc.dateDraft[e.id];if(cc.dateBase)delete cc.dateBase[e.id];delete cc.lost['date:'+e.id];   // a date note, draft or unanswered date save before it no longer holds
  ccClearFailure(cc,'cancel:'+e.id);ccClearFailure(cc,'date:'+e.id)}   // cancelled: an earlier refusal of either no longer matters
// The email's lines (pure) — the same lines the card shows under "Saved in this card".
// b5.15: a galvanised new order (galvanisedItem) carries GAL_LINE for the supplier; `gal` lists those items' names for the
// sender's warning (never in the body).
function cellCardLines(log){
  const sch=r=>r.schedule?' · '+r.schedule:'';
  const made=(log.created||[]).filter(r=>r.date);
  return{created:made.map(r=>`${ccLoc(r)} — ${fmtDate(r.date)}${galvanisedItem(r,r.note)?GAL_LINE:''}`),
    gal:made.filter(r=>galvanisedItem(r,r.note)).map(r=>ccLoc(r)),
    dates:(log.dates||[]).map(r=>`${ccLoc(r)}${sch(r)} — ${fmtDate(r.old)||'not set'} → ${fmtDate(r.new)||'not set'}`),
    cancels:(log.cancels||[]).map(r=>`${ccLoc(r)}${sch(r)} — reason: ${r.reason}`)}}
// b5.15 — the order count, for the top of the email body (Chris, 5 Nov 2026, a2: "so the supplier can confirm they got
// every line") and the copy-across panel (pure). n = every line; words = "3 orders: 2 new, 1 date change, 1 cancelled".
function emailCount(L){
  const n=L.created.length+L.dates.length+L.cancels.length;
  const parts=[L.created.length&&`${L.created.length} new`,L.dates.length&&`${L.dates.length} date change${L.dates.length===1?'':'s'}`,L.cancels.length&&`${L.cancels.length} cancelled`].filter(Boolean).join(', ');
  return{n,parts,words:`${n} order${n===1?'':'s'}: ${parts}`}}
function emailCountLine(c){return `This email covers ${c.words} — please confirm you have every line.`}
// b5.15 — the fixed lines every order email ends its sections with (Chris, 5 Nov 2026, a3-3 and the price reference).
const EMAIL_CONFIRM_EACH='Please reply confirming each line above (one line per order)';
function emailConfirmLine(dated){return `${EMAIL_CONFIRM_EACH}${dated?', and your production delivery dates':''}.`}
// The card's one email (pure): to the job's supplier, from everything saved in the card; the ticked reference files as
// links (only links on the REO file store). null when there is nothing to tell the supplier.
// b5.15 (Chris, 5 Nov 2026, a2 / a3): the greeting names the scheduler(s) (greetingFor), the count line comes first, the
// sections run CANCELLED → DATE CHANGED → NEW ORDERS, the price reference sits under NEW ORDERS, and the close asks
// for a reply per line. Returns {subject, body, count, gal}.
function cellCardEmail({project,supplier,log,files,sender,schedulers,priceRef}){
  const L=cellCardLines(log);
  if(!L.created.length&&!L.dates.length&&!L.cancels.length)return null;
  const parts=[],bul=a=>a.map(s=>'• '+s).join('\n');
  if(L.cancels.length)parts.push('CANCELLED\n'+bul(L.cancels));
  if(L.dates.length)parts.push('DBCC REQUESTED DELIVERY DATE CHANGED\n'+bul(L.dates));
  const ref=priceRef===undefined?priceRefFor(supplier):priceRef;
  if(L.created.length)parts.push('NEW ORDERS — DBCC requested delivery date\n'+bul(L.created)+(ref?`\n${ref}`:''));
  const links=(files||[]).map(f=>({label:f.label,url:safeUrl(f.url)})).filter(f=>f.url);
  const count=emailCount(L);
  let body=`${greetingFor(schedulers,supplier)}\n\n${emailCountLine(count)}\n\nThe following changes have been made to our REO orders for ${project}:\n\n${parts.join('\n\n')}`;
  if(links.length)body+='\n\n─── Reference documents ───\n'+links.map(f=>`• ${f.label}: ${f.url}`).join('\n');
  body+=`\n\n${emailConfirmLine(L.created.length||L.dates.length)}${EMAIL_FOOTER_TEXT}\n\nRegards,\n${sender}\nDebono Bros Concreting`;
  return{subject:`REO orders — ${project} (${count.parts})`,body,count,gal:L.gal}}
// The first keystroke in a date box also notes the date the person started from (dateBase): Save checks it still holds.
function ccDateDraft(id,v){const cc=cellCard;if(!cc||cc.saving.has(id))return;const e=entries.find(x=>x.id===id),b=$('ccDateBtn_'+id);
  const base=cc.dateBase||(cc.dateBase={});if(!Object.prototype.hasOwnProperty.call(base,id))base[id]=e?(e.our_delivery_date||''):'';
  cc.dateDraft[id]=v;if(b)b.disabled=!e||(v===(e.our_delivery_date||'')&&!cc.lost['date:'+id])}
// A DBCC requested date changed in the card: today's rules (Not Ordered → Ordered; a differing production date flags the
// mismatch again), saved only while the date and status are still what the card showed; history after the write. A date
// someone else saved while this one was being typed (the row keeps showing the typed date, so the change can't be seen)
// is never written over: Save says what it is now and saves nothing; the next press saves. One save of an entry's date
// at a time: while it runs the box is read-only and its button reads "Saving…", whatever redraws the card.
// An answer lost on the way back (the connection dropped) is never taken as "not saved" on its own: the card reads the
// row first, and a press after one that went unanswered settles it before writing anything (CC_LOST_DATE).
async function ccSaveDate(id){
  const cc=cellCard;if(!cc||!isDbcc()||cc.saving.has(id))return;
  const e=entries.find(x=>x.id===id),key='date:'+id;
  if(!e||e.project!==cc.project){cc.notes[id]='<span class="cc-err">This entry is no longer on this job — refresh.</span>';ccRefresh();return}
  const inp=$('ccDate_'+id),v=inp?inp.value:(cc.dateDraft[id]??''),old=e.our_delivery_date||'';
  const base=cc.dateBase||(cc.dateBase={}),from=Object.prototype.hasOwnProperty.call(base,id)?base[id]:old;
  const what=`DBCC requested date for ${ccLoc({level:e.level,area:e.area,split:e.split_reference})}${e.schedule?' · '+e.schedule:''}`;
  if(!cc.lost[key]){
    if(v===old){   // nothing to save: what is typed is what is there
      delete cc.dateDraft[id];delete base[id];if(/cc-err/.test(cc.notes[id]||''))delete cc.notes[id];ccClearFailure(cc,key);ccRefresh();return}
    if(from!==old){
      base[id]=old;   // the next press starts from the date that is there now
      const words=`the DBCC requested date changed meanwhile — it is now ${fmtDate(old)||'not set'}. Check it and press Save date again.`;
      cc.notes[id]=`<span class="cc-err">Not saved — ${esc(words)}</span>`;ccAddFailure(cc,what,words,key);ccRefresh();return}}
  cc.saving.add(id);if(inp)inp.readOnly=true;
  const btn=$('ccDateBtn_'+id);if(btn){btn.disabled=true;btn.textContent='Saving…'}
  ccRefreshSend();   // the email waits for it
  try{
    if(cc.lost[key])await ccSettleLostDate(cc,e,id,v,what);
    else await ccWriteDate(cc,e,id,v,old,what);
    await ccReload()}
  finally{cc.saving.delete(id);if(cc.msg===CC_STILL_SAVING&&!ccSaving(cc))cc.msg=''}
  ccRefresh()}
// The write itself, guarded by the date and status the card showed (`e`, or the row as just read).
async function ccWriteDate(cc,e,id,v,old,what){
  const key='date:'+id;
  const{patch}=editPatch(e,{our_delivery_date:old},{our_delivery_date:v},false);
  const tried={old,v,status:e.status??null,newStatus:patch.status||null};
  const no=await writeEntry(id,patch,{our_delivery_date:e.our_delivery_date??null,status:e.status??null});
  if(!no)return ccDateLanded(cc,e,id,tried,v,false);
  if(no!==NET_WORDS){cc.notes[id]=`<span class="cc-err">Not saved — ${esc(no)}</span>`;ccAddFailure(cc,what,no,key);return}
  // No answer: the database may have saved it before the connection dropped. Read the row before saying anything.
  const now=await ccReadDate(id);
  if(now&&(now.our_delivery_date||'')===v)return ccDateLanded(cc,e,id,tried,v,true);
  if(now===null){ccDateGone(cc,id,what);return}
  if(now&&!((now.our_delivery_date||'')===old&&(now.status??null)===tried.status)){ccDateMoved(cc,id,what,now,tried);return}
  cc.lost[key]=tried;   // not there yet, or can't be read: the next press looks again before it writes (it may still land)
  const words=now?NET_WORDS:CC_LOST_DATE;
  cc.notes[id]=`<span class="cc-err">Not saved — ${esc(words)}</span>`;ccAddFailure(cc,what,words,key)}
// A press after an unanswered one: what is in the database decides.
async function ccSettleLostDate(cc,e,id,v,what){
  const key='date:'+id,tried=cc.lost[key],now=await ccReadDate(id);
  if(now===undefined){cc.notes[id]=`<span class="cc-err">Not saved — ${esc(CC_LOST_DATE)}</span>`;ccAddFailure(cc,what,CC_LOST_DATE,key);return}
  delete cc.lost[key];
  if(now===null){ccDateGone(cc,id,what);return}
  const cur=now.our_delivery_date||'';
  if(cur===tried.v)return ccDateLanded(cc,e,id,tried,v,true);   // the earlier press had saved it
  if(cur!==tried.old||(now.status??null)!==tried.status){ccDateMoved(cc,id,what,now,tried);return}   // someone else changed it meanwhile
  // It never landed: save it now, against what the row holds.
  if(v===cur){delete cc.dateDraft[id];delete cc.dateBase[id];delete cc.notes[id];ccClearFailure(cc,key);return}   // typed back to it: nothing to save
  return ccWriteDate(cc,{...e,our_delivery_date:now.our_delivery_date??null,status:now.status??null},id,v,cur,what)}
// Saved (perhaps by a press whose answer was lost): its history lines now, and it goes in the email.
async function ccDateLanded(cc,e,id,tried,v,lostAnswer){
  await auditLog({entry_id:id,action:'UPDATE',field_changed:'our_delivery_date',old_value:tried.old,new_value:tried.v});
  if(tried.newStatus)await auditLog({entry_id:id,action:'UPDATE',field_changed:'status',old_value:tried.status,new_value:tried.newStatus});
  ccLogDate(cc.log,e,tried.old,tried.v);ccClearFailure(cc,'date:'+id);delete cc.lost['date:'+id];
  if(v===tried.v){delete cc.dateDraft[id];delete cc.dateBase[id]}else cc.dateBase[id]=tried.v;   // typed on since: the next press saves from what is there
  cc.notes[id]=lostAnswer?'<span class="cc-ok">Saved — the connection dropped before the database answered, but it had saved it. It goes in the email.</span>'
    :'<span class="cc-ok">Saved — it goes in the email.</span>'}
function ccDateGone(cc,id,what){const w='the entry is no longer there — it may have been deleted. Refresh.';
  cc.notes[id]=`<span class="cc-err">Not saved — ${esc(w)}</span>`;ccAddFailure(cc,what,w,'date:'+id)}
function ccDateMoved(cc,id,what,now,tried){
  const cur=now.our_delivery_date||'';cc.dateBase[id]=cur;   // the next press starts from what is there now
  const w=cur!==tried.old?`the DBCC requested date changed meanwhile — it is now ${fmtDate(cur)||'not set'}. Check it and press Save date again.`
    :`the entry changed meanwhile (its status is now ${now.status||'not set'}) — check it and press Save date again.`;
  cc.notes[id]=`<span class="cc-err">Not saved — ${esc(w)}</span>`;ccAddFailure(cc,what,w,'date:'+id)}
// One run at a time (cc.busy): a second press, or a redraw that would bring the button back, does nothing until it is
// done; nothing in the Order section can change meanwhile, and only the placeholders this run planned leave the card.
async function ccCreateAndEmail(){
  const cc=cellCard;if(!cc||!isDbcc()||ccSaving(cc))return;
  if(!cc.project){cc.msg='<div class="error-msg">This card has no job — close it and open the cell again. Nothing was saved.</div>';ccRefresh();return}
  const proj=projects.find(p=>p.name===cc.project);
  if(!proj){cc.msg='<div class="error-msg">This job is no longer in the list — close the card and refresh. Nothing was saved.</div>';ccRefresh();return}
  cc.busy=true;cc.msg='';ccRefreshOrder();   // set before the first wait: "Saving…", the placeholders read-only
  let mail=null;
  try{mail=await ccCreateRun(cc,proj)}
  catch(err){console.warn('[REO] cell card: create + email stopped:',err&&err.message);
    cc.msg=`<div class="error-msg">Stopped part-way (${esc(String((err&&err.message)||err))}). What was made is under "Saved in this card" — check the cells before pressing again.</div>`}
  finally{cc.busy=false}
  if(cellCard===cc)ccRefresh();
  if(mail)emailModal(mail.subject,mail.body,null,'cell_card',cc.project,{files:[],onSent:ccAfterEmail,count:mail.count,gal:mail.gal})}
// A cell's insert is all or none. When its answer is lost on the way back (the connection dropped) the rows may still
// have been made, so the card looks for them by the try's batch before it says "not saved", keeps that batch for the
// cell (cc.lost) while it can't tell, and on the next press looks again before inserting anything — a cell's rows are
// never made twice, and a try that did land is counted as made and goes in the email.
async function ccCreateRun(cc,proj){
  const m=dpModel(proj),made=[],failed=[],earlier=[],unknown=new Set();
  for(const c of cc.cells){   // 1) cells whose last try went unanswered: look for that try's rows first
    const k='cell:'+c.key,lost=cc.lost[k];if(!lost)continue;
    const seen=await ccLookCell(cc,c,lost.bid);
    if(seen===undefined){unknown.add(c.key);failed.push({key:c.key,level:c.level,area:c.area,n:(cc.orders[c.key]||[]).length,words:CC_LOST_CELL});continue}
    if(!seen.length)continue;   // not made: tried again below, under the same batch (a late landing is still found by it)
    delete cc.lost[k];ccTakeOrders(cc,c.key,cc.orders[c.key]);ccClearFailure(cc,k);   // made by the earlier press: not again
    ccLogMade(cc,seen);made.push(...seen);earlier.push({level:c.level,area:c.area,n:seen.length})}
  const plan=ccPlanRows(cc.cells.map(c=>c.key).filter(k=>!unknown.has(k)),cc.orders,k=>{const[l,a]=JSON.parse(k);return m.cell(l,a)},cc.dateMode,cc.allDate);
  const mine={};for(const g of [...plan.groups,...plan.refused])mine[g.key]=(cc.orders[g.key]||[]).slice();   // this run's placeholders
  const bid='b_'+Date.now();failed.push(...plan.refused);
  for(const g of plan.groups){   // 2) one insert per cell: a refused cell never takes the others with it
    const k='cell:'+g.key,gb=cc.lost[k]?cc.lost[k].bid:bid;   // a cell tried before keeps its batch
    const rows=g.rows.map(r=>({...r,project:cc.project,order_batch_id:gb}));
    let no=null,data=null,unsure=false;
    try{const res=await sb.from('entries').insert(rows).select('id,level,area,split_reference,our_delivery_date,status');
      if(res.error)no=refusalWords(res.error);
      else if(!res.data||res.data.length!==rows.length){no="the database didn't confirm them — refresh and check before trying again.";unsure=true}
      else data=res.data}
    catch(err){no=refusalWords(err)}
    if(no&&(unsure||no===NET_WORDS)){   // no answer: they may have been made — look before saying "not saved"
      const seen=await ccLookCell(cc,g,gb);
      if(seen&&seen.length){no=null;data=seen}
      else{cc.lost[k]={bid:gb};if(seen===undefined)no=CC_LOST_CELL}}
    if(no){failed.push({key:g.key,level:g.level,area:g.area,n:rows.length,words:no});continue}
    delete cc.lost[k];ccTakeOrders(cc,g.key,mine[g.key]);ccClearFailure(cc,k);   // made now: an earlier refusal there is gone
    ccLogMade(cc,data);made.push(...data)}   // in the card's log as soon as the cell's insert answers
  for(const f of plan.refused){ccTakeOrders(cc,f.key,mine[f.key]);delete cc.lost['cell:'+f.key]}
  if(made.length)await auditLog({action:'BULK_CREATE',new_value:`${made.length} placeholders for ${cc.project}`});
  for(const f of failed)ccAddFailure(cc,`${f.n} new placeholder${f.n===1?'':'s'} at ${f.level} / ${f.area}`,f.words,'cell:'+f.key);
  const ticked=ccTickedFiles(),unsafe=ticked.filter(f=>!safeUrl(f.url)).length;
  const mail=cellCardEmail({project:cc.project,supplier:cc.supplier,log:cc.log,files:ticked,sender:userName,schedulers:schedulersForProject(cc.project),priceRef:priceRefFor(cc.supplier)});
  const undated=made.filter(r=>!r.our_delivery_date).length,said=[];
  if(made.length)said.push(`Created ${made.length} placeholder${made.length===1?'':'s'}${undated?` (${undated} with no DBCC requested date — Not Ordered, not in the email)`:''}.`);
  for(const x of earlier)said.push(`${x.level} / ${x.area}: the earlier press had already made ${x.n===1?'its placeholder':'its '+x.n+' placeholders'} (its answer was lost on the way back), so ${x.n===1?'it was':'they were'} not made again.`);
  if(failed.length)said.push(`${failed.length===1?'One cell was':failed.length+' cells were'} not saved — left out of the email (listed above).`);
  if(unsafe)said.push(`${unsafe} reference file link${unsafe===1?" isn't":"s aren't"} on the REO file store — left out of the email.`);
  if(!mail)said.push('Nothing to email — nothing new with a date, no date changes, no cancellations.');
  cc.msg=said.length?`<div class="${failed.length?'warn-msg':'info-msg'}">${esc(said.join(' '))}</div>`:'';
  await ccReload();
  return mail}
// "Open in Email" pressed (how = 'opened'), or — for an email too long to open from the browser — "I've sent it" after
// copying it across (how = 'copied'): what it carried is done. Until then the card keeps every line, so a dropped or
// unsent email can always be sent again. A placeholder made here with no date stays listed — when it gets a date in
// this card it goes in the next email as a new order.
function ccAfterEmail(how){const cc=cellCard;if(!cc)return;
  const L=cellCardLines(cc.log),n=L.created.length+L.dates.length+L.cancels.length;
  cc.log={created:cc.log.created.filter(r=>!r.date),dates:[],cancels:[]};cc.files=new Set();
  cc.msg=how==='copied'?`<div class="success-msg">The email (${n} item${n===1?'':'s'}) is recorded as sent — you copied it across by hand.</div>`
    :`<div class="success-msg">The email (${n} item${n===1?'':'s'}) is open in your email app — check it there and press Send.</div>`;ccRefresh()}
function ccClose(){
  const cc=cellCard;if(!cc){closeOv('cellCardOv');return}
  if(ccSaving(cc)){cc.msg=CC_STILL_SAVING;ccRefreshSend();return}   // closing mid-save would lose what it is about to tell
  const L=cellCardLines(cc.log),n=L.created.length+L.dates.length+L.cancels.length;
  const unsure=Object.keys(cc.lost).length,open=Object.keys(cc.orders).filter(k=>!cc.lost['cell:'+k]);   // a cell gone unanswered isn't "not created"
  const typed=open.flatMap(k=>cc.orders[k]).filter(s=>(s.label||'').trim()||s.date).length+(cc.allDate&&open.length?1:0);
  if(!n&&!typed&&!unsure)return ccCloseNow();
  const why=[n?`${n} change${n===1?'':'s'} saved in this card ${n===1?"hasn't":"haven't"} been emailed — ${n===1?'it stays':'they stay'} saved, only the email is left out`:'',
    unsure?`the card can't tell whether ${unsure===1?'one save':unsure+' saves'} went through (the connection dropped before the database answered) — check on the Dashboard before ordering ${unsure===1?'it':'them'} again`:'',
    typed?'the new placeholders you filled in are not created yet and will be dropped':''].filter(Boolean).join('; ');
  confirmDialog('Close the card?',esc(why.charAt(0).toUpperCase()+why.slice(1))+'.','Close the card','',ccCloseNow)}
function ccCloseNow(){cellCard=null;closeOv('cellCardOv');renderPairGrid()}

/* ═══ ADMIN: STEEL FIXERS ═══ */
let sfSort={col:'our_delivery_date',asc:true};

function renderAdminFixers(){
  const proj=[...new Set(entries.filter(e=>e.schedule&&e.file_url).map(e=>e.project))].sort();
  const levels=[...new Set(entries.filter(e=>e.schedule&&e.file_url&&e.level).map(e=>e.level))].sort();
  const areas=[...new Set(entries.filter(e=>e.schedule&&e.file_url&&e.area).map(e=>e.area))].sort();
  $('adminFixers').innerHTML=`
<div class="card" style="margin-bottom:14px">
  <h3 style="font-size:15px;font-weight:700;margin-bottom:10px;color:var(--gray-dk)">Steel Fixers</h3>
  <p style="font-size:12px;color:var(--muted);margin-bottom:14px">Bar weight is the invoiceable reinforcement (bars + spiral), with <b>starter bars deducted</b> (shown separately). Mesh in m², trench mesh in LM. Each schedule is reconciled against its stated total weight — rows that don't add up are flagged <span style="color:var(--err)">⚠ Review</span>; click <b>Mark Reviewed</b> once you've checked one. Values are click-to-edit. Use the Comment column for notes, and click Dispute Raised to cycle ✓ resolved / ✗ disputed / — N/A.</p>
  <div class="filters" style="margin-bottom:0">
    <select id="sfProj" onchange="renderSfTable()"><option value="">All Projects</option>${proj.map(p=>`<option>${esc(p)}</option>`).join('')}</select>
    <select id="sfLevel" onchange="renderSfTable()"><option value="">All Levels</option>${levels.map(l=>`<option>${esc(l)}</option>`).join('')}</select>
    <select id="sfArea" onchange="renderSfTable()"><option value="">All Areas</option>${areas.map(a=>`<option>${esc(a)}</option>`).join('')}</select>
    <input type="text" id="sfSearch" placeholder="Search schedule..." oninput="renderSfTable()">
    <button class="btn btn-sec btn-sm" onclick="exportSfCSV()">Export CSV</button>
    <button class="btn btn-sec btn-sm" onclick="recalcOpenPreview()" title="Off until Chris decides on starter bars — press to see why">🔄 Recalculate All</button>
  </div>
</div>
<div class="tcard"><div class="tscroll" id="sfTable"></div></div>`;
  renderSfTable()}

/* ═══ RECALCULATE ALL (b5.6.5) ═══
   Re-run the current parser against every uploaded PDF and preview the changes before applying.
   Purpose: after any parser improvement (like the b5.6.5 broadened starter detection), existing
   entries still hold the OLD extracted values. This tool fetches each PDF, re-parses, and shows
   a diff so admins can confirm and apply the corrections in bulk instead of re-uploading manually.
   Admin-PIN gated. Every change is audit-logged.
   b5.14: OFF (RECALC_ALL_ON). It has never run in production — the overlay it draws into was missing until b5.14, so
   it stopped at its first line — and it writes the re-read weights over every entry's, which Master-OPS's money is
   built on (Legacy tonnage, the approval re-check, the quantity check). Today's reader leaves starter bars in
   (DEDUCT_STARTERS=false) until Chris decides, so a re-read would clear the deductions on file, and b5.10 left existing
   entries as they were on purpose. Whether existing schedules are re-read is Selva and Chris's call. If it is ever
   switched on, it reads each PDF with the upload's own switch (ARC or Aus Reo) and every row starts unticked. */
const RECALC_ALL_ON=false;
let recalcResults=[]; // [{entry, oldValues, newValues, delta, error}]
async function recalcOpenPreview(){
  if(!RECALC_ALL_ON){alert('Recalculate All is off until Chris decides on starter bars — the schedules on file keep the weights they were read with. To re-read one schedule: Edit the entry → Delete schedule only, then upload the PDF again.');return}
  if(!adminUnlocked){alert('Admin only. Enter the admin PIN first.');return}
  const list=entries.filter(e=>e.schedule&&e.file_url&&!e.deleted_at);
  if(!list.length){alert('No schedules to recalculate.');return}
  if(!confirm(`This will fetch and re-parse ${list.length} PDF schedules. Nothing is changed until you review the preview and confirm. Continue?`))return;
  // Show progress modal
  $('viewerModal').innerHTML=`<h3>Recalculating…<button class="modal-close" onclick="closeOv('viewerOv')">&times;</button></h3>
    <div id="rcProgress" style="padding:20px 4px">
      <div style="font-size:13px;color:var(--gray-dk);margin-bottom:8px">Fetching and re-parsing schedules…</div>
      <div style="background:var(--input);border-radius:6px;height:14px;overflow:hidden;margin-bottom:6px"><div id="rcBar" style="background:var(--accent);height:100%;width:0%;transition:width .2s"></div></div>
      <div id="rcStatus" style="font-size:11px;color:var(--muted)">Starting…</div>
    </div>`;
  $('viewerOv').classList.add('show');
  recalcResults=[];
  for(let i=0;i<list.length;i++){
    const e=list[i];
    $('rcBar').style.width=Math.round(((i+1)/list.length)*100)+'%';
    $('rcStatus').textContent=`Schedule ${i+1} of ${list.length}: ${e.schedule||'?'} (${e.project})`;
    try{
      // Fetch the PDF as a Blob so we can feed it into the same parser used at upload time
      const fileUrl=safeUrl(e.file_url);if(!fileUrl)throw new Error("the schedule's link isn't on the REO file store");
      const resp=await fetch(fileUrl,{cache:'no-store'});
      if(!resp.ok)throw new Error('HTTP '+resp.status);
      const blob=await resp.blob();
      const file=new File([blob],e.file_name||'schedule.pdf',{type:'application/pdf'});
      const native=await getPdfNativeText(file);
      if(!native.hasText){
        recalcResults.push({entry:e,error:'No text layer (image-only PDF)'});continue;
      }
      const parsed=looksLikeArc(native.allText)?parseArcText(native.pageOneText,native.allText):parseReoText(native.pageOneText,native.allText);   // the upload's own switch
      const oldValues={
        total_weight:e.total_weight, bar_weight:e.bar_weight, starter_weight:e.starter_weight,
        mesh_sqm:e.mesh_sqm, trench_mesh_lm:e.trench_mesh_lm,
        recon_status:e.recon_status, recon_diff:e.recon_diff
      };
      const newValues={
        total_weight:parsed.weight!=null?parsed.weight:null,
        bar_weight:parsed.barWeight!=null?parsed.barWeight:null,
        starter_weight:parsed.starterWeight!=null?parsed.starterWeight:null,
        mesh_sqm:parsed.meshSqm!=null?parsed.meshSqm:null,
        trench_mesh_lm:parsed.trenchLm!=null?parsed.trenchLm:null,
        recon_status:parsed.reconStatus||null,
        recon_diff:parsed.reconDiff!=null?parsed.reconDiff:null,
        recon_reason:parsed.reconReason||null
      };
      // Detect any changed field
      const changed=['total_weight','bar_weight','starter_weight','mesh_sqm','trench_mesh_lm','recon_status'].some(k=>{
        const a=oldValues[k],b=newValues[k];
        // treat null/undefined as equal to each other; compare numbers with tiny tolerance
        if(a==null&&b==null)return false;
        if(a==null||b==null)return true;
        if(typeof a==='number'||typeof b==='number'){return Math.abs((+a)-(+b))>0.0005}
        return String(a)!==String(b);
      });
      recalcResults.push({entry:e,oldValues,newValues,changed});
    }catch(err){
      recalcResults.push({entry:e,error:err.message||String(err)});
    }
  }
  renderRecalcPreview();
}

function renderRecalcPreview(){
  const changed=recalcResults.filter(r=>r.changed&&!r.error);
  const errors=recalcResults.filter(r=>r.error);
  const unchanged=recalcResults.filter(r=>!r.changed&&!r.error);
  const fmt=v=>v==null?'<span style="color:#ccc">—</span>':(typeof v==='number'?parseFloat(v).toFixed(3):esc(String(v)));
  const diff=(o,n,k)=>{
    if(o==null&&n==null)return fmt(n);
    if(o==null||n==null||(typeof o==='number'&&Math.abs(o-n)>0.0005)||(typeof o!=='number'&&o!==n))
      return `<span style="color:#999;text-decoration:line-through">${fmt(o)}</span> → <b style="color:var(--accent-dk)">${fmt(n)}</b>`;
    return fmt(n);
  };
  let body='';
  if(!changed.length&&!errors.length){
    body=`<div class="info-msg" style="background:var(--success-lt);color:var(--success);border-color:var(--success-lt);margin:14px 0">✓ All ${recalcResults.length} schedules already match the current parser — no changes to apply.</div>`;
  }else{
    if(changed.length){
      body+=`<p style="font-size:13px;color:var(--gray-dk);margin:10px 0 8px"><b>${changed.length} schedule${changed.length===1?'':'s'}</b> will change. Tick to apply. ${unchanged.length} unchanged.</p>`;
      body+=`<div style="margin-bottom:8px;display:flex;gap:8px"><button class="btn btn-sec btn-sm" onclick="rcSelectAll(true)" style="width:auto;font-size:11px;padding:4px 10px">Select all</button><button class="btn btn-sec btn-sm" onclick="rcSelectAll(false)" style="width:auto;font-size:11px;padding:4px 10px">Deselect all</button></div>`;
      body+=`<div style="max-height:400px;overflow:auto;border:1px solid var(--border);border-radius:6px">
        <table style="width:100%;font-size:12px;border-collapse:collapse">
          <thead style="position:sticky;top:0;background:#FAFAF8;z-index:1"><tr>
            <th style="padding:8px;border-bottom:1px solid var(--border);text-align:left;width:30px"></th>
            <th style="padding:8px;border-bottom:1px solid var(--border);text-align:left">Schedule</th>
            <th style="padding:8px;border-bottom:1px solid var(--border);text-align:left">Project / Level / Area</th>
            <th style="padding:8px;border-bottom:1px solid var(--border);text-align:right">Total</th>
            <th style="padding:8px;border-bottom:1px solid var(--border);text-align:right">Bar</th>
            <th style="padding:8px;border-bottom:1px solid var(--border);text-align:right">Starter</th>
            <th style="padding:8px;border-bottom:1px solid var(--border);text-align:right">Mesh (m²)</th>
            <th style="padding:8px;border-bottom:1px solid var(--border);text-align:right">Trench (LM)</th>
            <th style="padding:8px;border-bottom:1px solid var(--border);text-align:center">Recon</th>
          </tr></thead><tbody>`;
      changed.forEach((r,i)=>{
        const e=r.entry;
        body+=`<tr style="border-top:1px solid var(--border)">
          <td style="padding:6px 8px"><input type="checkbox" class="rc-apply-box" data-idx="${i}"></td>
          <td style="padding:6px 8px;font-weight:600"><a ${fileLinkAttrs(e.file_url)} style="color:var(--accent-dk);text-decoration:none">${esc(e.schedule||'?')}</a></td>
          <td style="padding:6px 8px;color:var(--muted);font-size:11px">${esc(e.project||'')}<br>${esc(e.level||'—')} / ${esc(e.area||'—')}</td>
          <td style="padding:6px 8px;text-align:right">${diff(r.oldValues.total_weight,r.newValues.total_weight,'total_weight')}</td>
          <td style="padding:6px 8px;text-align:right">${diff(r.oldValues.bar_weight,r.newValues.bar_weight,'bar_weight')}</td>
          <td style="padding:6px 8px;text-align:right">${diff(r.oldValues.starter_weight,r.newValues.starter_weight,'starter_weight')}</td>
          <td style="padding:6px 8px;text-align:right">${diff(r.oldValues.mesh_sqm,r.newValues.mesh_sqm,'mesh_sqm')}</td>
          <td style="padding:6px 8px;text-align:right">${diff(r.oldValues.trench_mesh_lm,r.newValues.trench_mesh_lm,'trench_mesh_lm')}</td>
          <td style="padding:6px 8px;text-align:center">${diff(r.oldValues.recon_status,r.newValues.recon_status,'recon_status')}</td>
        </tr>`;
      });
      body+=`</tbody></table></div>`;
    }
    if(errors.length){
      body+=`<div style="margin-top:14px"><h4 style="font-size:13px;color:var(--err);margin-bottom:6px">${errors.length} error${errors.length===1?'':'s'}</h4><div style="max-height:150px;overflow:auto;font-size:11px;background:#FDF6F6;border:1px solid #F5C6C6;border-radius:6px;padding:8px">`;
      errors.forEach(r=>{body+=`<div style="margin-bottom:4px"><b>${esc(r.entry.schedule||'?')}</b> (${esc(r.entry.project||'')}): ${esc(r.error)}</div>`});
      body+=`</div></div>`;
    }
  }
  const applyBtn=changed.length?`<button class="btn btn-sm" onclick="recalcApply()" id="rcApplyBtn" style="width:auto">Apply Changes</button>`:'';
  $('viewerModal').innerHTML=`<h3>Recalculation Preview<button class="modal-close" onclick="closeOv('viewerOv')">&times;</button></h3>
    ${body}
    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px">
      <button class="btn btn-sec btn-sm" onclick="closeOv('viewerOv')" style="width:auto">Cancel</button>
      ${applyBtn}
    </div>`;
}

function rcSelectAll(v){document.querySelectorAll('.rc-apply-box').forEach(b=>b.checked=v)}

async function recalcApply(){
  if(!RECALC_ALL_ON)return;   // off: nothing is written, whatever called it
  const boxes=[...document.querySelectorAll('.rc-apply-box:checked')];
  if(!boxes.length){alert('No changes selected.');return}
  const changed=recalcResults.filter(r=>r.changed&&!r.error);
  const btn=$('rcApplyBtn');btn.disabled=true;btn.textContent='Applying…';
  let ok=0,fail=0;
  for(const box of boxes){
    const idx=parseInt(box.getAttribute('data-idx'),10);
    const r=changed[idx];if(!r)continue;
    try{
      // Reset recon_reviewed on any row whose recon_status is changing — the review flag was
      // set against the OLD values, so if the reconciliation status changes, the review needs
      // to be re-done. If recon_status is unchanged, leave the review flag alone.
      const update={...r.newValues};
      if(r.oldValues.recon_status!==r.newValues.recon_status){
        update.recon_reviewed=false;update.recon_reviewed_by=null;
      }
      const no=await writeEntry(r.entry.id,update);
      if(no)throw new Error(no);
      // Audit log — record the change with old→new for the key fields
      const summary=['bar_weight','starter_weight','mesh_sqm','trench_mesh_lm','recon_status'].filter(k=>{
        const a=r.oldValues[k],b=r.newValues[k];
        if(a==null&&b==null)return false;
        if(a==null||b==null)return true;
        if(typeof a==='number'||typeof b==='number')return Math.abs((+a)-(+b))>0.0005;
        return String(a)!==String(b);
      }).map(k=>`${k}: ${r.oldValues[k]??'—'} → ${r.newValues[k]??'—'}`).join('; ');
      await auditLog({entry_id:r.entry.id,action:'UPDATE',field_changed:'recalculated',new_value:summary});
      ok++;
    }catch(err){
      console.warn('[REO] recalc apply failed for entry',r.entry.id,':',err.message);fail++;
    }
  }
  await loadEntries();renderAdminFixers();
  closeOv('viewerOv');
  alert(`Recalculation complete. Updated ${ok} schedule${ok===1?'':'s'}${fail?` — ${fail} failed (see console)`:''}.`);
}

function getSfFiltered(){
  const fp=$('sfProj').value,fl=$('sfLevel').value,fa=$('sfArea').value,fq=($('sfSearch').value||'').toLowerCase().trim();
  let list=entries.filter(e=>e.schedule&&e.file_url);
  if(fp)list=list.filter(e=>e.project===fp);
  if(fl)list=list.filter(e=>e.level===fl);
  if(fa)list=list.filter(e=>e.area===fa);
  if(fq)list=list.filter(e=>[e.schedule,e.project,e.level,e.area,e.drawing_reference].some(f=>(f||'').toLowerCase().includes(fq)));
  list.sort((a,b)=>{let va=a[sfSort.col],vb=b[sfSort.col];
    if(['our_delivery_date','installed_date'].includes(sfSort.col)){va=new Date(va||0);vb=new Date(vb||0);return sfSort.asc?va-vb:vb-va}
    if(['bar_weight','mesh_sqm','trench_mesh_lm','total_weight'].includes(sfSort.col)){va=parseFloat(va)||0;vb=parseFloat(vb)||0;return sfSort.asc?va-vb:vb-va}
    if(sfSort.col==='sf_dispute'){
      // Sort order: cross (most urgent) → tick → dash → null (empty). Reversed if asc=false.
      const rank={cross:0,tick:1,dash:2};
      const ra=va in rank?rank[va]:3,rb=vb in rank?rank[vb]:3;
      return sfSort.asc?ra-rb:rb-ra;
    }
    return sfSort.asc?String(va||'').localeCompare(String(vb||'')):String(vb||'').localeCompare(String(va||''))});
  return list}

function renderSfTable(){
  const list=getSfFiltered();
  const w=$('sfTable');if(!w)return;
  if(!list.length){w.innerHTML='<div class="empty"><p>No entries with schedules attached yet.</p></div>';return}
  const ar=c=>sfSort.col===c?(sfSort.asc?' ▲':' ▼'):'';
  let sumBar=0,sumMesh=0,sumTr=0,sumInstalled=0,sumDisputes=0,sumStarter=0,sumReview=0;
  list.forEach(e=>{sumBar+=parseFloat(e.bar_weight)||0;sumMesh+=parseFloat(e.mesh_sqm)||0;sumTr+=parseFloat(e.trench_mesh_lm)||0;sumStarter+=parseFloat(e.starter_weight)||0;if(e.installed_date)sumInstalled++;if(e.sf_dispute==='cross')sumDisputes++;if(e.recon_status==='review'&&!e.recon_reviewed)sumReview++});
  w.innerHTML=`<table><thead><tr>
<th onclick="sfTSort('project')">Project${ar('project')}</th>
<th onclick="sfTSort('level')">Level${ar('level')}</th>
<th onclick="sfTSort('area')">Area${ar('area')}</th>
<th onclick="sfTSort('schedule')">Schedule${ar('schedule')}</th>
<th class="date-col" onclick="sfTSort('our_delivery_date')">DBCC Requested Delivery Date${ar('our_delivery_date')}</th>
<th onclick="sfTSort('bar_weight')" style="text-align:right">Bar Weight (T)${ar('bar_weight')}</th>
<th onclick="sfTSort('starter_weight')" style="text-align:right">Starter Bars (T)${ar('starter_weight')}</th>
<th onclick="sfTSort('mesh_sqm')" style="text-align:right">Mesh (m²)${ar('mesh_sqm')}</th>
<th onclick="sfTSort('trench_mesh_lm')" style="text-align:right">Trench Mesh (LM)${ar('trench_mesh_lm')}</th>
<th onclick="sfTSort('recon_status')" style="text-align:center">Reconciliation${ar('recon_status')}</th>
<th class="no-sort">Schedule File</th>
<th class="no-sort">Markup Plans</th>
<th onclick="sfTSort('installed_date')">Installed Date${ar('installed_date')}</th>
<th class="no-sort">Comments</th>
<th onclick="sfTSort('sf_dispute')" style="text-align:center">Dispute Raised${ar('sf_dispute')}</th>
</tr></thead><tbody>${list.map(e=>{
  const mp=parseMarkups(e.markup_plans);
  const mpCell=mp.length
    ? `<button class="att-link markup-link" onclick="viewMarkups(${e.id})" style="border:none;cursor:pointer;font-family:inherit">📐 ${mp.length}</button>`
    : '<span style="color:#ccc">—</span>';
  const instDate=e.installed_date
    ? `<span class="weight-td" onclick="sfEditInstalled(${e.id})" style="white-space:nowrap;font-size:11px">${fmtDate(e.installed_date)}</span>`
    : `<span class="weight-td" onclick="sfEditInstalled(${e.id})" style="color:#ccc;font-size:11px">Set date</span>`;
  // Comment cell — click to edit. Truncate long text with title tooltip.
  const cmt=e.sf_comment||'';
  const cmtDisplay=cmt
    ? `<span class="weight-td" onclick="sfEditComment(${e.id})" title="${esc(cmt)}" style="font-size:11px;color:var(--mid);max-width:140px;display:inline-block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;vertical-align:middle">${esc(cmt)}</span>`
    : `<span class="weight-td" onclick="sfEditComment(${e.id})" style="color:#ccc;font-size:11px">Add note</span>`;
  // Dispute cell — click to cycle through 4 states: null → tick → cross → dash → null.
  const disp=sfDisputeCell(e);
  // Reconciliation cell — green ✓ reconciled, amber ⚠ review (with reason). A "Reviewed"
  // acknowledgement clears the warning once a human has eyeballed it.
  const reconCell=sfReconCell(e);
  return `<tr>
<td class="proj-td" title="${esc(e.project)}">${esc(e.project)}${e.extraction_method==='ocr'?' <span class="ocr-badge" title="This entry was extracted using OCR — please double-check the values">🔍 OCR</span>':''}</td>
<td>${esc(e.level||'—')}${e.split_reference?' <span style="font-size:10px;color:var(--accent-dk);font-weight:600">('+esc(e.split_reference)+')</span>':''}</td>
<td title="${esc(e.area||'')}">${esc(e.area||'—')}</td>
<td class="sched-td">${esc(e.schedule)}</td>
<td style="white-space:nowrap;font-size:11px">${fmtDate(e.our_delivery_date)||'<span style="color:#ccc">—</span>'}</td>
<td class="weight-td" style="text-align:right" onclick="sfEdit('bar_weight',${e.id})">${e.bar_weight!=null?parseFloat(e.bar_weight).toFixed(3):'<span style="color:#ccc">—</span>'}</td>
<td class="weight-td" style="text-align:right" onclick="sfEdit('starter_weight',${e.id})">${e.starter_weight!=null&&parseFloat(e.starter_weight)>0?'<span style="color:var(--accent-dk)">−'+parseFloat(e.starter_weight).toFixed(3)+'</span>':'<span style="color:#ccc">—</span>'}</td>
<td class="weight-td" style="text-align:right" onclick="sfEdit('mesh_sqm',${e.id})">${e.mesh_sqm!=null?parseFloat(e.mesh_sqm).toFixed(2):'<span style="color:#ccc">—</span>'}</td>
<td class="weight-td" style="text-align:right" onclick="sfEdit('trench_mesh_lm',${e.id})">${e.trench_mesh_lm!=null?parseFloat(e.trench_mesh_lm).toFixed(2):'<span style="color:#ccc">—</span>'}</td>
<td style="text-align:center">${reconCell}</td>
<td><a class="att-link" ${fileLinkAttrs(e.file_url)}>📄 ${esc((e.file_name||'').slice(0,16))}</a></td>
<td>${mpCell}</td>
<td>${instDate}</td>
<td>${cmtDisplay}</td>
<td style="text-align:center">${disp}</td>
</tr>`}).join('')}
<tr style="background:#FAFAF8;font-weight:700;border-top:2px solid var(--border)">
<td colspan="5" style="text-align:right;color:var(--gray-dk)">TOTALS (${list.length} entries)</td>
<td class="sched-td" style="text-align:right;color:var(--accent-dk)">${sumBar.toFixed(3)} T</td>
<td class="sched-td" style="text-align:right;color:var(--accent-dk)">${sumStarter>0?'−'+sumStarter.toFixed(3):''}</td>
<td class="sched-td" style="text-align:right;color:var(--accent-dk)">${sumMesh.toFixed(2)} m²</td>
<td class="sched-td" style="text-align:right;color:var(--accent-dk)">${sumTr.toFixed(2)} LM</td>
<td style="text-align:center;color:var(--accent-dk);font-size:11px">${sumReview} to review</td>
<td></td>
<td></td>
<td class="sched-td" style="color:var(--accent-dk);font-size:11px">${sumInstalled}/${list.length} installed</td>
<td></td>
<td class="sched-td" style="text-align:center;color:var(--accent-dk);font-size:11px">${sumDisputes} disputed</td>
</tr>
</tbody></table>`}

function sfTSort(c){if(sfSort.col===c)sfSort.asc=!sfSort.asc;else{sfSort.col=c;sfSort.asc=true}renderSfTable()}

// Reconciliation cell for the Steel Fixers table.
//  • null status (manual entry / nothing to check) → em dash
//  • reconciled → green ✓
//  • review, not yet acknowledged → amber ⚠ with reason tooltip + "Reviewed" button
//  • review, acknowledged → green ✓ Reviewed (by name)
function sfReconCell(e){
  if(!e.recon_status)return '<span style="color:#ccc">—</span>';
  if(e.recon_status==='reconciled')return '<span title="Bar + Spiral + Misc matches the schedule total" style="color:var(--success);font-weight:600;font-size:11px">✓ Reconciled</span>';
  // review
  if(e.recon_reviewed){
    return '<span title="Flagged then checked by '+esc(e.recon_reviewed_by||'someone')+'" style="color:var(--success);font-weight:600;font-size:11px">✓ Reviewed'+(e.recon_reviewed_by?'<br><span style="font-weight:400;color:var(--muted)">'+esc(e.recon_reviewed_by)+'</span>':'')+'</span>';
  }
  const reason=e.recon_reason||'Needs review';
  return '<span title="'+esc(reason)+'" style="color:var(--err);font-weight:600;font-size:11px;cursor:help">⚠ Review</span><br><button class="btn btn-sm" style="width:auto;font-size:10px;padding:2px 8px;margin-top:3px" onclick="sfMarkReviewed('+e.id+')">Mark Reviewed</button>';
}
async function sfMarkReviewed(id){
  const e=entries.find(x=>x.id===id);if(!e)return;
  const by=userName||foremanName||'Unknown';
  const no=await writeEntry(id,{recon_reviewed:true,recon_reviewed_by:by});
  if(no){alert('Not marked reviewed — '+no);await loadEntries();renderSfTable();return}
  await auditLog({entry_id:id,action:'UPDATE',field_changed:'recon_reviewed',old_value:'false',new_value:'true ('+by+')'});
  await loadEntries();renderSfTable();
}

function sfEdit(field,id){
  const e=entries.find(x=>x.id===id);if(!e)return;
  const labels={bar_weight:'Bar Weight (T)',starter_weight:'Starter Bars (T)',mesh_sqm:'Square Mesh (m²)',trench_mesh_lm:'Trench Mesh (LM)'};
  const step=field==='bar_weight'?'0.001':'0.01';
  $('weightModal').innerHTML=`<h3>${esc(labels[field])}<button class="modal-close" onclick="closeOv('weightOv')">&times;</button></h3><p style="font-size:12px;color:var(--muted);margin-bottom:10px">${esc(e.project)} / ${esc(e.level||'—')} / ${esc(e.area||'—')} · ${esc(e.schedule||'')}</p><div class="fg"><input type="number" step="${step}" id="sfInp" value="${esc(e[field]!=null?e[field]:'')}" style="font-family:'JetBrains Mono',monospace" placeholder="Leave blank to clear"></div><div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px"><button class="btn btn-sec btn-sm" onclick="closeOv('weightOv')">Cancel</button><button class="btn btn-sm" onclick="sfSave(${jsArg(field)},${id})" style="width:auto">Save</button></div>`;
  $('weightOv').classList.add('show')}

async function sfSave(field,id){
  const v=$('sfInp').value,nv=v===''?null:parseFloat(v);
  const e=entries.find(x=>x.id===id);
  const no=await writeEntry(id,{[field]:nv,extraction_method:'manual'});
  if(no){alert('Not saved — '+no);return}
  await auditLog({entry_id:id,action:'UPDATE',field_changed:field,old_value:String((e&&e[field])||''),new_value:String(nv==null?'':nv)+' (manual)'});
  closeOv('weightOv');await loadEntries();renderAdminFixers()}

function sfEditInstalled(id){
  const e=entries.find(x=>x.id===id);if(!e)return;
  $('weightModal').innerHTML=`<h3>Installed Date<button class="modal-close" onclick="closeOv('weightOv')">&times;</button></h3><p style="font-size:12px;color:var(--muted);margin-bottom:10px">${esc(e.project)} / ${esc(e.level||'—')} / ${esc(e.area||'—')} · ${esc(e.schedule||'')}</p><div class="fg"><label style="display:block;margin-bottom:4px">Date installed on site</label><input type="date" id="sfDateInp" value="${esc(e.installed_date||'')}"></div><div style="display:flex;gap:8px;justify-content:space-between;margin-top:14px"><button class="btn btn-err btn-sm" onclick="sfClearInstalled(${id})" style="width:auto" ${e.installed_date?'':'disabled'}>Clear</button><div style="display:flex;gap:8px"><button class="btn btn-sec btn-sm" onclick="closeOv('weightOv')">Cancel</button><button class="btn btn-sm" onclick="sfSaveInstalled(${id})" style="width:auto">Save</button></div></div>`;
  $('weightOv').classList.add('show')}

async function sfSaveInstalled(id){
  const v=$('sfDateInp').value,nv=v||null;
  const e=entries.find(x=>x.id===id);
  const no=await writeEntry(id,{installed_date:nv});
  if(no){alert('Install date not saved — '+no);return}
  await auditLog({entry_id:id,action:'UPDATE',field_changed:'installed_date',old_value:String((e&&e.installed_date)||''),new_value:String(nv||'')});
  closeOv('weightOv');await loadEntries();renderAdminFixers()}

async function sfClearInstalled(id){
  const e=entries.find(x=>x.id===id);
  const no=await writeEntry(id,{installed_date:null});
  if(no){alert('Install date not cleared — '+no);return}
  await auditLog({entry_id:id,action:'UPDATE',field_changed:'installed_date',old_value:String((e&&e.installed_date)||''),new_value:''});
  closeOv('weightOv');await loadEntries();renderAdminFixers()}

// ─── Comments column ───
function sfEditComment(id){
  const e=entries.find(x=>x.id===id);if(!e)return;
  const cur=e.sf_comment||'';
  $('weightModal').innerHTML=`<h3>Comment<button class="modal-close" onclick="closeOv('weightOv')">&times;</button></h3><p style="font-size:12px;color:var(--muted);margin-bottom:10px">${esc(e.project)} / ${esc(e.level||'—')} / ${esc(e.area||'—')} · ${esc(e.schedule||'')}</p><div class="fg"><label style="display:block;margin-bottom:4px">Notes for steel fixers</label><textarea id="sfCmtInp" rows="4" style="width:100%;padding:8px;border:1px solid var(--border);border-radius:6px;font-family:inherit;font-size:13px;resize:vertical" placeholder="e.g. delivered with shortage, awaiting credit note">${esc(cur)}</textarea></div><div style="display:flex;gap:8px;justify-content:space-between;margin-top:14px"><button class="btn btn-err btn-sm" onclick="sfClearComment(${id})" style="width:auto" ${cur?'':'disabled'}>Clear</button><div style="display:flex;gap:8px"><button class="btn btn-sec btn-sm" onclick="closeOv('weightOv')">Cancel</button><button class="btn btn-sm" onclick="sfSaveComment(${id})" style="width:auto">Save</button></div></div>`;
  $('weightOv').classList.add('show');
  setTimeout(()=>{const ta=$('sfCmtInp');if(ta)ta.focus()},50)}

async function sfSaveComment(id){
  const v=($('sfCmtInp').value||'').trim(),nv=v||null;
  const e=entries.find(x=>x.id===id);
  const no=await writeEntry(id,{sf_comment:nv});
  if(no){alert('Note not saved — '+no);return}
  await auditLog({entry_id:id,action:'UPDATE',field_changed:'sf_comment',old_value:String((e&&e.sf_comment)||''),new_value:String(nv||'')});
  closeOv('weightOv');await loadEntries();renderAdminFixers()}

async function sfClearComment(id){
  const e=entries.find(x=>x.id===id);
  const no=await writeEntry(id,{sf_comment:null});
  if(no){alert('Note not cleared — '+no);return}
  await auditLog({entry_id:id,action:'UPDATE',field_changed:'sf_comment',old_value:String((e&&e.sf_comment)||''),new_value:''});
  closeOv('weightOv');await loadEntries();renderAdminFixers()}

// ─── Dispute Raised column ───
// 4-state cycle on click: null (empty) → tick (resolved/agreed) → cross (disputed) → dash (n/a) → null.
// Stored as text in column sf_dispute. Sort order: cross, tick, dash, null (so disputed entries surface).
function sfDisputeCell(e){
  const v=e.sf_dispute||null;
  const labels={tick:'Resolved / agreed',cross:'Dispute raised',dash:'N/A — not applicable'};
  if(v==='tick')return `<span onclick="sfToggleDispute(${e.id})" title="${labels.tick} — click to change" style="cursor:pointer;color:var(--success);font-size:18px;font-weight:700;padding:0 4px;user-select:none">✓</span>`;
  if(v==='cross')return `<span onclick="sfToggleDispute(${e.id})" title="${labels.cross} — click to change" style="cursor:pointer;color:var(--err);font-size:18px;font-weight:700;padding:0 4px;user-select:none">✗</span>`;
  if(v==='dash')return `<span onclick="sfToggleDispute(${e.id})" title="${labels.dash} — click to change" style="cursor:pointer;color:#9a9a9a;font-size:18px;font-weight:700;padding:0 4px;user-select:none">—</span>`;
  return `<span onclick="sfToggleDispute(${e.id})" title="Click to mark this row" style="cursor:pointer;color:#d8d4ce;font-size:14px;padding:1px 6px;border:1px dashed #d8d4ce;border-radius:3px;user-select:none">·</span>`}

async function sfToggleDispute(id){
  const e=entries.find(x=>x.id===id);if(!e)return;
  // Cycle: null → tick → cross → dash → null
  const cur=e.sf_dispute||null;
  const next=cur===null?'tick':cur==='tick'?'cross':cur==='cross'?'dash':null;
  const no=await writeEntry(id,{sf_dispute:next});
  if(no){alert('Dispute mark not saved — '+no);await loadEntries();renderAdminFixers();return}
  await auditLog({entry_id:id,action:'UPDATE',field_changed:'sf_dispute',old_value:String(cur||''),new_value:String(next||'')});
  await loadEntries();renderAdminFixers()}

function exportSfCSV(){
  const list=getSfFiltered();if(!list.length)return alert('No data');
  const h=['Project','Level','Area','Split','Schedule','DBCC Requested Delivery Date','Bar Weight (T)','Starter Bars (T)','Mesh (m²)','Trench Mesh (LM)','Reconciliation','Recon Diff (T)','Reviewed By','Markup Plans','Installed Date','File','Comment','Dispute Raised'];
  // Map dispute state to a clear English label for the CSV
  const dispLabel=v=>v==='tick'?'Resolved':v==='cross'?'Disputed':v==='dash'?'N/A':'';
  const reconLabel=e=>!e.recon_status?'':e.recon_status==='reconciled'?'Reconciled':(e.recon_reviewed?'Reviewed':'REVIEW: '+(e.recon_reason||''));
  const rows=list.map(e=>{const mp=parseMarkups(e.markup_plans);return [e.project,e.level||'',e.area||'',e.split_reference||'',e.schedule||'',e.our_delivery_date||'',e.bar_weight??'',e.starter_weight??'',e.mesh_sqm??'',e.trench_mesh_lm??'',reconLabel(e),e.recon_diff??'',e.recon_reviewed_by||'',mp.length,e.installed_date||'',e.file_name||'',e.sf_comment||'',dispLabel(e.sf_dispute)]});
  // Totals row
  let sumBar=0,sumMesh=0,sumTr=0,sumInstalled=0,sumDisputes=0,sumStarter=0;list.forEach(e=>{sumBar+=parseFloat(e.bar_weight)||0;sumMesh+=parseFloat(e.mesh_sqm)||0;sumTr+=parseFloat(e.trench_mesh_lm)||0;sumStarter+=parseFloat(e.starter_weight)||0;if(e.installed_date)sumInstalled++;if(e.sf_dispute==='cross')sumDisputes++});
  rows.push(['','','','','','TOTALS',sumBar.toFixed(3),sumStarter.toFixed(3),sumMesh.toFixed(2),sumTr.toFixed(2),'','','','',sumInstalled+'/'+list.length+' installed','','',sumDisputes+' disputed']);
  const csv=[h,...rows].map(r=>r.map(c=>`"${String(c??'').replace(/"/g,'""')}"`).join(',')).join('\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download=`steel-fixers-${today()}.csv`;a.click()}

/* ═══ ADMIN: EMAIL CONTACTS ═══ */
async function renderAdminContacts(){
  await loadEmailContacts();
  const def=emailContacts.find(c=>c.is_default);
  $('adminContacts').innerHTML=`
<div class="card" style="margin-bottom:18px">
  <h3 style="font-size:15px;font-weight:700;margin-bottom:6px;color:var(--gray-dk)">Email Contacts</h3>
  <p style="font-size:12px;color:var(--muted);margin-bottom:14px">Saved addresses appear in every email modal as CC checkboxes. A job's email goes To its scheduler(s) (Admin → Projects → Schedulers); a job with none gets the default — but only when the default is a contact of that job's supplier.</p>
  <div class="row2" style="margin-bottom:10px">
    <div class="fg" style="margin-bottom:0"><label>Label</label><input type="text" id="ecLabel" placeholder="e.g. Aus Reo Scheduling"></div>
    <div class="fg" style="margin-bottom:0"><label>Email Address</label><input type="email" id="ecEmail" placeholder="orders@ausreo.com.au"></div>
  </div>
  <div style="display:flex;gap:10px;margin-top:10px;align-items:center">
    <label style="display:flex;align-items:center;gap:6px;font-size:12px;color:var(--gray-dk);cursor:pointer"><input type="checkbox" id="ecDefault" style="width:auto"> Set as default</label>
    <button class="btn btn-sm" onclick="saveEmailContact()" id="ecAddBtn" style="width:auto;margin-left:auto">Add Contact</button>
    <button class="btn btn-sec btn-sm" onclick="cancelEcEdit()" id="ecCancelBtn" style="display:none;width:auto">Cancel</button>
  </div>
  <div id="ecErr"></div>
</div>
<div class="card">
  <h3 style="font-size:15px;font-weight:700;margin-bottom:12px;color:var(--gray-dk)">Saved (<span>${emailContacts.length}</span>)</h3>
  ${emailContacts.length?`<div class="proj-list">${emailContacts.map(c=>`
    <div class="proj-item" style="align-items:center">
      <div style="flex:1;min-width:0">
        <div style="font-weight:600;color:var(--gray-dk);display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          ${esc(c.label||'(no label)')}
          <span class="pill" style="background:${c.supplier==='ARC'?'#E3F2FD':'#FFF3E0'};color:${c.supplier==='ARC'?'#1565C0':'#E65100'};font-size:9px;padding:2px 8px" title="The supplier this contact belongs to">${esc(c.supplier||'Aus Reo')}</span>
          ${c.is_default?'<span class="pill" style="background:var(--accent-lt);color:var(--accent-dk);font-size:9px;padding:2px 8px">DEFAULT</span>':''}
        </div>
        <div style="font-family:'JetBrains Mono',monospace;font-size:12px;color:var(--muted);margin-top:2px;word-break:break-all">${esc(c.email)}</div>
      </div>
      <div style="display:flex;gap:6px;flex-shrink:0">
        ${c.is_default?'':`<button class="btn btn-ghost btn-sm" onclick="setDefaultContact(${c.id})" title="Make default" style="width:auto">Make Default</button>`}
        <button class="btn btn-ghost btn-sm" onclick="editContact(${c.id})" style="width:auto">Edit</button>
        <button class="btn btn-err btn-sm" onclick="deleteContact(${c.id})" style="width:auto">Delete</button>
      </div>
    </div>`).join('')}</div>`:'<div class="empty"><p>No contacts yet. Add one above.</p></div>'}
</div>`}

let _editingContactId=null;

function editContact(id){
  const c=emailContacts.find(x=>x.id===id);if(!c)return;
  _editingContactId=id;
  $('ecLabel').value=c.label||'';
  $('ecEmail').value=c.email||'';
  $('ecDefault').checked=!!c.is_default;
  $('ecAddBtn').textContent='Save Changes';
  $('ecCancelBtn').style.display='inline-flex';
  $('ecLabel').focus()}

function cancelEcEdit(){
  _editingContactId=null;
  $('ecLabel').value='';$('ecEmail').value='';$('ecDefault').checked=false;
  $('ecAddBtn').textContent='Add Contact';
  $('ecCancelBtn').style.display='none';
  $('ecErr').innerHTML=''}

async function saveEmailContact(){
  const label=$('ecLabel').value.trim(),email=$('ecEmail').value.trim(),isDefault=$('ecDefault').checked;
  const err=$('ecErr');err.innerHTML='';
  if(!label)return err.innerHTML='<div class="error-msg">Label is required</div>';
  if(!email||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return err.innerHTML='<div class="error-msg">Enter a valid email address</div>';
  const btn=$('ecAddBtn');btn.disabled=true;
  try{
    if(isDefault){await sb.from('email_contacts').update({is_default:false}).neq('id',-1)}
    if(_editingContactId){
      const{error}=await sb.from('email_contacts').update({label,email,is_default:isDefault}).eq('id',_editingContactId);
      if(error)throw error;
      await auditLog({action:'UPDATE',field_changed:'email_contact',new_value:label+' <'+email+'>'});
    }else{
      const{error}=await sb.from('email_contacts').insert({label,email,is_default:isDefault,sort_order:emailContacts.length});
      if(error)throw error;
      await auditLog({action:'CREATE',field_changed:'email_contact',new_value:label+' <'+email+'>'});}
    cancelEcEdit();await renderAdminContacts();
  }catch(e){err.innerHTML='<div class="error-msg">'+esc(e.message)+'</div>'}
  btn.disabled=false}

async function setDefaultContact(id){
  const c=emailContacts.find(x=>x.id===id);if(!c)return;
  await sb.from('email_contacts').update({is_default:false}).neq('id',-1);
  await sb.from('email_contacts').update({is_default:true}).eq('id',id);
  await auditLog({action:'UPDATE',field_changed:'email_contact_default',new_value:c.label+' <'+c.email+'>'});
  await renderAdminContacts()}

async function deleteContact(id){
  const c=emailContacts.find(x=>x.id===id);if(!c)return;
  confirmDialog('Delete Contact','Remove <b>'+esc(c.label)+'</b> from the contacts list?','Delete','',async()=>{
    await sb.from('email_contacts').delete().eq('id',id);
    await auditLog({action:'DELETE',field_changed:'email_contact',old_value:c.label+' <'+c.email+'>'});
    await renderAdminContacts()})}

/* ═══ ADMIN: PEOPLE ═══
   Manage names + roles. DBCC = internal staff, eligible for project assignments.
   Aus Reo = supplier contacts, tracked but not assigned to projects. */
async function renderAdminPeople(){
  // Refresh in case another admin added someone since the tab last opened.
  await loadPeople();
  const el=$('adminPeople');
  // The form for adding a new person + the list of existing.
  el.innerHTML=`<div class="card" style="margin-bottom:18px">
    <h3 style="font-size:15px;font-weight:700;margin-bottom:14px;color:var(--gray-dk)">Add Person</h3>
    <div class="row2">
      <div class="fg"><label>Name</label><input type="text" id="newPersonName" placeholder="e.g. Selva D"></div>
      <div class="fg"><label>Role</label><select id="newPersonRole"><option value="DBCC">DBCC</option><option value="Aus Reo">Aus Reo</option></select></div>
    </div>
    <div style="display:flex;gap:10px;margin-top:8px"><button class="btn btn-sm" onclick="addPerson()" style="width:auto">Add Person</button></div>
    <div id="personErr"></div>
  </div>
  <div class="card">
    <h3 style="font-size:15px;font-weight:700;margin-bottom:12px;color:var(--gray-dk)">People (<span>${people.length}</span>)</h3>
    <p style="font-size:11px;color:var(--muted);margin-bottom:14px">DBCC = internal staff (can be assigned to projects). Aus Reo = supplier contacts (tracked only).</p>
    ${people.length===0?'<div class="empty"><p>No people yet. Add some above.</p></div>':`
      <div style="display:flex;flex-direction:column;gap:6px">
        ${people.map(p=>`<div style="display:flex;align-items:center;gap:10px;padding:8px 12px;background:#fff;border:1px solid var(--border);border-radius:6px">
          <span style="flex:1;font-weight:600;color:var(--gray-dk)">${esc(p.name)}</span>
          <select onchange="setPersonRole(${p.id},this.value)" style="padding:4px 8px;border:1px solid var(--border);border-radius:5px;font-size:12px;background:#fff">
            <option value="DBCC"${p.role==='DBCC'?' selected':''}>DBCC</option>
            <option value="Aus Reo"${p.role==='Aus Reo'?' selected':''}>Aus Reo</option>
          </select>
          <button class="btn btn-err btn-sm" onclick="deletePerson(${p.id})" style="width:auto;padding:4px 10px;font-size:11px">Delete</button>
        </div>`).join('')}
      </div>`}
  </div>`;
}
async function addPerson(){
  const name=$('newPersonName').value.trim(),role=$('newPersonRole').value;
  const err=$('personErr');err.innerHTML='';
  if(!name)return err.innerHTML='<div class="error-msg" style="margin-top:8px">Name required</div>';
  if(people.some(p=>p.name.toLowerCase()===name.toLowerCase()))return err.innerHTML='<div class="error-msg" style="margin-top:8px">A person with that name already exists</div>';
  const{error}=await sb.from('people').insert({name,role});
  if(error)return err.innerHTML='<div class="error-msg" style="margin-top:8px">'+esc(error.message)+'</div>';
  await auditLog({action:'CREATE',field_changed:'person',new_value:`${name} (${role})`});
  await renderAdminPeople();
}
async function setPersonRole(id,role){
  const p=people.find(x=>x.id===id);if(!p||p.role===role)return;
  // If demoting from DBCC to Aus Reo, drop their project assignments since Aus Reo can't be assigned.
  let removed=0;
  if(p.role==='DBCC'&&role==='Aus Reo'){
    const{error,count}=await sb.from('project_assignments').delete({count:'exact'}).eq('person_id',id);
    if(!error)removed=count||0;
  }
  await sb.from('people').update({role}).eq('id',id);
  await auditLog({action:'UPDATE',field_changed:'person_role',old_value:`${p.name}: ${p.role}`,new_value:`${p.name}: ${role}${removed?' (removed '+removed+' assignment'+(removed===1?'':'s')+')':''}`});
  await loadPeople();await loadAssignments();renderAdminPeople();
}
function deletePerson(id){
  const p=people.find(x=>x.id===id);if(!p)return;
  const projCount=projectsForPerson(id).length;
  const detailMsg=projCount?`This person is assigned to ${projCount} project${projCount===1?'':'s'}. Those assignments will also be removed. `:'';
  confirmDialog('Delete Person?',`${detailMsg}This cannot be undone.<br><br><b>${esc(p.name)}</b> (${esc(p.role)})`,'Delete','btn-err',async()=>{
    // Cascade in project_assignments handles the assignments side via FK ON DELETE CASCADE.
    const{error}=await sb.from('people').delete().eq('id',id);
    if(error){alert('Error: '+error.message);return}
    await auditLog({action:'DELETE',field_changed:'person',old_value:`${p.name} (${p.role})`});
    await loadPeople();await loadAssignments();renderAdminPeople();
  });
}

/* ═══ ADMIN: PROJECT ASSIGNMENTS ═══
   For each project, multi-select which DBCC people own it. */
async function renderAdminAssign(){
  await loadPeople();await loadAssignments();
  const el=$('adminAssign');
  const dbccPeople=people.filter(p=>p.role==='DBCC');
  if(!projects.length){el.innerHTML='<div class="card"><div class="empty"><p>No projects yet. Add some on the Projects tab.</p></div></div>';return}
  if(!dbccPeople.length){el.innerHTML='<div class="card"><div class="empty"><p>No DBCC people yet. Add some on the People tab first.</p></div></div>';return}
  el.innerHTML=`<div class="card">
    <h3 style="font-size:15px;font-weight:700;margin-bottom:8px;color:var(--gray-dk)">Project Assignments</h3>
    <p style="font-size:11px;color:var(--muted);margin-bottom:14px">Click a name to toggle assignment for that project. Only DBCC people are listed. Used by the Accountability tab.</p>
    <div style="display:flex;flex-direction:column;gap:14px">
      ${projects.map(pr=>{
        const assigned=peopleForProject(pr.name);
        const assignedIds=new Set(assigned.map(p=>p.id));
        return `<div style="padding:12px 14px;background:#fff;border:1px solid var(--border);border-radius:8px">
          <div style="font-weight:700;color:var(--gray-dk);margin-bottom:8px">${esc(pr.name)}</div>
          <div style="display:flex;flex-wrap:wrap;gap:6px">
            ${dbccPeople.map(p=>{
              const on=assignedIds.has(p.id);
              return `<button onclick="toggleAssignment(${jsArg(pr.name)},${p.id})" class="btn btn-sm" style="width:auto;padding:5px 12px;font-size:12px;background:${on?'var(--accent)':'#fff'};color:${on?'#fff':'var(--gray-dk)'};border:1px solid ${on?'var(--accent)':'var(--border)'};font-weight:${on?'600':'500'}">${on?'✓ ':''}${esc(p.name)}</button>`;
            }).join('')}
          </div>
          ${assigned.length===0?'<div style="font-size:11px;color:var(--muted);margin-top:6px;font-style:italic">⚠ Unassigned</div>':''}
        </div>`;
      }).join('')}
    </div>
  </div>`;
}
async function toggleAssignment(projectName,personId){
  const exists=assignments.find(a=>a.project_name===projectName&&a.person_id===personId);
  const p=people.find(x=>x.id===personId);
  if(exists){
    await sb.from('project_assignments').delete().eq('id',exists.id);
    await auditLog({action:'DELETE',field_changed:'assignment',old_value:`${p?.name}: ${projectName}`});
  }else{
    await sb.from('project_assignments').insert({project_name:projectName,person_id:personId});
    await auditLog({action:'CREATE',field_changed:'assignment',new_value:`${p?.name}: ${projectName}`});
  }
  await loadAssignments();renderAdminAssign();
}

/* ═══ ADMIN: ACCOUNTABILITY ═══
   Date-range review showing per-person open issues + resolution times.
   Default range: current Mon-Fri week. */
function getMondayOfThisWeek(){
  const d=new Date();const day=d.getDay();// 0=Sun, 1=Mon ... 6=Sat
  const diff=day===0?-6:1-day;// shift back to Monday
  d.setDate(d.getDate()+diff);d.setHours(0,0,0,0);return d;
}
function getFridayOfThisWeek(){
  const m=getMondayOfThisWeek();const f=new Date(m);f.setDate(m.getDate()+4);f.setHours(23,59,59,999);return f;
}
function fmtIsoDate(d){return d.toISOString().slice(0,10)}
let _accountRange={from:fmtIsoDate(getMondayOfThisWeek()),to:fmtIsoDate(getFridayOfThisWeek())};

async function renderAdminAccount(){
  await loadPeople();await loadAssignments();await loadAppSettings();
  const el=$('adminAccount');
  // Date range filter at top + threshold setting
  el.innerHTML=`<div class="card" style="margin-bottom:14px">
    <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap">
      <div>
        <label style="display:block;font-size:11px;color:var(--gray-dk);font-weight:600;margin-bottom:4px">From</label>
        <input type="date" id="accFrom" value="${esc(_accountRange.from)}" style="padding:6px 9px;border:1px solid var(--border);border-radius:6px;font-size:12px">
      </div>
      <div>
        <label style="display:block;font-size:11px;color:var(--gray-dk);font-weight:600;margin-bottom:4px">To</label>
        <input type="date" id="accTo" value="${esc(_accountRange.to)}" style="padding:6px 9px;border:1px solid var(--border);border-radius:6px;font-size:12px">
      </div>
      <div style="display:flex;gap:6px;margin-top:18px">
        <button class="btn btn-ghost btn-sm" onclick="setAccountPreset('thisWeek')" style="width:auto;padding:6px 12px;font-size:11px">This Week</button>
        <button class="btn btn-ghost btn-sm" onclick="setAccountPreset('lastWeek')" style="width:auto;padding:6px 12px;font-size:11px">Last Week</button>
        <button class="btn btn-ghost btn-sm" onclick="setAccountPreset('last30')" style="width:auto;padding:6px 12px;font-size:11px">Last 30 days</button>
        <button class="btn btn-sm" onclick="applyAccountRange()" style="width:auto;padding:6px 14px;font-size:11px">Apply</button>
      </div>
      <div style="margin-left:auto;border-left:1px solid var(--border);padding-left:14px">
        <label style="display:block;font-size:11px;color:var(--gray-dk);font-weight:600;margin-bottom:4px">Overdue install threshold</label>
        <div style="display:flex;align-items:center;gap:6px"><input type="number" id="overdueThresholdInp" value="${esc(appSettings.overdue_install_days)}" min="1" max="60" style="width:60px;padding:6px;border:1px solid var(--border);border-radius:6px;font-size:12px"><span style="font-size:11px;color:var(--muted)">days</span><button class="btn btn-sm" onclick="saveOverdueThreshold()" style="width:auto;padding:5px 10px;font-size:11px">Save</button></div>
      </div>
    </div>
    ${isDbcc()?priceRefSettingsHtml():''}
  </div>
  <div id="accountBody"></div>`;
  renderAccountBody();
}
function setAccountPreset(p){
  if(p==='thisWeek'){_accountRange={from:fmtIsoDate(getMondayOfThisWeek()),to:fmtIsoDate(getFridayOfThisWeek())}}
  else if(p==='lastWeek'){const m=getMondayOfThisWeek();m.setDate(m.getDate()-7);const f=new Date(m);f.setDate(m.getDate()+4);_accountRange={from:fmtIsoDate(m),to:fmtIsoDate(f)}}
  else if(p==='last30'){const t=new Date();const f=new Date(t);f.setDate(t.getDate()-30);_accountRange={from:fmtIsoDate(f),to:fmtIsoDate(t)}}
  $('accFrom').value=_accountRange.from;$('accTo').value=_accountRange.to;applyAccountRange();
}
function applyAccountRange(){
  _accountRange={from:$('accFrom').value,to:$('accTo').value};
  renderAccountBody();
}
// b5.15 — "Price reference on order emails" (Chris, 5 Nov 2026, a3; Chris sets them): one box per supplier, saved as the
// app_settings rows PRICE_REF_KEYS; an empty box means the default words (PRICE_REF_DEFAULTS). DBCC admin only.
function priceRefSettingsHtml(){
  const box=sup=>`<div><label style="display:block;font-size:11px;color:var(--gray-dk);font-weight:600;margin-bottom:4px">Price reference on order emails — ${esc(sup)}</label>
        <div style="display:flex;align-items:center;gap:6px"><input type="text" id="priceRefInp_${esc(PRICE_REF_KEYS[sup])}" value="${esc(appSettings[PRICE_REF_KEYS[sup]]||'')}" placeholder="${esc(PRICE_REF_DEFAULTS[sup])}" style="width:300px;padding:6px;border:1px solid var(--border);border-radius:6px;font-size:12px"><button class="btn btn-sm" onclick="savePriceRef(${jsArg(sup)})" style="width:auto;padding:5px 10px;font-size:11px">Save</button></div>
        <div style="font-size:11px;color:var(--muted);margin-top:3px">Printed under NEW ORDERS on every order email to ${esc(sup)}. Now: ${esc(priceRefFor(sup))}</div></div>`;
  return `<div style="display:flex;gap:14px;flex-wrap:wrap;margin-top:12px;padding-top:12px;border-top:1px solid var(--border)">${Object.keys(PRICE_REF_KEYS).map(box).join('')}</div>`}
async function savePriceRef(sup){
  if(!isDbcc())return;
  const key=PRICE_REF_KEYS[sup];if(!key)return;
  const el=$('priceRefInp_'+key),v=(el?el.value:'').trim();
  if(v.length>200)return alert('Keep the price reference under 200 characters.');
  const old=appSettings[key]||'';
  await saveAppSetting(key,v);
  await auditLog({action:'UPDATE',field_changed:key,old_value:old,new_value:v});
  alert(`Saved. Order emails to ${sup} will say: ${priceRefFor(sup)}`)}
async function saveOverdueThreshold(){
  const n=parseInt($('overdueThresholdInp').value,10);
  if(isNaN(n)||n<1||n>60)return alert('Enter a number between 1 and 60');
  await saveAppSetting('overdue_install_days',n);
  await auditLog({action:'UPDATE',field_changed:'overdue_install_days',new_value:String(n)});
  alert('Saved. Threshold: '+n+' days');
}

// Render the body of the accountability tab. Heavy lifting:
//  - Pulls audit log entries within the date range
//  - For each DBCC person, computes per-project open issues and resolutions
async function renderAccountBody(){
  const body=$('accountBody');if(!body)return;
  body.innerHTML='<div class="empty"><p>Loading…</p></div>';
  const fromIso=_accountRange.from+'T00:00:00';
  const toIso=_accountRange.to+'T23:59:59';
  // Pull audit log entries in range — used for "resolutions this week" and per-issue resolution times.
  let logs=[];
  try{
    const{data,error}=await sb.from('audit_log').select('*').gte('created_at',fromIso).lte('created_at',toIso).order('created_at',{ascending:true}).limit(2000);
    if(error)throw error;logs=data||[];
  }catch(e){console.warn('[REO] audit log fetch failed:',e.message);logs=[]}
  const dbccPeople=people.filter(p=>p.role==='DBCC');
  if(!dbccPeople.length){
    body.innerHTML='<div class="card"><div class="empty"><p>No DBCC people configured. Add some on the People tab.</p></div></div>';
    return;
  }
  // Per-entry resolution times (audit log: MISMATCH_RESOLVED action).
  // Map of entry_id -> [{when, by}] for resolutions in range.
  const resolutionsInRange={};
  logs.filter(l=>l.action==='MISMATCH_RESOLVED').forEach(l=>{
    if(!resolutionsInRange[l.entry_id])resolutionsInRange[l.entry_id]=[];
    resolutionsInRange[l.entry_id].push({when:l.created_at,by:l.user_identifier||'?'});
  });
  // For each resolved entry, look up the original mismatch detection time from full audit history.
  // Mismatch is "detected" the first time supplier_delivery_date was set to a value different
  // from our_delivery_date. Approximate: use entry creation time if no clear marker.
  const resolvedEntryIds=Object.keys(resolutionsInRange);
  let detectionTimes={};
  if(resolvedEntryIds.length){
    try{
      const{data}=await sb.from('audit_log').select('entry_id,field_changed,old_value,new_value,created_at').in('entry_id',resolvedEntryIds.map(Number)).in('field_changed',['supplier_delivery_date','schedule_attached']).order('created_at',{ascending:true});
      (data||[]).forEach(l=>{
        if(!detectionTimes[l.entry_id])detectionTimes[l.entry_id]=l.created_at;
      });
    }catch(e){/* fallback: use entry created_at */}
  }
  // Build per-person aggregates
  let html='';
  // First a "summary grid" showing all people side-by-side
  html+=`<div class="card" style="margin-bottom:14px">
    <h3 style="font-size:15px;font-weight:700;margin-bottom:6px;color:var(--gray-dk)">Accountability Review</h3>
    <p style="font-size:11px;color:var(--muted);margin-bottom:14px">Range: <b>${fmtDate(_accountRange.from)} → ${fmtDate(_accountRange.to)}</b>. "Open" counts use today's data (not the range). Resolutions and time-to-resolve use the range.</p>
    <div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:12px">
      <thead><tr style="background:#FAFAF8;border-bottom:2px solid var(--border)">
        <th style="text-align:left;padding:8px 10px">Person</th>
        <th style="text-align:left;padding:8px 10px">Projects</th>
        <th style="text-align:right;padding:8px 10px">Open Mismatches</th>
        <th style="text-align:right;padding:8px 10px">Open Unmatched</th>
        <th style="text-align:right;padding:8px 10px">Late Deliveries</th>
        <th style="text-align:right;padding:8px 10px">Overdue Install</th>
        <th style="text-align:right;padding:8px 10px">Resolved (range)</th>
        <th style="text-align:right;padding:8px 10px">Avg Resolution</th>
      </tr></thead>
      <tbody>`;
  dbccPeople.forEach(p=>{
    const projs=projectsForPerson(p.id);
    const myEntries=entries.filter(e=>projs.includes(e.project));
    const open={mm:myEntries.filter(e=>hasMismatch(e)&&e.status!=='Cancelled'),
                un:myEntries.filter(e=>e.unmatched&&e.status!=='Cancelled'),
                lt:myEntries.filter(e=>isLateDelivery(e)),
                od:myEntries.filter(e=>isOverdueInstall(e))};
    // Resolutions in range BY THIS PERSON
    const myResolutions=Object.entries(resolutionsInRange).flatMap(([eid,arr])=>arr.filter(r=>r.by===p.name).map(r=>({eid:Number(eid),when:r.when})));
    let avgMs=0;
    if(myResolutions.length){
      const durations=myResolutions.map(r=>{
        const start=detectionTimes[r.eid];
        if(!start)return null;
        return new Date(r.when).getTime()-new Date(start).getTime();
      }).filter(d=>d!=null&&d>0);
      if(durations.length)avgMs=durations.reduce((a,b)=>a+b,0)/durations.length;
    }
    const avgTxt=avgMs?(avgMs/86400000).toFixed(1)+'d':'—';
    const oldestAge=arr=>arr.length?Math.max(...arr.map(e=>daysAgo(e.entry_date)||0)):0;
    const cell=(arr,colorWhen)=>{
      if(arr.length===0)return '<span style="color:var(--muted)">0</span>';
      const o=oldestAge(arr);
      const col=o>=colorWhen?'var(--err)':'var(--gray-dk)';
      return `<span style="font-weight:700;color:${col}">${arr.length}</span> <span style="font-size:10px;color:var(--muted)">(oldest ${o}d)</span>`;
    };
    html+=`<tr style="border-bottom:1px solid var(--border)">
      <td style="padding:10px;font-weight:600;color:var(--gray-dk)">${esc(p.name)}</td>
      <td style="padding:10px;color:var(--muted);font-size:11px">${projs.length?projs.map(esc).join(', '):'<i>none assigned</i>'}</td>
      <td style="text-align:right;padding:10px">${cell(open.mm,7)}</td>
      <td style="text-align:right;padding:10px">${cell(open.un,7)}</td>
      <td style="text-align:right;padding:10px">${cell(open.lt,3)}</td>
      <td style="text-align:right;padding:10px">${cell(open.od,7)}</td>
      <td style="text-align:right;padding:10px;font-weight:600;color:var(--success)">${myResolutions.length||'—'}</td>
      <td style="text-align:right;padding:10px;font-weight:600;color:var(--gray-dk)">${avgTxt}</td>
    </tr>`;
  });
  // Unassigned aggregate (issues on projects with no one assigned) — for visibility
  const unassignedProjects=projects.filter(pr=>peopleForProject(pr.name).length===0).map(pr=>pr.name);
  if(unassignedProjects.length){
    const myEntries=entries.filter(e=>unassignedProjects.includes(e.project));
    const open={mm:myEntries.filter(e=>hasMismatch(e)&&e.status!=='Cancelled'),
                un:myEntries.filter(e=>e.unmatched&&e.status!=='Cancelled'),
                lt:myEntries.filter(e=>isLateDelivery(e)),
                od:myEntries.filter(e=>isOverdueInstall(e))};
    const total=open.mm.length+open.un.length+open.lt.length+open.od.length;
    if(total){
      html+=`<tr style="border-bottom:1px solid var(--border);background:#FFF8E7">
        <td style="padding:10px;font-weight:600;color:var(--warn-dk)">⚠ Unassigned projects</td>
        <td style="padding:10px;color:var(--muted);font-size:11px">${unassignedProjects.map(esc).join(', ')}</td>
        <td style="text-align:right;padding:10px">${open.mm.length||'<span style="color:var(--muted)">0</span>'}</td>
        <td style="text-align:right;padding:10px">${open.un.length||'<span style="color:var(--muted)">0</span>'}</td>
        <td style="text-align:right;padding:10px">${open.lt.length||'<span style="color:var(--muted)">0</span>'}</td>
        <td style="text-align:right;padding:10px">${open.od.length||'<span style="color:var(--muted)">0</span>'}</td>
        <td style="text-align:right;padding:10px;color:var(--muted)">—</td>
        <td style="text-align:right;padding:10px;color:var(--muted)">—</td>
      </tr>`;
    }
  }
  html+='</tbody></table></div></div>';
  // Per-person drill-down: list the actual issues so it's not just numbers
  dbccPeople.forEach(p=>{
    const projs=projectsForPerson(p.id);
    if(!projs.length)return;
    const myEntries=entries.filter(e=>projs.includes(e.project));
    const issues=[];
    myEntries.filter(e=>hasMismatch(e)&&e.status!=='Cancelled').forEach(e=>issues.push({type:'mismatch',e,age:daysAgo(e.entry_date)||0}));
    myEntries.filter(e=>e.unmatched&&e.status!=='Cancelled').forEach(e=>issues.push({type:'unmatched',e,age:daysAgo(e.entry_date)||0}));
    myEntries.filter(e=>isLateDelivery(e)).forEach(e=>issues.push({type:'late',e,age:daysAgo(e.supplier_delivery_date)||0}));
    myEntries.filter(e=>isOverdueInstall(e)).forEach(e=>issues.push({type:'overdue_install',e,age:daysAgo(e.supplier_delivery_date)||0}));
    if(!issues.length)return;
    issues.sort((a,b)=>b.age-a.age);
    const tag={mismatch:'<span style="background:#FEF3C7;color:#92400E;padding:2px 6px;border-radius:4px;font-size:10px;font-weight:600">MISMATCH</span>',
               unmatched:'<span style="background:#FED7AA;color:#9A3412;padding:2px 6px;border-radius:4px;font-size:10px;font-weight:600">UNMATCHED</span>',
               late:'<span style="background:#FEE2E2;color:#991B1B;padding:2px 6px;border-radius:4px;font-size:10px;font-weight:600">LATE</span>',
               overdue_install:'<span style="background:#FFEDD5;color:#7A4D00;padding:2px 6px;border-radius:4px;font-size:10px;font-weight:600">NO INSTALL</span>'};
    html+=`<div class="card" style="margin-bottom:12px"><h4 style="font-size:13px;font-weight:700;color:var(--gray-dk);margin-bottom:10px">${esc(p.name)} — open issues (${issues.length})</h4>
      <div style="display:flex;flex-direction:column;gap:6px">
        ${issues.map(({type,e,age})=>`<div onclick="showDetail(${e.id})" style="display:flex;align-items:center;gap:10px;padding:8px 10px;background:#fff;border:1px solid var(--border);border-radius:6px;cursor:pointer;font-size:12px" onmouseover="this.style.background='#FAFAF8'" onmouseout="this.style.background='#fff'">
          ${tag[type]}
          <span style="flex:1"><b>${esc(e.project)}</b> / ${esc(e.level||'—')} / ${esc(e.area||'—')}${e.split_reference?' <span style="color:var(--accent-dk);font-size:11px">('+esc(e.split_reference)+')</span>':''}${e.schedule?' · <span style="font-family:\'JetBrains Mono\',monospace;font-size:11px;color:var(--accent-dk)">'+esc(e.schedule)+'</span>':''}</span>
          <span style="white-space:nowrap;color:${age>=7?'var(--err)':'var(--muted)'};font-size:11px;font-weight:600">${age}d</span>
        </div>`).join('')}
      </div></div>`;
  });
  body.innerHTML=html;
}


async function loadAuditLog(){const{data,error}=await sb.from('audit_log').select('*').order('created_at',{ascending:false}).limit(300);
  const el=$('adminAudit');
  el.innerHTML=`<div class="card"><h3 style="font-size:15px;font-weight:700;margin-bottom:12px;color:var(--gray-dk)">Change History</h3><div style="max-height:620px;overflow-y:auto">${error?'<div class="empty">Error</div>':!data?.length?'<div class="empty">No activity</div>':data.map(a=>{const t=new Date(a.created_at).toLocaleString('en-AU');let d='';
    if(a.action==='CREATE')d='Created: <b>'+esc(a.new_value)+'</b>';
    else if(a.action==='BULK_CREATE')d='<b>'+esc(a.new_value)+'</b>';
    else if(a.action==='UPDATE')d='<b>'+esc(a.field_changed)+'</b>: "'+esc(a.old_value)+'" → "'+esc(a.new_value)+'"';
    else if(a.action==='CANCEL')d='<b>Cancelled</b> #'+a.entry_id+(a.new_value?' — '+esc(a.new_value):'');
    else if(a.action==='REINSTATE')d='<b>Reinstated</b> #'+a.entry_id;
    else if(a.action==='DELETE')d='<b>Deleted</b>: '+esc(a.old_value);
    else if(a.action==='EMAIL_SENT')d='<b>Email</b>: '+esc(a.new_value);
    else if(a.action==='ON_HOLD')d='<b>On Hold</b>: '+esc(a.old_value||'')+' → '+esc(a.new_value||'');
    else if(a.action==='MISMATCH_RESOLVED')d='<b>Mismatch resolved</b> #'+a.entry_id;
    else if(a.action==='PROJECT_ADD')d='Project added: <b>'+esc(a.new_value)+'</b>';
    else if(a.action==='PROJECT_EDIT')d='Project edited: '+esc(a.old_value)+' → <b>'+esc(a.new_value)+'</b>';
    else if(a.action==='PROJECT_DELETE')d='Project deleted: <b>'+esc(a.old_value)+'</b>';
    else d=esc(a.action)+': '+esc(a.new_value||'');
    return`<div class="audit-item"><div class="audit-time">${t}<span class="audit-user">${esc(a.user_identifier||'?')}</span></div><div class="audit-details">${d}</div></div>`}).join('')}</div></div>`}

/* ═══ CARD ORDER (b5.14) — Foreman and Site cards stay where they are ═══
   The order is taken when a project / level / area is picked. Every later refresh — your own saves, everyone else's
   (realtime), the Refresh button — keeps it: a card marked delivered changes its look where it is. Cards that appear
   later go into a "new" block at the top (open ones) or onto the end (delivered / cancelled ones), tagged New, so no
   card already on screen moves. Picking another project / level / area, or Re-sort, takes a fresh order. The search
   box only hides cards; it never re-orders. Pure — tests/r1.test.mjs checks it.
     prev:   the state this returned last time (or null)    key:    the picked project / level / area
     list:   the entries to show now (before search)        sortFn: the fresh order    isOpen(e): goes to the top if new
   → {state, top:[{e,isNew}], main:[{e,isNew}], kept}  — kept=false when a fresh order was taken. */
function keepCardOrder(prev,key,list,sortFn,isOpen){
  const byId=new Map(list.map(e=>[e.id,e]));
  let fresh=new Set();
  const row=id=>({e:byId.get(id),isNew:fresh.has(id)});
  if(!prev||prev.key!==key){
    const main=list.slice().sort(sortFn).map(e=>e.id);
    return{state:{key,top:[],main,fresh:[]},top:[],main:main.map(row),kept:false}}
  const known=new Set([...prev.top,...prev.main]);
  const added=list.filter(e=>!known.has(e.id)).sort(sortFn);
  const top=[...added.filter(isOpen).map(e=>e.id),...prev.top.filter(id=>byId.has(id))];
  const main=[...prev.main.filter(id=>byId.has(id)),...added.filter(e=>!isOpen(e)).map(e=>e.id)];
  fresh=new Set([...prev.fresh.filter(id=>byId.has(id)),...added.map(e=>e.id)]);
  return{state:{key,top,main,fresh:[...fresh]},top:top.map(row),main:main.map(row),kept:true}}
// Keep the card you're looking at where it is on screen when the list is drawn again (only once you've scrolled — at
// the top of the page new cards simply show).
function cardAnchor(box){
  if(!box||window.scrollY<=0)return null;
  for(const c of box.querySelectorAll('[data-card-id]')){const r=c.getBoundingClientRect();if(r.bottom>0)return{id:c.getAttribute('data-card-id'),top:r.top}}
  return null}
function restoreCardAnchor(box,a){
  if(!a)return;
  const c=[...box.querySelectorAll('[data-card-id]')].find(x=>x.getAttribute('data-card-id')===a.id);if(!c)return;
  const d=c.getBoundingClientRect().top-a.top;if(Math.abs(d)>=1)window.scrollBy(0,d)}
// The cards on screen: a line saying how many are new (with Re-sort), the block of new open cards, then the kept list.
function cardListsHtml(top,main,cardFn,view){
  const n=top.length+main.filter(x=>x.isNew).length;
  let h='';
  if(n)h+=`<div class="card-new-bar"><span><b>${n} new</b> since you opened this list${top.length?' — at the top':''}, marked New.</span><button class="btn btn-ghost btn-sm" onclick="resortCards(${jsArg(view)})" style="width:auto">Re-sort</button></div>`;
  if(top.length)h+='<div class="sv-list sv-list-new">'+top.map(cardFn).join('')+'</div>';
  if(main.length)h+='<div class="sv-list">'+main.map(cardFn).join('')+'</div>';
  return h}
function resortCards(view){if(view==='foreman')resortForeman();else if(view==='site')resortSite()}
function cardMatches(e,fq){return !fq||[e.schedule,e.project,e.level,e.area].some(f=>(f||'').toLowerCase().includes(fq))}

/* ═══ SITE VIEW (steel fixers — read-only) ═══ */
function populateSiteDropdowns(){
  const pSel=$('svProj');
  if(pSel){
    const keep=pSel.value;   // b5.14: a projects refresh keeps the picked project (it used to reset the view)
    pSel.innerHTML='<option value="">All Projects</option>';projects.forEach(p=>pSel.appendChild(new Option(p.name,p.name)));
    if(keep&&projects.some(p=>p.name===keep))pSel.value=keep}
  refreshSiteLevelAreaOptions();   // keeps the picked level / area when the project still has them
}

function subscribeSiteRealtime(){
  sb.channel('sv_e').on('postgres_changes',{event:'*',schema:'public',table:'entries'},()=>loadEntries().then(()=>renderSite())).subscribe();
  sb.channel('sv_p').on('postgres_changes',{event:'*',schema:'public',table:'projects'},()=>loadProjects().then(()=>{populateSiteDropdowns();renderSite()})).subscribe()}

let svOrder=null;   // b5.14: the card order taken when this project / level / area was picked (keepCardOrder)
// Fresh order: pending / ordered first by DBCC requested date (soonest first), then delivered, then cancelled.
const SV_RANK={'Not Ordered':0,'Ordered':1,'Scheduled':2,'Delivered':3,'Cancelled':4};
function svSort(a,b){const ra=SV_RANK[a.status]??99,rb=SV_RANK[b.status]??99;if(ra!==rb)return ra-rb;
  return new Date(a.our_delivery_date||'2099-01-01')-new Date(b.our_delivery_date||'2099-01-01')}
function resortSite(){svOrder=null;renderSite()}
function renderSite(){
  // Narrow the Level/Area dropdowns to the project's own lists first, so the filters read below are the ones on screen.
  refreshSiteLevelAreaOptions();
  const fp=$('svProj').value,fl=$('svLevel').value,fa=$('svArea').value,fq=($('svSearch').value||'').toLowerCase().trim();
  const w=$('siteList');
  // Step-by-step gating: require a project first
  if(!fp){
    svOrder=null;
    $('siteCountNum').textContent=0;
    w.innerHTML='<div class="sv-empty" style="padding:80px 20px"><div style="font-size:40px;margin-bottom:10px">📁</div><p style="font-size:14px;font-weight:600;color:var(--gray-dk);margin-bottom:4px">Select a project to begin</p><p>Pick a project from the dropdown above to see schedules and markup plans.</p></div>';
    return}
  let list=entries.filter(e=>e.project===fp);
  if(fl)list=list.filter(e=>e.level===fl);
  if(fa)list=list.filter(e=>e.area===fa);
  const r=keepCardOrder(svOrder,JSON.stringify([fp,fl,fa]),list,svSort,e=>e.status!=='Delivered'&&e.status!=='Cancelled');
  svOrder=r.state;
  const top=r.top.filter(x=>cardMatches(x.e,fq)),main=r.main.filter(x=>cardMatches(x.e,fq));
  $('siteCountNum').textContent=top.length+main.length;
  if(!top.length&&!main.length){w.innerHTML='<div class="sv-empty"><p>No schedules match these filters.</p></div>';return}
  const anchor=r.kept?cardAnchor(w):null;
  w.innerHTML=cardListsHtml(top,main,siteCardHtml,'site');
  restoreCardAnchor(w,anchor)}
function siteCardHtml({e,isNew}){
    const mp=parseMarkups(e.markup_plans);
    const cls=(e.status==='Delivered'?' delivered':e.status==='Cancelled'?' cancelled':'')+(isNew?' is-new':'');
    const statusPill=`<span class="pill ${ST_CLS[e.status]||'pill-notordered'}">${esc(e.status)}</span>`;
    // Files section
    let filesHtml='';
    if(e.file_url){filesHtml+=`<a class="sv-file-link" ${fileLinkAttrs(e.file_url)}><span class="sv-file-icon">📄</span><span class="sv-file-name">${esc(e.file_name||'Schedule')}</span></a>`}
    mp.forEach(m=>{filesHtml+=`<a class="sv-file-link markup" ${fileLinkAttrs(m.url)}><span class="sv-file-icon">📐</span><span class="sv-file-name">${esc(m.name||'Markup plan')}</span></a>`});
    if(!filesHtml)filesHtml='<div class="sv-no-files">No files attached yet</div>';
    return `<div class="sv-card${cls}" data-card-id="${e.id}">
      <div class="sv-card-head">
        <div style="flex:1;min-width:0">
          <div class="sv-proj">${esc(e.project)}</div>
          <div class="sv-loc">${esc(e.level||'—')} / ${esc(e.area||'—')}${e.split_reference?' ('+esc(e.split_reference)+')':''}</div>
        </div>
        ${isNew?'<span class="pill pill-new" title="Added since you opened this list">New</span>':''}
        ${e.schedule?`<span class="sv-sched">${esc(e.schedule)}</span>`:''}
      </div>
      <div class="sv-date">📅 DBCC Requested Delivery: <b>${fmtDate(e.our_delivery_date)||'Not set'}</b> · ${statusPill}</div>
      <div class="sv-files">${filesHtml}</div>
    </div>`}

// When the project changes in Site View, narrow the Level/Area dropdowns to that project's lists.
function refreshSiteLevelAreaOptions(){
  const fp=$('svProj').value;
  const lSel=$('svLevel'),aSel=$('svArea');if(!lSel||!aSel)return;
  const prevL=lSel.value,prevA=aSel.value;
  let levels=[],areas=[];
  if(fp){const p=projects.find(x=>x.name===fp);if(p){levels=p.levels.slice();areas=p.areas.slice()}}
  else{const allL=new Set(),allA=new Set();projects.forEach(p=>{p.levels.forEach(l=>allL.add(l));p.areas.forEach(a=>allA.add(a))});levels=[...allL].sort();areas=[...allA].sort()}
  lSel.innerHTML='<option value="">All Levels</option>';levels.forEach(l=>lSel.appendChild(new Option(l,l)));
  aSel.innerHTML='<option value="">All Areas</option>';areas.forEach(a=>aSel.appendChild(new Option(a,a)));
  // Preserve prior selection if still valid; otherwise reset
  if(levels.includes(prevL))lSel.value=prevL;
  if(areas.includes(prevA))aSel.value=prevA}

/* ═══ FOREMAN VIEW (b5.2) ═══
   Like site view but with write access to: installed_date + Delivered status.
   Name prompt on first open (localStorage), audit-logged as the foreman's name. */
let foremanName='';
function saveForemanName(){
  const n=($('fmNameInput').value||'').trim();if(!n)return alert('Please enter your name');
  foremanName=n;localStorage.setItem('reo_foreman_name',n);
  $('fmNameOverlay').classList.remove('show');$('fmUserChip').textContent=n;
  // The init() name gate returned early; now that the name is set, re-run init to render the app.
  init();
}
// Audit log helper that uses the foreman's name instead of userName.
// Defensive: if there's no name (shouldn't happen since UI now blocks until set), refuse to
// write a generic 'Foreman' row and re-show the prompt so the gap doesn't go unnoticed.
async function foremanAudit(o){
  if(!foremanName||!foremanName.trim()){
    console.warn('[REO] foremanAudit blocked — no foreman name set. Operation:',o);
    try{$('fmNameOverlay').classList.add('show')}catch(_){}
    return new Error('No foreman name set');
  }
  const{error}=await sb.from('audit_log').insert({...o,user_identifier:foremanName});
  if(error)console.warn('[REO] foremanAudit insert failed:',error.message,o);
  return error;
}
function populateForemanDropdowns(){
  const ps=$('fmProj');if(!ps)return;
  const keep=ps.value;   // b5.14: a projects refresh keeps the picked project (it used to reset the cards to "Select a project")
  ps.innerHTML='<option value="">All Projects</option>';
  projects.forEach(p=>ps.appendChild(new Option(p.name,p.name)));
  if(keep&&projects.some(p=>p.name===keep))ps.value=keep;
  refreshForemanLevelAreaOptions();
}
function refreshForemanLevelAreaOptions(){
  const fp=$('fmProj').value;const lSel=$('fmLevel'),aSel=$('fmArea');if(!lSel||!aSel)return;
  const prevL=lSel.value,prevA=aSel.value;let levels=[],areas=[];
  if(fp){const p=projects.find(x=>x.name===fp);if(p){levels=p.levels.slice();areas=p.areas.slice()}}
  else{const allL=new Set(),allA=new Set();projects.forEach(p=>{p.levels.forEach(l=>allL.add(l));p.areas.forEach(a=>allA.add(a))});levels=[...allL].sort();areas=[...allA].sort()}
  lSel.innerHTML='<option value="">All Levels</option>';levels.forEach(l=>lSel.appendChild(new Option(l,l)));
  aSel.innerHTML='<option value="">All Areas</option>';areas.forEach(a=>aSel.appendChild(new Option(a,a)));
  if(levels.includes(prevL))lSel.value=prevL;
  if(areas.includes(prevA))aSel.value=prevA;
}
function subscribeForemanRealtime(){
  sb.channel('fm_e').on('postgres_changes',{event:'*',schema:'public',table:'entries'},()=>loadEntries().then(()=>{renderForeman();if($('reportPage')&&$('reportPage').style.display==='block')renderReportPage()})).subscribe();
  sb.channel('fm_p').on('postgres_changes',{event:'*',schema:'public',table:'projects'},()=>loadProjects().then(()=>{populateForemanDropdowns();renderForeman()})).subscribe();
}
// REO install detail — how a schedule was fixed (for checking Legacy's invoices).
// null/'' = Legacy on tonnage (standard); the other three are recorded by the foreman.
const INSTALL_DETAILS=[
  {v:'',label:'Legacy – tonnage (standard)'},
  {v:'legacy_day_labour',label:'Legacy – day labour'},
  {v:'dbcc_starter_only',label:'DBCC installed – starter only'},
  {v:'dbcc_full',label:'DBCC installed – full schedule'}
];
function installDetailLabel(v){const o=INSTALL_DETAILS.find(x=>x.v===(v||''));return o?o.label:'Legacy – tonnage (standard)'}
function installDetailShort(v){return v==='legacy_day_labour'?'Legacy day labour':v==='dbcc_starter_only'?'DBCC starter only':v==='dbcc_full'?'DBCC full schedule':'—'}
let fmOrder=null;   // b5.14: the card order taken when this project / level / area was picked (keepCardOrder)
// Fresh order: not delivered first by DBCC requested date (soonest first), then delivered.
function fmSort(a,b){const da=a.status==='Delivered'?1:0,db=b.status==='Delivered'?1:0;if(da!==db)return da-db;
  return new Date(a.our_delivery_date||'2099-01-01')-new Date(b.our_delivery_date||'2099-01-01')}
function resortForeman(){fmOrder=null;renderForeman()}
function renderForeman(){
  // Narrow the Level/Area dropdowns to the project's own lists first, so the filters read below are the ones on screen.
  refreshForemanLevelAreaOptions();
  const fp=$('fmProj').value,fl=$('fmLevel').value,fa=$('fmArea').value,fq=($('fmSearch').value||'').toLowerCase().trim();
  const w=$('foremanList');
  if(!fp){
    fmOrder=null;
    $('fmCountNum').textContent=0;
    w.innerHTML='<div class="sv-empty" style="padding:80px 20px"><div style="font-size:40px;margin-bottom:10px">📁</div><p style="font-size:14px;font-weight:600;color:var(--gray-dk);margin-bottom:4px">Select a project to begin</p><p>Pick a project from the dropdown above to see deliveries.</p></div>';
    return}
  let list=entries.filter(e=>e.project===fp&&e.status!=='Cancelled');
  if(fl)list=list.filter(e=>e.level===fl);
  if(fa)list=list.filter(e=>e.area===fa);
  // b5.14: the order is taken once and then kept — a card marked delivered or edited stays where it is.
  const r=keepCardOrder(fmOrder,JSON.stringify([fp,fl,fa]),list,fmSort,e=>e.status!=='Delivered');
  fmOrder=r.state;
  const top=r.top.filter(x=>cardMatches(x.e,fq)),main=r.main.filter(x=>cardMatches(x.e,fq));
  $('fmCountNum').textContent=top.length+main.length;
  if(!top.length&&!main.length){w.innerHTML=dayLabourStandAloneHtml(fp,fl,fa)+'<div class="sv-empty"><p>No deliveries match these filters.</p></div>';return}
  const anchor=r.kept?cardAnchor(w):null;
  w.innerHTML=dayLabourStandAloneHtml(fp,fl,fa)+cardListsHtml(top,main,foremanCardHtml,'foreman');
  restoreCardAnchor(w,anchor)}
function foremanCardHtml({e,isNew}){
    const delivered=e.status==='Delivered';
    const cls=(delivered?' delivered':'')+(isNew?' is-new':'');
    const statusPill=`<span class="pill ${ST_CLS[e.status]||'pill-notordered'}">${esc(e.status)}</span>`;
    let filesHtml='';
    if(e.file_url){filesHtml+=`<a class="sv-file-link" ${fileLinkAttrs(e.file_url)}><span class="sv-file-icon">📄</span><span class="sv-file-name">${esc(e.file_name||'Schedule')}</span></a>`}
    const mp=parseMarkups(e.markup_plans);
    mp.forEach(m=>{filesHtml+=`<a class="sv-file-link markup" ${fileLinkAttrs(m.url)}><span class="sv-file-icon">📐</span><span class="sv-file-name">${esc(m.name||'Markup plan')}</span></a>`});
    if(!filesHtml)filesHtml='<div class="sv-no-files">No files attached yet</div>';
    // Action row: install date + delivered toggle
    const installHtml=e.installed_date
      ? `<div class="fm-installed">✓ Installed: <b>${fmtDate(e.installed_date)}</b> <button class="fm-mini-btn" onclick="foremanSetInstall(${e.id})">Change</button></div>`
      : `<button class="fm-action-btn install" onclick="foremanSetInstall(${e.id})">📌 Set Install Date</button>`;
    const deliveredHtml=delivered
      ? `<button class="fm-action-btn undo" onclick="foremanUndoDelivered(${e.id})">↩ Undo Delivered</button>`
      : `<button class="fm-action-btn deliver" onclick="foremanMarkDelivered(${e.id})">✓ Mark Delivered</button>`;
    // Progress bar (0-100). Green at 100, blue in progress, grey at 0.
    const pct=e.progress_pct!=null?e.progress_pct:0;
    const pctColor=pct>=100?'#2E7D32':(pct>0?'#1565C0':'#ccc');
    const progressHtml=`<div class="fm-progress"><div class="fm-bar"><div class="fm-bar-fill" style="width:${pct}%;background:${pctColor}"></div></div><span class="fm-pct">${pct}%</span><button class="fm-mini-btn" onclick="foremanSetProgress(${e.id})">Set %</button></div>`;
    // Legacy day-labour flag — one-tap toggle (with a fail-safe confirm in the handler).
    // REO install-detail dropdown (single mutually-exclusive choice; unset = Legacy tonnage).
    const idv=e.install_detail||'';
    const installDetailHtml=`<div class="fm-install-row"><span class="fm-install-lbl">REO install</span><select class="fm-install${idv?' set':''}${idv.startsWith('dbcc')?' dbcc':''}" onchange="foremanSetInstallDetail(${e.id},this)" title="How this schedule was fixed — for checking Legacy's invoices">${INSTALL_DETAILS.map(o=>`<option value="${esc(o.v)}"${o.v===idv?' selected':''}>${esc(o.label)}</option>`).join('')}</select></div>`;
    // Foreman notes (who did what) — attributed chunks.
    const fnotes=parseChunks(e.foreman_notes);
    const notesHtml=`<div class="fm-notes">${fnotes.length?fnotes.map(c=>`<div class="fm-note">📝 ${esc(c.text)} <span class="fm-note-meta">— ${esc((c.authors||[]).join(', '))}${c.created_at?' · '+esc(fmtDate(String(c.created_at).slice(0,10))):''}</span></div>`).join(''):'<div class="fm-note-empty">No notes yet</div>'}<button class="fm-mini-btn" onclick="foremanAddNote(${e.id})">+ Note</button></div>`;
    return `<div class="sv-card${cls}" data-card-id="${e.id}">
      <div class="sv-card-head">
        <div style="flex:1;min-width:0">
          <div class="sv-proj">${esc(e.project)}</div>
          <div class="sv-loc">${esc(e.level||'—')} / ${esc(e.area||'—')}${e.split_reference?' ('+esc(e.split_reference)+')':''}</div>
        </div>
        ${isNew?'<span class="pill pill-new" title="Added since you opened this list">New</span>':''}
        ${e.schedule?`<span class="sv-sched">${esc(e.schedule)}</span>`:''}
      </div>
      <div class="sv-date">📅 DBCC Requested Delivery: <b>${fmtDate(e.our_delivery_date)||'Not set'}</b> · ${statusPill}</div>
      <div class="sv-files">${filesHtml}</div>
      <div class="fm-actions">${deliveredHtml}${installHtml}</div>
      ${installDetailHtml}
      ${progressHtml}
      ${notesHtml}
      ${dayLabourCardHtml(e)}
    </div>`}

// b5.14: every foreman write checks the database took it (writeEntry) before its history line is written.
async function foremanMarkDelivered(id){
  const e=entries.find(x=>x.id===id);if(!e)return;
  const no=await writeEntry(id,{status:'Delivered'});
  if(no){alert('Not marked delivered — '+no);await loadEntries();renderForeman();return}
  await foremanAudit({entry_id:id,action:'UPDATE',field_changed:'status',old_value:e.status,new_value:'Delivered'});
  await loadEntries();renderForeman();
}
async function foremanUndoDelivered(id){
  const e=entries.find(x=>x.id===id);if(!e)return;
  // Revert to a sensible prior status: Scheduled if it has a schedule, else Ordered/Not Ordered.
  const revert=e.schedule?'Scheduled':(e.our_delivery_date?'Ordered':'Not Ordered');
  const no=await writeEntry(id,{status:revert});
  if(no){alert('Delivered not undone — '+no);await loadEntries();renderForeman();return}
  await foremanAudit({entry_id:id,action:'UPDATE',field_changed:'status',old_value:'Delivered',new_value:revert+' (undo)'});
  await loadEntries();renderForeman();
}
function foremanSetInstall(id){
  const e=entries.find(x=>x.id===id);if(!e)return;
  $('weightModal').innerHTML=`<h3>Install Date<button class="modal-close" onclick="closeOv('weightOv')">&times;</button></h3><p style="font-size:12px;color:var(--muted);margin-bottom:10px">${esc(e.project)} / ${esc(e.level||'—')} / ${esc(e.area||'—')}${e.schedule?' · '+esc(e.schedule):''}</p><div class="fg"><label style="display:block;margin-bottom:4px">Date installed on site</label><input type="date" id="fmDateInp" value="${esc(e.installed_date||'')}"></div><div style="display:flex;gap:8px;justify-content:space-between;margin-top:14px"><button class="btn btn-err btn-sm" onclick="foremanClearInstall(${id})" style="width:auto" ${e.installed_date?'':'disabled'}>Clear</button><div style="display:flex;gap:8px"><button class="btn btn-sec btn-sm" onclick="closeOv('weightOv')">Cancel</button><button class="btn btn-sm" onclick="foremanSaveInstall(${id})" style="width:auto">Save</button></div></div>`;
  $('weightOv').classList.add('show');
}
async function foremanSaveInstall(id){
  const v=$('fmDateInp').value,nv=v||null;const e=entries.find(x=>x.id===id);
  const upd={installed_date:nv};
  if(nv)upd.progress_pct=100;   // installed on site = 100% done
  const no=await writeEntry(id,upd);
  if(no){alert('Install date not saved — '+no);return}
  await foremanAudit({entry_id:id,action:'UPDATE',field_changed:'installed_date',old_value:String((e&&e.installed_date)||''),new_value:String(nv||'')});
  closeOv('weightOv');await loadEntries();renderForeman();
}
function foremanSetProgress(id){
  const e=entries.find(x=>x.id===id);if(!e)return;
  $('weightModal').innerHTML=`<h3>Progress %<button class="modal-close" onclick="closeOv('weightOv')">&times;</button></h3><p style="font-size:12px;color:var(--muted);margin-bottom:10px">${esc(e.project)} / ${esc(e.level||'—')} / ${esc(e.area||'—')}${e.schedule?' · '+esc(e.schedule):''}</p><div class="fg"><label style="display:block;margin-bottom:4px">How much is installed? (0–100%)</label><input type="number" min="0" max="100" id="fmPctInp" value="${esc(e.progress_pct!=null?e.progress_pct:'')}" placeholder="0"></div><div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px"><button class="btn btn-sec btn-sm" onclick="closeOv('weightOv')">Cancel</button><button class="btn btn-sm" onclick="foremanSaveProgress(${id})" style="width:auto">Save</button></div>`;
  $('weightOv').classList.add('show');
  setTimeout(()=>{const t=$('fmPctInp');if(t)t.focus()},60);
}
async function foremanSaveProgress(id){
  let v=parseInt($('fmPctInp').value,10);if(isNaN(v))v=0;v=Math.max(0,Math.min(100,v));
  const e=entries.find(x=>x.id===id);
  const no=await writeEntry(id,{progress_pct:v});
  if(no){alert('Progress not saved — '+no);return}
  await foremanAudit({entry_id:id,action:'UPDATE',field_changed:'progress_pct',old_value:String(!e||e.progress_pct==null?'':e.progress_pct),new_value:String(v)});
  closeOv('weightOv');await loadEntries();renderForeman();
}
function foremanSetInstallDetail(id,sel){
  const e=entries.find(x=>x.id===id);if(!e)return;
  const prev=e.install_detail||'', next=sel.value||'';
  sel.value=prev;               // revert the control now; a confirmed save re-renders it
  if(next===prev)return;
  const what=esc(e.schedule||((e.level||'—')+' / '+(e.area||'—')));
  if(prev===''){ foremanSaveInstallDetail(id,next); return; }   // first set — no confirm (picking is deliberate)
  confirmDialog('Change REO install detail?',
    `Change <b>${what}</b> from <b>${esc(installDetailLabel(prev))}</b> to <b>${esc(installDetailLabel(next))}</b>?`,
    'Change','',()=>foremanSaveInstallDetail(id,next));
}
async function foremanSaveInstallDetail(id,val){
  const e=entries.find(x=>x.id===id);if(!e)return;
  const nv=val||null;
  const no=await writeEntry(id,{install_detail:nv});
  if(no){alert('Could not save the REO install detail — '+no);await loadEntries();renderForeman();return}
  await foremanAudit({entry_id:id,action:'UPDATE',field_changed:'install_detail',old_value:String(e.install_detail||''),new_value:String(nv||'')});
  await loadEntries();renderForeman();
}
function foremanAddNote(id){
  const e=entries.find(x=>x.id===id);if(!e)return;
  $('weightModal').innerHTML=`<h3>Add Note<button class="modal-close" onclick="closeOv('weightOv')">&times;</button></h3><p style="font-size:12px;color:var(--muted);margin-bottom:10px">${esc(e.project)} / ${esc(e.level||'—')} / ${esc(e.area||'—')}${e.schedule?' · '+esc(e.schedule):''}</p><div class="fg"><label style="display:block;margin-bottom:4px">Note — who did what / detail</label><textarea id="fmNoteInp" rows="3" placeholder="e.g. Slab crew installed top mesh, 60% done"></textarea></div><div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px"><button class="btn btn-sec btn-sm" onclick="closeOv('weightOv')">Cancel</button><button class="btn btn-sm" onclick="foremanSaveNote(${id})" style="width:auto">Add</button></div>`;
  $('weightOv').classList.add('show');
  setTimeout(()=>{const t=$('fmNoteInp');if(t)t.focus()},60);
}
async function foremanSaveNote(id){
  const txt=$('fmNoteInp').value.trim();if(!txt)return;
  const e=entries.find(x=>x.id===id);if(!e){alert('This entry is no longer in the list — refresh.');return}
  const chunks=parseChunks(e.foreman_notes);
  chunks.push({text:txt,authors:[foremanName||'Foreman'],created_at:new Date().toISOString()});
  const no=await writeEntry(id,{foreman_notes:chunksToJson(chunks)});
  if(no){alert('Note not added — '+no);return}
  await foremanAudit({entry_id:id,action:'UPDATE',field_changed:'foreman_notes',new_value:'Note added: '+txt.slice(0,60)});
  closeOv('weightOv');await loadEntries();renderForeman();
}

/* ═══ FOREMAN REPORT (delivery / install, colour-coded, PDF + CSV) ═══ */
function reoRowState(e){
  if(e.installed_date)return{label:'Installed',bg:'#E8F5E9',fg:'#2E7D32'};
  if(isOverdueInstall(e))return{label:'Overdue install',bg:'#FDECEA',fg:'#C62828'};
  if(e.status==='Delivered')return{label:'Delivered',bg:'#FFF4E5',fg:'#E65100'};
  if((e.progress_pct||0)>0)return{label:'In progress',bg:'#E3F2FD',fg:'#1565C0'};
  return{label:e.status||'—',bg:'#fff',fg:'#555'};
}
// b5.13 — the Delivery / Install report is a PAGE of the foreman view (Chris, 28 Oct): filters at the top, the table live
// under them, CSV and Print / PDF on the page. #report in the URL keeps it open across a reload. The exports read the
// same rows the page shows (window._reoReport), as before.
function openReportPage(){
  const sel=$('rpProj');
  if(sel&&sel.options.length<=1)projects.forEach(p=>{const o=document.createElement('option');o.textContent=p.name;sel.appendChild(o)});
  const fp=$('fmProj');if(fp&&fp.value&&sel&&!sel.value)sel.value=fp.value;   // carry the foreman page's project filter over
  $('foremanMain').style.display='none';$('reportPage').style.display='block';
  if(location.hash!=='#report')history.replaceState(null,'',location.pathname+location.search+'#report');
  renderReportPage();window.scrollTo(0,0);
}
function closeReportPage(){
  $('reportPage').style.display='none';$('foremanMain').style.display='';
  if(location.hash==='#report')history.replaceState(null,'',location.pathname+location.search);
}
function openForemanReport(){openReportPage()}   // older buttons / bookmarks
function renderReportPage(){
  if(!$('rpProj'))return;
  const proj=$('rpProj').value,dt=$('rpDateType').value,from=$('rpFrom').value,to=$('rpTo').value,st=$('rpStatus').value,inst=$('rpInstall').value,q=($('rpSearch').value||'').trim().toLowerCase();
  let list=entries.filter(e=>e.status!=='Cancelled');
  if(proj)list=list.filter(e=>e.project===proj);
  if(from||to)list=list.filter(e=>{const d=e[dt];if(!d)return false;if(from&&d<from)return false;if(to&&d>to)return false;return true});
  if(st)list=list.filter(e=>reoRowState(e).label===st);
  if(inst)list=list.filter(e=>(e.install_detail||'standard')===inst);
  if(q)list=list.filter(e=>[e.schedule,e.level,e.area,e.project].some(v=>String(v||'').toLowerCase().includes(q)));
  list.sort((a,b)=>String((a.project||'')+(a.level||'')+(a.area||'')).localeCompare(String((b.project||'')+(b.level||'')+(b.area||''))));
  const rows=list.map(e=>({e,state:reoRowState(e)}));
  const dtLabel={installed_date:'Installed date',supplier_delivery_date:'Production delivery date',our_delivery_date:'DBCC requested delivery date'}[dt];
  const summary=(proj||'All projects')+' · '+dtLabel+(from||to?(' · '+(from?fmtDate(from):'…')+' to '+(to?fmtDate(to):'…')):' · all dates');
  window._reoReport={rows,summary};
  const body=rows.length?`<div class="tscroll"><table><thead><tr><th>Code</th><th>Project</th><th>Level / Area</th><th>Delivered</th><th>Installed</th><th>%</th><th>Status</th><th>REO install</th><th>Notes</th></tr></thead><tbody>${rows.map(r=>`<tr style="background:${r.state.bg}"><td style="font-family:'JetBrains Mono',monospace">${esc(r.e.schedule||'—')}</td><td>${esc(r.e.project)}</td><td>${esc((r.e.level||'—')+' / '+(r.e.area||'—'))}</td><td style="white-space:nowrap">${fmtDate(r.e.supplier_delivery_date||r.e.our_delivery_date)||'—'}</td><td style="white-space:nowrap">${fmtDate(r.e.installed_date)||'—'}</td><td>${r.e.progress_pct!=null?r.e.progress_pct+'%':'—'}</td><td style="color:${r.state.fg};font-weight:700;white-space:nowrap">${esc(r.state.label)}</td><td>${esc(installDetailShort(r.e.install_detail))}</td><td style="font-size:11px;color:var(--muted)">${esc(chunksToPlain(parseChunks(r.e.foreman_notes)))}</td></tr>`).join('')}</tbody></table></div>`:'<p style="color:var(--muted)">No rows match those filters.</p>';
  $('rpSummary').textContent=`${summary} · ${rows.length} rows`;
  $('rpResult').innerHTML=body;
}
function generateForemanReport(){renderReportPage()}   // older name
function printForemanReport(){
  const d=window._reoReport;if(!d)return;
  const rows=d.rows.map(r=>`<tr style="background:${r.state.bg}"><td class="nc">${esc(r.e.schedule||'—')}</td><td>${esc(r.e.project)}</td><td>${esc((r.e.level||'—')+' / '+(r.e.area||'—'))}</td><td class="nc">${fmtDate(r.e.supplier_delivery_date||r.e.our_delivery_date)||'—'}</td><td class="nc">${fmtDate(r.e.installed_date)||'—'}</td><td class="nc">${r.e.progress_pct!=null?r.e.progress_pct+'%':'—'}</td><td style="color:${r.state.fg};font-weight:bold">${esc(r.state.label)}</td><td>${esc(installDetailShort(r.e.install_detail))}</td><td>${esc(chunksToPlain(parseChunks(r.e.foreman_notes)))}</td></tr>`).join('');
  const html=`<!doctype html><html><head><meta charset="utf-8"><title>REO Delivery & Install Report</title><style>
@page{size:A4 landscape;margin:8mm}
body{font-family:Arial,Helvetica,sans-serif;padding:16px;color:#222}
h2{margin:0 0 4px;font-size:16px}.sub{color:#666;font-size:11px;margin-bottom:10px}
table{border-collapse:collapse;width:100%;table-layout:fixed}
th,td{border:1px solid #bbb;padding:3px 5px;text-align:left;font-size:10px;vertical-align:top;overflow-wrap:anywhere}
th{background:#eee}
.nc{white-space:nowrap}
col.c-code{width:58px}col.c-proj{width:92px}col.c-la{width:140px}col.c-d{width:58px}col.c-i{width:58px}col.c-p{width:40px}col.c-s{width:66px}col.c-dl{width:74px}
</style></head><body><h2>REO — Delivery & Install Report</h2><div class="sub">${esc(d.summary)} · ${d.rows.length} rows · generated ${new Date().toLocaleString('en-AU')}</div><table><colgroup><col class="c-code"><col class="c-proj"><col class="c-la"><col class="c-d"><col class="c-i"><col class="c-p"><col class="c-s"><col class="c-dl"><col></colgroup><thead><tr><th>Control Code</th><th>Project</th><th>Level / Area</th><th>Delivered</th><th>Installed</th><th>Prog</th><th>Status</th><th>REO install</th><th>Notes</th></tr></thead><tbody>${rows}</tbody></table></body></html>`;
  const w=window.open('','_blank');if(!w){alert('Popup blocked — allow popups to print the report.');return}
  w.document.write(html);w.document.close();w.focus();setTimeout(()=>w.print(),350);
}
function foremanReportCSV(){
  const d=window._reoReport;if(!d)return;
  const h=['Control Code','Project','Level','Area','Delivered','Installed','Progress %','Status','REO install','Notes'];
  const rows=d.rows.map(r=>[r.e.schedule||'',r.e.project,r.e.level||'',r.e.area||'',r.e.supplier_delivery_date||r.e.our_delivery_date||'',r.e.installed_date||'',r.e.progress_pct!=null?r.e.progress_pct:'',r.state.label,r.e.install_detail?installDetailShort(r.e.install_detail):'',chunksToPlain(parseChunks(r.e.foreman_notes))]);
  const csv=[h,...rows].map(x=>x.map(c=>`"${String(c||'').replace(/"/g,'""')}"`).join(',')).join('\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download='reo-report-'+today()+'.csv';a.click();
}
async function foremanClearInstall(id){
  const e=entries.find(x=>x.id===id);
  const no=await writeEntry(id,{installed_date:null});
  if(no){alert('Install date not cleared — '+no);return}
  await foremanAudit({entry_id:id,action:'UPDATE',field_changed:'installed_date',old_value:String((e&&e.installed_date)||''),new_value:''});
  closeOv('weightOv');await loadEntries();renderForeman();
}

init();

// ── b5.16: day labour (REO migration 0016, the Master-OPS revamp) ───────────────────────────────────────────────────────
// MASTER.docx: '+ add day labour' on each schedule card (date · no. of men · total hours · note; the card gives the level /
// area) and the same outside the cards, picking a level and area. Lines are never edited or deleted here — a wrong one is
// struck by DBCC (in Master-OPS / the database) and a new one added. Master-OPS reads them into the month cards, where
// they are checked and approved; nothing here is a payment. Before 0016 is applied the table isn't there: dayLabour stays
// null and nothing day-labour shows.
let dayLabour=null;
async function loadDayLabour(){
  try{const{data,error}=await sb.from('day_labour_lines').select('id,project_id,entry_id,level,area,work_date,men,total_hours,note,entered_by,struck_at').order('work_date',{ascending:false}).order('id',{ascending:false}).range(0,4999);
    if(error)throw error;dayLabour=data||[]}
  catch(e){console.warn('[REO] day labour not loaded:',(e&&e.message)||e);dayLabour=null}}
function dlLineHtml(l){
  return `<div class="fm-note fm-dl-line">👷 <b>${esc(fmtDate(l.work_date))}</b> · ${esc(String(l.men))} men · ${esc(String(Number(l.total_hours)))} h${l.note?' — '+esc(l.note):''} <span class="fm-note-meta">— ${esc(l.entered_by)}</span></div>`}
function dayLabourCardHtml(e){
  if(dayLabour===null)return'';
  const lines=dayLabour.filter(l=>l.entry_id===e.id&&!l.struck_at);
  const can=!!(e.level&&e.area);
  return `<div class="fm-dl"><div class="fm-dl-head"><span>Day labour${lines.length?' ('+lines.length+')':''}</span>${can?`<button class="fm-mini-btn" onclick="openDayLabour(${e.id})">+ add day labour</button>`:'<span class="fm-note-meta">— no level / area on this schedule yet</span>'}</div>${lines.map(dlLineHtml).join('')}</div>`}
function dayLabourStandAloneHtml(projName,fl,fa){
  if(dayLabour===null||!projName)return'';
  const p=projects.find(x=>x.name===projName);if(!p)return'';
  let lines=dayLabour.filter(l=>l.project_id===p.id&&l.entry_id==null&&!l.struck_at);
  if(fl)lines=lines.filter(l=>l.level===fl);
  if(fa)lines=lines.filter(l=>l.area===fa);
  return `<div class="sv-card fm-dl-alone"><div class="fm-dl-head"><span>Day labour not on a schedule${lines.length?' ('+lines.length+')':''}</span><button class="fm-mini-btn" onclick="openDayLabour(null)">+ add day labour</button></div>${lines.slice(0,30).map(l=>dlLineHtml(l).replace('👷 ','👷 '+esc(l.level)+' / '+esc(l.area)+' · ')).join('')}${lines.length>30?'<div class="fm-note-meta">… and '+(lines.length-30)+' more</div>':''}</div>`}
async function openDayLabour(entryId){
  const e=entryId!=null?entries.find(x=>x.id===entryId):null;
  const projName=e?e.project:$('fmProj').value;
  const p=projects.find(x=>x.name===projName);
  if(!p){alert('Pick the project first.');return}
  let whereHtml;
  if(e){
    whereHtml=`<p style="font-size:12px;color:var(--muted);margin-bottom:10px">${esc(e.project)} / ${esc(e.level)} / ${esc(e.area)}${e.schedule?' · '+esc(e.schedule):''}</p>`;
  }else{
    let pairs=[];
    try{const{data,error}=await sb.from('project_pairs').select('level,area,sort_order').eq('project_id',p.id).eq('status','active').order('sort_order',{ascending:true,nullsFirst:false}).order('id').range(0,999);if(error)throw error;pairs=data||[]}
    catch(err){alert('The levels and areas could not be loaded — try again.');return}
    if(!pairs.length){alert(p.name+' has no levels and areas in the REO app yet — they come from Master-OPS Project Setup.');return}
    whereHtml=`<p style="font-size:12px;color:var(--muted);margin-bottom:6px">${esc(p.name)} — not on a schedule</p>
      <label class="dl-lbl">Level · Area<select id="dlPair">${pairs.map((x,i)=>`<option value="${i}">${esc(x.level)} · ${esc(x.area)}</option>`).join('')}</select></label>`;
    window._dlPairs=pairs;
  }
  // the Melbourne date (daylight saving included) — en-CA formats as YYYY-MM-DD
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Australia/Melbourne',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  $('weightModal').innerHTML=`<h3>Add day labour<button class="modal-close" onclick="closeOv('weightOv')">&times;</button></h3>${whereHtml}
    <label class="dl-lbl">Date<input type="date" id="dlDate" value="${today}" max="${today}"></label>
    <label class="dl-lbl">No. of men<input type="number" id="dlMen" min="1" max="60" step="1" inputmode="numeric"></label>
    <label class="dl-lbl">Total hours (all the men together)<input type="number" id="dlHours" min="0.25" step="0.25" inputmode="decimal"></label>
    <label class="dl-lbl">Note<textarea id="dlNote" rows="2" maxlength="1000"></textarea></label>
    <div id="dlErr" class="error-msg" style="display:none"></div>
    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:10px"><button class="btn btn-sm btn-ghost" onclick="closeOv('weightOv')">Cancel</button><button class="btn btn-sm" id="dlSave" onclick="saveDayLabour(${e?e.id:'null'},${p.id})">Save</button></div>`;
  $('weightOv').classList.add('show');
  setTimeout(()=>{const t=$('dlMen');if(t)t.focus()},60);
}
async function saveDayLabour(entryId,projectId){
  const errBox=$('dlErr');const fail=m=>{errBox.textContent=m;errBox.style.display='block'};
  const who=(isForemanViewMode()?foremanName:userName)||'';
  if(!who.trim()){fail('Your name is needed first.');try{$('fmNameOverlay').classList.add('show')}catch(_){}return}
  const date=$('dlDate').value,men=parseInt($('dlMen').value,10),hours=Math.round(parseFloat($('dlHours').value)*100)/100,note=($('dlNote').value||'').trim();
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return fail('Pick the day worked.');
  if(!(men>=1&&men<=60))return fail('Enter the number of men (1 to 60).');
  if(!(hours>0))return fail('Enter the total hours worked.');
  if(hours>men*24)return fail('That is more than 24 hours a man — enter the total for all the men together.');
  let level,area;
  if(entryId!=null){const e=entries.find(x=>x.id===entryId);if(!e)return fail('That schedule has gone — reload the page.');level=e.level;area=e.area}
  else{const pr=(window._dlPairs||[])[parseInt($('dlPair').value,10)];if(!pr)return fail('Pick the level and area.');level=pr.level;area=pr.area}
  const btn=$('dlSave');btn.disabled=true;btn.textContent='Saving…';
  const{error}=await sb.from('day_labour_lines').insert({project_id:projectId,entry_id:entryId,level,area,work_date:date,men,total_hours:hours,note:note||null,entered_by:who.trim().slice(0,80)});
  if(error){btn.disabled=false;btn.textContent='Save';return fail('Not saved — '+(error.message||'try again.'))}
  closeOv('weightOv');
  await loadDayLabour();
  renderForeman();
}
