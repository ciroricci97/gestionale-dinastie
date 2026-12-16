const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const PORT=process.env.PORT||3000;
const DATA=path.join(process.env.DATA_DIR||__dirname,'data.json');
const DYNASTIES=[
 {id:'angeli',name:'Angeli',admin:'Lucifer',materials:['Piuma celeste','Luce pura','Essenza angelica']},
 {id:'angeli-ombra',name:"Angeli d'ombra",admin:'Lucifer',materials:["Piuma d'ombra",'Essenza crepuscolare','Polvere lunare']},
 {id:'demoni',name:'Demoni',admin:'Lucifer',materials:['Zolfo infernale','Corno demoniaco','Anima dannata']},
 {id:'vampiri',name:'Vampiri',admin:'Alucard',materials:['Sangue antico','Sangue di neonato','Essenza vampirica']},
 {id:'ghoul',name:'Ghoul',admin:'Krazul Mortorex',materials:['Siero ghoul','Organo mutato','Carne rigenerante']},
 {id:'necromanti',name:'Necromanti',admin:'Midnight',materials:['Polvere di tomba','Essenza spiritica','Osso rituale']},
 {id:'draghi',name:'Draghi',admin:'ALDUIN',materials:['Scaglia di drago','Fuoco draconico','Cristallo elementale']},
 {id:'lycan',name:'Lycan',admin:'FENRATH',materials:['Pelliccia lunare','Zanna di lupo','Essenza ferina']},
 {id:'cyborg',name:'Cyborg',admin:'VEX-9',materials:['Circuito avanzato','Nucleo energetico','Lega sintetica']}
];
let db={users:[],movements:[],sessions:{}};
try{db=JSON.parse(fs.readFileSync(DATA,'utf8'))}catch(e){}
const save=()=>fs.writeFileSync(DATA,JSON.stringify(db,null,2));
const hash=p=>{const s=crypto.randomBytes(16).toString('hex');return s+':'+crypto.scryptSync(p,s,64).toString('hex')};
const verify=(p,h)=>{const[s,x]=h.split(':');return crypto.timingSafeEqual(Buffer.from(x,'hex'),crypto.scryptSync(p,s,64))};
function send(res,code,obj,headers={}){res.writeHead(code,{'Content-Type':'application/json',...headers});res.end(JSON.stringify(obj))}
function body(req){return new Promise(r=>{let d='';req.on('data',c=>d+=c);req.on('end',()=>{try{r(JSON.parse(d||'{}'))}catch{r({})}})})}
function user(req){const c=(req.headers.cookie||'').match(/sid=([^;]+)/);if(!c)return null;const id=db.sessions[c[1]];return db.users.find(u=>u.id===id)||null}
function pub(u){return u?{id:u.id,name:u.name,dynasty:u.dynasty,role:u.role}:null}
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://x');
 if(url.pathname==='/'||url.pathname==='/index.html'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(fs.readFileSync(path.join(__dirname,'public','index.html')))}
 if(url.pathname==='/api/dynasties')return send(res,200,{dynasties:DYNASTIES});
 if(url.pathname==='/api/me')return send(res,200,{user:pub(user(req)),dynasties:DYNASTIES});
 if(url.pathname==='/api/register'&&req.method==='POST'){const b=await body(req);const name=String(b.name||'').trim(),pass=String(b.password||''),dyn=b.dynasty;
  if(name.length<2||pass.length<4)return send(res,400,{error:'Nome min 2, password min 4'});
  if(!DYNASTIES.find(d=>d.id===dyn))return send(res,400,{error:'Dinastia non valida'});
  if(db.users.find(u=>u.name.toLowerCase()===name.toLowerCase()))return send(res,409,{error:'Nome già registrato'});
  const u={id:Date.now(),name,password:hash(pass),dynasty:dyn,role:db.users.length===0?'owner':'player'};db.users.push(u);
  const sid=crypto.randomBytes(32).toString('hex');db.sessions[sid]=u.id;save();
  return send(res,201,{user:pub(u)},{'Set-Cookie':`sid=${sid}; HttpOnly; Path=/; SameSite=Lax; Max-Age=2592000`});}
 if(url.pathname==='/api/login'&&req.method==='POST'){const b=await body(req);const u=db.users.find(x=>x.name.toLowerCase()===String(b.name||'').trim().toLowerCase());
  if(!u||!verify(String(b.password||''),u.password))return send(res,401,{error:'Nome o password sbagliati'});
  const sid=crypto.randomBytes(32).toString('hex');db.sessions[sid]=u.id;save();
  return send(res,200,{user:pub(u)},{'Set-Cookie':`sid=${sid}; HttpOnly; Path=/; SameSite=Lax; Max-Age=2592000`});}
 if(url.pathname==='/api/logout'&&req.method==='POST'){const c=(req.headers.cookie||'').match(/sid=([^;]+)/);if(c)delete db.sessions[c[1]];save();return send(res,200,{ok:true},{'Set-Cookie':'sid=; HttpOnly; Path=/; Max-Age=0'});}
 const u=user(req);if(!u)return send(res,401,{error:'Accedi prima'});
 if(url.pathname==='/api/movements'&&req.method==='GET'){
  const list=db.movements.filter(m=>u.role==='owner'||m.dynasty===u.dynasty).slice().reverse();
  const stock={};db.movements.forEach(m=>{if(m.type==='deposit'||m.type==='withdraw'){const k=m.dynasty+'|'+m.material;stock[k]=(stock[k]||0)+(m.type==='deposit'?m.qty:-m.qty)}});
  return send(res,200,{movements:list,stock,users:db.users.map(pub)});}
 if(url.pathname==='/api/movements'&&req.method==='POST'){const b=await body(req);
  const type=b.type,qty=parseInt(b.qty),material=String(b.material||'').trim();
  const dynasty=u.role==='owner'?(b.dynasty||u.dynasty):u.dynasty;
  if(!['sale','deposit','withdraw'].includes(type)||!material||!(qty>0))return send(res,400,{error:'Dati non validi'});
  if(!DYNASTIES.find(d=>d.id===dynasty))return send(res,400,{error:'Dinastia non valida'});
  if(type==='withdraw'){let s=0;db.movements.forEach(m=>{if(m.dynasty===dynasty&&m.material===material){if(m.type==='deposit')s+=m.qty;if(m.type==='withdraw')s-=m.qty}});if(qty>s)return send(res,400,{error:'Giacenza insufficiente: '+s});}
  const m={id:Date.now(),userId:u.id,userName:u.name,dynasty,type,material,qty,date:new Date().toISOString()};
  if(type==='sale'){m.price=30;m.total=qty*30;m.playerShare=Math.round(m.total*0.4);m.dynastyShare=m.total-m.playerShare;m.toDeliver=m.dynastyShare;}
  db.movements.push(m);save();return send(res,201,{movement:m});}
 if(url.pathname.startsWith('/api/movements/')&&req.method==='DELETE'){const id=+url.pathname.split('/').pop();const i=db.movements.findIndex(m=>m.id===id);
  if(i<0)return send(res,404,{error:'Non trovato'});if(u.role!=='owner'&&db.movements[i].userId!==u.id)return send(res,403,{error:'Non puoi'});
  db.movements.splice(i,1);save();return send(res,200,{ok:true});}
 send(res,404,{error:'Not found'});
});
server.listen(PORT,()=>console.log('Gestionale Dinastie su porta '+PORT));
