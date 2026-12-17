/* Balance Force — rules shared by the offline game and the room server. */
(function(root) {
  'use strict'
  const weights = [8,12,16,20,24]
  const directions = ['L','R','U','D']
  const empty = () => ({L:0,R:0,U:0,D:0})
  function decks() {
    const pack = (items,counts) => items.flatMap((value,i)=>Array(counts[i]).fill(value))
    return {dir:pack(directions,[10,10,14,6]), mag:pack([1,2,3,4,5,6,7,8,9],[2,3,3,4,4,5,5,7,7])}
  }
  function shuffle(deck, random) {
    for(let i=deck.length-1; i>0; i--){
      const j=Math.floor(random()*(i+1))
      ;[deck[i],deck[j]]=[deck[j],deck[i]]
    }
  }
  function physics(w,f) {
    const x=f.R-f.L, y=f.U-f.D, contact=w-y
    // A negative required contact force means lift-off. The floor cannot pull down.
    const normal=Math.max(0,contact), limit=normal/2
    const outcome=contact<0?'lift':Math.abs(x)>limit?(x>0?'right':'left'):
      Math.abs(x)===limit?'edge':'safe'
    return {x,y,contact,normal,limit,outcome,safe:outcome==='safe'||outcome==='edge'}
  }
  function add(f,d,m) {return {...f,[d]:f[d]+m}}
  function start(w,count,random=Math.random) {
    if(!weights.includes(w)||!Number.isInteger(count)||count<2||count>4) throw Error('เลือกน้ำหนักและผู้เล่น 2–4 คน')
    const deck=decks()
    const hands=Array.from({length:count},()=>({dir:[],mag:[]}))
    for(const key of ['dir','mag']){
      shuffle(deck[key],random)
      for(let i=0;i<4;i++) for(const hand of hands) hand[key].push(deck[key].pop())
    }
    return {w,deck,hands,forces:empty(),current:Math.floor(random()*count),round:1,
      acted:[],history:[],out:[],winners:[]}
  }
  function advance(g,loss){
    const alive=g.hands.map((_,i)=>i).filter(i=>!g.out.includes(i))
    const active=alive.filter(i=>g.hands[i].dir.length||g.deck.dir.length)
    if(alive.length===1||active.length===0){
      g.winners=alive
      g.current=-1
      return
    }
    if(loss || active.every(i=>g.acted.includes(i))) {
      g.round++
      g.acted=[]
    }
    do {g.current=(g.current+1)%g.hands.length} while(!active.includes(g.current))
    // Manual v4, p.8: refill at the beginning of the player's next turn.
    const hand=g.hands[g.current]
    if(hand.dir.length<4&&g.deck.dir.length){
      hand.dir.push(g.deck.dir.pop())
      hand.mag.push(g.deck.mag.pop())
      return true
    }
    return false
  }
  function play(g,id,di,mi) {
    if(g.winners.length||id!==g.current) throw Error('ยังไม่ถึงตาของคุณ')
    const h=g.hands[id]
    if(!Number.isInteger(di)||!Number.isInteger(mi)||!h.dir[di]||!h.mag[mi]) throw Error('เลือกการ์ดให้ครบคู่')
    const d=h.dir.splice(di,1)[0], m=h.mag.splice(mi,1)[0]
    const f=add(g.forces,d,m), result=physics(g.w,f)
    const entry={id,round:g.round,d,m,forces:f,...result}
    g.history.push(entry)
    g.acted.push(id)
    if(result.safe) g.forces=f
    else {
      g.out.push(id)
      entry.shown=h
      g.hands[id]={dir:[],mag:[]}
    }
    // Remember who drew after this move, so the screen can show the state as it was when the move landed.
    if(advance(g,!result.safe)) entry.drew=g.current
    return entry
  }
  function botMove(w,forces,hand,level,random=Math.random){
    const choices=[]
    hand.dir.forEach((d,di)=>hand.mag.forEach((m,mi)=>{
      const v=physics(w,add(forces,d,m))
      choices.push({di,mi,safe:v.safe,margin:v.limit-Math.abs(v.x)})
    }))
    const safe=choices.filter(c=>c.safe)
    const pick=arr=>arr[Math.floor(random()*arr.length)]
    if(!safe.length||(level==='easy'&&random()<0.32)) return pick(choices)
    if(level!=='hard') return pick(safe)
    const min=Math.min(...safe.map(c=>c.margin))
    return pick(safe.filter(c=>c.margin===min))
  }
  function view(g,me) {
    const {w,forces,current,round,history,out,winners}=g
    return {w,forces,current,round,history,out,winners,hand:g.hands[me],
      counts:g.hands.map(h=>h.dir.length),remaining:g.deck.dir.length}
  }
  const api={start,play,botMove,physics,view,decks,weights,directions}
  if(typeof module!=='undefined') module.exports=api
  else root.BF=api
})(globalThis)
