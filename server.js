/* Serves the game page and the room API (POST /api). Set PORT and HOST to change where it listens.
   BF_LITE=1 drops the web fonts (used for internet play), BF_OPEN_LAN=1 opens the page on start. */
const http=require('node:http')
const {gzipSync}=require('node:zlib')
const {createHash}=require('node:crypto')
const fs=require('node:fs')
const path=require('node:path')
const os=require('node:os')
const {command,tick}=require('./rooms')
const port=Number(process.env.PORT||8787)
const host=process.env.HOST||'0.0.0.0'

// Wi-Fi addresses that friends can open, with en0 (the Mac's Wi-Fi) first.
const ips=Object.entries(os.networkInterfaces()).sort(([a],[b])=>Number(b==='en0')-Number(a==='en0')).flatMap(([,list])=>list)
  .filter(i=>!i.internal&&i.family==='IPv4'&&/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address))
const lan=host==='127.0.0.1'?[]:ips.map(i=>'http://'+i.address+':'+port)

// Every file in public/ is read once at start, so restart the server after editing them.
const types={'.css':'text/css','.html':'text/html','.js':'application/javascript','.svg':'image/svg+xml','.woff2':'font/woff2','.txt':'text/plain'}
function loadFiles(){
  const files=new Map()
  for(const name of fs.readdirSync(path.join(__dirname,'public'),{recursive:true})){
    const ext=path.extname(name)
    if(!types[ext]) continue
    let raw=fs.readFileSync(path.join(__dirname,'public',name))
    if(process.env.BF_LITE&&name==='style.css'){
      raw=Buffer.from(raw.toString().replace(/^@font-face.*$/gm,'').replace('nun,kan,sans-serif','system-ui,sans-serif'))
    }
    const zip=ext==='.woff2'?null:gzipSync(raw,{level:9})
    const tag='"'+createHash('sha256').update(raw).digest('hex')+'"'
    files.set('/'+name.split(path.sep).join('/'),{type:types[ext],raw,zip,tag})
  }
  return files
}
const files=loadFiles()

// Limit how often one address may create or join rooms: at most max requests in 10 seconds.
const rates=new Map()
function limit(key,max){
  if(!rates.has(key)) rates.set(key,{until:Date.now()+10000,n:0})
  return ++rates.get(key).n>max
}
setInterval(()=>{tick();const now=Date.now();for(const [k,v] of rates) if(v.until<now) rates.delete(k)},300).unref()

function setSafetyHeaders(res){
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'")
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Vary','Accept-Encoding')
}
function sendJson(res,gzip,status,obj){
  let body=Buffer.from(JSON.stringify(obj))
  if(gzip&&body.length>500){body=gzipSync(body);res.setHeader('Content-Encoding','gzip')}
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Content-Length':body.length})
  res.end(body)
}
async function api(req,res,json){
  if(!req.headers['content-type']?.startsWith('application/json')||req.headers['sec-fetch-site']==='cross-site') return json(403,{error:'เปิดเกมจากหน้าเว็บเดียวกัน'})
  try{
    let s=''
    req.setEncoding('utf8')
    for await(const chunk of req){s+=chunk;if(s.length>2048) return json(413,{error:'ข้อมูลยาวเกินไป'})}
    const a=JSON.parse(s)
    if(!a||typeof a.op!=='string') throw Error('invalid')
    // The page asks this once to learn that rooms are available (a static host such as GitHub Pages has none).
    if(a.op==='hello') return json(200,{hello:true})
    if(['create','join'].includes(a.op)&&limit(req.socket.remoteAddress+a.op,90)) return json(429,{error:'กรุณารอ 10 วินาที'})
    const data=command(a)
    // Only the Mac running the server sees the Wi-Fi links, to show them as a QR code.
    if(/^(localhost|127\.0\.0\.1)(:|$)/.test(req.headers.host)) data.lan=lan
    if(!data.left){
      // A poll that already has this version gets an empty reply.
      const {secret,...state}=data
      data.version=createHash('sha256').update(JSON.stringify(state)).digest('hex').slice(0,24)
      if(a.op==='state'&&a.version===data.version){res.writeHead(204);res.end();return}
    }
    return json(200,data)
  }catch(e){return json(400,{error:/[ก-๙]/.test(e.message)?e.message:'ตรวจสอบข้อมูลอีกครั้ง'})}
}
function serveFile(req,res,url,gzip,json){
  const item=files.get(url==='/'?'/index.html':url)
  if(!item||!['GET','HEAD'].includes(req.method))return json(404,{error:'ไม่พบหน้า'})
  res.setHeader('Cache-Control','no-cache')
  res.setHeader('ETag',item.tag)
  if(req.headers['if-none-match']===item.tag){res.writeHead(304);res.end();return}
  const body=gzip&&item.zip?item.zip:item.raw
  if(body===item.zip)res.setHeader('Content-Encoding','gzip')
  res.writeHead(200,{'Content-Type':item.type,'Content-Length':body.length})
  res.end(body)
}
const server=http.createServer(async(req,res)=>{
  const url=req.url.split('?')[0]
  setSafetyHeaders(res)
  const gzip=/\bgzip\b/.test(req.headers['accept-encoding']||'')
  const json=(status,obj)=>sendJson(res,gzip,status,obj)
  if(url==='/api'&&req.method==='POST') return api(req,res,json)
  serveFile(req,res,url,gzip,json)
})
server.on('error',err=>{console.error(err.code==='EADDRINUSE'?'พอร์ตนี้ถูกใช้อยู่แล้ว ลองเปิด http://localhost:'+port:err.message);process.exitCode=1})
server.listen(port,host,()=>{
  if(port) console.log('Balance Force เปิดที่ http://localhost:'+port)
  if(port&&process.env.BF_OPEN_LAN==='1'&&!process.env.BF_NO_OPEN) require('node:child_process').spawn('open',['http://localhost:'+port+'/'])
  for(const link of lan) console.log('Wi-Fi  '+link)
  console.log('กด Control + C เพื่อปิดห้องทั้งหมด')
})

module.exports=server
