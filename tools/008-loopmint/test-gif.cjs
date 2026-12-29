'use strict';
// node --test test-gif.cjs  ·  只依赖 Node.js，直接检验网页中实际使用的 GIF 编码器。
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = path.join(__dirname, 'gif.js');
const code = fs.existsSync(source) ? fs.readFileSync(source, 'utf8') :
  fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8').match(/<script id="gif-code">([\s\S]*?)<\/script>/)[1];
const env = {self:{}};
vm.runInNewContext(code, env);
const {GifWriter} = env.self;

// 独立的小解码器，只实现本工具输出的非交错、保持前帧的 GIF 子集。
// 从文件读出每个码字，把词典直接表示成像素数组，无需复用编码器的散列表。
function unpack(bits, bytes, expected) {
  const clear = 2 ** bits;
  let pos = 0, width = bits + 1, dict, previous, resets = 0;
  const pixels = [];
  for (;;) {
    let code = 0;
    assert.ok(pos + width <= bytes.length*8, '码流缺少结束码');
    for (let i=0; i<width; i++,pos++) code |= ((bytes[pos>>3] >> (pos%8)) & 1) << i;
    if (code === clear) {
      previous = null;
      width = bits+1;
      dict = Array.from({length:clear+2}, (_,i) => [i]);
      resets++;
    } else if (code === clear+1) {
      break;
    } else {
      const phrase = code === dict.length ? previous.concat(previous[0]) : dict[code];
      assert.ok(phrase, '无效的词典索引');
      for (const p of phrase) pixels.push(p);
      if (previous && dict.length < 4096) {
        dict.push(previous.concat(phrase[0]));
        if (width<12 && dict.length === 2 ** width) width++;
      }
      previous = phrase;
    }
  }
  assert.equal(pixels.length,expected);
  return {pixels,resets};
}

function decode(bytes) {
  const data = Buffer.from(bytes);
  let p = 0;
  const byte = () => data.readUInt8(p++);
  const word = () => byte()+256*byte();
  const text = n => data.toString('ascii',p,p+=n);
  const table = n => Array.from({length:n}, () => (byte()<<16)+(byte()<<8)+byte());
  assert.equal(text(6),'GIF89a');
  const width = word(), height = word(), flags = byte();
  assert.ok(flags & 128);
  word();
  const global = table(2 ** (1+(flags&7)));
  assert.equal(word(),0xff21);
  assert.equal(text(byte()),'NETSCAPE2.0');
  assert.equal(byte(),3);
  assert.equal(byte(),1);
  assert.equal(word(),0,'应无限循环');
  assert.equal(byte(),0);
  const out = new Uint32Array(width*height), frames = [];
  while (data[p] !== 0x3b) {
    assert.equal(word(),0xf921);
    assert.equal(byte(),4);
    const control=byte(), delay=word(), transparent=byte();
    assert.equal((control>>2)&7,1,'须保留上一帧');
    assert.equal(byte(),0);
    assert.equal(byte(),0x2c);
    const x=word(), y=word(), w=word(), h=word(), packed=byte();
    assert.ok(w && h && x+w<=width && y+h<=height);
    assert.equal(packed&64,0);
    const palette = packed&128 ? table(2 ** (1+(packed&7))) : global;
    const bits = byte(), blocks = [];
    assert.ok(bits>=2 && bits<=8);
    for (let n=byte(); n; n=byte()) for (let i=0; i<n; i++) blocks.push(byte());
    const {pixels,resets} = unpack(bits,blocks,w*h);
    for (let i=0; i<pixels.length; i++) {
      const k = pixels[i];
      assert.ok(k<palette.length);
      if ((control&1) && k === transparent) continue;
      out[(y+Math.floor(i/w))*width+x+(i%w)] = palette[k];
    }
    frames.push({x,y,w,h,delay,resets,rgb:out.slice()});
  }
  assert.equal(++p,data.length,'结束标记后不应有其他数据');
  return frames;
}

function rgba(rgb) {
  const out = new Uint8ClampedArray(rgb.length*4);
  for (let i=0; i<rgb.length; i++) {
    out.set([rgb[i]>>16, (rgb[i]>>8)&255, rgb[i]&255, 255], i*4);
  }
  return out;
}
function random(seed) {
  return () => ((seed = (Math.imul(1664525,seed) + 1013904223) >>> 0) >>> 8);
}

test('教程样例符合 500 KB 目标，返回段与正放段中间 22 帧顺序相反', () => {
  const bytes=fs.readFileSync(path.join(__dirname,'moonlight.gif'));
  assert.equal(bytes.length,489079);
  assert.ok(bytes.length<=500000);
  assert.deepEqual([bytes.readUInt16LE(6),bytes.readUInt16LE(8)],[179,179]);
  const frames=decode(bytes);
  assert.equal(frames.length,46);
  assert.equal(frames.reduce((n,f)=>n+f.delay,0),383);
  assert.ok(frames.every(f=>f.delay===8 || f.delay===9));
  // 局部更新时，相同源画面在前后两个方向的色表可能不同。比较平均色差。
  function distance(i,j){
    const a=frames[i].rgb,b=frames[j].rgb;
    let sum=0;
    for(let k=0;k<a.length;k++){
      for(let shift=0;shift<=16;shift+=8)sum+=Math.abs((a[k]>>shift&255)-(b[k]>>shift&255));
    }
    return sum/(3*a.length);
  }
  for(let i=1;i<=22;i++){
    const match=distance(i,46-i);
    assert.ok(match<2 && match<distance(i,45-i) && match<distance(i,(47-i)%46));
  }
});

test('保持每帧时长，复用输入缓冲区，透明输入按黑色底合成', () => {
  const gif = new GifWriter(1,1);
  const dot = new Uint8Array([200,100,50,255]);
  for (const alpha of [255,128,0,0]) {
    dot[3] = alpha;
    gif.add(dot,alpha+1);
  }
  const bytes = gif.finish();
  assert.equal(bytes.length,gif.byteLength);
  assert.deepEqual(decode(bytes).map(f => [f.delay, f.rgb[0]]),
    [[256,0xc86432],[129,0x643219],[1,0],[1,0]]);
});

test('不同调色板长度、跨 255 字节分块、12 位词典清空后仍能逐像素还原', () => {
  const rng = random(1701);
  for (const colors of [2,3,4,7,15,32,64,127,128,129,255,256]) {
    const gif = new GifWriter(239,157,{colors, dither:true});
    const sets = [];
    for (let i=0; i<2; i++) {
      const palette = Array.from({length:colors},rng);
      const pixels = Uint32Array.from({length:239*157}, () => palette[rng()%colors]);
      gif.add(rgba(pixels),8+i);
      sets.push(pixels);
    }
    const frames = decode(gif.finish());
    assert.deepEqual(frames.map(f => f.delay),[8,9]);
    assert.deepEqual(frames.map(f => f.rgb),sets);
    if (colors >= 16) assert.ok(frames[0].resets>=2);
  }
});

test('局部更新、稀疏变化和相同帧在合成后全部可还原', () => {
  const gif = new GifWriter(80,50);
  const picture = new Uint32Array(80*50).fill(0xdedede);
  const expected = [];
  function add() {
    gif.add(rgba(picture),10);
    expected.push(picture.slice());
  }
  add();
  picture[3*80+7]=0x22cc00;
  add();
  picture[0]=0xff3333;
  picture[picture.length-1]=0x0033ff;
  add();
  const size = gif.byteLength;
  add();
  assert.ok(gif.byteLength-size<=30);
  const frames = decode(gif.finish());
  assert.deepEqual(frames.map(f => f.rgb),expected);
  assert.deepEqual(frames.map(f => [f.x,f.y,f.w,f.h]),
    [[0,0,80,50],[7,3,1,1],[0,0,80,50],[0,0,1,1]]);
});

test('稀疏更新恰好用满颜色数时，透明索引不会挤掉现有颜色', () => {
  const gif = new GifWriter(20,1,{colors:4});
  const pixels = new Uint32Array(20).fill(0x222222);
  pixels[19] = 0xff00ff;
  gif.add(rgba(pixels),8);
  pixels[0]=0x11ffff;
  pixels[4]=0x22ff00;
  pixels[17]=0xff00ff;
  pixels[19]=0x222222;
  gif.add(rgba(pixels),9);
  assert.deepEqual(decode(gif.finish())[1].rgb,pixels);
});

test('颜色预算、渐变精度与有序抖动', () => {
  const src = Uint32Array.from({length:256*32},(_,i) => (i%256)*0x010101);
  const outputs = [];
  for (const dither of [false,true]) {
    const gif = new GifWriter(256,32,{colors:8,dither});
    gif.add(rgba(src),12);
    const [f] = decode(gif.finish());
    assert.equal(new Set(f.rgb).size,8);
    for (let i=0; i<src.length; i++) {
      assert.ok(Math.abs((f.rgb[i]&255)-(src[i]&255)) < 32);
    }
    outputs.push(f.rgb);
  }
  assert.notDeepEqual(outputs[0],outputs[1]);
});

test('视频高色深路径输出有效，与输入平均每通道偏差小于 20', () => {
  const src = Uint32Array.from({length:200*101}, random(501));
  const gif = new GifWriter(200,101,{colors:128});
  gif.add(rgba(src),17);
  const [f] = decode(gif.finish());
  assert.ok(new Set(f.rgb).size<=128);
  let err = 0;
  for (let i=0; i<src.length; i++) {
    for (let shift=0; shift<=16; shift+=8) err+=Math.abs((src[i]>>shift&255)-(f.rgb[i]>>shift&255));
  }
  assert.ok(err/(src.length*3)<20);
});

test('尺寸、颜色、延时、输入长度与结束状态校验，失败后允许重试', () => {
  for (const w of [0,65536,1.5]) assert.throws(() => new GifWriter(w,1));
  for (const colors of [1,257,2.2]) assert.throws(() => new GifWriter(1,1,{colors}));
  const gif = new GifWriter(1,1);
  assert.throws(() => gif.finish());
  for (const delay of [0,1.5,65536,NaN]) assert.throws(() => gif.add(rgba([0]),delay));
  assert.throws(() => gif.add(new Uint8Array(3),10));
  assert.throws(() => gif.add(new Int8Array(4),10));
  gif.add(rgba([0]),65535);
  assert.equal(decode(gif.finish())[0].delay,65535);
  assert.throws(() => gif.add(rgba([0]),10));
  assert.throws(() => gif.finish());
});
