'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'index.html'),'utf8');
const code=html.match(/<script id="light">([\s\S]*?)<\/script>/)?.[1];
assert.ok(code,'缺少局部调光模块');
const Light=vm.runInNewContext(code+'\nLight');

const frame=(w,h)=>({x:0,y:0,w,h,fullW:w,fullH:h,turn:0,flip:false});
const line={kind:'line',x:0.5,y:0.5,u:0.7,v:0.5,ev:-1.3,id:1};
const spot={kind:'spot',x:0.4,y:0.54,u:0.32,v:0.86,ev:1.2,feather:65,id:2};
const swatch=(x,y)=>[13*x%256,(11*x+y)%256,(x+13*y)%256,(7*x+y)%256];
const flat=()=>[118,118,118,255];
function photo(width,height,pixel=flat){
  const data=new Uint8ClampedArray(4*width*height);
  for(let y=0;y<height;y++) for(let x=0;x<width;x++)data.set(pixel(x,y),4*(y*width+x));
  return {width,height,data};
}
function rotated(turn,flip){
  const w=turn%2?39:63,h=turn%2?63:39;
  return {...frame(w,h),turn,flip,x:8,y:4,w:w-17,h:h-11};
}
test('原图与视图区往返，四个方向、镜像、裁剪及画面外控制点',()=>{
  for(let t=0;t<4;t++)for(const flip of [true,false]){
    const f=rotated(t,flip);
    for(const x of [-0.2,0,0.2,0.5,1,1.4]){
      const obj=Object.freeze({...spot,x,y:1-x,u:1.2,v:-0.14});
      const local=Light.toView(obj,f),back=Light.toSource(local,f);
      assert.notEqual(local,obj);
      for(const key of Object.keys(obj)){
        if('xyuv'.includes(key))assert.ok(Math.abs(obj[key]-back[key])<1e-12);
        else assert.equal(obj[key],back[key]);
      }
    }
  }
  const q=Light.toView({...line,x:0.2,y:0.3},{...frame(20,10),turn:1,flip:true});
  assert.ok(Math.abs(q.x-0.3)<1e-12 && Math.abs(q.y-0.2)<1e-12);
});

test('渐变中心、方向、反选与预览遮罩，零距离控制点不污染整张图',()=>{
  const f=frame(5,1),val=m=>Array.from(Light.coverage(m,f,5,1));
  assert.deepEqual(val(line),[0,0,128,255,255]);
  assert.deepEqual(val({...line,enabled:false,ev:0,invert:true}),[255,255,128,0,0]);
  for(const m of [line,spot]){
    const zero={...m,u:m.x,v:m.y,invert:true};
    assert.deepEqual(val(zero),[0,0,0,0,0]);
    const a=Light.coverage(m,f,63,9),b=Light.coverage({...m,invert:true},f,63,9);
    a.forEach((x,i)=>assert.ok(Math.abs(x+b[i]-255)<=1));
  }
});

test('圆形以实际像素计半径，检验硬边、柔边和缩小后的相同取样位置',()=>{
  const f=frame(15,9),m={...spot,x:0.5,y:0.5,u:0.5+4/15,v:0.5};
  const soft=Light.coverage({...m,feather:100},f,15,9);
  const hard=Light.coverage({...m,feather:0},f,15,9);
  const center=4*15+7;
  assert.equal(soft[center],255);
  assert.ok(Math.abs(soft[center+2]-128)<=1);
  assert.equal(soft[center-4],0);
  assert.equal(hard[center-3],255);
  assert.equal(hard[center-5],0);
  for(let r=0;r<=4;r++)assert.equal(soft[center+r],soft[center-15*r]);
  const large=Light.coverage(m,f,45,27),small=Light.coverage(m,f,15,9);
  for(let y=0;y<9;y++)for(let x=0;x<15;x++){
    assert.equal(small[y*15+x],large[(3*y+1)*45+3*x+1]);
  }
});

test('旋转、翻转和裁剪后仍作用于源图上完全相同的像素',()=>{
  const w=63,h=39,f=frame(w,h);
  // 圆心和多个边界点都恰好在像素中心。
  const hard={...spot,x:13.5/w,y:18.5/h,u:16.5/w,v:22.5/h,feather:0};
  const masks=[line,spot,{...spot,invert:true,ev:-0.32},hard];
  const original=Light.apply(photo(w,h),masks,f).data;
  for(let t=0;t<4;t++)for(const flip of [true,false]){
    const dest=rotated(t,flip),transformed=Light.apply(photo(dest.w,dest.h),masks,dest);
    for(let y=0;y<dest.h;y++)for(let x=0;x<dest.w;x++){
      const a=flip?dest.fullW-1-(x+dest.x):x+dest.x,b=y+dest.y;
      const [sx,sy]=[[a,b],[b,h-1-a],[w-1-a,h-1-b],[w-1-b,a]][t];
      assert.equal(original[(sy*w+sx)*4],transformed.data[(y*dest.w+x)*4]);
    }
  }
});

test('多个蒙版的曝光量先相加再编码，零强度、隐藏与抵消不改变底图',()=>{
  const f=frame(37,29),orig=photo(f.w,f.h,swatch);
  for(const masks of [[],[{...line,ev:0}],[{...spot,enabled:false}],[spot,{...spot,ev:-spot.ev}]]){
    const pic=photo(f.w,f.h,swatch);
    assert.equal(Light.apply(pic,masks,f),pic);
    assert.deepEqual(pic.data,orig.data);
  }
  const pic=Light.apply(photo(f.w,f.h,swatch),[line,spot],f);
  assert.notDeepEqual(pic.data,orig.data);
  for(let i=3;i<pic.data.length;i+=4){
    assert.equal(pic.data[i],orig.data[i]);
    if(!pic.data[i])assert.deepEqual(pic.data.slice(i-3,i),orig.data.slice(i-3,i));
  }
  const all=ev=>({...line,x:0,u:0.1,ev});
  const apply=(v,evs)=>Light.apply(photo(1,1,()=>[v,v,v,255]),evs.map(all),frame(1,1)).data[0];
  assert.equal(apply(118,[1]),162);
  assert.equal(apply(255,[-1]),188);
  assert.equal(apply(118,[1,0.5]),apply(118,[1.5]));
  assert.equal(apply(118,[1,-1]),118);
});

test('极端与叠加曝光的灰阶单调，高光不过早变白，暖色仍保留色相',()=>{
  for(const ev of [-2,-0.25,0.5,1,2]){
    const m={...line,x:-2,u:-1,ev};
    const ramp=Light.apply(photo(256,1,x=>[x,x,x,255]),[m,m],frame(256,1)).data;
    for(let x=0;x<256;x++){
      assert.equal(ramp[4*x],ramp[4*x+1]);
      assert.equal(ramp[4*x],ramp[4*x+2]);
      if(x)assert.ok(ramp[4*x]>=ramp[4*x-4]);
    }
    assert.ok(ramp[200*4]<ramp[244*4]);
    const [r,g,b]=Light.apply(photo(1,1,()=>[221,146,113,255]),[m],frame(1,1)).data;
    assert.ok(r>g && g>b);
    assert.ok(Math.abs((g-b)/(r-b)-33/108)<0.03);
  }
});

test('非等比缩小、多个蒙版和不规则分块，逐通道等于整图处理',()=>{
  const f=rotated(3,true),w=19,h=41,masks=[spot,{...line,invert:true,u:0.9,v:0.74},line];
  const expected=Light.apply(photo(w,h,swatch),masks,f).data;
  const out=new Uint8ClampedArray(expected.length);
  for(let x=0;x<w;x+=7)for(let y=0;y<h;y+=9){
    const part=photo(Math.min(w-x,7),Math.min(h-y,9),(i,j)=>swatch(i+x,j+y));
    Light.apply(part,masks,f,{x,y,width:w,height:h});
    const stride=4*part.width;
    for(let i=0;i<part.height;i++)out.set(part.data.subarray(i*stride,(i+1)*stride),4*((i+y)*w+x));
  }
  assert.deepEqual(out,expected);
});
