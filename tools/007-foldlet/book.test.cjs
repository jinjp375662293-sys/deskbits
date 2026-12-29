'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const html=readFileSync(join(__dirname,'index.html'),'utf8');
function part(name){return html.split('/* BEGIN '+name+' */')[1].split('/* END '+name+' */')[0]}
const {Book,Files}=vm.runInNewContext(part('book')+'\n'+part('files')+'\n;({Book,Files})');
const plain=x=>JSON.parse(JSON.stringify(x));
test('样书和白纸各有八个独立的页面，保存后逐字段一致',()=>{
 for(const sample of [true,false]){
   const a=Book.create(sample);assert.equal(a.pages.length,8);
   assert.equal(new Set(a.pages).size,8);
   assert.deepEqual(plain(Book.validate(plain(a))),plain(a));
   if(sample)assert.deepEqual(plain(a.pages.map(p=>p.scene)),[1,2,3,4,5,6,7,8]);
   else assert(a.pages.every(p=>!p.body&&!p.title&&!p.photo&&p.style==='text'));
 }
});
test('64 种页序变动可逆，原稿与各页内容不变',()=>{
 const {pages}=Book.create(true);
 for(let i=0;i<8;i++)for(let j=0;j<8;j++){
   const after=Book.move(pages,i,j);
   assert.equal(after[j],pages[i]);assert.deepEqual(Book.move(after,j,i),pages);
 }
 assert.equal(pages[0].title,'星星邮局');
 for(const a of [-1,8,2.4,NaN,'4'])assert.throws(()=>Book.move(pages,a,3),/页码/);
});
test('翻书由封面、三个跨页及封底组成',()=>{
 assert.deepEqual(plain(Book.spreads),[[0],[1,2],[3,4],[5,6],[7]]);
 for(let i=0;i<8;i++)assert(Book.spreads[Book.spread(i)].includes(i));
});
test('导入拒绝错版、错页、外部图片、未知版式、无效颜色和越界裁剪',()=>{
 for(const obj of [null,{},[],{format:'foldlet',version:99}])assert.throws(()=>Book.validate(obj));
 for(const count of [0,1,7,9]){
   const b=Book.create(true);b.pages.length=count;
   assert.throws(()=>Book.validate(b),/8 页/);
 }
 for(const change of [{title:1234},{body:'字'.repeat(421)},{style:'url'},{bg:'red'},{ink:'#a0c'},{turn:4},{turn:1.2},{fit:'fill'},
  {photo:'data:image/svg+xml;base64,QQ=='},{photo:'https://example.invalid/image.png'},{photo:'file:///sample.jpg'},
  {zoom:10},{x:-1},{y:Infinity},{size:129.5},{align:'auto'},{scene:0},{style:'bleed'},{style:'photo'}]){
   const b=Book.create(true);Object.assign(b.pages[6],change);
   assert.throws(()=>Book.validate(b),/第 7 页/);
 }
});
test('中英文换行、引号、Emoji 与符号原样往返，忽略多余字段',()=>{
 const b=Book.create(true);
 b.pages[0].body='“月亮 ✦”\n <p>001</p> & 🐈';b.extra='discard';b.pages[0].url='discard';
 const q=Book.validate(plain(b));
 assert.equal(q.pages[0].body,b.pages[0].body);assert(!('extra' in q));assert(!('url' in q.pages[0]));
 assert.equal(Book.safeName('我的书?.仿/本:  '),'我的书-.仿-本-');
 assert.equal(Book.safeName(' ... '),'我的小书');
});
test('文档的软换行和分页符在正文中换行，单行变空格，特殊字符不阻碍保存',()=>{
 const raw='上\v中\f下\u0007🍓\u2028末';
 const b=Book.create(false);b.name=b.pages[1].title=Book.cleanText(raw);
 b.pages[1].body=Book.cleanText(raw,true);
 assert.equal(Book.validate(b).name,'上 中 下 🍓 末');
 assert.equal(Book.validate(b).pages[1].body,'上\n中\n下 🍓\n末');
 assert.equal(Book.visible('  \n\u200b\u200f\u2060'),false);
 assert.equal(Book.visible('👨‍👩‍👦‍👦'),true);
});
test('下载名替换保留设备名、隐藏方向控制符与空名，书稿原名不变',()=>{
 assert.equal(Book.safeName('PRN.我的书'),'_PRN.我的书');
 assert.equal(Book.safeName('Lpt2'),'_Lpt2');
 assert.equal(Book.safeName('CON阅读'),'CON阅读');
 assert.equal(Book.safeName('\u200b'),'我的小书');
 assert.equal(Book.safeName('夏天\u202Efdp.exe'),'夏天fdp.exe');
 assert.equal(Book.safeName('👨‍👩‍👦‍👦 · 第一册'),'👨‍👩‍👦‍👦 · 第一册');
});
test('水平、垂直、等比图片的可平移距离',()=>{
 for(const [w,h,zoom,dx,dy] of [[1200,400,1,200,0],[400,1200,1,0,200],[400,400,1,0,0],[400,400,3,200,200]]){
   const b=Book.crop(w,h,{w:100,h:100},{zoom});assert.deepEqual(plain(b),{dx,dy});
 }
});
test('旧版姿态字段缺省时仍铺满，旋转后可拖动方向会跟着画面变',()=>{
 const b=Book.create(true);
 for(const p of b.pages){delete p.fit;delete p.turn}
 const restored=Book.validate(b);
 assert(restored.pages.every(p=>p.fit==='cover'&&p.turn===0));
 const p=restored.pages[0];
 for(let turn=0;turn<4;turn++){
   assert.deepEqual(plain(Book.crop(1200,400,{w:100,h:100},{...p,turn})),turn%2?{dx:0,dy:200}:{dx:200,dy:0});
   assert.deepEqual(plain(Book.crop(1200,400,{w:100,h:100},{...p,turn,fit:'contain'})),{dx:0,dy:0});
 }
});
test('对图片像素限制先读文件头，截断和未知文件会被拒绝',()=>{
 const read=bytes=>plain(Files.dimensions(new Uint8Array(bytes)));
 for(const bytes of [[],[255,216,255],Array(1024).fill(255),[255,216,...Array(38).fill(255)]])assert.throws(()=>read(bytes),/图片格式/);
 const png=Buffer.alloc(48);png.write('\x89PNG',0,'binary');png.write('IHDR',12);png.writeUInt32BE(3508,16);png.writeUInt32BE(2480,20);
 assert.deepEqual(read(png),['png',3508,2480]);
 const webp=Buffer.alloc(64);webp.write('RIFF',0);webp.write('WEBPVP8X',8);webp.writeUIntLE(499,24,3);webp.writeUIntLE(999,27,3);
 assert.deepEqual(read(webp),['webp',500,1000]);
 assert.deepEqual(read([255,216,255,224,0,2,255,194,0,17,8,1,0,2,0,...Array(30).fill(0)]),['jpeg',512,256]);
});
