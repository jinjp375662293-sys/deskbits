'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const html=readFileSync(join(__dirname,'index.html'),'utf8');
const src=html.split('/* BEGIN files */')[1].split('/* END files */')[0];
class Reader {
  readAsArrayBuffer(blob){
    blob.arrayBuffer().then(result=>{this.result=result;this.onload()});
  }
  abort(){this.onabort()}
}
const api=(env={})=>vm.runInNewContext(src+'\nFiles',{FileReader:Reader,...env});
function png(w,h){
  const a=Buffer.alloc(33);
  a.write('\x89PNG\r\n\x1a\n','binary');a.writeUInt32BE(13,8);
  a.write('IHDR',12);a.writeUInt32BE(w,16);a.writeUInt32BE(h,20);
  return new Blob([a],{type:'image/png'});
}

test('读图先检查文件和像素上限，超出限制不进入解码',async()=>{
  let called=0;
  const f=api({createImageBitmap(){called++}});
  await assert.rejects(f.picture(new Blob()),/18 MB/);
  await assert.rejects(f.picture({size:18*1024*1024+1}),/18 MB/);
  for(const [w,h] of [[0,100],[100,0],[12001,1],[1,12001],[6001,6000],[6400,6400]]){
    await assert.rejects(f.picture(png(w,h)),/12000/);
  }
  assert.equal(called,0);
});

test('JPEG 的尺寸在较长的 EXIF 和其他标记之后也能读到',async()=>{
  const section=Buffer.alloc(60002);
  section.set([255,225]);section.writeUInt16BE(section.length-2,2);
  const input=new Blob([Buffer.from([255,216]),section,section,
    Buffer.from([255,194,0,17,8,0,100,0x30,0,3,1,2,3,4,5])]);
  await assert.rejects(api().picture(input),/12000/);
});

test('WebP 的 VP8L 与 VP8 宽高及不完整文件头',()=>{
  const f=api(),a=Buffer.alloc(44);
  a.write('RIFF');a.write('WEBPVP8L',8);a[20]=47;
  a.writeUInt32LE(4095+8191*16384,21);
  assert.deepEqual([...f.dimensions(a)],['webp',4096,8192]);
  assert.throws(()=>f.dimensions(a.subarray(0,24)),/格式/);
  a.write('VP8 ',12);a.writeUInt16LE(0xc000+356,26);a.writeUInt16LE(0x8000+156,28);
  assert.deepEqual([...f.dimensions(a)],['webp',356,156]);
  assert.throws(()=>f.dimensions(a.subarray(0,29)),/格式/);
});

test('可取消文件读取、解码，迟到的位图只释放一次',async()=>{
  const stopped={name:'AbortError'};
  let reads=0,canceled=0;
  const start=new AbortController();start.abort();
  await assert.rejects(api().picture(png(100,100),start.signal),stopped);
  const wait=new AbortController();
  class SlowReader extends Reader {
    readAsArrayBuffer(){reads++}
    abort(){canceled++;super.abort()}
  }
  const pending=api({FileReader:SlowReader}).picture(png(100,100),wait.signal);
  wait.abort();await assert.rejects(pending,stopped);
  assert.equal(reads,1);assert.equal(canceled,1);

  let decoded,closed=0;
  const ctl=new AbortController();
  const f=api({createImageBitmap:()=>new Promise(resolve=>{decoded=resolve})});
  const picture=f.picture(png(80,60),ctl.signal);
  await new Promise(resolve=>setImmediate(resolve));
  ctl.abort();await assert.rejects(picture,stopped);
  decoded({close(){closed++}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(closed,1);
});

test('解码后的宽高再次检查，失败路径也释放位图',async()=>{
  let closed=0;
  const f=api({createImageBitmap:async()=>({width:10000,height:5000,close(){closed++}})});
  await assert.rejects(f.picture(png(40,30)),/12000/);
  assert.equal(closed,1);
  await assert.rejects(api({createImageBitmap:async()=>{throw Error('bad')}}).picture(png(10,20)),/图片/);
});
