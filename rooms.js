/* Rooms for playing on several devices. Each browser polls with op 'state' about once a second.
   command() handles one request from a browser; tick() lets bots move and clears old rooms. */
const {randomBytes,randomInt}=require('node:crypto')
const BF=require('./public/game')

const MAX_ROOMS=500
const MAX_PLAYERS=4
const AWAY_MS=6000                 // no poll for this long: shown as disconnected, with a countdown
const TAKEOVER_MS=60000            // no poll for this long: a bot plays the seat until the player returns
const START_SEEN_MS=6500           // every player must have polled this recently before the host can start
const ROOM_IDLE_MS=2*60*60*1000    // a room nobody has touched for this long is removed
const BOT_DELAY_MS=3400            // pause after each move, so players can read the result
const FIRST_MOVE_MS=2800           // pause before the first move of a game
const BOT_LEVELS=['easy','medium','hard']

const rooms=new Map()
const token=()=>randomBytes(24).toString('hex')
const rng=()=>randomInt(4294967296)/4294967296
const check=(ok,msg)=>{if(!ok) throw new Error(msg)}
// Drop control and text-direction characters so a nickname cannot break the page.
const nickname=s=>String(s??'').replace(/[\u0000-\u001f‪-‮⁦-⁩]/g,'').trim().slice(0,24)
function person(name,now) {
  const clean=nickname(name)
  check(clean,'กรุณาใส่ชื่อเล่น')
  return {name:clean,secret:token(),seen:now,ready:false}
}
const away=(p,now)=>!p.bot&&now-p.seen>AWAY_MS
const gone=(p,now)=>!p.bot&&(p.left||now-p.seen>=TAKEOVER_MS)

// What one player may see: their own hand only, and no secrets.
function snapshot(r,me,now) {
  return {code:r.code,me,host:r.host,w:r.w,match:r.match,
    players:r.players.map(p=>({name:p.name,bot:p.bot,ready:p.ready,
      away:away(p,now),auto:!!gone(p,now),
      wait:away(p,now)?Math.max(0,Math.ceil((TAKEOVER_MS-now+p.seen)/1000)):null})),
    game:r.game?BF.view(r.game,me):null}
}
// If the host is gone, hand the room to the first player still here.
function nextHost(r,now) {
  if(!r.players[r.host]||gone(r.players[r.host],now)){
    const i=r.players.findIndex(p=>!p.bot&&!gone(p,now))
    if(i>=0) r.host=i
  }
}
function remove(r,i){
  const owner=r.players[r.host]
  r.players.splice(i,1)
  r.host=r.players.indexOf(owner)
  if(r.host<0) r.host=r.players.findIndex(p=>!p.bot)
  if(r.host<0) rooms.delete(r.code)
}
function removeGone(r,now){
  for(let i=r.players.length-1;i>=0;i--) if(gone(r.players[i],now)) remove(r,i)
}
function turn(r,di,mi,now) {
  const g=r.game
  BF.play(g,g.current,di,mi)
  r.next=now+BOT_DELAY_MS
}
function tick(now=Date.now()){
  for(const r of rooms.values()){
    if(now-r.last>ROOM_IDLE_MS){rooms.delete(r.code);continue}
    if(!r.game){
      removeGone(r,now)
      continue
    }
    nextHost(r,now)
    const g=r.game, p=r.players[g.current]
    if(!p||now<r.next||(!p.bot&&!gone(p,now))) continue
    const {di,mi}=BF.botMove(g.w,g.forces,g.hands[g.current],p.bot||'medium',rng)
    turn(r,di,mi,now)
  }
}

// Find the room and the player who sent the request, making them first for 'create' and 'join'.
function enter(a,now){
  if(a.op==='create'){
    check(rooms.size<MAX_ROOMS,'ห้องเต็ม กรุณาลองใหม่ภายหลัง')
    check(BF.weights.includes(a.w),'เลือกน้ำหนักอีกครั้ง')
    const p=person(a.name,now)
    p.ready=true
    let id
    do{id=String(randomInt(100000,1000000))}while(rooms.has(id))
    const r={code:id,w:a.w,players:[p],host:0,last:now,match:0}
    rooms.set(id,r)
    return {r,p}
  }
  const r=rooms.get(a.code)
  check(r,'ไม่พบห้องหรือห้องหมดอายุ')
  if(a.op==='join'){
    check(!r.game,'ห้องนี้เริ่มเล่นแล้ว')
    check(r.players.length<MAX_PLAYERS,'ห้องเต็มแล้ว')
    const p=person(a.name,now)
    check(!r.players.some(q=>q.name===p.name),'มีคนใช้ชื่อนี้แล้ว')
    r.players.push(p)
    return {r,p}
  }
  const p=r.players.find(q=>q.secret&&q.secret===a.secret&&!q.left)
  check(p,'ที่นั่งหมดอายุ กรุณาเข้าห้องใหม่')
  return {r,p}
}
function leave(r,p,me,now){
  if(!r.game) remove(r,me)
  else {
    p.left=true
    nextHost(r,now)
    if(!r.players.some(q=>!q.bot&&!q.left)) rooms.delete(r.code)
  }
  return {left:true}
}
// Back to the lobby after a game. Players who left are dropped, and everyone but bots and the host must press ready again.
function reset(r,p,isHost,now){
  check(isHost&&r.game?.winners.length,'ยังกลับห้องไม่ได้')
  r.game=null
  removeGone(r,now)
  for(const q of r.players) q.ready=!!q.bot||q===p
}
// Lobby commands, before the game starts.
function setup(r,p,isHost,a,now){
  check(!r.game,'เริ่มเกมแล้ว')
  if(a.op==='ready'){p.ready=!!a.ready;return}
  check(isHost,'เฉพาะเจ้าของห้อง')
  if(a.op==='add'){
    check(r.players.length<MAX_PLAYERS,'ห้องเต็มแล้ว')
    check(BOT_LEVELS.includes(a.level),'เลือกระดับบอต')
    let i=1
    while(r.players.some(q=>q.name==='บอต '+i)) i++
    r.players.push({bot:a.level,name:'บอต '+i,ready:true})
  }else if(a.op==='remove'){
    check(Number.isInteger(a.i)&&r.players[a.i]?.bot,'เลือกบอตอีกครั้ง')
    remove(r,a.i)
  }else if(a.op==='weight'){
    check(BF.weights.includes(a.w),'เลือกน้ำหนักอีกครั้ง')
    r.w=a.w
  }else if(a.op==='start'){
    check(r.players.length>=2&&r.players.every(q=>q.ready&&(q.bot||now-q.seen<START_SEEN_MS)),'รอให้ทุกคนพร้อมก่อน')
    r.game=BF.start(r.w,r.players.length,rng)
    r.match++
    r.next=now+FIRST_MOVE_MS
  }else throw Error('ไม่มีคำสั่งนี้')
}
function command(a,now=Date.now()){
  const {r,p}=enter(a,now)
  const me=r.players.indexOf(p)
  r.last=p.seen=now
  nextHost(r,now)
  const isHost=me===r.host
  if(a.op==='create'||a.op==='join') return {...snapshot(r,me,now),secret:p.secret}
  if(a.op==='state') return snapshot(r,me,now)
  if(a.op==='leave') return leave(r,p,me,now)
  // Commands from an earlier game in this room are refused.
  check(a.match===r.match,'รอบนี้จบแล้ว')
  if(a.op==='play'){
    check(r.game&&r.game.current===me&&a.seq===r.game.history.length,'ตาเล่นเปลี่ยนไปแล้ว')
    turn(r,a.di,a.mi,now)
  }else if(a.op==='reset') reset(r,p,isHost,now)
  else setup(r,p,isHost,a,now)
  return snapshot(r,r.players.indexOf(p),now)
}
module.exports={command,tick,rooms}
