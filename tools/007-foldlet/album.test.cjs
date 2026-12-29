'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs'),{join}=require('node:path'),vm=require('node:vm');
const html=readFileSync(join(__dirname,'index.html'),'utf8');
const part=name=>html.split('/* BEGIN '+name+' */')[1].split('/* END '+name+' */')[0];
const {Album,Book}=vm.runInNewContext(part('book')+'\n'+part('album')+'\n({Book,Album})');
const list=Array.from({length:9},(_,i)=>({name:'人物-'+i+'.png',caption:'第 '+(i+1)+' 天',src:'data:image/png;base64,'+Buffer.from('sample'+i).toString('base64')}));
test('批量选择每种起始页、数量和布局。共 160 组，放不下的整批拒绝',()=>{
 const book=Book.create(true),before=JSON.stringify(book);
 for(const style of ['photo','bleed'])for(let start=0;start<8;start++)for(let n=0;n<10;n++){
   const make=()=>Album.make(book,list.slice(0,n),{fresh:false,start,style});
   if(!n||n+start>8)assert.throws(make,/照片|页/);
   else{
     const b=make();assert.equal(b.pages.length,8);assert.equal(b.name,'星星邮局');
     for(const [i,p] of b.pages.entries()){
       assert.equal(p.title,book.pages[i].title);assert.equal(p.body,book.pages[i].body);
       if(i>=start&&i<start+n){
         assert.equal(p.photo,list[i-start].src);assert.equal(p.style,style);
         assert.equal(p.x,.5);assert.equal(p.y,.5);assert.equal(p.zoom,1);
       }else assert.equal(p,book.pages[i]);
     }
     assert.doesNotThrow(()=>Book.validate(b));
   }
   assert.equal(JSON.stringify(book),before);
 }
});
test('新相册从封面开始，空页留白，满图保留图注，文件名不进入图注',()=>{
 const original=Book.create(true),items=list.slice(0,5).reverse();
 for(const style of ['photo','bleed']){
   const b=Album.make(original,items,{fresh:true,start:5,style});
   assert.equal(b.name,'我的相册');
   for(const [i,p] of b.pages.entries()){
     assert.equal(p.title,'');assert.equal(p.body,i<5?items[i].caption:'');
     assert.equal(p.style,i<5?style:'text');assert.equal(p.photo,items[i]?.src??null);
     assert.equal(p.scene,0);
   }
   assert(!JSON.stringify(b).includes('人物-'));
 }
});
test('重复依据图像内容，异名同图提示首张，同名异图保留',()=>{
 const a=[list[0],{...list[2],name:list[0].name},{...list[0],name:'另一张'},list[2],list[0]];
 assert.deepEqual([...Album.duplicateOf(a)],[null,null,0,1,0]);
 assert.equal(Album.make(Book.create(false),a,{style:'bleed',fresh:true}).pages.filter(p=>p.photo).length,5);
});
test('拒绝未知版式、非法起点和小数页码',()=>{
 for(const a of [-1,8,2.5,'0',NaN])assert.throws(()=>Album.make(Book.create(true),[list[0]],{style:'photo',start:a}));
 assert.throws(()=>Album.make(Book.create(true),[list[0]],{style:'text',fresh:true}),/图文/);
});
