// Start only a new, isolated game server. Never forward an existing service.
const {spawn}=require('node:child_process')
const path=require('node:path')
const fs=require('node:fs')
const cache=path.join(require('node:os').homedir(),'Library','Caches','BalanceForce')
fs.mkdirSync(cache,{recursive:true})
process.env.HOST='127.0.0.1'
process.env.PORT='0'
process.env.BF_LITE='1'
const server=require('./server')
let tunnel,stopping=false
function start(useSSH){
  const port=server.address().port
  const tool=useSSH?'/usr/bin/ssh':process.argv[2]
  const args=useSSH?[
    '-T','-F','/dev/null','-o','PubkeyAuthentication=no','-o','PasswordAuthentication=no',
    '-o','IdentityAgent=none','-o','BatchMode=yes','-o','StrictHostKeyChecking=accept-new',
    '-o','UserKnownHostsFile='+path.join(cache,'known_hosts'),
    '-o','ExitOnForwardFailure=yes','-o','ConnectTimeout=12','-o','ServerAliveInterval=20',
    '-R','80:127.0.0.1:'+port,'nokey@localhost.run'
  ]:['tunnel','--no-autoupdate','--url','http://127.0.0.1:'+port]
  console.log('กำลังเปิดลิงก์ชั่วคราวผ่าน '+(useSSH?'localhost.run':'Cloudflare'))
  const proc=tunnel=spawn(tool,args,{stdio:['ignore','pipe','pipe']})
  let logs='',opened=false,checking=false
  const timer=setTimeout(()=>{if(!opened)proc.kill()},30000)
  function read(chunk){
    logs=(logs+chunk.toString()).slice(-24000)
    const link=logs.match(/https:\/\/[a-z0-9-]+\.(?:trycloudflare\.com|(?:app\.)?lhr\.life)(?=\s|$)/i)?.[0]
    if(!checking&&link){
      checking=true
      verify(link)
    }
  }
  async function verify(link){
    while(!stopping&&proc===tunnel&&proc.exitCode===null&&!proc.killed){
      try{
        const res=await fetch(link,{signal:AbortSignal.timeout(5000),redirect:'error'})
        if(res.ok&&(await res.text()).includes('<title>Balance Force')&&!stopping&&proc===tunnel&&!proc.killed){
          opened=true
          clearTimeout(timer)
          console.log('เปิดเกมและสร้างห้องที่ '+link)
          if(!process.env.BF_NO_OPEN)spawn('open',[link])
          return
        }
      }catch{}
      await new Promise(resolve=>setTimeout(resolve,2000))
    }
  }
  proc.stderr.on('data',read)
  proc.stdout.on('data',read)
  proc.on('error',e=>console.error(e.message))
  proc.on('close',()=>{
    clearTimeout(timer)
    if(!stopping&&!opened&&!useSSH){
      console.log(logs.includes('status 429')?'Cloudflare จำกัดจำนวนคำขอ (429)':'เปิด Cloudflare ไม่สำเร็จ')
      return start(true)
    }
    if(!stopping&&!opened){
      console.error('เปิดลิงก์ชั่วคราวไม่ได้ ลองใหม่ภายหลัง หรือเปิดห้องผ่าน Wi-Fi')
      process.exitCode=1
    }
    server.close()
    console.log('ปิดการเชื่อมต่อแล้ว')
  })
}
server.once('listening',()=>start(process.argv[2]==='--ssh'))
for(const signal of ['SIGINT','SIGHUP','SIGTERM']){
  process.once(signal,()=>{stopping=true;tunnel?.kill();server.close()})
}
