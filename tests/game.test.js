const {test}=require('node:test')
const assert=require('node:assert/strict')
const BF=require('../public/game')
const {command,tick,rooms}=require('../rooms')

test('คู่มือหน้า 10 และ 12 และเงื่อนไขขอบเขต',()=>{
  for(const [w,steps,answers] of [
    [12,[['R',4],['U',4],['R',2]],['safe','edge','right']],
    [8,[['U',4],['R',1],['R',1],['L',6]],['safe','safe','edge','left']],
    [8,[['U',8],['U',1]],['edge','lift']],
    [8,[['U',8],['R',1]],['edge','right']]
  ]){
    const g=BF.start(w,2)
    steps.forEach(([d,m],i)=>{
      const h=g.hands[g.current]
      h.dir[0]=d;h.mag[0]=m
      const entry=BF.play(g,g.current,0,0)
      assert.equal(entry.outcome,answers[i])
      assert(entry.normal>=0)
    })
    assert.equal(g.winners.length,1)
  }
})
test('สัดส่วนไพ่และการเริ่มรอบใหม่หลังมีคนแพ้',()=>{
  const deck=BF.decks()
  assert.deepEqual(BF.directions.map(d=>deck.dir.filter(x=>x===d).length),[10,10,14,6])
  assert.deepEqual(Array.from({length:9},(_,i)=>deck.mag.filter(x=>x===i+1).length),[2,3,3,4,4,5,5,7,7])
  const g=BF.start(8,4,()=>0)
  const move=(d,m)=>{
    g.hands[g.current].dir[0]=d
    g.hands[g.current].mag[0]=m
    return BF.play(g,g.current,0,0)
  }
  move('R',2)
  assert.equal(g.hands[0].dir.length,3)
  assert.equal(g.deck.dir.length,24)
  const loss=move('U',7)
  assert.equal(loss.shown.mag.length,3)
  assert.deepEqual(g.forces,{R:2,L:0,U:0,D:0})
  assert.equal(g.round,2)
  assert.equal(g.current,2)
  assert.equal(g.deck.dir.length,24)
  assert.equal(move('L',1).drew,undefined)
  assert.equal(move('D',1).drew,0)
  assert.equal(g.current,0)
  assert.equal(g.deck.dir.length,23)
  move('R',1)
  assert.equal(g.current,2)
  assert.equal(g.round,3)
})
test('การ์ดหมดก่อนแพ้ ข้ามคนมือหมดและชนะร่วมกัน',()=>{
  const g=BF.start(12,3,()=>0)
  g.deck={dir:[],mag:[]}
  g.hands=[1,2,2].map(n=>({dir:Array(n).fill('D'),mag:Array(n).fill(2)}))
  const order=[]
  while(g.current>=0){order.push(g.current);BF.play(g,g.current,0,0)}
  assert.deepEqual(order,[0,1,2,1,2])
  assert.deepEqual(g.winners,[0,1,2])
})
test('บอตง่ายพลาดได้ บอตยากเลือกใกล้ขอบเขตที่สุด',()=>{
  const args=[8,{R:0,L:0,U:0,D:0},{dir:['R'],mag:[9,1,4]}]
  assert.equal(BF.botMove(...args,'easy',()=>0).mi,0)
  assert.equal(BF.botMove(...args,'medium',()=>0).mi,1)
  assert.equal(BF.botMove(...args,'hard',()=>0).mi,2)
})
test('เล่น 1,350 เกม ตรวจไพ่ครบและไม่มีเกมค้าง',()=>{
  let s=19
  const random=()=>((s=Math.imul(s,1664525)+1013904223>>>0)/4294967296)
  for(const w of BF.weights) for(const n of [2,3,4]) for(const level of ['easy','medium','hard']) for(let k=0;k<30;k++){
    const g=BF.start(w,n,random)
    while(!g.winners.length){
      const {di,mi}=BF.botMove(w,g.forces,g.hands[g.current],level,random)
      BF.play(g,g.current,di,mi)
      assert(g.history.length<=40)
      assert(BF.physics(w,g.forces).safe)
      for(const key of ['dir','mag']){
        assert.equal(g.deck[key].length+g.hands.reduce((sum,h)=>sum+h[key].length,0)+
          g.history.reduce((sum,r)=>sum+1+(r.shown?.[key].length||0),0),40)
      }
    }
  }
})
test('ห้องแยกไพ่ ลำดับตา บอตแทนหลัง 60 วินาทีและรับช่วงคืน',()=>{
  const now=1000000
  const host=command({op:'create',name:'A',w:24},now)
  const code=host.code
  const guest=command({op:'join',code,name:'B'},now)
  const call=(id,op,extra={},ms=0)=>command({op,code,secret:id.secret,match:0,...extra},now+ms)
  assert.throws(()=>call(guest,'add',{level:'hard'}))
  assert.throws(()=>call(host,'start'))
  assert.throws(()=>call({},'state'))
  call(guest,'ready',{ready:true})
  const a=call(host,'start')
  const b=call(guest,'state')
  const r=rooms.get(code)
  for(const x of [a,b]){
    assert.deepEqual(x.game.hand,r.game.hands[x.me])
    assert(!('hands'in x.game||'deck'in x.game))
    assert(!JSON.stringify(x).includes(host.secret))
    assert(!JSON.stringify(x).includes(guest.secret))
  }
  const [cur,other]=a.game.current===0?[host,guest]:[guest,host]
  const play={match:1,seq:0,di:0,mi:0}
  assert.throws(()=>call(other,'play',play))
  assert.throws(()=>call(cur,'play',{...play,di:4}))
  call(other,'state',{},59000)
  tick(now+59999)
  assert.equal(r.game.history.length,0)
  tick(now+60001)
  assert.equal(r.game.history.length,1)
  assert.equal(call(other,'state',{},60002).players[cur.me].auto,true)
  const returned=call(cur,'state',{},61000)
  assert.equal(returned.players[cur.me].auto,false)
  call(other,'play',{...play,seq:1},62000)
  assert.throws(()=>call(cur,'play',play,62001))
  tick(now+8000000)
  assert(!rooms.has(code))
})
