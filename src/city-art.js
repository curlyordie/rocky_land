import { gardenPlots } from './life-world.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { drawDistrict, rockyBuilding } from './city-growth-art.js';
import { makeShelfKit } from './shelf-art.js';
import { stockInterior, stockMarketFront } from './shelf-layouts.js';
import { makeProps } from './world-props.js';
import { venueLayout } from './venues.js';
import { district, kennel as kennelSpot, landmarks, pet, rocky, wallLayout } from './world-config.js';

const unit = new THREE.BoxGeometry();
const circle = new THREE.CircleGeometry(1, 32);
const plane = new THREE.PlaneGeometry(1, 1);
const ink = '#17172b';
const pavement = '#424254';
const lakeRect = [11.7,-25.15,33.3,-11.3];
const windowColors = ['#ffcba4', '#ae9acb', '#9be0df', '#515776'];

export function makeArt() {
  const materials = new Map();
  const textures = new Set();
  const geometries = new Set();
  const doorways=new Map();
  function material(color, lit) {
    const key = (lit ? 'light:' : '') + color;
    if (!materials.has(key)) {
      materials.set(key, lit
        ? new THREE.MeshBasicMaterial({ color, toneMapped: false })
        : new THREE.MeshStandardMaterial({ color, roughness: .78, metalness: .1, flatShading: true }));
    }
    return materials.get(key);
  }
  function model(parent, geo, color, position, size = [1,1,1], lit = false) {
    const mesh = new THREE.Mesh(geo, typeof color === 'string' ? material(color, lit) : color);
    mesh.position.set(...position);
    mesh.scale.set(...size);
    parent.add(mesh);
    return mesh;
  }
  const block = (p, color, x,y,z, w,h,d, lit = false) => model(p, unit, color, [x,y,z], [w,h,d], lit);
  const customGeo = geo => { geometries.add(geo); return geo; };
  const useTexture = canvas => {
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    textures.add(texture);
    return texture;
  };
  const props = makeProps({ model, material, customGeo, useTexture, glow, own: m => { materials.set(Symbol(), m); return m; } });
  const shelves = makeShelfKit({ useTexture, customGeo, own: m => { materials.set(Symbol(), m); return m; } });
  let glowTexture;
  function glow(parent, color, x, z, radius, opacity = .31, height = .043) {
    if (!glowTexture) {
      const canvas = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
      const context = canvas.getContext('2d');
      const fill = context.createRadialGradient(32,32,0,32,32,32);
      fill.addColorStop(0, 'rgba(255,255,255,.85)');
      fill.addColorStop(.44, 'rgba(255,255,255,.20)');
      fill.addColorStop(1, 'rgba(255,255,255,0)');
      context.fillStyle = fill;
      context.fillRect(0,0,64,64);
      glowTexture = useTexture(canvas);
    }
    const m = new THREE.MeshBasicMaterial({ map: glowTexture, color, transparent: true,
      opacity, depthWrite: false, blending: THREE.AdditiveBlending });
    materials.set(Symbol(), m);
    const mesh = model(parent, plane, m, [x,height,z],[radius,radius,1]);
    mesh.rotation.x = -Math.PI / 2;
  }
  function sign(parent, text, sub, color, x,y,z, w,h, rotation = 0) {
    const canvas = Object.assign(document.createElement('canvas'), {width:1024, height:320});
    const ctx = canvas.getContext('2d');
    ctx.scale(2,2);
    // A rounded neon plate: dark glass with a glowing tube around the edge.
    ctx.fillStyle = '#1c1a33';
    ctx.beginPath(); ctx.roundRect(4,4,504,152,40); ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 5;
    ctx.shadowColor = color;
    ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.roundRect(12,12,488,136,32); ctx.stroke();
    ctx.shadowColor = color;
    ctx.shadowBlur = 7;
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 66px system-ui';
    ctx.fillText(text,256,sub ? 68 : 82,463);
    if (sub) {
      ctx.shadowBlur = 4;
      ctx.font = '650 25px monospace';
      ctx.fillText(sub,256,125,456);
    }
    const m = new THREE.MeshBasicMaterial({map:useTexture(canvas),toneMapped:false,alphaTest:.5});
    m.userData.neonFloor = .8;
    materials.set(Symbol(), m);
    const mesh = model(parent,plane,m,[x,y,z],[w,h,1]);
    mesh.rotation.y = rotation;
  }
  function groundTexture(kind) {
    const size=512;
    const canvas=Object.assign(document.createElement('canvas'),{width:size,height:size});
    const ctx=canvas.getContext('2d');
    let seed=615;
    const random=()=>{ seed=(Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296; };
    const pixels=ctx.createImageData(size,size);
    for(let i=0;i<pixels.data.length;i+=4) {
      const n=(kind==='asphalt' ? 135 : 156) + Math.floor((random()-.5)*37);
      pixels.data[i]=n;
      pixels.data[i+1]=n+(kind==='asphalt'?3:0);
      pixels.data[i+2]=n+12;
      pixels.data[i+3]=255;
    }
    ctx.putImageData(pixels,0,0);
    if(kind==='paving') {
      for(let v=0;v<size;v+=128) {
        ctx.fillStyle='#535364';
        ctx.fillRect(0,v,size,3);
        for(let u=0;u<size;u+=128) {
          ctx.fillRect(u,v,3,128);
          ctx.fillStyle='rgba(239,225,246,.12)';
          ctx.fillRect(u+4,v+4,121,2);
          ctx.fillStyle='#535364';
        }
      }
    } else {
      for(let i=0;i<1600;i++) {
        ctx.fillStyle=i%2 ? 'rgba(155,169,179,.25)' : 'rgba(16,20,30,.28)';
        ctx.fillRect(random()*size,random()*size,1+random()*5,1+random()*1.7);
      }
    }
    const texture=useTexture(canvas);
    texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
    return texture;
  }
  let roadTexture, tileTexture;
  function groundSurface(parent,kind,x,z,w,d,y) {
    const source=kind==='asphalt' ? (roadTexture ??= groundTexture(kind)) : (tileTexture ??= groundTexture(kind));
    const map=source.clone();
    map.repeat.set(w/(kind==='asphalt'?4.2:2.7),d/(kind==='asphalt'?4.2:2.7));
    map.needsUpdate=true;
    textures.add(map);
    const m=new THREE.MeshStandardMaterial({
      map, color:kind==='asphalt'?'#8b8ea6':'#b3a7b6', roughness:kind==='asphalt'?.6:.82, metalness:.05
    });
    m.userData.ground=true;
    materials.set(Symbol(),m);
    const mesh=model(parent,plane,m,[x,y,z],[w,d,1]);
    mesh.rotation.x=-Math.PI/2;
  }
  function lampLight(scene,x,y,z,color,power,range) {
    const light=new THREE.PointLight(color,power,range,2);
    light.position.set(x,y,z);
    scene.add(light);
    (scene.userData.lamps ??= []).push(light);
  }
  function rod(parent, color, a, b, thickness = .045) {
    const delta = new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
    const middle = a.map((value,i) => value + delta.getComponent(i) / 2);
    const mesh = model(parent,unit,color,middle,[thickness,delta.length(),thickness]);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize());
  }
  const pane = customGeo(new THREE.PlaneGeometry(1, 1));
  // Crisp rectangular windows in deep frames, with a hard neon sill on every other row.
  function windows(group, width, depth, levels, color, seed, doorFace=-1) {
    for (let face = 0; face < 4; face++) {
      const wall = new THREE.Group();
      wall.position.set(face % 2 ? width / 2 * (face === 1 ? 1 : -1) : 0, 0,
        face % 2 ? 0 : depth / 2 * (face === 0 ? 1 : -1));
      wall.rotation.y = face * Math.PI / 2;
      group.add(wall);
      const span = face % 2 ? depth : width;
      const count = Math.max(2, Math.floor(span / 1.3));
      for (let level = 0; level < levels; level++) {
        const y = .99 + level * 1.21;
        for (let i = 0; i < count; i++) {
          const x = ((i + .5) / count - .5) * span * .88;
          if(face===doorFace && level===0 && Math.abs(x)<1.29) continue;
          const tint = (seed + i * 7 + level * 13 + face * 3) % 6;
          block(wall, '#141526', x, y, .03, .9, .8, .1);
          model(wall, pane, tint > 2 ? color : windowColors[tint], [x, y + .03, .085], [.74, .6, 1], true);
          block(wall, '#141526', x, y + .03, .09, .04, .6, .02);
          block(wall, '#22243a', x, y + .38, .13, 1.0, .08, .2);
        }
        if (level % 2 === 1) block(wall, color, 0, y - .46, .05, span * .94, .035, .035, true);
      }
    }
  }
  function entranceShell(facade,color,width,depth,height,lift=0) {
    const recess=1.25, opening=1.72, head=Math.min(2.16,height-.16);
    block(facade,color,0,lift+height/2,-(depth+recess)/2,width,height,depth-recess);
    for(const sign of [-1,1]) block(facade,color,sign*(width+opening)/4,lift+height/2,-recess/2,(width-opening)/2,height,recess);
    block(facade,color,0,lift+(height+head)/2,-recess/2,opening,height-head,recess);
    block(facade,'#39313c',0,.11,-.58,opening,.19,1.19);
    block(facade,'#fbcc88',0,head-.28,-.58,.84,.047,.19,true);
  }
  function entranceGate(parent,id,place,z=0,width=1.55) {
    const sliding=['market','network','coffee','lab','aquarium'].includes(place.theme);
    const height=place.theme==='home' ? 1.92 : 2.07;
    const color=sliding ? '#496577' : place.theme==='home' ? '#814d35' : place.walls;
    for(const side of [-1,1]) block(parent,place.color,side*(width/2+.05),height/2+.11,z+.17,.055,height,.055,true);
    block(parent,'#2f263b',0,height+.15,z+.13,width+.19,.13,.18);
    const panels=[];
    const leaf=(x,w,side)=>{
      const hinge=new THREE.Group();
      hinge.position.set(x,0,z+.15);
      parent.add(hinge);
      const offset=sliding ? 0 : w/2;
      block(hinge,color,offset,height/2+.075,0,w,height-.08,.105);
      if(sliding || place.theme!=='home') {
        block(hinge,'#67858d',offset,height*.65,.06,w*.78,height*.44,.023);
        block(hinge,place.color,offset,height*.79,.077,w*.78,.06,.022,true);
      }
      block(hinge,'#ddaf7c',offset+side*w*.32,1.03,.066,.055,.17,.09);
      hinge.traverse(node=>{node.userData.dynamic=true;});
      panels.push({hinge,x,w,side});
    };
    if(sliding) for(const side of [-1,1]) leaf(side*width/4,width/2-.025,side);
    else leaf(-width/2,width,1);
    doorways.set(id,openness=>{
      for(const {hinge,x,w,side} of panels) {
        if(sliding) hinge.position.x=x+side*w*openness;
        else hinge.rotation.y=openness*1.48;
      }
    });
  }
  function lantern(parent, color, x,y,z) {
    block(parent,ink,x,y+.38,z,.07,.47,.07);
    const lamp = model(parent,customGeo(new THREE.CylinderGeometry(.17,.16,.37,6)),color,[x,y,z],[1,1,1],true);
    lamp.rotation.y = .2;
    block(parent,ink,x,y-.19,z,.24,.045,.24);
  }
  function gable(parent, color, x, y, z, width, height, side) {
    const shape = new THREE.Shape();
    shape.moveTo(-width/2,0); shape.lineTo(width/2,0); shape.lineTo(0,height); shape.closePath();
    const m = new THREE.MeshStandardMaterial({ color, roughness: .82, metalness: .12, flatShading: true, side: THREE.DoubleSide });
    materials.set(Symbol(), m);
    const mesh = model(parent,customGeo(new THREE.ShapeGeometry(shape)),m,[x,y,z]);
    if (side < 0) mesh.rotation.y = Math.PI;
    return mesh;
  }
  // Rocky's House: a little low-poly hut with a pitched roof. Its window glass has its own material so the lights can go off.
  function hut(parent, place) {
    const [x,z] = place.center;
    const [w,d,h] = place.size;
    const group = new THREE.Group();
    group.position.set(x,0,z);
    group.rotation.y = place.front[1] < 0 ? Math.PI : 0;
    parent.add(group);
    const lights = new THREE.MeshBasicMaterial({ color: place.color, toneMapped: false });
    materials.set(Symbol(), lights);
    block(group,'#2b2639',0,.12,0,w+.4,.24,d+.4);
    const facade=new THREE.Group();
    facade.position.z=d/2;
    group.add(facade);
    entranceShell(facade,place.walls,w,d,h,.12);
    for (const sx of [-1,1]) for (const sz of [-1,1]) block(group,'#3f2f3e',sx*(w/2-.06),h/2+.12,sz*(d/2-.06),.16,h+.02,.16);
    // Pitched roof: two slabs meeting at a ridge, with lit trim along the eaves.
    const pitch = .62;
    for (const side of [-1,1]) {
      const slab = block(group,'#3b3150',side*w/4.4,h+.12+.42,0,w/2+.55,.16,d+.5);
      slab.rotation.z = -side*pitch;
      block(group,place.color,side*(w/2+.2),h+.17,0,.06,.05,d+.5,true);
    }
    for (const side of [-1,1]) gable(group,'#5a4253',0,h+.12,side*(d/2+.005),w,1.0,side);
    block(group,'#2f2a40',w*.25,h+.95,-.3,.32,.7,.32);
    block(group,'#ffb36b',w*.25,h+1.32,-.3,.36,.06,.36);
    // Front: door, porch light, two windows and a name board.
    const front = d/2;
    entranceGate(facade,'home',place,0,1.32);
    block(group,'#3b2a3a',0,.13,front+.45,1.2,.06,.7);
    block(group,'#c24f3c',0,.17,front+.4,.8,.02,.42);
    for (const sx of [-1,1]) {
      block(group,ink,sx*1.0,1.2,front+.03,.62,.56,.06);
      model(group,unit,lights,[sx*1.0,1.2,front+.065],[.48,.42,.02]);
      block(group,'#3f2f3e',sx*1.0,1.2,front+.08,.03,.44,.02);
      block(group,'#3f2f3e',sx*1.0,1.2,front+.085,.5,.03,.02);
    }
    for (const sx of [-1,1]) {
      block(group,ink,sx*(w/2+.03),1.25,0,.06,.56,.62);
      model(group,unit,lights,[sx*(w/2+.065),1.25,0],[.02,.42,.48]);
    }
    const porch = model(group,unit,lights,[-.62,1.7,front+.14],[.12,.16,.1]);
    porch.userData.porch = true;
    sign(group,'ROCKY’S','HOUSE',place.color,0,h-.08,front+.07,2.1,.66);
    glow(parent,place.color,...place.stop,4.4,.32);
    return { lights, color: new THREE.Color(place.color) };
  }
  // Ricky's kennel: a tiny pitched-roof box with an arched doorway and his name over it.
  function kennel(parent) {
    const [x,z] = kennelSpot.center;
    const [w,d] = kennelSpot.size;
    const group = new THREE.Group();
    group.position.set(x,0,z);
    group.rotation.y = kennelSpot.facing < 0 ? Math.PI : 0;
    parent.add(group);
    block(group,'#8c5a3c',0,.3,0,w,.6,d);
    block(group,'#6b3f2c',0,.04,0,w+.1,.08,d+.1);
    for (const side of [-1,1]) {
      const slab = block(group,'#c24f3c',side*w/4.2,.75,0,w/2+.2,.07,d+.16);
      slab.rotation.z = -side*.7;
    }
    block(group,'#e0a24a',0,.98,0,.06,.06,d+.18,true);
    for (const side of [-1,1]) gable(group,'#8c5a3c',0,.6,side*(d/2+.004),w,.36,side);
    model(group,customGeo(new THREE.CircleGeometry(.2,14,0,Math.PI)),'#120f1c',[0,.3,d/2+.012]);
    block(group,'#120f1c',0,.17,d/2+.012,.4,.28,.01);
    sign(group,pet.name.toUpperCase(),'',pet.tan,0,.553,d/2+.03,.4,.085);
    glow(parent,'#ffc36b',x,z+kennelSpot.facing*.55,2.2,.22);
  }
  // A drawable surface: a canvas that the scene repaints, shown on a flat lit plane.
  function screen(width, height) {
    const canvas = Object.assign(document.createElement('canvas'), { width, height });
    const texture = useTexture(canvas);
    const material = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false });
    materials.set(Symbol(), material);
    return { canvas, texture, material };
  }
  // Rocky's Chalk Wall: a long slate wall at the end of the avenue. The big board shows what he is drawing, the framed
  // panel beside it holds his older pictures, and both are canvases repainted by the scene.
  let wallScreens = null;
  function chalkWall(parent, place) {
    const [x,z] = place.center;
    const [w,d,h] = place.size;
    const group = new THREE.Group();
    group.position.set(x,0,z);
    group.rotation.y = place.front[1] < 0 ? Math.PI : 0;
    parent.add(group);
    const front = d/2;
    block(group,'#1d1a31',0,.12,0,w+.5,.24,d+.6);
    block(group,place.walls,0,h/2+.12,0,w,h,d);
    block(group,'#3b3560',0,h+.14,0,w+.24,.2,d+.24);
    block(group,place.color,0,h+.26,front+.1,w+.2,.06,.07,true);
    for (const side of [-1,1]) {
      block(group,'#26223f',side*(w/2+.08),h/2+.12,0,.34,h+.1,d+.3);
      block(group,place.color,side*(w/2+.08),h/2+.12,front+.16,.07,h-.1,.05,true);
    }
    // Local x is mirrored on a wall that faces -z, so layouts given in world offsets flip here.
    const flip = place.front[1] < 0 ? -1 : 1;
    const hang = (layout, resolution) => {
      const lx = layout.x * flip;
      const surface = screen(resolution[0], resolution[1]);
      block(group,'#7a5a43',lx,layout.y+.12,front+.03,layout.w+.28,layout.h+.28,.09);
      block(group,'#4f3a2e',lx,layout.y+.12,front+.065,layout.w+.12,layout.h+.12,.05);
      model(group,plane,surface.material,[lx,layout.y+.12,front+.095],[layout.w,layout.h,1]);
      // The ledge underneath, with a few sticks of chalk.
      block(group,'#7a5a43',lx,layout.y+.12-layout.h/2-.18,front+.2,layout.w+.28,.07,.36);
      ['#f4f1ea','#ff754d','#55edff','#ffd166'].forEach((color,i) => block(group,color,lx-.36+i*.24,layout.y+.12-layout.h/2-.125,front+.24,.16,.05,.05));
      return surface;
    };
    const board = hang(wallLayout.board,[1024,724]);
    const gallery = hang(wallLayout.gallery,[1024,768]);
    block(group,'#241f3a',0,h+.78,0,3.6,1.1,.3);
    sign(group,'ROCKY’S','CHALK WALL · GALLERY',place.color,0,h+.78,.16,3.4,1.0);
    wallScreens = { board, gallery };
  }
  // Bold, saturated wall colours: deep enough for neon to pop at night, still crisp in daylight.
  const wallTone = { relay: '#2c3a6e', university: '#40357a', kitchen: '#7a2846', pub: '#6b2f2a', diner: '#1f5a6a', market: '#1f5a48' };
  const tone = (hex, amount) => '#' + new THREE.Color(hex).lerp(new THREE.Color(amount > 0 ? '#eef0ff' : '#0d0c18'), Math.abs(amount)).getHexString();
  // A billboard on legs, angled toward the street, with a lit sign panel.
  function billboard(group,text,sub,color,x,y,z,w,rot=0) {
    const b=new THREE.Group();
    b.position.set(x,y,z);
    b.rotation.y=rot;
    group.add(b);
    for(const sx of [-1,1]) block(b,'#2a2b3d',sx*w*.35,.5,0,.08,1,.08);
    block(b,'#14151f',0,1.35,-.04,w+.16,w*.36+.16,.08);
    sign(b,text,sub,color,0,1.35,.01,w,w*.36);
    props.tube(b,color,[-w/2-.08,1.35+w*.18+.08,.02],[w/2+.08,1.35+w*.18+.08,.02],.035);
  }
  function building(parent, id, place, seed) {
    if (place.theme === 'home') return hut(parent, place);
    if (place.theme === 'wall') return void chalkWall(parent, place);
    const [x,z] = place.center;
    const [w,d,h] = place.size;
    const walls = wallTone[id] ?? place.walls;
    const trim = tone(walls, .55), base = tone(walls, -.5);
    const group = new THREE.Group();
    group.position.set(x,0,z);
    parent.add(group);
    props.slab(group,'#1d1e2e',0,.13,0,w+.5,.26,d+.5,.3);
    // A sharp overhanging cornice with neon running along its edges.
    props.slab(group,trim,0,h+.06,0,w+.5,.22,d+.5,.35);
    props.slab(group,base,0,h+.24,0,w+.3,.14,d+.3,.25);
    const frontFace=(Math.round(Math.atan2(place.front[0],place.front[1])/(Math.PI/2))+4)%4;
    windows(group,w,d,Math.min(5,Math.floor(h/1.15)),place.color,seed,frontFace);
    const X=w/2+.25, Z=d/2+.25, c=.35;
    const rim=[[-X+c,-Z],[X-c,-Z],[X,-Z+c],[X,Z-c],[X-c,Z],[-X+c,Z],[-X,Z-c],[-X,-Z+c]];
    for(let i=0;i<8;i++) props.tube(group,place.color,[rim[i][0],h-.06,rim[i][1]],[rim[(i+1)%8][0],h-.06,rim[(i+1)%8][1]],.05);
    // Dark corner columns, each with a vertical neon strip down the edge.
    for(const sx of [-1,1]) for(const sz of [-1,1]) {
      block(group,base,sx*(w/2-.08),h/2,sz*(d/2-.08),.3,h,.3);
      props.tube(group,place.color,[sx*(w/2+.075),.3,sz*(d/2+.075)],[sx*(w/2+.075),h-.1,sz*(d/2+.075)],.04);
    }
    const facade = new THREE.Group();
    facade.position.set(place.front[0]*w/2,0,place.front[1]*d/2);
    facade.rotation.y=Math.atan2(place.front[0],place.front[1]);
    group.add(facade);
    const span = place.front[0] ? d : w;
    entranceShell(facade,walls,span,place.front[0] ? w : d,h);
    entranceGate(facade,id,place);
    props.slab(facade,'#1d1e2e',0,.08,.5,2.5,.16,.8,.2);
    if(id!=='university' && id!=='kitchen') props.awning(facade,place.color,0,2.5,.12,Math.min(span-.6,3.4),.9);
    for(const side of [-1,1]) props.slab(facade,base,side*(span+1.8)/4,.43,.04,(span-1.8)/2,.66,.14,.06);
    sign(facade,place.sign,place.suffix,place.color,0,Math.min(h-.49,3.14),.24,
      Math.min(span-.35,5.2),.95);
    if (place.front[1] <= 0 || id==='diner') {
      const back = id==='diner' ? -1 : 1;
      sign(group,place.sign,place.suffix,place.color,0,h-.6,back*(d/2+.07),Math.min(w-.6,5.2),.9,back===-1?Math.PI:0);
    }
    glow(parent,place.color,...place.stop,5.6,.45);
    // Rooftop kit and greenery.
    const roof=h+.31;
    props.acUnit(group,w*.32,roof,-d*.28);
    props.acUnit(group,w*.32-.85,roof,-d*.28,.0);
    if(id!=='pub') props.roofGarden(group,-w*.22,roof,d*.18,Math.min(2.6,w*.38),Math.min(1.6,d*.34),place.color);
    // Ivy spilling over one side wall and down the corners of the front.
    props.vines(group,(w/2+.03),h,-d*.15,Math.min(2.4,d*.5),h*.7,Math.PI/2);
    if(!['market','diner'].includes(id)) for(const side of [-1,1]) props.vines(facade,side*(span/2-.55),h-.05,.12,1.1,h*.62);

    switch (id) {
      case 'relay':
        for(const side of [-1,1]) {
          block(facade,'#18202e',side*1.52,1.22,.13,1.02,1.84,.32);
          for(let i=0;i<6;i++) block(facade,i%3 ? '#3f8798' : place.color,side*1.52,.55+i*.26,.3,.72,.05,.035,true);
        }
        props.slab(group,tone(walls,.08),-.85,roof+.65,-.9,w*.5,1.3,d*.42,.4);
        props.tube(group,place.color,[-.85-w*.25,roof+1.31,-.9+d*.21],[-.85+w*.25,roof+1.31,-.9+d*.21],.045);
        sign(group,'ONLINE','',place.color,-.85,roof+.68,-.9+d*.21+.02,2.2,.5);
        antenna(group,place.color,-2.2,roof+1.3,-1.4);
        sign(group,'24 H','ACCESS',place.color,w/2+.12,h-.95,-.9,2.0,.95,Math.PI/2);
        billboard(group,'NET//','ALWAYS ON','#ff4fd8',w*.3,roof,d*.15,2.2,-.35);
        break;
      case 'university': {
        for(const side of [-1,1]) {
          props.post(facade,'#bdb3e0',side*2.63,0,.61,.17,2.86);
          props.slab(facade,'#4c4380',side*2.63,.19,.61,.67,.26,.67,.12);
        }
        props.slab(facade,'#4c4380',0,2.95,.61,5.9,.35,.86,.2);
        props.tube(facade,place.color,[-2.95,2.77,1.05],[2.95,2.77,1.05],.04);
        // An angular observatory and a bank of solar panels.
        model(group,customGeo(new THREE.CylinderGeometry(1.35,1.45,.9,8)),trim,[2.2,roof+.45,-.9]);
        model(group,customGeo(new THREE.ConeGeometry(1.4,1.3,8)),'#cfc6ef',[2.2,roof+1.55,-.9]);
        props.tube(group,place.color,[2.2,roof+.95,-.9+1.36],[2.2,roof+2.1,-.9+.3],.08);
        for(let i=0;i<4;i++) {
          const pnl=block(group,'#1a2a5a',-3.4+i*.95,roof+.45,1.75,.85,.05,1.1);
          pnl.rotation.x=-.5;
          block(group,'#5ce1ff',-3.4+i*.95,roof+.48,1.75,.8,.01,.02,true).rotation.x=-.5;
          block(group,'#2a2b3d',-3.4+i*.95,roof+.2,1.75,.06,.4,.06);
        }
        antenna(group,'#ff4fd8',3.9,roof,1.6);
        break;
      }
      case 'kitchen':
        // A saw-tooth roof line over the noodle bar.
        for(let i=0;i<3;i++) {
          const t=block(group,tone(walls,.15),w*.12+i*1.2-1.2,roof+.4,-d*.25,1.15,.08,d*.42);
          t.rotation.z=.45;
          block(group,'#ffc479',w*.12+i*1.2-1.2+.26,roof+.36,-d*.25,.02,.5,d*.4,true);
        }
        for(let i=0;i<12;i++) block(facade,i%2 ? '#4a1a2a' : '#ff4f8b',-2.53+i*.46,2.27,.62,.45,.06,1.16,i%2===0).rotation.x=.17;
        for (let i = 0; i < 5; i++) {
          lantern(facade,i%2 ? '#ffc479' : place.color,-2.3+i*1.16,1.85,.97);
          lantern(group,place.color,-2.3+i*1.16,2.06,d/2+.44);
        }
        billboard(group,'RAMEN','24H','#ffc479',-w*.05,roof,-d*.05,2.0,.25);
        break;
      case 'pub': {
        for(const side of [-1,1]) {
          model(facade,customGeo(new THREE.CircleGeometry(1,8)),'#ffb35c',[side*1.74,1.46,.24],[.59,.59,1],true);
          block(facade,'#3a1d22',side*1.74,1.46,.26,.062,1.12,.045);
          block(facade,'#3a1d22',side*1.74,1.46,.27,1.12,.062,.045);
        }
        const pitch=.55;
        for (const side of [-1,1]) {
          const r=block(group,'#2a1a24',0,h+.66,side*d/4.3,w+.45,.14,d/2+.55);
          r.rotation.x=side*pitch;
          props.tube(group,place.color,[-w/2-.22,h+.3,side*(d/2+.2)],[w/2+.22,h+.3,side*(d/2+.2)],.04);
        }
        for (const side of [-1,1]) gable(group,tone(walls,.1),side*(w/2-.02),h+.1,0,d,1.1,side).rotation.y=side*Math.PI/2;
        block(group,'#4a2a2a',-w*.3,h+1.0,.3,.5,1.4,.5);
        block(group,'#1d1e2e',-w*.3,h+1.74,.3,.6,.1,.6);
        for (const sx of [-3,3]) lantern(facade,place.color,sx,1.88,.53);
        props.planter(facade,-2.6,.75,1.3,.45,'#ffd23f');
        break;
      }
      case 'market': {
        const front = d/2;
        for(const side of [-1,1]) block(group,'#3f8f7a',side*(w/4+.43),1.05,front+.065,w/2-1,1.36,.02);
        stockMarketFront(shelves,group,place);
        for (let i=0;i<3;i++) {
          const cx=-1.9+i*.38;
          block(group,'#3c4b57',cx,.42,front+1.05,.34,.32,.56);
          block(group,'#9aa7b6',cx,.62,front+.8,.34,.04,.06);
          for (const wz of [-.2,.2]) block(group,ink,cx,.06,front+1.05+wz,.32,.08,.06);
        }
        sign(group,'OPEN','24/7',place.color,w/2+.1,h-.9,-.6,1.5,.6,Math.PI/2);
        sign(group,'NIGHT OWL','SUPERMARKET',place.color,-w/2-.1,h-.9,-.6,2.5,.7,-Math.PI/2);
        props.planter(group,w/2-.55,front+.45,.9,.4,'#ffd23f');
        break;
      }
      case 'diner':
        model(group,customGeo(new THREE.CylinderGeometry(.68,.81,.82,8)), '#2f4f6a',[.37,h+.56,.75]);
        model(group,customGeo(new THREE.CylinderGeometry(.75,.75,.07,8)),place.color,[.37,h+.66,.75],[1,1,1],true);
        for(const side of [-1,1]) block(group,'#c9d6dc',side*(w/2+.035),1.2,0,.08,.1,d-.12);
        antenna(group,place.color,-.8,h+.2,-.9);
        break;
    }
  }
  function antenna(group,color,x,y,z) {
    block(group,'#595673',x,y+.63,z,.083,1.42,.083);
    block(group,'#747290',x,y+.88,z,.57,.052,.05);
    block(group,color,x,y+1.36,z,.16,.12,.16,true);
  }
  function streetLamp(parent,x,z,color,side = 1) {
    props.lamp(parent,x,z,color,side);
  }
  function street(parent) {
    const [w,d] = district.bounds.map(value => value * 2);
    block(parent,'#100f20',0,-.53,0,w+.75,.97,d+.75);
    block(parent,'#4d4362',0,-.15,0,w+.82,.12,d+.83);
    block(parent,'#29283c',0,-.10,0,w,.20,d);
    block(parent,'#665378',0,-.09,d/2+.28,w+.40,.055,.07,true);
    block(parent,'#504067',w/2+.27,-.09,0,.08,.055,d+.40,true);
    groundSurface(parent,'asphalt',0,0,w,d,.014);
    groundSurface(parent,'asphalt',0,-18.4,4.7,11.0,-.01);
    groundSurface(parent,'asphalt',0,18.15,4.7,10.1,-.01);
    groundSurface(parent,'asphalt',-24.4,0,10,4.8,-.01);
    groundSurface(parent,'asphalt',24.45,0,10,4.8,-.01);
    // Muted, broken reflections on the asphalt beneath the storefronts.
    const reflections=[[-11,-1.62,'#38586d'],[8.3,-1.5,'#514477'],[-4.25,5.6,'#624951'],
      [14.65,7.08,'#623953'],[16.73,4.52,'#3d6768']];
    for (const [x,z,color] of reflections) {
      for(let i=0;i<5;i++) {
        const patch=props.pill(parent,color,x+(i%2)*.24,.116+i*.001,z+i*.25,.30+(i%3)*.31,.01,.085,true);
        patch.rotation.y=(i-2)*.06;
      }
    }
    for (const side of [-1,1]) {
      for (const row of [-1,1]) {
        const cx=side*(side>0 ? 8.7 : 10.7);
        props.slab(parent,'#5a5670',cx,.043,row*7.55,side>0 ? 12.3 : 16.15,.085,9.95,.04);
        groundSurface(parent,'paving',cx,row*7.55,side>0 ? 12.3 : 16.15,9.95,.087);
        props.slab(parent,'#b9a8bc',cx,.06,row*2.59,side>0 ? 12.3 : 16.15,.1,.12,.05);
        for(let i=0;i<5;i++) props.pill(parent,'#e9e0ee',side*(3.34+i*1.78),.09,row*2.98,1.52,.012,.07);
      }
      for(let n=0;n<10;n++) props.pill(parent,'#5ce1ff',side*(3.21+n*1.16),.029,.04,.6,.012,.05,true);
      for(let i=0;i<6;i++) {
        props.pill(parent,'#ece4f0',side*2.83,.03,-1.52+i*.59,.75,.012,.28);
        props.pill(parent,'#ece4f0',-1.52+i*.59,.03,side*2.83,.28,.012,.75);
      }
    }
    // Hex bollards with lit caps where the side streets meet the square.
    for(const side of [-1,1]) {
      for(const z of [-12.5,12.5]) {
        for(let i=0;i<4;i++) {
          const x=side*(2.04+i*.52);
          props.post(parent,'#2a2b3d',x,0,z,.08,.52);
          props.post(parent,'#ffae70',x,.52,z,.085,.05,true);
        }
      }
    }
    // The north gate: an angular neon portal over the road.
    const gate=[[-2.65,0],[-2.65,3.7],[-1.75,4.6],[1.75,4.6],[2.65,3.7],[2.65,0]];
    for(let i=0;i<gate.length-1;i++) {
      const [ax,ay]=gate[i], [bx,by]=gate[i+1];
      props.tube(parent,'#2a2b3d',[ax,ay,-9.7],[bx,by,-9.7],.34);
      props.tube(parent,'#ff4fd8',[ax,ay,-9.5],[bx,by,-9.5],.06);
      props.tube(parent,'#5ce1ff',[ax*.9,ay*.94,-9.5],[bx*.9,by*.94,-9.5],.035);
    }
    for(const side of [-1,1]) glow(parent,side<0?'#ff4fd8':'#5ce1ff',side*2.6,-9.7,5,.37);
    for (const [x,z,c,s] of [[-15,-2.8,'#ff91a8',1],[-4.2,-2.7,'#67dffe',1],
      [4.15,-2.72,'#a9a2ff',-1],[13.35,-2.7,'#a9a2ff',-1],[-13.6,2.76,'#ffae6c',1],
      [-4.1,2.75,'#ffae6c',1],[4.1,2.74,'#ff759c',-1],[13.62,3.22,'#76e3d1',-1]]) streetLamp(parent,x,z,c,s);
    // Vending machines.
    for (const [x,z,c] of [[-4.3,5,'#ff9956'],[4,5.8,'#ff7fa4'],[-4.1,-5.6,'#7de4f7'],[4.1,-8.4,'#b599ff'],[15.8,9,'#61dfc6']]) {
      block(parent,'#1d1e2e',x,.55,z,.74,1.1,.52);
      block(parent,'#2f3150',x,.78,z+.25,.58,.4,.04);
      block(parent,c,x,.78,z+.28,.46,.24,.02,true);
      block(parent,c,x,1.12,z+.27,.74,.05,.03,true);
    }
    // Grass verges along the kerbs, broken at crossings and doorways, with trees and palms in them.
    for (const [a,b,z] of [[-18.6,-12.2,-3.0],[-8.9,-3.5,-3.0],[3.5,7.1,-3.0],[9.9,13.3,-3.0],
      [-18.6,-3.5,3.0],[3.5,14.7,3.0]]) props.grass(parent,(a+b)/2,z,b-a,.75,.1,Math.round((b-a)*7));
    for (const [x,z,s] of [[-16.5,-3.0,1.1],[-7.0,-3.0,1],[5.6,-3.0,1.05],[11.9,-3.0,.95],[-16.2,3.0,1],[-9.4,3.0,1.15],[6.4,3.0,1],[11.2,3.0,1.1]])
      props.tree(parent,x,z,s,Math.round(x*3)&7);
    [[-18.75,4.1],[-17,-7],[5,10.8],[5.1,-10.6],[16.5,8.7],[-4.1,9.6]].forEach(([x,z],i) => props.tree(parent,x,z,1.1,i));
    for (const [x,z,s,l] of [[-5.3,-3.75,1.1,.4],[3.2,-3.85,1.05,2.2],[-3.7,6.0,1,1.3],[3.7,6.3,1.15,3.8],[-19.2,-3.5,1.2,.9],[13.9,-3.85,1,2.8]]) props.palm(parent,x,z,s,l);
    // Hedges hugging the building fronts.
    for (const [x,z,w] of [[-13.6,-4.35,2.0],[-7.4,-4.35,1.8],[11.9,-4.65,2.6],[11.1,4.6,3.4],[-12.0,4.25,3.6]]) props.hedge(parent,x,z,w,.45);
    // Flower beds by the chalk wall and at the quiet end of the ward.
    props.flowers(parent,7.2,11.6,2.6,1.1);
    props.flowers(parent,-7.6,11.7,2.4,1.0,['#ffd23f','#ff4fd8','#5ce1ff']);
    props.flowers(parent,-4.4,-10.6,1.8,2.2,['#ff4f8b','#ffd23f']);
    props.planter(parent,-13.2,-3.8,1.6,.42,'#ff4f8b');
    props.planter(parent,5.4,-4.12,1.4,.42,'#ffd23f');
    props.planter(parent,-5.45,9.3,.45,1.3,'#5ce1ff');
    props.bench(parent,-7.7,-3.65,0,'#ff4fd8');
    props.bench(parent,11.4,-3.9,0,'#5ce1ff');
    props.bench(parent,-8.2,4.05,Math.PI,'#ffd23f');
    props.bench(parent,7.6,4.35,Math.PI,'#ff4fd8');
    for(const [x,z] of [[-16,1.02],[10.35,-.95],[-5.6,1.43],[12.5,10.45]]) {
      props.post(parent,'#3a3c55',x,0,z,.36,.03);
      props.post(parent,'#1d1e2e',x,.02,z,.28,.02);
    }
    for (const [x,z,c,r] of [[-7.8,1.32,'#ff2f6d',0],[11.8,-1.4,'#2a6cff',Math.PI],[1.37,-8.75,'#ffd23f',0]]) {
      props.car(parent,x,z,c,r);
      glow(parent,c,x,z,3.4,.2);
    }
    // Fairy lights strung between posts over the west side street.
    for (const [x,z] of [[-15.8,-3.2],[-5,-3.2],[-5,3.3],[12.5,-3.2]]) {
      props.post(parent,'#2a2b3d',x,0,z,.07,3.9);
      props.post(parent,'#ffd59c',x,3.9,z,.09,.08,true);
    }
    props.stringLights(parent,[-15.8,3.85,-3.2],[-10.4,3.85,-3.2],['#ffd59c','#ff8fc4','#8ddfee']);
    props.stringLights(parent,[-10.4,3.85,-3.2],[-5,3.85,-3.2],['#ffd59c','#ff8fc4','#8ddfee']);
  }
  const gardenLeaves=customGeo(new THREE.IcosahedronGeometry(1,0));
  function garden(items, slot) {
    const group=new THREE.Group();
    for(const [x,z] of gardenPlots) {
      block(group,'#55635e',x,.11,z,.87,.12,.54);
      block(group,'#494250',x,.175,z,.74,.051,.42);
    }
    for(const {plot,kind,at} of items) {
      if(!gardenPlots[plot]) continue;
      const [x,z]=gardenPlots[plot];
      if(kind==='tree') {
        const size=slot-at>18 ? 1 : .64;
        block(group,'#725363',x,.35*size,z,.11,.62*size,.11);
        model(group,gardenLeaves,'#537f65',[x,.88*size,z],[.36*size,.46*size,.34*size]);
        model(group,gardenLeaves,'#769877',[x+.13*size,1.16*size,z],[.27*size,.34*size,.25*size]);
      } else if(kind==='planter') {
        block(group,'#745866',x,.15,z,.56,.24,.40);
        block(group,'#454052',x,.274,z,.49,.03,.33);
        for(let i=0;i<5;i++) {
          const dx=(i-2)*.082;
          model(group,gardenLeaves,i%2 ? '#d48ba7' : '#85a678',[x+dx,.39+(i%3)*.06,z+(i%2)*.11],[.068,.14,.069]);
        }
      } else {
        block(group,'#575061',x,.37,z,.075,.70,.075);
        block(group,'#ffd59c',x,.75,z,.16,.13,.16,true);
        block(group,'#666079',x,.84,z,.19,.062,.19);
      }
    }
    return group;
  }

  function lakeside(parent) {
    block(parent,'#48495d',0,-.14,-12.4,38.8,.41,2.24);
    groundSurface(parent,'paving',0,-12.4,38.8,2.24,.070);
    for(const side of [-1,1]) {
      block(parent,'#4e5265',side*10.50,.20,-13.36,18.05,.49,.25);
      for(let i=0;i<22;i++) {
        const x=side*(1.71+i*.78);
        block(parent,i%3===0?'#747281':'#555671',x,.28,-13.41,.77,.22,.30);
        if(i%3===0) for(let r=0;r<4;r++) {
          const blade=block(parent,r%2?'#507373':'#3b565e',x+r*.061,.36+r*.04,-13.75,.036,.47+r*.09,.036);
          blade.rotation.z=side*(-.19+r*.075);
        }
      }
    }
    for(let plank=0;plank<19;plank++){
      block(parent,['#6a5a58','#75645e','#625454'][plank%3],0,.047,-13.23-plank*.274,2.88,.112,.25);
    }
    for(const z of [-13.15,-15.1,-17.12,-18.19]) for(const x of [-1.32,1.32]) {
      block(parent,'#494558',x,.39,z,.135,1.05,.15);
      block(parent,'#caa886',x,.94,z,.19,.11,.19);
      if(z===-15.1 || z===-18.19) {
        block(parent,x<0?'#ffc38e':'#86e4ea',x,1.034,z,.13,.071,.13,true);
        glow(parent,x<0?'#ffc38e':'#74d5e1',x,z,2.6,.39,.115);
      }
    }
    for(const side of [-1,1]) {
      block(parent,'#596071',side*2.21,1.19,-12.76,.13,2.42,.15);
    }
    sign(parent,'MERCURY LAKE','NORTH PIER','#8be0df',0,2.01,-12.72,4.56,1);
    for(let i=0;i<17;i++) {
      const x=-19+i*2.35;
      const h=2.0+(i*9%11)*.37;
      model(parent,customGeo(new THREE.ConeGeometry(1.26+(i%3)*.48,h,5)),
        i%2?'#273940':'#303850',[x,h/2-.25,-24.83-(i%3)*.62]);
      if(i%5===0) {
        block(parent,'#638082',x,.68,-24.10,.08,1.45,.08);
        block(parent,'#f3af82',x,1.43,-24.10,.16,.12,.13,true);
        glow(parent,'#ffc38e',x,-23.65,4.0,.38,-.056);
      }
    }
  }
  function waterSurface(scene) {
    const clock={value:0};
    const material=new THREE.ShaderMaterial({
      uniforms:{clock},
      vertexShader:`
        varying vec3 worldPosition;
        void main() {
          worldPosition=(modelMatrix*vec4(position,1.0)).xyz;
          gl_Position=projectionMatrix*viewMatrix*vec4(worldPosition,1.0);
        }`,
      fragmentShader:`
        varying vec3 worldPosition;
        uniform float clock;
        void main() {
          vec2 q=worldPosition.xz-vec2(22.5,0.);
          float low=sin(q.x*1.2+q.y*3.8+clock*.82);
          float current=sin(q.x*.65-q.y*12.0+clock*1.25+low*.78);
          float grain=sin(q.x*5.6+q.y*26.0+clock*1.7);
          float broken=.35+.65*pow(sin(q.x*3.1+q.y*7.2+current*1.7)*.5+.5,2.);
          float light=exp(-abs(q.x+sin(q.y*5.8)*.18)*.51)*exp(-abs(q.y+17.5)*.19);
          float glow=exp(-abs(q.x-10.)*.63)*exp(-abs(q.y+23.0)*.24);
          float reflection=pow(clamp((current+grain*.22)*.5+.5,0.,1.),9.)*broken;
          vec3 water=mix(vec3(.018,.035,.063),vec3(.025,.077,.091),.42+low*.19);
          water+=vec3(.09,.26,.29)*reflection*(.11+light);
          water+=vec3(.27,.15,.08)*glow*reflection;
          gl_FragColor=vec4(water,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    materials.set(Symbol(),material);
    const mesh=model(scene,plane,material,[22.5,-.086,-19.0],[20.5,11.86,1]);
    mesh.rotation.x=-Math.PI/2;
    return clock;
  }
  function rowboat() {
    const group=new THREE.Group();
    const outline=new THREE.Shape();
    outline.moveTo(0,-1.32);
    outline.quadraticCurveTo(.51,-.89,.49,.23);
    outline.quadraticCurveTo(.47,.92,.30,1.02);
    outline.lineTo(-.30,1.02);
    outline.quadraticCurveTo(-.47,.92,-.49,.23);
    outline.quadraticCurveTo(-.51,-.89,0,-1.32);
    const hull=model(group,customGeo(new THREE.ExtrudeGeometry(outline,{depth:.16,bevelEnabled:true,
      bevelSize:.075,bevelThickness:.044,steps:1,bevelSegments:2,curveSegments:9})),
      '#7f5749',[0,.08,0]);
    hull.rotation.x=-Math.PI/2;
    for(const x of [-.31,.31]) {
      for(let i=0;i<4;i++) {
        block(group,'#b88969',x,.248,-.58+i*.31,.077,.054,.31).rotation.y=x>0?-.08:.08;
      }
    }
    block(group,'#4c414c',0,.259,.22,.73,.084,.18);
    block(group,'#c09b78',0,.259,-.51,.66,.088,.16);
    block(group,'#f4b882',0,.34,.86,.12,.092,.105,true);
    const oars=[-1,1].map(side=>{
      const pivot=new THREE.Group();
      pivot.position.set(side*.34,.48,-.16);
      block(pivot,'#aa896b',side*.30,0,0,1.54,.048,.053);
      block(pivot,'#c49b72',side*1.00,-.014,0,.34,.054,.15);
      group.add(pivot);
      return pivot;
    });
    return {group,oars};
  }
  // avoid: rectangles (districts Rocky has opened) the distant skyline must not stand in.
  // Distant towers in a few soft silhouettes: rounded slabs, round towers, stepped tops and spires, with lit window strips.
  function skyline(parent, avoid = []) {
    const clash=(x,z,w,d)=>avoid.some(([l,t,r,b])=>x+w/2>l-2 && x-w/2<r+2 && z+d/2>t-2 && z-d/2<b+2);
    let seed=27;
    const rand=() => { seed=(Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296; };
    const distant = ['#1c1f3a','#24244a','#2a2552','#1e2747'];
    const strips = ['#5ce1ff','#ff4fd8','#ffd23f','#4dffb8'];
    // Distant towers: chamfered shafts with stepped setbacks, spires and neon edge strips.
    const tower = (x,z,width,deep,h,i) => {
      const color = distant[i%4], y0 = -3, kind = i % 4;
      props.slab(parent,color,x,y0+h/2,z,width,h,deep,kind===1 ? width*.3 : .15);
      if (kind === 0 || kind === 2) props.slab(parent,color,x,y0+h+1,z,width*.62,2,deep*.62,.1);
      if (kind === 2) props.slab(parent,color,x,y0+h+2.6,z,width*.32,1.2,deep*.32,.05);
      if (kind === 3) {
        model(parent,props.spike,color,[x,y0+h+1.4,z],[width*.3,2.8,width*.3]);
        model(parent,props.octa,'#ff2f6d',[x,y0+h+2.9,z],[.12,.16,.12],true);
      }
      const front = deep/2;
      props.tube(parent,strips[i%4],[x-width/2+.02,y0+1,z+front+.03],[x-width/2+.02,y0+h,z+front+.03],.06);
      for (let floor=1;floor<h-2;floor+=1.3) {
        if((i%2===0 || rand()>.45)) props.pill(parent,strips[(i+Math.floor(floor))%4],x,y0+floor+1,z+front+.03,width*.5,.08,.04,true);
      }
    };
    for (let i=0;i<36;i++) {
      const x=-56+i*3.16+(rand()-.5)*1.2;
      const depth=-21-rand()*18;
      const h=5+rand()*11;
      const width=1.8+rand()*2.45;
      const deep=2.4+rand()*2.8;
      if(!clash(x,depth,width,deep)) tower(x,depth,width,deep,h,i);
    }
    for (let i=0;i<11;i++) {
      const z=-17+i*3.5;
      const h=5+rand()*8;
      const x=-25-rand()*5;
      if(!clash(x,z,3.8,3.2)) tower(x,z,3.4,3.2,h,i+1);
    }
  }
  function light(scene) {
    const fill = new THREE.HemisphereLight('#b6c8fc','#5e4a63',1.81);
    const key = new THREE.DirectionalLight('#d9e5ff',1.26);
    key.position.set(-5,10,8);
    const rim = new THREE.DirectionalLight('#9285ff',.9);
    rim.position.set(2,8,-12);
    scene.add(fill,key,rim);
    scene.userData.lights = { fill, key, rim };
  }
  function bake(root) {
    root.updateMatrixWorld(true);
    const groups = new Map();
    root.traverse(obj => {
      if (!obj.isMesh || obj.material.transparent || obj.userData.dynamic) return;
      const geometry = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
      geometry.applyMatrix4(obj.matrixWorld);
      if (!groups.has(obj.material)) groups.set(obj.material,[]);
      groups.get(obj.material).push([obj,geometry]);
    });
    for (const [material, entries] of groups) {
      const combined = mergeGeometries(entries.map(([,geo]) => geo));
      if (combined) root.add(new THREE.Mesh(customGeo(combined),material));
      for(const [object,geo] of entries) {
        if (combined) object.removeFromParent();
        geo.dispose();
      }
    }
  }
  function city() {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#202738');
    scene.fog = new THREE.FogExp2('#252939', .028);
    light(scene);
    const set = new THREE.Group();
    scene.add(set);
    const sky = new THREE.Group();
    scene.add(sky);
    skyline(sky, [lakeRect]);
    bake(sky);
    scene.userData.skyline = sky;
    street(set);
    const shore=new THREE.Group();
    shore.position.x=22.5;
    shore.scale.x=.53;
    set.add(shore);
    lakeside(shore);
    sign(set,'LAKESIDE','GARDEN','#a5d59d',16.23,.82,-13.18,1.27,.48);
    block(set,'#555264',15.75,.39,-13.19,.059,.72,.07);
    block(set,'#555264',16.71,.39,-13.19,.059,.72,.07);
    scene.userData.waterClock=waterSurface(scene);
    let home = null;
    Object.entries(landmarks).filter(([,place])=>!place.outdoor).forEach(([id,place],i) => { home = building(set,id,place,i+3) ?? home; });
    kennel(set);
    scene.userData.home = home;
    scene.userData.doorways=doorways;
    scene.userData.wall = wallScreens;
    scene.userData.set = set;
    scene.userData.keepLit = [home?.lights, wallScreens?.board?.material, wallScreens?.gallery?.material].filter(Boolean);
    lampLight(scene,-9.7,2.3,-3.0,'#64e8fc',13,13);
    lampLight(scene,9.5,2.4,2.7,'#f697aa',12,14);
    lampLight(scene,0,5.2,-4,'#88b8ec',7.0,12);
    bake(set);
    return scene;
  }
  // Rocky's own districts and buildings, plus a skyline that steps back out of their way. Rebuilt (and the old one
  // disposed) whenever his city changes, which is at most a few times a day.
  const kit = { shelves, block, model, sign, glow, customGeo, windows, lantern, antenna, gable, rod, groundSurface, streetLamp, material, unit, entranceShell, entranceGate,
    own: m => { materials.set(Symbol(), m); return m; } };
  let grown = null;
  function growCity(scene, { districts = [], places = [] } = {}) {
    const before = { m: new Set(materials.values()), g: new Set(geometries), t: new Set(textures) };
    const previous = grown;
    for(const id of doorways.keys()) if(!Object.hasOwn(landmarks,id)) doorways.delete(id);
    const group = new THREE.Group();
    for (const info of districts) drawDistrict(kit, group, info);
    for (const place of places) rockyBuilding(kit, group, place);
    bake(group);
    const sky = new THREE.Group();
    skyline(sky, [lakeRect,...districts.map(d => d.rect)]);
    bake(sky);
    scene.userData.skyline?.removeFromParent();
    scene.userData.skyline = sky;
    scene.add(sky, group);
    scene.userData.grown = [group];
    if (previous) {
      previous.group.removeFromParent();
      for (const [key, m] of materials) if (previous.m.has(m)) { m.dispose(); materials.delete(key); }
      for (const g of previous.g) { g.dispose(); geometries.delete(g); }
      for (const t of previous.t) { t.dispose(); textures.delete(t); }
    }
    grown = { group, m: new Set([...materials.values()].filter(m => !before.m.has(m))),
      g: new Set([...geometries].filter(g => !before.g.has(g))), t: new Set([...textures].filter(t => !before.t.has(t))) };
    return group;
  }

  function homeRoom(place) {
    const scene = new THREE.Scene();
    light(scene);
    scene.background = new THREE.Color('#1c1828');
    const set = new THREE.Group();
    scene.add(set);
    lampLight(scene,0,2.25,.2,'#ffc36b',8,8);
    lampLight(scene,-1.5,1.35,-1.1,'#ffd1b3',4.2,6);
    block(set,'#3a3144',0,-.21,0,8.2,.42,6.2);
    block(set,'#6a5360',0,.016,0,7.7,.031,5.7);
    groundSurface(set,'paving',0,0,7.7,5.7,.04);
    block(set,place.walls,-3.95,1.45,0,.3,2.9,6.1);
    block(set,place.walls,3.95,1.45,0,.3,2.9,6.1);
    block(set,place.walls,0,1.7,-2.95,8.2,3.4,.3);
    block(set,place.walls,-2.45,1.45,2.95,3.5,2.9,.3);
    block(set,place.walls,2.45,1.45,2.95,3.5,2.9,.3);
    block(set,place.walls,0,2.4,2.95,1.9,1.15,.3);
    block(set,'#383345',0,3.05,0,8.2,.2,6.2);
    sign(set,'EXIT','','#f6c999',0,2.25,2.82,1.1,.32,Math.PI);
    block(set,place.color,0,.05,2.7,1.4,.02,.3,true);
    block(set,'#5a3a48',0,.04,.35,2.4,.02,1.8,true);
    // Bed against the back wall, with a pillow and a folded blanket.
    block(set,'#7a4d3b',-1.55,.1,-1.4,2.25,.14,1.35);
    block(set,'#4a3040',-1.55,.22,-1.4,2.12,.22,1.22);
    block(set,'#c4a07a',-1.55,.4,-1.4,2.0,.14,1.12);
    block(set,'#e8d5c0',-2.25,.54,-1.4,.5,.16,.8);
    block(set,'#6a4e5a',-1.15,.5,-1.4,1.55,.08,1.02);
    block(set,'#5a3a30',2.25,.35,-1.75,1.2,.7,.7);
    block(set,'#7a4d3b',2.25,.72,-1.75,1.25,.08,.75);
    const posters = [];
    const hang = (x,y,z,face) => {
      const surface = screen(512,400);
      const alongZ = face !== 0;
      block(set,'#7a5a43',x,y,z,alongZ?.1:1.22,1.05,alongZ?1.22:.1);
      const mesh = model(set,plane,surface.material,[x+face*.06,y,z+(face?0:.06)],[1.08,.9,1]);
      if (face) mesh.rotation.y = face > 0 ? Math.PI/2 : -Math.PI/2;
      posters.push(surface);
      return surface;
    };
    hang(-2.2,1.7,-2.78,0);
    hang(-.55,1.7,-2.78,0);
    hang(-3.78,1.7,.2,1);
    hang(-3.78,1.7,1.5,1);
    const window = screen(512,400);
    block(set,'#3f2f3e',3.78,1.4,-.15,.1,1.2,1.5);
    const pane = model(set,plane,window.material,[3.7,1.4,-.15],[1.2,1.05,1]);
    pane.rotation.y = -Math.PI/2;
    bake(set);
    scene.userData = { posters, window };
    return scene;
  }
  function displayObject(set,place,x,y,z,width,depth) {
    if(place.theme==='aquarium') {
      block(set,'#25728c',x,y+.35,z,width*.83,.62,depth*.8,true);
      for(const side of [-1,1]) {
        const fish=model(set,customGeo(new THREE.OctahedronGeometry(.16)),side>0 ? '#f5b682' : '#98e2dd',
          [x+side*width*.2,y+.27+(side+1)*.12,z+depth*.42],[1.24,.58,.43]);
        fish.rotation.z=side*.16;
      }
    } else if(place.theme==='garden' || place.theme==='zoo') {
      for(const side of [-1,1]) {
        block(set,'#a98776',x+side*width*.21,y+.13,z,.28,.25,.24);
        for(let i=0;i<3;i++) {
          const leaf=model(set,customGeo(new THREE.OctahedronGeometry(1)),i%2 ? '#82b678' : '#acd197',
            [x+side*width*.21+i*.03,y+.34+i*.17,z],[.14,.27,.08]);
          leaf.rotation.z=(i-1)*.48;
        }
      }
    } else if(place.theme==='observatory' || place.theme==='science') {
      block(set,'#746785',x,y+.15,z,.18,.29,.21);
      const lens=model(set,customGeo(new THREE.CylinderGeometry(.15,.2,.67,12)),place.color,[x,y+.43,z]);
      lens.rotation.z=.8;
    } else if(place.theme==='gallery' || place.theme==='lighthouse') {
      for(let i=0;i<3;i++) block(set,['#ce8db5','#f7c683',place.color][i],x+(i-1)*width*.23,y+.14+i*.12,z,.17,.27+i*.24,.13).rotation.z=.22*i;
    } else {
      const sphere=model(set,customGeo(new THREE.IcosahedronGeometry(.35,0)),place.color,[x,y+.36,z]);
      sphere.rotation.set(.2,.9,.4);
    }
  }
  function room(place) {
    if (place.theme === 'home') return homeRoom(place);
    const layout=venueLayout(place);
    const scene = new THREE.Scene();
    light(scene);
    scene.background = new THREE.Color('#222235');
    const set = new THREE.Group();
    scene.add(set);
    lampLight(scene,0,2.97,-2.2,place.color,11,10);
    lampLight(scene,4.7,2.9,1.8,'#ffd1b3',5.5,8);
    lampLight(scene,-4.7,2.9,1.8,'#a4bbfd',5.5,8);
    block(set,place.walls,0,-.21,0,13.5,.42,9.35);
    block(set,layout.floor,0,.017,0,12.9,.035,8.85);
    if(layout.type==='coffee' || layout.type==='market') {
      for(let row=0;row<8;row++) for(let col=0;col<12;col++) {
        if((row+col)%2===0) block(set,layout.trim,-5.94+col*1.08,.038,-3.85+row*1.1,1.06,.009,1.08);
      }
    } else if(layout.type==='music' || layout.type==='food' || layout.type==='library') {
      for(let i=0;i<24;i++) block(set,i%2===0 ? layout.floor : layout.wall,0,.034,(i-11.5)*.36,12.68,.012,.35);
    } else {
      block(set,layout.trim,0,.036,.05,1.2,.01,7.85);
      block(set,layout.floor,0,.043,.05,1.08,.012,7.85);
    }
    block(set,layout.wall,6.56,1.53,0,.29,3.23,9.16);
    for(const side of [-1,1]) block(set,layout.wall,side*3.82,1.68,4.55,5.36,3.37,.28);
    for(const side of [-1,1]) {
      block(set,'#6f6881',side*6.38,2.9,0,.08,.37,8.62);
      for(let i=0;i<4;i++) block(set,place.color,side*6.33,2.94,-3+i*2,.08,.10,1.30,true);
    }
    block(set,layout.wall,0,1.98,-4.5,13.4,4.1,.34);
    block(set,layout.wall,-6.55,1.53,0,.3,3.22,9.17);
    block(set,'#383345',0,3.54,0,13.3,.20,9.08);
    for(const z of [-2.7,.10,2.94]) {
      block(set,'#48445b',0,3.38,z,12.8,.19,.20);
      block(set,place.color,0,3.27,z,2.84,.045,.095,true);
    }
    block(set,place.color,-1.13,.97,4.40,.057,1.94,.062,true);
    block(set,place.color,1.13,.97,4.40,.057,1.94,.062,true);
    sign(set,'EXIT','','#f6c999',0,2.17,4.39,1.4,.41,Math.PI);
    block(set,'#736185',0,4.08,-4.5,13.4,.15,.37);
    block(set,place.color,0,3.34,-4.25,13.05,.05,.09,true);
    block(set,place.color,0,.069,4.62,13.52,.07,.13,true);
    sign(set,place.sign,place.suffix,place.color,0,2.54,-4.22,5.3,1.37);
    glow(set,place.color,0,-2.8,10.5,.58,.045);
    block(set,place.color,0,.049,3.92,2,.012,.21,true);
    const network=layout.type==='network' || layout.type==='science';
    for (let i=0;i<4;i++) {
      const x=-4.4+i*2.9;
      block(set,'#332d43',x,.53,-2.48,2.06,1.06,.90);
      block(set,place.walls,x,1.09,-2.48,2.19,.10,1.05);
      if (network) {
        block(set,'#232438',x,1.47,-2.69,.71,.52,.14);
        block(set,place.color,x,1.48,-2.60,.58,.39,.03,true);
        block(set,'#8f83a6',x,1.14,-2.32,.54,.042,.24);
      } else {
        model(set,customGeo(new THREE.CylinderGeometry(.14,.095,.23,7)),place.color,[x-.51,1.24,-2.54]);
        model(set,customGeo(new THREE.CylinderGeometry(.19,.18,.095,9)),'#c6a4ab',[x+.38,1.18,-2.50]);
      }
    }
    for(const [kind,x,z,w,d] of layout.furniture) {
      if(kind==='rack') {
        for(let level=0;level<3;level++) {
          const y=.33+level*.48;
          block(set,layout.trim,x,y,z,w,.075,d);
          for(let i=0;i<5;i++) block(set,[place.color,'#4b5265','#d9986a'][(i+level)%3],x,y+.18,z-d*.37+i*d*.184,w*.66,.27,.13+i*.024);
        }
        continue;
      }
      if(kind==='stage') {
        block(set,'#3a2941',x,.18,z,w,.34,d);
        for(const side of [-1,1]) {
          block(set,ink,x+side*w*.35,.65,z,.56,.68,.5);
          block(set,place.color,x+side*w*.35,.65,z+.26,.24,.24,.025,true);
        }
        continue;
      }
      const top=kind==='exhibit' ? .76 : kind==='counter' ? .97 : kind==='bench' ? .46 : .68;
      block(set,layout.wall,x,top/2,z,w*.88,top,d*.8);
      block(set,layout.trim,x,top,z,w,.1,d);
      if(kind==='terminal') {
        block(set,ink,x-.31,top+.31,z,.13,.56,d*.85);
        block(set,place.color,x-.23,top+.32,z,.045,.33,d*.72,true);
        block(set,'#6a748a',x+.22,top+.09,z,.23,.05,d*.61);
      } else if(kind==='booth') {
        for(const side of [-1,1]) block(set,place.walls,x,top+.09,z+side*d*.43,w,.32,.17);
      } else if(kind==='exhibit') {
        block(set,'#6f8197',x,top+.06,z,w*.84,.08,d*.82);
        displayObject(set,place,x,top+.11,z,w,d);
      } else if(kind==='counter' || kind==='table') {
        for(const side of [-1,1]) model(set,customGeo(new THREE.CylinderGeometry(.12,.095,.19,8)),place.color,[x+side*w*.31,top+.14,z]);
      }
    }
    bake(set);
    stockInterior(shelves,scene,place);
    return scene;
  }
  function character(player = false) {
    const group = new THREE.Group();
    const accent = player ? '#64ecf5' : rocky.scarf;
    const body = new THREE.Group();
    const placeholder = new THREE.Group();
    group.add(body);
    body.add(placeholder);
    const scale = player ? .84 : rocky.scale;
    group.scale.setScalar(scale);
    const shadow = model(group,circle,new THREE.MeshBasicMaterial({color:'#141326',transparent:true,opacity:.70}),
      [0,.025,0],[.49,.38,1]);
    materials.set(Symbol(),shadow.material);
    shadow.rotation.x = -Math.PI/2;
    model(placeholder,customGeo(new THREE.IcosahedronGeometry(.51,3)),player?'#6b819b':rocky.stone,[0,.86,0],[1,.96,.85]);
    model(placeholder,customGeo(new THREE.SphereGeometry(.40,22,13)),ink,[0,.91,.175],[.99,.73,.61]);
    for(const x of [-.128,.128]) {
      block(placeholder,accent,x,.93,.419,.115,.089,.045,true);
      block(placeholder,'#ffe5c8',x-.015,.943,.445,.048,.033,.016,true);
    }
    block(placeholder,'#60566d',0,1.107,.357,.26,.028,.042);
    for(const side of [-1,1]) {
      const motor=model(placeholder,customGeo(new THREE.CylinderGeometry(.128,.13,.11,14)),'#544d68',[side*.459,.86,-.037]);
      motor.rotation.z=Math.PI/2;
    }
    block(placeholder,accent,0,.48,.041,.61,.125,.63);
    const ear = player ? [.31,1.31,-.08] : [-.31,1.30,-.12];
    block(placeholder,'#5b5773',ear[0],ear[1]-.1,ear[2],.047,.30,.048);
    block(placeholder,accent,...ear,.104,.107,.105,true);
    const feet = [-.17,.17].map(x => block(group,rocky.feet,x,.175,.055,.23,.30,.31));
    for(const x of [-.43,.43]) block(placeholder,accent,x,.63,.015,.13,.22,.24);
    const drink=model(body,customGeo(new THREE.CylinderGeometry(.116,.09,.275,13)),'#bc8769',[.38,.62,.42]);
    drink.rotation.z=-.19;
    const food=model(body,customGeo(new THREE.CylinderGeometry(.17,.16,.11,12)),'#cd965c',[.37,.57,.38]);
    // A shopping bag with a kibble box poking out, carried after a run to Night Owl Market.
    const bag=new THREE.Group();
    bag.position.set(-.42,.5,.2);
    body.add(bag);
    block(bag,'#9dff6a',0,0,0,.2,.24,.14);
    block(bag,'#2d3c3a',0,.15,0,.14,.04,.02);
    block(bag,pet.tan,.03,.16,.02,.1,.1,.06);
    // A stick of chalk in his right hand, only shown while he draws at the wall.
    const chalk=new THREE.Group();
    chalk.position.set(.44,.74,.2);
    body.add(chalk);
    block(chalk,'#fff6cf',0,0,.08,.05,.05,.24,true);
    // A little guitar, only shown while he is composing.
    const guitar=new THREE.Group();
    guitar.position.set(.4,.62,.3);
    guitar.rotation.z=-.7;
    body.add(guitar);
    block(guitar,'#c9783f',0,0,0,.26,.3,.07);
    block(guitar,'#c9783f',0,.24,0,.18,.2,.07);
    block(guitar,'#2b2238',0,.1,.04,.07,.07,.02);
    block(guitar,'#4a3426',0,.62,0,.05,.5,.05);
    block(guitar,'#4a3426',0,.92,0,.09,.12,.05);
    const rowingArms=[-1,1].map(side=>{
      const arm=new THREE.Group();
      arm.position.set(.37*side,.60,.065);
      block(arm,'#777289',0,-.05,.14,.11,.11,.30).rotation.x=.27;
      block(arm,rocky.stone,0,-.10,.30,.133,.138,.139);
      arm.visible=false;
      placeholder.add(arm);
      return arm;
    });
    drink.visible=food.visible=bag.visible=chalk.visible=guitar.visible=false;
    return { group, body, placeholder, feet, drink, food, bag, chalk, guitar, rowingArms };
  }
  // Rocky's black and tan dachshund. Long, low and built from the same flat-shaded blocks as the city.
  function dog() {
    const group = new THREE.Group();
    const body = new THREE.Group();
    group.add(body);
    group.scale.setScalar(pet.scale);
    const shadow = model(group,circle,new THREE.MeshBasicMaterial({color:'#141326',transparent:true,opacity:.62}),
      [0,.02,0],[.2,.46,1]);
    materials.set(Symbol(),shadow.material);
    shadow.rotation.x = -Math.PI/2;
    const capsule = customGeo(new THREE.CapsuleGeometry(1,1,4,10));
    const ball = customGeo(new THREE.IcosahedronGeometry(1,2));
    const torso = model(body,capsule,pet.coat,[0,.25,0],[.125,.2,.125]);
    torso.rotation.x = Math.PI/2;
    const belly = model(body,capsule,pet.tan,[0,.2,.1],[.095,.12,.085]);
    belly.rotation.x = Math.PI/2;
    // Tan points over the back paws, the way a black and tan coat falls.
    for (const x of [-.07,.07]) model(body,ball,pet.tan,[x,.2,-.2],[.045,.06,.07]);
    block(body,rocky.scarf,0,.33,.27,.2,.045,.06);
    block(body,'#78edf5',0,.29,.31,.035,.04,.02,true);
    const neck = model(body,capsule,pet.coat,[0,.34,.29],[.075,.06,.075]);
    neck.rotation.x = -.6;
    const head = new THREE.Group();
    head.position.set(0,.41,.33);
    body.add(head);
    model(head,ball,pet.coat,[0,0,0],[.095,.09,.11]);
    block(head,pet.coat,0,.005,.12,.085,.07,.14);
    block(head,pet.tan,0,-.035,.13,.08,.045,.13);
    block(head,pet.nose,0,.012,.2,.05,.038,.03);
    for (const x of [-.042,.042]) {
      block(head,'#f4ead8',x,.034,.075,.026,.026,.018,true);
      block(head,pet.nose,x,.032,.083,.015,.018,.008);
      block(head,pet.tan,x,.066,.068,.03,.016,.02);
    }
    const ears = [-1,1].map(side => {
      const ear = new THREE.Group();
      ear.position.set(side*.082,.035,-.01);
      head.add(ear);
      block(ear,pet.coat,side*.02,-.07,0,.03,.15,.085);
      ear.rotation.z = side*.12;
      return ear;
    });
    const legs = [[-.07,.19],[.07,.19],[-.07,-.19],[.07,-.19]].map(([x,z]) => {
      const leg = new THREE.Group();
      leg.position.set(x,.17,z);
      body.add(leg);
      block(leg,pet.coat,0,-.035,0,.05,.07,.06);
      block(leg,pet.tan,0,-.11,.012,.05,.09,.065);
      return leg;
    });
    const tail = new THREE.Group();
    tail.position.set(0,.3,-.3);
    body.add(tail);
    const tailTip = model(tail,customGeo(new THREE.ConeGeometry(.028,.24,7)),pet.coat,[0,.09,-.06]);
    tailTip.rotation.x = -.55;
    const tongue = block(head,'#ff8a9a',0,-.07,.19,.035,.012,.05);
    tongue.visible = false;
    const pickables = [];
    group.traverse(obj => { if (obj.isMesh && obj !== shadow) pickables.push(obj); });
    return { group, body, head, ears, legs, tail, tongue, pickables };
  }
  function dogBowl() {
    const group = new THREE.Group();
    const bowl = model(group,customGeo(new THREE.CylinderGeometry(.13,.1,.07,16,1,true)),'#5b6fa0',[0,.035,0]);
    bowl.material.side = THREE.DoubleSide;
    model(group,customGeo(new THREE.TorusGeometry(.13,.012,6,18)),'#78edf5',[0,.07,0],[1,1,1],true).rotation.x = Math.PI/2;
    const kibble = model(group,customGeo(new THREE.CylinderGeometry(.11,.11,.035,14)),'#a0643a',[0,.05,0]);
    group.visible = false;
    return { group, kibble };
  }
  function dogTreat() {
    const group = new THREE.Group();
    const color = '#f1d3a1';
    model(group,customGeo(new THREE.CylinderGeometry(.018,.018,.12,8)),color,[0,0,0]).rotation.z = Math.PI/2;
    const knob = customGeo(new THREE.IcosahedronGeometry(.027,1));
    for (const x of [-.06,.06]) for (const y of [-.017,.017]) model(group,knob,color,[x,y,0]);
    group.visible = false;
    return group;
  }
  const spriteTextures = {};
  function reactionSprite(kind) {
    if (!spriteTextures[kind]) {
      const canvas = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
      const ctx = canvas.getContext('2d');
      ctx.shadowColor = kind === 'heart' ? '#ff5c8a' : kind === 'note' ? '#8ffcd0' : '#ffe28a';
      ctx.shadowBlur = 8;
      ctx.fillStyle = kind === 'heart' ? '#ff6f98' : '#ffe28a';
      ctx.beginPath();
      if (kind === 'z') {
        ctx.font = '900 46px system-ui';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#cfe3ff';
        ctx.shadowColor = '#8fb8ff';
        ctx.fillText('Z',32,34);
      } else if (kind === 'note') {
        ctx.font = '900 50px system-ui';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#b8ffe2';
        ctx.fillText('\u266a',32,34);
      } else if (kind === 'heart') {
        ctx.moveTo(32,52);
        ctx.bezierCurveTo(6,34,8,12,24,12);
        ctx.bezierCurveTo(30,12,32,18,32,20);
        ctx.bezierCurveTo(32,18,34,12,40,12);
        ctx.bezierCurveTo(56,12,58,34,32,52);
      } else {
        for (let i = 0; i < 10; i++) {
          const r = i % 2 ? 9 : 24, a = i * Math.PI / 5 - Math.PI / 2;
          ctx.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r);
        }
      }
      ctx.closePath();
      ctx.fill();
      spriteTextures[kind] = useTexture(canvas);
    }
    const m = new THREE.SpriteMaterial({ map: spriteTextures[kind], transparent: true, depthWrite: false, toneMapped: false });
    materials.set(Symbol(), m);
    const sprite = new THREE.Sprite(m);
    sprite.scale.setScalar(.16);
    sprite.visible = false;
    return sprite;
  }
  return {
    city, growCity, room, character, dog, dogBowl, dogTreat, reactionSprite, rowboat, garden,
    dispose() {
      for (const m of materials.values()) m.dispose();
      for (const geo of geometries) geo.dispose();
      for (const t of textures) t.dispose();
    }
  };
}
