'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const page = path.join(__dirname, 'index.html');
const script = fs.existsSync(page)
  ? fs.readFileSync(page, 'utf8').match(/<script id="tone">([\s\S]*?)<\/script>/)?.[1]
  : fs.readFileSync(path.join(__dirname, '..', 'tone.js'), 'utf8');
assert.ok(script, '找不到调色模块');
const Tone = vm.runInNewContext(script + '\nTone');

function pixels(width, height, pixel) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y=0; y<height; y++) for (let x=0; x<width; x++) data.set(pixel(x, y), 4 * (y*width+x));
  return {data,width,height};
}
const swatch = (x,y) => [(x*7+y)%256,(x+5*y)%256,(3*x+3*y)%256,(11*x+3*y)%256];
const greys = (offset=0, width=256) => pixels(width, 1, x => [x+offset,x+offset,x+offset,255]);
const rgb = (color, p) => [...Tone.apply(pixels(1,1,() => [...color,255]),p).data].slice(0,3);
const grey = (v,p) => rgb([v,v,v],p)[0];

test('白平衡根据原始灰卡反解，忽略少量杂色并扣除预设偏移',()=>{
  for(const base of [[170,160,138],[110,120,125],[166,148,163],[70,77,68],[180,180,180]]){
    const area=pixels(7,7,(x,y)=>x===y?[231,10,20,255]:[...base,255]);
    for(const style of [{},{temp:23.5,tint:6},{temp:-10.7,tint:-6.8}]){
      const p=Tone.neutral(area,style);
      assert(Number.isInteger(p.temp)&&Number.isInteger(p.tint));
      const corrected=rgb(base,{temp:p.temp+(style.temp||0),tint:p.tint+(style.tint||0)});
      assert(Math.max(...corrected)-Math.min(...corrected)<=2,base+' → '+corrected);
    }
  }
});

test('白平衡拒绝纯黑、死白、强色、过度透明和无有效像素的参照',()=>{
  for(const [p,reason] of [[[0,0,0,255],/太暗/],[[255,255,255,255],/太亮/],
      [[200,30,40,255],/范围/],[[120,120,120,100],/透明/]]){
    assert.throws(()=>Tone.neutral(pixels(7,7,()=>p)),reason);
  }
  assert.throws(()=>Tone.neutral(pixels(0,0,()=>[])),/透明/);
  assert.throws(()=>Tone.neutral(pixels(1,1,()=>[180,160,130,255]),{temp:100}),/范围/);
});

test('全零设置原样返回，所有预设保留透明度和全透明像素的 RGB', () => {
  const img = pixels(43,31,swatch);
  const original = img.data.slice();
  assert.equal(Tone.apply(img,{}),img);
  Tone.apply(img,{exposure:0,saturation:0,grain:0,vignette:0});
  assert.deepEqual(img.data,original);
  assert.equal(new Set(Tone.presets.map(p => p.name)).size,7);
  for (const p of Tone.presets) {
    img.data.set(original);
    Tone.apply(img,p.params);
    assert.notDeepEqual(img.data,original);
    for (let i=3;i<original.length;i+=4) {
      assert.equal(img.data[i],original[i]);
      if (!original[i]) assert.deepEqual(img.data.slice(i-3,i),original.slice(i-3,i));
    }
  }
});

test('曝光按 EV 换算，高光渐进压缩，阴影和高光分区可区分', () => {
  assert.equal(grey(118,{exposure:1}),162);
  assert.equal(grey(255,{exposure:-1}),188);
  assert.ok(grey(205,{exposure:1}) < grey(240,{exposure:1}));
  assert.ok(grey(205,{exposure:1}) > 205);
  assert.ok(grey(51,{shadows:100}) - 51 > 25);
  assert.ok(grey(204,{shadows:100}) - 204 < 3);
  assert.ok(204 - grey(204,{highlights:-100}) > 25);
  assert.ok(51 - grey(51,{highlights:-100}) < 3);
  assert.ok(grey(0,{blacks:50}) > 0);
  assert.ok(grey(255,{whites:-50}) < 255);
  assert.ok(grey(0,{fade:60}) > 0);
});

test('各滑杆的极限组合不导致灰阶反转或偏色', () => {
  const keys = ['contrast','highlights','shadows','whites','blacks'];
  for (const exposure of [-3,0,0.5,3]) for (let mask=0;mask<32;mask++) {
    const params = {exposure};
    keys.forEach((key,i) => params[key] = (mask >> i) & 1 ? 100 : -100);
    const {data} = Tone.apply(greys(),params);
    for (let i=0;i<data.length;i+=4) {
      assert.equal(data[i],data[i+1]);
      assert.equal(data[i],data[i+2]);
      if (i>0) assert.ok(data[i]>=data[i-4]);
    }
  }
});

test('冷暖、绿洋红方向正确，完全去色得到中性灰', () => {
  const neutral = [126,126,126];
  const warm = rgb(neutral,{temp:50});
  assert.ok(warm[0]>warm[1] && warm[1]>warm[2]);
  const cool = rgb(neutral,{temp:-50});
  assert.ok(cool[0]<cool[1] && cool[1]<cool[2]);
  const magenta = rgb(neutral,{tint:50});
  assert.ok(magenta[1]<magenta[0] && magenta[1]<magenta[2]);
  const green = rgb(neutral,{tint:-50});
  assert.ok(green[1]>green[0] && green[1]>green[2]);
  const mono = rgb([195,120,17],{temp:75,tint:-40,vibrance:100,saturation:-100});
  assert.equal(new Set(mono).size,1);
  const spread = c => Math.max(...c)-Math.min(...c);
  const vivid = color => spread(rgb(color,{vibrance:100}));
  assert.ok(vivid([87,128,182]) > vivid([182,128,87]));
  assert.deepEqual(rgb(neutral,{saturation:70,vibrance:80}),neutral);
});

test('直方图逐通道计数，排除全透明，保留半透明', () => {
  const chart = Tone.histogram(pixels(3,1,x=>[[0,0,0,0],[3,4,255,1],[3,2,9,255]][x]));
  for (const values of Object.values(chart)) {
    assert.equal(values.length,256);
    assert.equal(values.reduce((x,y)=>x+y,0),2);
  }
  assert.equal(chart.r[3],2);
  assert.equal(chart.g[0],0);
  assert.equal(chart.g[2],1);
  assert.equal(chart.b[255],1);
});

test('自动调整按内容决定方向，不推高空白图和纯色图的亮度', () => {
  const dark = greys(12,65), light = greys(180,65);
  const low = Tone.auto(dark), high = Tone.auto(light);
  assert.ok(low.exposure>0 && low.exposure<=0.85);
  assert.ok(high.exposure<0 && high.exposure>=-0.65);
  assert.ok(grey(40,low)>40 && grey(220,high)<220);
  assert.deepEqual({...Tone.auto(pixels(5,3,()=>[162,78,23,255]))},{});
  assert.deepEqual({...Tone.auto(pixels(10,10,(x,y)=>[x*25,0,y*25,0]))},{});
  assert.deepEqual({...Tone.auto(pixels(130,1,x=>x<65 ? [255,255,255,0] : [x-53,x-53,x-53,255]))},{...low});
});

test('颗粒可复现，暗角中心较亮，分块与整图处理逐字节一致', () => {
  const params = {...Tone.presets[0].params, grain:67, vignette:91};
  const width=67, height=43;
  const full = Tone.apply(pixels(width,height,swatch),params).data;
  assert.deepEqual(full,Tone.apply(pixels(width,height,swatch),params).data);
  const out = new Uint8ClampedArray(full.length);
  for (let y=0;y<height;y+=11) for (let x=0;x<width;x+=17) {
    const part = pixels(Math.min(17,width-x),Math.min(11,height-y),(dx,dy)=>swatch(x+dx,y+dy));
    Tone.apply(part,params,{x,y,width,height});
    const stride=4*part.width;
    for (let j=0;j<part.height;j++) out.set(part.data.subarray(stride*j,stride*(j+1)),4*((y+j)*width+x));
  }
  assert.deepEqual(out,full);
  const flat = () => pixels(31,31,()=>[128,128,128,255]);
  const shading = Tone.apply(flat(),{vignette:100}).data;
  assert.equal(shading[4*(15*31+15)],128);
  assert.equal(shading[0],shading.at(-4));
  assert.ok(shading[0] < shading[4*15] && shading[4*15] < 128);
  const noisy = Tone.apply(flat(),{grain:70}).data;
  assert.ok(new Set(noisy).size>20);
  for (let i=0;i<noisy.length;i+=4) {
    assert.equal(noisy[i],noisy[i+1]);
    assert.equal(noisy[i],noisy[i+2]);
  }
});
