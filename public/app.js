'use strict'
/* Balance Force: every screen and button in the browser.
   The rules (decks, forces, who plays next) live in game.js as BF and are shared with the server.
   Sections, in order: helpers and fixed text, state, shared pieces, home, room lobby, game board,
   popups, solo play, room connection, and the click and input handlers. */

/* ---------- Helpers and fixed text ---------- */
const $=s=>document.querySelector(s)
const app=$('#app'), modal=$('#modal')
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const svg={
  play:'<path fill="currentColor" d="M6 4v16l14-8z"/>',
  help:'<circle cx="12" cy="12" r="9.5"/><path d="M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2m0 3v.15"/>',
  bot:'<rect x="3" y="6" width="18" height="14" rx="4"/><path d="M12 2v4M9 12v2m6-2v2M1 12v3m22-3v3M10 2h4"/>',
  users:'<circle cx="9" cy="8" r="4"/><path d="M2 20v-2a7 5 0 0 1 14 0v2M16 4a4 4 0 0 1 0 8m2 2q4 1 4 6"/>',
  arrow:'<path d="M4 12h16m-7-7 7 7-7 7"/>',
  close:'<path d="M5 5l14 14m0-14L5 19"/>',
  check:'<path d="m4 12 5 5L20 6"/>',
  log:'<rect x="5" y="4" width="16" height="17" rx="2"/><path d="M3 8h4m-4 5h4m-4 5h4m4-9h6m-6 4h6m-6 4h3"/>',
  exit:'<path d="M10 3H4v18h6m-1-9h13m-5-5 5 5-5 5"/>',
  copy:'<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M15 5V3H3v12h2"/>',
  weight:'<circle cx="12" cy="5" r="3"/><path d="M6 8h12l3 13H3Z"/>',
  trophy:'<path d="M6 3h12v5q0 8-6 8T6 8Zm0 2H2q0 7 5 7m11-7h4q0 7-5 7m-6 4v5m-4 0h8"/>',
  hand:'<rect x="7" y="3" width="11" height="16" rx="2" transform="rotate(14 12 12)"/><path d="m5 6-3 1 3 14 6-1"/>'
}
const icon=k=>`<svg class="icon" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${svg[k]}</svg>`
// One arrow shape, pointing right. The force arrows on the box turn it with CSS.
const arrowPath='M5 18H48V5Q48 1 52 4L82 26Q85 28 82 30L52 52Q48 55 48 51V38H5Q2 38 2 35V21Q2 18 5 18Z'
const arrow=d=>`<svg class="arrow ${d}" viewBox="0 0 86 56" aria-hidden="true"><path d="${arrowPath}"/></svg>`
// Cards draw every direction in the same square box, so all four arrows are the same size and none covers its label.
const cardTurn={R:'matrix(1 0 0 1 0 15)',L:'matrix(-1 0 0 -1 86 71)',U:'matrix(0 -1 1 0 15 86)',D:'matrix(0 1 -1 0 71 0)'}
const cardArrow=d=>`<svg class="arrow square" viewBox="0 0 86 86" aria-hidden="true"><path transform="${cardTurn[d]}" d="${arrowPath}"/></svg>`
const dirs={U:'ขึ้น',D:'ลง',R:'ขวา',L:'ซ้าย'}, symbols={U:'↑',D:'↓',R:'→',L:'←'}
const levels={easy:'ง่าย',medium:'ปานกลาง',hard:'ยาก'}
const outcomes={safe:'ยังสมดุล',edge:'สมดุลที่ขีดจำกัด',lift:'ลอยขึ้นจากพื้น',left:'ไถลไปทางซ้าย',right:'ไถลไปทางขวา'}
const levelOptions=l=>Object.entries(levels).map(([k,v])=>`<option value="${k}" ${l===k?'selected':''}>${v}</option>`).join('')
const signed=n=>n>0?'+'+n:String(n)
// A card pair as players read it, for example "→ ขวา 5 N".
const pairText=(d,m)=>`${symbols[d]} ${dirs[d]} ${m} N`
// How long the box keeps showing a losing move before the board returns to the forces still in play.
const LOSS_SHOW_MS=1900
const SEAT_KEEP_MS=2*60*60*1000

/* ---------- State ---------- */
// Rooms need server.js. Opened as a file or from a static host such as GitHub Pages, only solo play works.
// checkServer() turns this off when no server answers.
let online=location.protocol!=='file:'
const invite=new URLSearchParams(location.search).get('room')?.match(/^\d{6}$/)?.[0]
// Choices on the home screen.
let mode=invite?'join':'solo', weight=20, seats=2, level='medium', nickname='', code=invite||''
// The game being played: local is a solo game in this browser, room is the latest snapshot from the server.
let local=null, room=null, secret=''
// Cards picked from the hand (-1 means none yet), and when the last move landed.
let di=-1, mi=-1, cardTime=0
// Solo only: true while the last move's result waits for "ตาถัดไป".
let reveal=false
let botTimer, toastTimer
// Room connection: a poll or a command in flight, which reply is still wanted, and whether the last one failed.
let syncing=false, busy=false, epoch=0, disconnected=false

const players=()=>room?.players||local?.players||[]
const me=()=>room?.me??0
const game=()=>room?.game||(local&&BF.view(local.g,0))
const name=i=>esc(players()[i]?.name??'')

/* ---------- Shared pieces ---------- */
const btn=(action,label,cls='',extra='')=>`<button type="button" data-do="${action}" class="${cls}" ${extra}>${label}</button>`
function toast(s){
  clearTimeout(toastTimer)
  $('#toast').textContent=s
  $('#toast').classList.add('show')
  toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),3600)
}
function popup(title,body,wide=false){
  modal.className=wide?'wide':''
  modal.innerHTML=`<header><h2>${title}</h2>${btn('close',icon('close'),'round','aria-label="ปิด"')}</header><div class="inside">${body}</div>`
  if(!modal.open)modal.showModal()
  modal.scrollTop=0
}
function nav(){
  const active=local||room
  $('#nav').innerHTML=`<div class="brand"><img src="box.svg" alt=""><div>Balance <em>Force</em></div></div>
    <div class="tools">${room?`<b class="code">ห้อง ${room.code}</b>`:''}
    ${game()?btn('log',icon('log')+'<span>บันทึกเกม</span>','pill','aria-label="บันทึกเกม"'):''}
    ${btn('help',icon('help')+'<span>วิธีเล่น</span>','pill','aria-label="วิธีเล่น"')}
    ${active?btn('exit',icon('exit'),'pill','aria-label="ออกจากเกม"'):''}</div>`
}
function weightButtons(w){
  return `<div class="weights">${BF.weights.map(v=>btn('w',v+' <small>N</small>',w===v?'chosen':'',`data-value="${v}" aria-pressed="${w===v}"`)).join('')}</div>`
}
function box(w){
  return `<div class="cube"><img src="box.svg" alt="กล่องน้ำหนัก ${w} นิวตัน"><strong>${w} N</strong></div>`
}
function avatar(i){
  return `<i class="avatar a${i}">${players()[i].bot?icon('bot'):i+1}</i>`
}

/* ---------- Home ---------- */
function home(){
  nav()
  document.body.className='home'
  app.innerHTML=`<div class="welcome"><section class="art">
    <h1 aria-label="Balance Force"><span>BALANCE</span><span>FORCE</span></h1>
    <div class="island"><i class="spark s1">✦</i><i class="spark s2">✦</i>
      <div class="hoverBox">${arrow('U')}${arrow('L')}${box(weight)}${arrow('R')}</div>
      <img class="land" alt="" src="island.svg"></div>
    <div class="tag">รักษาสมดุลให้ได้ ใครทำกล่องขยับแพ้!</div>
  </section><section class="panel setup"><h2>เลือกโหมดเล่น</h2>
    <div class="tabs">${btn('solo',icon('bot')+'เล่นคนเดียว',mode==='solo'?'chosen':'')}${btn('multi',icon('users')+'เล่นกับเพื่อน',mode!=='solo'?'chosen':'')}</div>
    <div id="settings"></div></section></div>`
  settings()
}
function settings(){
  const solo=mode==='solo'
  if(!solo&&!online) $('#settings').innerHTML=serverNote()
  else $('#settings').innerHTML=(solo?'':roomTabs())+(mode==='join'?joinForm():setupForm(solo))
}
// Without a server, playing with friends needs one of the .command files on a Mac.
function serverNote(){
  const steps=`<p>ให้เจ้าของห้องเปิดไฟล์ <b>เปิดห้องเล่น.command</b> บน Mac แล้วสร้างห้องในหน้าที่เปิดขึ้น ให้เพื่อนที่ใช้ Wi-Fi เดียวกันสแกน QR จากห้อง</p><p>ถ้าอยู่คนละเครือข่าย ให้เจ้าของห้องเปิด <b>เปิดผ่านอินเทอร์เน็ต.command</b> แล้วส่งลิงก์ห้องให้เพื่อน</p>`
  if(location.protocol==='file:')return `<h3>เล่นจากคนละเครื่อง</h3>${steps}<a class="primary" href="http://localhost:8787/">เปิดเกมบนเซิร์ฟเวอร์ในเครื่อง ${icon('arrow')}</a>`
  const repo=sourceLink()
  return `<h3>หน้านี้เล่นได้เฉพาะคนเดียวกับบอต</h3><p>ถ้าจะเล่นกับเพื่อน ให้ดาวน์โหลดเกมไปไว้บน Mac ที่ติดตั้ง Node.js 22 ขึ้นไป</p>${steps}${repo?`<a class="primary" href="${esc(repo)}">ดาวน์โหลดเกม ${icon('arrow')}</a>`:''}`
}
// On GitHub Pages (user.github.io/repo/), the code lives at github.com/user/repo.
function sourceLink(){
  if(!location.hostname.endsWith('.github.io'))return ''
  const user=location.hostname.split('.')[0], repo=location.pathname.split('/')[1]
  return 'https://github.com/'+user+(repo?'/'+repo:'')
}
function roomTabs(){
  return `<div class="subtabs">${btn('createMode','สร้างห้อง',mode==='create'?'under':'')}${btn('joinMode','เข้าห้อง',mode==='join'?'under':'')}</div>`+
    `<label>ชื่อเล่น<input id="nick" maxlength="24" autocomplete="off" value="${esc(nickname)}" placeholder="ใส่ชื่อเล่นของคุณ"></label>`
}
function joinForm(){
  return `<label>รหัสห้อง 6 หลัก<input id="pin" inputmode="numeric" maxlength="6" placeholder="000000" value="${esc(code)}"></label>${btn('join','เข้าห้อง '+icon('arrow'),'primary')}`
}
function setupForm(solo){
  return `<div class="label">น้ำหนักกล่อง <small>μₛ = 0.5</small></div>${weightButtons(weight)}
    ${solo?soloChoices():''}
    ${btn(solo?'startSolo':'create',solo?icon('play')+'เริ่มเกม':'สร้างห้อง '+icon('arrow'),'primary')}`
}
function soloChoices(){
  return `<div class="label">จำนวนผู้เล่น <small>รวมคุณและบอต</small></div>
    <div class="choices">${[2,3,4].map(n=>btn('seats',n+' คน',seats===n?'chosen':'','data-value="'+n+'"')).join('')}</div>
    <div class="label">ระดับความยากของบอต</div><div class="choices">${Object.entries(levels).map(([k,v])=>btn('level','<i class="dot '+k+'"></i>'+v,k===level?'chosen':'','data-value="'+k+'"')).join('')}</div>`
}

/* ---------- Room lobby ---------- */
function roomLink(){
  return (room.lan?.[0]||location.origin)+'/?room='+room.code
}
function qrSvg(){
  if(typeof qrcode!=='function')return 'กำลังเตรียม QR…'
  const qr=qrcode(0,'M')
  qr.addData(roomLink())
  qr.make()
  return qr.createSvgTag(4,12)
}
function lobby(){
  nav()
  document.body.className='lobby'
  const isHost=room.host===room.me, list=room.players
  app.innerHTML=`<div class="panel lobbybox">
  <section class="invite"><h2>ชวนเพื่อนเข้าห้อง</h2>
    <div class="pin">${room.code}</div><div class="qr">${qrSvg()}</div>
    <p>สแกน QR หรือเปิดลิงก์นี้</p>
    <input aria-label="ลิงก์ห้อง" readonly id="share" value="${esc(roomLink())}">
    ${btn('copy',icon('copy')+'คัดลอกลิงก์','secondary')}
  </section><section><div class="label">ผู้เล่นในห้อง <small>${list.length} / 4 คน</small></div>
    ${list.map((p,i)=>member(p,i,isHost)).join('')}
    ${isHost&&list.length<4?`<div class="add"><select id="botlevel" aria-label="ระดับบอต">${levelOptions(level)}</select>${btn('add',icon('bot')+'เพิ่มบอต','secondary')}</div>`:''}
    <div class="label">น้ำหนักกล่อง ${isHost?'':room.w+' N'}</div>${isHost?weightButtons(room.w):''}
    ${isHost?startButton(list):btn('ready',list[me()].ready?'ยกเลิกพร้อม':'พร้อมเล่น','primary')}
  </section></div>`
}
function member(p,i,isHost){
  const role=p.bot?'บอตระดับ'+levels[p.bot]:room.host===i?'เจ้าของห้อง':'ผู้เล่น'
  const state=p.away?'หลุด รอ '+p.wait+' วิ':p.ready||room.host===i?'พร้อม':'รอพร้อม'
  return `<div class="member">${avatar(i)}<div><b>${name(i)}${me()===i?' (คุณ)':''}</b><small>${role}</small></div>
    ${p.bot&&isHost?btn('remove','ลบ','mini','data-value="'+i+'"'):`<strong>${state}</strong>`}</div>`
}
function startButton(list){
  const ready=list.length>=2&&list.every(p=>p.ready&&!p.away)
  return btn('start',ready?icon('play')+'เริ่มเกม':list.length<2?'รอเพื่อนหรือเพิ่มบอต':'รอทุกคนพร้อม','primary',ready?'':'disabled')
}

/* ---------- Game board ---------- */
function seatStatus(g,p,i,counts){
  if(g.out.includes(i))return 'ตกรอบ'
  if(g.winners.includes(i))return 'ชนะ'
  if(p.auto)return 'บอตรับช่วง'
  if(p.away)return 'หลุด รอ '+p.wait+' วิ'
  if(!counts[i])return 'ไพ่หมด'
  return (p.bot?levels[p.bot]+'<br>':'')+'ไพ่ '+counts[i]+' คู่'
}
function seat(g,p,i,counts,turnOf){
  const out=g.out.includes(i), active=i===turnOf
  return `<div class="seat ${active?'active':''} ${out?'out':''}">${avatar(i)}<div><b>${name(i)}${i===me()&&!local?' (คุณ)':''}</b><small>${seatStatus(g,p,i,counts)}</small></div></div>`
}
function reason(r,w){
  if(r.contact<0)return `แรงดึงขึ้นสุทธิ ${r.y} N เกินน้ำหนัก ${w} N กล่องจึงลอยขึ้น`
  return `|${r.x}| ${r.safe?r.outcome==='edge'?'=':'<':'>'} ${r.limit} N กล่องจึง${outcomes[r.outcome]}`
}
// What the board shows right now. While a solo result waits for "ตาถัดไป", or just after a losing move,
// the box keeps the forces of that move, and the round, hands and deck stay as they were when it landed.
function boardState(g){
  const last=g.history.at(-1), end=g.winners.length>0
  const paused=!!local&&reveal&&!end
  const showLoss=!!last&&!last.safe&&(paused||end||Date.now()-cardTime<LOSS_SHOW_MS)
  const frozen=showLoss&&(end||paused)
  const drew=paused&&Number.isInteger(last.drew)?last.drew:-1
  return {last,end,paused,showLoss,
    forces:frozen?last.forces:g.forces,
    reading:frozen?last:BF.physics(g.w,g.forces),
    counts:g.counts.map((n,i)=>i===drew?n-1:n),
    round:paused?last.round:g.round,
    deck:g.remaining+(drew>=0?1:0),
    turnOf:paused?last.id:g.current}
}
function turnLabel(g,s){
  if(s.end)return 'จบเกม'
  if(s.paused)return 'ผลการลงการ์ด'
  return g.current===me()?'ตาของคุณ':'ตาของ '+name(g.current)
}
function renderGame(){
  const g=game(), s=boardState(g), turn=turnLabel(g,s)
  document.body.className='playing'
  nav()
  app.innerHTML=`<div class="board">
    <div class="seats">${players().map((p,i)=>seat(g,p,i,s.counts,s.turnOf)).join('')}</div>
    <div class="field">
      ${arena(g,s,turn)}
      ${report(g,s.last)}
    </div>
    <section class="panel tray">${tray(g,s,turn)}</section>
    </div>`
  selection()
  // Redraw once a losing move has been on screen long enough, unless another move came in first.
  if(s.showLoss&&!s.end&&!s.paused){
    const id=s.last.id, moves=g.history.length
    setTimeout(()=>{if(game()?.history.at(-1)?.id===id&&game()?.history.length===moves&&Date.now()-cardTime>=LOSS_SHOW_MS)renderGame()},2000)
  }
}
function arena(g,s,turn){
  const f=s.forces, v=s.reading
  return `<section class="arena"><div class="arenaHead"><b>รอบ ${s.round}</b><strong>${turn}</strong><b>${icon('hand')} ${s.deck} คู่</b></div>
      <div class="stage">
        <div class="diagram ${s.showLoss?s.last.outcome:''}">
          ${box(g.w)}
          ${BF.directions.map(d=>`<div class="vec v${d} ${f[d]?'':'zero'}">${arrow(d)}<b>${f[d]} N</b></div>`).join('')}
        </div>
      </div>
      <div class="readings"><div>ΣFₓ <b>${signed(v.x)} N</b></div><div>ΣFᵧ <b>${signed(v.y)} N</b></div><div>N <b>${v.normal} N</b></div><div>fₛ(max) <b>${v.limit} N</b></div></div>
      </section>`
}
function report(g,r){
  return `<aside class="panel report"><div class="label">${r?'ตาล่าสุด':'กติกาย่อ'}<small>μₛ = 0.5</small></div>
        ${lastMove(g,r)}
        <div class="divider"></div>
        <small>${r&&!r.safe?"แรงสะสมหลังถอดคู่ที่แพ้":"แรงจากการ์ดสะสมบนกระดาน"}</small>
        <div class="totals">${BF.directions.map(d=>`<b>${symbols[d]} ${g.forces[d]} N</b>`).join('')}</div>
      </aside>`
}
function lastMove(g,r){
  if(!r)return `<h3>เริ่มที่สมดุล</h3><p>เลือกทิศทางและขนาดแรงอย่างละ 1 ใบ ให้กล่องยังอยู่นิ่ง</p><b>แรงเสียดทานสูงสุด ${g.w/2} N</b>`
  return `<div class="move"><b>${name(r.id)}</b>${pairText(r.d,r.m)}</div>
    <div class="result ${r.safe?'':'loss'}">${reason(r,g.w)}</div>
    ${!r.safe?'<small>ผู้ลงการ์ดตกรอบ และถอดคู่นี้ออกจากกระดาน</small>':''}
    ${btn('explain','ดูวิธีคำนวณ '+icon('arrow'),'text')}`
}
// The bottom tray: your hand on your turn, the winners at the end, otherwise who is playing.
function tray(g,s,turn){
  if(g.current===me()&&!s.paused)return handTray(g)
  if(s.end)return finalTray(g,s.last)
  return `<div class="waiting">${s.paused?resultNote(g,s.last):waitNote(g,turn)}</div>`
}
function handTray(g){
  const group=(k,title,face)=>`<div class="group"><h3>${title}</h3><div class="cards">${g.hand[k].map((val,i)=>btn(k,face(val),'card '+k,`data-value="${i}"`)).join('')}</div></div>`
  return `<div class="hand">
    ${group('dir','ทิศทาง',d=>`${cardArrow(d)}<small>${dirs[d]}</small>`)}${group('mag','ขนาดแรง',m=>`<b>${m}</b><small>N</small>`)}
    <div class="commit"><div id="choice"></div>${btn('play',icon('play')+'ลงการ์ด','primary','disabled')}</div></div>`
}
function finalTray(g,r){
  const together=g.winners.length>1
  const again=local?btn('startSolo','เล่นอีกครั้ง','primary'):room.host===me()?btn('reset','กลับห้อง','primary'):' รอเจ้าของห้องเริ่มใหม่'
  return `<div class="final"><h2>${icon('trophy')} ${g.winners.map(i=>name(i)).join(' และ ')} ${together?'ชนะร่วมกัน':'ชนะ!'}</h2>
    <p>${together?'การ์ดหมดแล้ว ผู้รอดทุกคนชนะร่วมกัน':name(r.id)+' ทำให้กล่อง'+outcomes[r.outcome]}</p>
    <div>${btn('log','สรุปเกม','secondary')}${again}${btn('exit','ออก','secondary')}</div></div>`
}
function resultNote(g,r){
  return `<div><b>${name(r.id)} เลือก ${pairText(r.d,r.m)}</b><p>${reason(r,g.w)}</p>${!r.safe?`<p>${name(r.id)} ตกรอบ</p>`:''}</div>${btn('next','ตาถัดไป '+icon('arrow'),'primary')}`
}
function waitNote(g,turn){
  const p=players()[g.current]
  const note=g.out.includes(me())?'คุณตกรอบแล้ว ดูเพื่อนเล่นต่อได้':p.away&&!p.auto?'รอเชื่อมต่อกลับ':'กำลังเลือกการ์ด…'
  return `${avatar(g.current)}<div><b>${turn}</b><p>${note}</p></div>`
}
// Mark the picked cards and enable "ลงการ์ด" once a pair is picked.
function selection(){
  const g=game()
  if(!$('#choice')||!g)return
  for(const el of document.querySelectorAll('.card')){
    const yes=(el.dataset.do==='mag'?mi:di)===Number(el.dataset.value)
    el.classList.toggle('selected',yes)
    el.setAttribute('aria-pressed',yes)
  }
  const ok=di>=0&&mi>=0
  $('#choice').textContent=ok?pairText(g.hand.dir[di],g.hand.mag[mi]):di>=0?'เลือกขนาดแรง':mi>=0?'เลือกทิศทาง':'เลือกการ์ด 1 คู่'
  $('[data-do="play"]').disabled=!ok
}

/* ---------- Popups ---------- */
function workings(r,w){
  const f=r.forces
  return `<div class="math">
    <div>แรงตามแกน x <b>${f.R} − ${f.L} = ${signed(r.x)} N</b></div>
    <div>แรงตามแกน y <b>${f.U} − ${f.D} = ${signed(r.y)} N</b></div>
    <div>${r.contact<0?'ค่าที่ต้องใช้ให้ยังแตะพื้น':'แรงตั้งฉาก N'} <b>${w} − (${r.y}) = ${r.contact} N</b></div>
    ${r.contact<0?'<p>พื้นดึงกล่องลงไม่ได้ เมื่อพ้นพื้น N = 0 และไม่มีแรงเสียดทาน</p>':`<div>แรงเสียดทานสูงสุด <b>0.5 × ${r.normal} = ${r.limit} N</b></div>`}
    </div><p class="verdict ${r.safe?'':'loss'}">${reason(r,w)}</p>`
}
function showMove(index){
  const g=game(), r=g.history[index]
  if(!r)return
  popup('ตาที่ '+(index+1)+' ในรอบ '+r.round,`<h3>${name(r.id)} เลือก ${pairText(r.d,r.m)}</h3>
    <p>น้ำหนัก ${g.w} N และ μₛ = 0.5<br>คิดจากแรงสะสมที่รวมคู่นี้แล้ว</p>${workings(r,g.w)}
    ${r.shown?`<p>ถอดคู่ที่ทำให้ขยับ คงแรงก่อนหน้านี้ไว้</p><b>ไพ่ที่เหลือของผู้ตกรอบ</b><p>${r.shown.dir.map(d=>symbols[d]).join('　')||'หมดมือ'}　${r.shown.mag.map(m=>m+' N').join('　')}</p>`:''}
    ${btn('log','ดูบันทึกเกม','secondary')}`)
}
// Column order follows the student manual v4, p.12 (per turn) and p.13 (round summary).
const turnColumns=['รอบ','ผู้เล่น','แรง','ΣFₓ','ΣFᵧ','N','fₛ(max)','ผล']
const roundColumns=['รอบ','ซ้าย','ขวา','ΣFₓ','ลง','ขึ้น','ΣFᵧ','N','fₛ(max)']
function turnRow(r,i){
  return `<tr class="${r.safe?'':'loss'}"><td>${r.round}</td><td>${name(r.id)}</td><td>${symbols[r.d]} ${r.m}</td><td>${signed(r.x)}</td><td>${signed(r.y)}</td><td>${r.normal}</td><td>${r.limit}</td><td>${btn('detail',outcomes[r.outcome],'text','data-value="'+i+'"')}</td></tr>`
}
function roundRow(w,round,f,playing){
  const p=BF.physics(w,f)
  return `<tr><td>${round}${playing?'*':''}</td><td>${f.L}</td><td>${f.R}</td><td>${signed(p.x)}</td><td>${f.D}</td><td>${f.U}</td><td>${signed(p.y)}</td><td>${p.normal}</td><td>${p.limit}</td></tr>`
}
function showLog(byRound=false){
  const g=game(), end=g.winners.length
  const rows=[]
  let f={L:0,R:0,U:0,D:0} // forces left on the board, without any losing pair
  g.history.forEach((r,i)=>{
    if(r.safe)f=r.forces
    if(!byRound)rows.push(turnRow(r,i))
    else if(g.history[i+1]?.round!==r.round)rows.push(roundRow(g.w,r.round,f,!end&&g.round===r.round))
  })
  const cols=byRound?roundColumns:turnColumns
  popup('บันทึกเกม',`<div class="tabs">${btn('log','ทุกตา',byRound?'':'chosen')}${btn('rounds','สรุปรายรอบ',byRound?'chosen':'')}</div>
    <p>${byRound?'ค่าสะสมหลังจบรอบ ไม่รวมคู่ที่ทำให้แพ้ ทุกค่ามีหน่วยเป็นนิวตัน (N)<br>เครื่องหมาย * คือรอบที่กำลังเล่น':'ทุกค่ามีหน่วยเป็นนิวตัน (N)<br>แตะผลเพื่อดูวิธีคิดและไพ่ที่เปิดเมื่อแพ้'}</p>
    ${rows.length?`<div class="scroll"><table><thead><tr>${cols.map(c=>'<th>'+c+'</th>').join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`:'ยังไม่มีการลงการ์ด'}`,true)
}
function showHelp(){
  popup('วิธีเล่น Balance Force',`<h3>รักษากล่องให้อยู่นิ่ง</h3><p>เล่น 2–4 คน สุ่มคนเริ่ม แล้ววนตามลำดับที่นั่ง แต่ละคนได้รับการ์ดทิศทาง 4 ใบ และการ์ดขนาดแรง 4 ใบ จากสองกอง กองละ 40 ใบ</p>
    <h3>1. เลือกการ์ด 1 คู่</h3><p>เลือกทิศทางและขนาดแรง 1–9 N อย่างละใบ คิดผลก่อนกดลงการ์ด ห้ามผ่าน เมื่อถึงตาถัดไปจะจั่วกลับกองละใบถ้ายังเหลือ</p>
    <h3>2. รวมแรงทุกตา</h3><p>ลูกศรบนกล่องแสดงแรงสะสมจากการ์ดเท่านั้น ขวาและขึ้นเป็นบวก ซ้ายและลงเป็นลบ</p>
    <div class="math"><div>ΣFₓ = ขวา − ซ้าย</div><div>ΣFᵧ = ขึ้น − ลง</div><div>N = น้ำหนัก − ΣFᵧ</div><div>fₛ(max) = 0.5 × N</div></div>
    <p>ถ้าดึงขึ้นสุทธิเกินน้ำหนัก กล่องจะลอย หากยังแตะพื้นแต่ |ΣFₓ| มากกว่า fₛ(max) กล่องจะไถล ถ้าเท่ากันพอดีจะยังนิ่ง</p>
    <h3>3. ใครทำกล่องขยับ ตกรอบ</h3><p>เปิดไพ่ที่เหลือของผู้แพ้ นำออกจากเกม ถอดเฉพาะคู่ที่ทำให้แพ้ แล้วให้คนถัดไปเริ่มรอบใหม่ ผู้รอดคนสุดท้ายชนะ ถ้ามือหมดให้ข้าม เมื่อทุกคนที่ยังอยู่ใช้ไพ่หมดจะชนะร่วมกัน</p>
    <h3>ลองคิดตาม</h3><p>กล่อง 12 N รับแรงขวา 4 N แล้วดึงขึ้น 4 N แรงตั้งฉากเหลือ 8 N จึงต้านได้ 4 N พอดี ถ้าเพิ่มแรงขวา 2 N กล่องจะไถล</p>
    <p>บอตง่ายอาจเลือกพลาด ปานกลางสุ่มคู่ที่รอด ยากเลือกคู่ที่เหลือแรงต้านน้อยที่สุด ทุกระดับเห็นเฉพาะมือตัวเอง</p>
    <p>เล่นหลายเครื่องโดยสร้างห้องแล้วส่งรหัสหรือ QR ให้เพื่อน หากหลุดให้ใช้แท็บเดิมหรือเข้าห้องเดิมด้วยเบราว์เซอร์เดิม ภายใน 60 วินาทีจะยังไม่มีบอตเล่นแทน</p>${btn('close','เข้าใจแล้ว','primary')}`)
}
function askExit(){
  const note=room?.game?'บอตจะรับช่วงต่อทันที และคุณจะกลับเข้าที่นั่งนี้ไม่ได้':room?'คุณจะออกจากห้องนี้':'เกมที่กำลังเล่นจะจบลง'
  popup('ออกจากเกม?',`<p>${note}</p><div class="choices">${btn('close','เล่นต่อ')}${btn('leave','ออกจากเกม','chosen')}</div>`)
}

/* ---------- Solo play ---------- */
function resetChoice(){
  di=mi=-1
  cardTime=Date.now()
}
function startSolo(){
  clearTimeout(botTimer)
  local={players:[{name:'คุณ'},...Array.from({length:seats-1},(_,i)=>({name:'บอต '+(i+1),bot:level}))],g:BF.start(weight,seats)}
  reveal=false
  resetChoice()
  soloTurn()
}
// Draw the board, and let a bot move after a short pause when it is a bot's turn.
function soloTurn(){
  renderGame()
  const g=local.g
  if(g.current>0&&!reveal){
    botTimer=setTimeout(()=>{
      if(!local||local.g!==g)return
      const m=BF.botMove(g.w,g.forces,g.hands[g.current],level)
      soloPlay(m.di,m.mi)
    },950)
  }
}
function soloPlay(d,m){
  BF.play(local.g,local.g.current,d,m)
  resetChoice()
  reveal=true
  renderGame()
}

/* ---------- Room connection ---------- */
// The tab keeps its seat in sessionStorage. localStorage lets the same browser take a seat back by room code.
function saveSession(){
  try{
    if(room&&secret){
      sessionStorage.setItem('bf',JSON.stringify([room.code,secret]))
      localStorage.setItem('bf:'+room.code,JSON.stringify([secret,Date.now()]))
    }
    else sessionStorage.removeItem('bf')
  }catch{}
}
function savedSeat(id){
  try{
    const [key,last]=JSON.parse(localStorage.getItem('bf:'+id)||'[]')
    if(key&&Date.now()-last<SEAT_KEEP_MS)return key
  }catch{}
  return ''
}
function rejoin(id,key){
  secret=key
  room={code:id}
  return send('state')
}
function leave(){
  clearTimeout(botTimer)
  epoch++
  if(room)try{localStorage.removeItem('bf:'+room.code)}catch{}
  room=local=null
  secret=''
  saveSession()
  modal.close()
  if(online)history.replaceState(null,'',location.pathname)
  code=''
  mode='solo'
  disconnected=false
  home()
}
const quit=()=>local?leave():send('leave')
function applyState(data){
  const old=room
  if(data.secret){secret=data.secret;delete data.secret}
  if(old&&JSON.stringify(data)===JSON.stringify(old))return
  room=data
  saveSession()
  if(!room.game){
    if(old?.game)modal.close()
    lobby()
    return
  }
  if(old?.match!==room.match||old?.game?.history.length!==room.game.history.length)resetChoice()
  renderGame()
}
// Polls ('state') and commands run one at a time each. epoch drops replies that arrive after something newer was sent.
async function send(op,params={}){
  const poll=op==='state'
  if(busy||(poll&&syncing))return
  if(poll)syncing=true
  else busy=true
  const rev=poll?epoch:++epoch
  try{
    const res=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({op,code:room?.code,secret,match:room?.match,version:poll?room?.version:undefined,...params}),signal:AbortSignal.timeout(12000)})
    if(res.status===204){disconnected=false;return}
    const data=await res.json()
    if(rev!==epoch)return
    if(disconnected)toast('เชื่อมต่อแล้ว')
    disconnected=false
    if(data.error){
      if(poll)leave()
      toast(data.error)
      return
    }
    if(data.left)leave()
    else applyState(data)
  }catch{
    if(rev!==epoch)return
    if(op==='leave'){leave();return}
    if(!disconnected||!poll)toast(room?'การเชื่อมต่อขาด กำลังลองอีกครั้ง…':'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้')
    disconnected=true
  }finally{
    if(poll)syncing=false
    else busy=false
  }
}
function restore(){
  if(!online)return
  try{
    const [id,key]=JSON.parse(sessionStorage.getItem('bf')||'[]')
    if(id&&key&&(!invite||invite===id))rejoin(id,key)
  }catch{}
  setInterval(()=>{if(room)send('state')},1150)
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&room)send('state')})
}
// Ask the server once whether rooms are available. A static host answers with an error page, not JSON.
async function checkServer(){
  if(!online)return
  try{
    const res=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"op":"hello"}',signal:AbortSignal.timeout(8000)})
    if((await res.json()).hello)return
  }catch{}
  online=false
  if(!room&&$('#settings'))settings()
}
function enterRoom(op){
  if(op==='join'&&code.length===6){
    const key=savedSeat(code)
    if(key)return rejoin(code,key)
  }
  if(!nickname.trim())return toast('กรุณาใส่ชื่อเล่น')
  if(op==='join'&&code.length!==6)return toast('กรุณาใส่รหัส 6 หลัก')
  return send(op,{name:nickname,w:weight,code})
}
async function copyLink(){
  try{await navigator.clipboard.writeText(roomLink())}
  catch{$('#share').select();if(!document.execCommand('copy'))return toast('เลือกลิงก์แล้ว กดคัดลอกได้เลย')}
  toast('คัดลอกลิงก์แล้ว')
}

/* ---------- Click and input handlers ---------- */
function chooseWeight(w){
  if(room)return send('weight',{w})
  weight=w
  $('.cube strong').textContent=weight+' N'
  $('.cube img').alt='กล่องน้ำหนัก '+weight+' นิวตัน'
  settings()
}
function setMode(m){
  mode=m
  home()
}
function playPair(){
  if(di<0||mi<0)return
  if(local)return soloPlay(di,mi)
  return send('play',{di,mi,seq:game().history.length})
}
// Each button carries data-do="<action>" and sometimes data-value. v is that value as text, i as a number.
const actions={
  help:()=>showHelp(),
  close:()=>modal.close(),
  exit:()=>game()?.winners.length?quit():askExit(),
  leave:()=>quit(),
  log:()=>showLog(),
  rounds:()=>showLog(true),
  detail:(v,i)=>showMove(i),
  explain:()=>showMove(game().history.length-1),
  solo:()=>setMode('solo'),
  multi:()=>setMode('create'),
  createMode:()=>setMode('create'),
  joinMode:()=>setMode('join'),
  w:(v,i)=>chooseWeight(i),
  seats:(v,i)=>{seats=i;settings()},
  level:v=>{level=v;settings()},
  startSolo:()=>startSolo(),
  next:()=>{reveal=false;soloTurn()},
  dir:(v,i)=>{di=i===di?-1:i;selection()},
  mag:(v,i)=>{mi=i===mi?-1:i;selection()},
  play:()=>playPair(),
  copy:()=>copyLink(),
  join:()=>enterRoom('join'),
  create:()=>enterRoom('create'),
  ready:()=>send('ready',{ready:!players()[me()].ready}),
  remove:(v,i)=>send('remove',{i}),
  add:()=>send('add',{level}),
  start:()=>send('start'),
  reset:()=>send('reset')
}
document.addEventListener('click',e=>{
  const el=e.target.closest('[data-do]')
  if(!el||el.disabled)return
  const op=el.dataset.do, v=el.dataset.value
  if(Object.hasOwn(actions,op))actions[op](v,Number(v))
})
document.addEventListener('input',e=>{
  if(e.target.id==='pin')code=e.target.value=e.target.value.replace(/\D/g,'').slice(0,6)
  if(e.target.id==='nick')nickname=e.target.value
  if(e.target.id==='botlevel')level=e.target.value
})

home()
checkServer()
restore()
