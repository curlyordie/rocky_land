import { treeStage, wardWear } from './ward-life.js';
import { venueResources } from './venue-resources.js';
import { celebrations } from './seasons.js';
import { wishbookNote } from './wishbook-note.js';
import { surfaceAt } from './world-map.js';
import { fetchPark, gardenPlots } from './life-world.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { drawDistrict, rockyBuilding } from './city-growth-art.js';
import { makeShelfKit } from './shelf-art.js';
import { stockInterior, stockMarketFront } from './shelf-layouts.js';
import { makeProps } from './world-props.js';
import { drawLand } from './terrain-art.js';
import { venueLayout } from './venues.js';
import { district, kennel as kennelSpot, landmarks, pet, rocky, wallLayout } from './world-config.js';
import { look, tierFor } from './look.js';

const unit = new THREE.BoxGeometry();
const circle = new THREE.CircleGeometry(1, 32);
const plane = new THREE.PlaneGeometry(1, 1);
const ink = '#17172b';
const pavement = '#424254';
const windowColors = ['#ffcba4', '#ae9acb', '#9be0df', '#515776'];

export function makeArt({ storybook } = {}) {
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
  // The storybook look (?look=v2) draws the same town with painted materials, its own trees, cottage and Rocky.
  const v2 = look.v2 && storybook ? storybook.makeStorybook({
    tier: tierFor({ forcedTier: look.forcedTier, coarsePointer: matchMedia('(pointer: coarse)').matches, deviceMemory: navigator.deviceMemory }),
    own: m => { m.userData.v2 = true; materials.set(Symbol(), m); return m; },
    track: t => { textures.add(t); return t; }
  }) : null;
  const baseProps = makeProps({ model, material, customGeo, useTexture, glow, own: m => { materials.set(Symbol(), m); return m; } });
  const props = v2 ? { ...baseProps,
    tree: (parent, x, z, scale = 1, tint = 0) => v2.veg.tree(parent, x, z, scale, tint),
    palm: (parent, x, z, scale = 1, lean = 0) => v2.veg.palm(parent, x, z, scale, lean)
  } : baseProps;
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
    return mesh;
  }
  function rockBookFlyer(facade) {
    const canvas=Object.assign(document.createElement('canvas'),{width:256,height:352});
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#e6d7b9';
    ctx.fillRect(0,0,256,352);
    ctx.fillStyle='#234554';
    ctx.fillRect(12,12,232,328);
    ctx.fillStyle='#f0e2c3';
    ctx.font='bold 38px system-ui';
    ctx.textAlign='center';
    ctx.fillText('RockBook',128,75);
    ctx.strokeStyle='#a5c4ac';
    ctx.lineWidth=5;
    ctx.beginPath();
    ctx.moveTo(80,140); ctx.lineTo(133,178); ctx.lineTo(182,131);
    ctx.stroke();
    ctx.fillStyle='#e0b982';
    for(const [x,y] of [[80,140],[133,178],[182,131]]) {
      ctx.beginPath(); ctx.arc(x,y,13,0,Math.PI*2); ctx.fill();
    }
    ctx.fillStyle='#f0e2c3';
    ctx.font='bold 24px system-ui';
    ctx.fillText('Connect with',128,239);
    ctx.fillText('friends',128,270);
    ctx.font='15px monospace';
    ctx.fillText('RELAY NET CAFÉ',128,316);
    const material=new THREE.MeshStandardMaterial({map:useTexture(canvas),roughness:.92});
    materials.set(Symbol(),material);
    block(facade,'#29353d',2.65,1.52,.23,.79,1.05,.46);
    model(facade,plane,material,[2.65,1.52,.468],[.68,.94,1]).rotation.z=.035;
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
    if (place.theme === 'home') return v2 ? v2.cottage(parent, place, { entranceGate, glow }) : hut(parent, place);
    if (place.theme === 'wall') return void chalkWall(parent, place);
    const [x,z] = place.center;
    const [w,d,h] = place.size;
    const walls = (v2 ? v2.walls[id] : wallTone[id]) ?? place.walls;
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
    if (place.front[1] < 0 || id==='diner') {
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
        rockBookFlyer(facade);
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
  // The town centre: the crossroads of the avenue and Lake Road, pavements, verges, lamps and street life.
  // Roads, the paved core and the ground itself are drawn by drawLand.
  function street(parent) {
    // Grass verges with trees along the avenue pavements, broken at doorways and the crossroads.
    for (const [a,b,z] of [[-15.6,-15.0,-4.5],[-5.4,-3.4,-4.5],[3.3,4.2,-4.5],[14.4,15.2,-4.5],[20.4,21.4,-4.5],
      [-15.6,-15.0,4.5],[-5.6,-3.4,4.5],[3.3,4.0,4.5],[13.2,15.4,4.5],[19.8,21.4,4.5]]) props.grass(parent,(a+b)/2,z,b-a+.6,.7,.1,8);
    for (const [x,z,s] of [[-15.3,-4.5,1.05],[-4.4,-4.5,1],[14.8,-4.5,.95],[20.9,-4.5,1],[-15.3,4.5,1],[-4.5,4.5,1.1],[14.3,4.5,1],[20.6,4.5,1.05]])
      props.tree(parent,x,z,s,Math.round(x*3)&7);
    for (const [x,z,s,l] of [[-3.0,-6.0,1.05,.4],[3.2,-12.2,1.05,2.2],[-3.1,-12.2,1,1.3],[3.0,6.0,1.1,3.8]]) props.palm(parent,x,z,s,l);
    props.hedge(parent,-3.2,-9.0,.5,3.6);
    props.hedge(parent,3.2,-9.0,.5,3.6);
    props.planter(parent,-13.6,-3.95,1.6,.42,'#ff4f8b',.03);
    props.planter(parent,5.0,-3.95,1.4,.42,'#ffd23f',.03);
    props.planter(parent,12.4,3.95,1.4,.42,'#5ce1ff',.03);
    props.bench(parent,-6.6,-4.35,Math.PI,'#ff4fd8',.03);
    props.bench(parent,12.6,-4.35,Math.PI,'#5ce1ff',.03);
    props.bench(parent,-6.6,4.35,0,'#ffd23f',.03);
    props.bench(parent,5.1,4.35,0,'#ff4fd8',.03);
    // Zebra crossings on all four arms of the crossroads.
    for (const side of [-1,1]) for(let i=0;i<6;i++) {
      props.pill(parent,'#ece4f0',side*3.3,.075,-1.52+i*.59,.75,.012,.28);
      props.pill(parent,'#ece4f0',-1.52+i*.59,.075,side*3.1,.28,.012,.75);
    }
    for (let n=0;n<14;n++) for (const side of [-1,1]) props.pill(parent,'#5ce1ff',side*(4.4+n*1.25),.07,0,.6,.012,.05,true);
    // Kerbside parking along the avenue.
    for (const [x,z,c,r] of [[-12.5,1.55,'#ff2f6d',0],[11.8,-1.55,'#2a6cff',Math.PI],[19.5,1.55,'#ffd23f',0]]) {
      props.car(parent,x,z,c,r);
      glow(parent,c,x,z,3.4,.2);
    }
    // Vending machines tucked against the shop walls.
    for (const [x,z,c,r] of [[-5.3,-5.3,'#7de4f7',Math.PI],[13.8,-5.3,'#b599ff',Math.PI],[-5.6,5.4,'#ff9956',0],[14.2,5.4,'#61dfc6',0]]) {
      const g=new THREE.Group(); g.position.set(x,0,z); g.rotation.y=r; parent.add(g);
      block(g,'#1d1e2e',0,.55,0,.74,1.1,.52);
      block(g,'#2f3150',0,.78,.25,.58,.4,.04);
      block(g,c,0,.78,.28,.46,.24,.02,true);
      block(g,c,0,1.12,.27,.74,.05,.03,true);
    }
    for (const [x,z,c,s] of [[-13.8,-3.4,'#ff91a8',1],[-2.9,-3.4,'#67dffe',1],[2.9,-3.4,'#a9a2ff',-1],[16.2,-3.4,'#a9a2ff',-1],
      [-14.2,3.4,'#ffae6c',1],[-2.9,3.4,'#ffae6c',1],[2.9,3.4,'#ff759c',-1],[21.2,3.4,'#76e3d1',-1],
      [-2.9,-13.6,'#67dffe',1],[2.9,-19.5,'#a9a2ff',-1],[-2.9,9.6,'#ffd28c',1],[2.9,9.6,'#ff91a8',-1],
      [-21,-3.2,'#76e3d1',1],[-27,3.2,'#ffae6c',-1],[25.5,-3.2,'#67dffe',1],[36,3.2,'#a9a2ff',-1],[42,-3.2,'#ff91a8',1],[-40,-3.2,'#76e3d1',1],[-46,3.2,'#ff759c',-1]]) streetLamp(parent,x,z,c,s);
    // The north gate: an angular neon portal over Lake Road where it leaves the centre.
    const gate=[[-2.65,0],[-2.65,3.7],[-1.75,4.6],[1.75,4.6],[2.65,3.7],[2.65,0]];
    for(let i=0;i<gate.length-1;i++) {
      const [ax,ay]=gate[i], [bx,by]=gate[i+1];
      props.tube(parent,'#2a2b3d',[ax,ay,-13.2],[bx,by,-13.2],.34);
      props.tube(parent,'#ff4fd8',[ax,ay,-13.0],[bx,by,-13.0],.06);
      props.tube(parent,'#5ce1ff',[ax*.9,ay*.94,-13.0],[bx*.9,by*.94,-13.0],.035);
    }
    for(const side of [-1,1]) glow(parent,side<0?'#ff4fd8':'#5ce1ff',side*2.6,-13.2,5,.37);
    // Fairy lights over the west end of the avenue.
    for (const [x,z] of [[-15.8,-3.6],[-5,-3.6],[-5,3.6],[-15.8,3.6]]) {
      props.post(parent,'#2a2b3d',x,0,z,.07,3.9);
      props.post(parent,'#ffd59c',x,3.9,z,.09,.08,true);
    }
    props.stringLights(parent,[-15.8,3.85,-3.6],[-10.4,3.85,3.6],['#ffd59c','#ff8fc4','#8ddfee']);
    props.stringLights(parent,[-10.4,3.85,-3.6],[-5,3.85,3.6],['#ffd59c','#ff8fc4','#8ddfee']);
    // Wall Square: paving, planters, trees and benches around the chalk wall.
    groundSurface(parent,'paving',0,16.4,16,11.6,.04);
    for (const sx of [-1,1]) {
      props.tree(parent,sx*6.8,12.4,1.05,sx>0?2:4);
      props.tree(parent,sx*6.8,19.6,1,sx>0?1:3);
      props.planter(parent,sx*6.6,sx<0 ? 20.4 : 16,.45,2.2,sx>0?'#ff4fd8':'#5ce1ff',.04);
    }
  }
  const gardenLeaves=customGeo(new THREE.IcosahedronGeometry(1,0));
  function garden(items, slot) {
    const group=new THREE.Group();
    for(const [x,z] of gardenPlots) {
      block(group,'#55635e',x,.11,z,.87,.12,.54);
      block(group,'#494250',x,.175,z,.74,.051,.42);
    }
    for(const {plot,kind,at,design} of items) {
      if(!gardenPlots[plot]) continue;
      const [x,z]=gardenPlots[plot];
      if(kind==='tree') {
        const size=[.64,1,1.53][treeStage(at,slot)];
        if(size>1) model(group,circle,'#3f554e',[x+.28,.21,z-.1],[.83,.56,1]).rotation.x=-Math.PI/2;
        block(group,'#725363',x,.35*size,z,.11,.62*size,.11);
        model(group,gardenLeaves,'#537f65',[x,.88*size,z],[.36*size,.46*size,.34*size]);
        model(group,gardenLeaves,'#769877',[x+.13*size,1.16*size,z],[.27*size,.34*size,.25*size]);
        if (design==='shade') model(group,gardenLeaves,'#779751',[x-.12*size,1.04*size,z],[.56*size,.25*size,.43*size]);
      } else if(kind==='planter') {
        block(group,'#745866',x,.15,z,.56,.24,.40);
        block(group,'#454052',x,.274,z,.49,.03,.33);
        for(let i=0;i<5;i++) {
          const dx=(i-2)*.082;
          model(group,gardenLeaves,design==='wildflowers' ? ['#efb24c','#a477c7','#cf755e'][i%3] : i%2 ? '#d48ba7' : '#85a678',[x+dx,.39+(i%3)*.06,z+(i%2)*.11],[.068,.14,.069]);
        }
      } else {
        block(group,'#575061',x,.37,z,.075,.70,.075);
        if (design==='shielded') {
          block(group,'#ffc082',x,.72,z,.13,.045,.13,true);
          block(group,'#4e6370',x,.78,z,.28,.09,.28);
        } else {
          block(group,'#ffd59c',x,.75,z,.16,.13,.16,true);
          block(group,'#666079',x,.84,z,.19,.062,.19);
        }
      }
    }
    return group;
  }

  function playPark(scene) {
    const group=new THREE.Group();
    const [x,z]=fetchPark.launcher;
    const y=surfaceAt(x,z);
    const gear=new THREE.Group();
    gear.position.set(x,y,z);
    group.add(gear);
    block(gear,'#343a4a',0,.14,0,.65,.28,.58);
    block(gear,'#73b9a3',0,.36,0,.53,.35,.46);
    const tube=model(gear,customGeo(new THREE.CylinderGeometry(.16,.16,.60,12)),'#596878',[.19,.53,0]);
    tube.rotation.z=-1.28;
    const mouth=model(gear,circle,'#1e2831',[.476,.615,0],[.105,.105,1]);
    mouth.rotation.set(0,Math.PI/2,.29);
    // Keep the park's two short rail sections inside the lawn, away from the public footpath.
    for (const pz of [z-2.7,z+2.8]) {
      let previous=null;
      for (let i=0;i<3;i++) {
        const px=x+.65+i*1.22;
        const foot=surfaceAt(px,pz);
        block(group,'#705653',px,foot+.23,pz,.11,.56,.11);
        const top=[px,foot+.42,pz];
        if (previous) props.tube(group,'#b69a79',previous,top,.085,false);
        previous=top;
      }
    }
    const ball=model(group,customGeo(new THREE.SphereGeometry(.125,16,10)),'#ffb451',[x+.49,y+.62,z]);
    const stripe=model(ball,customGeo(new THREE.TorusGeometry(.123,.015,6,22)),'#fff1cc',[0,0,0]);
    stripe.rotation.x=.68;
    const lamp=block(gear,'#fce095',.06,.555,-.22,.15,.055,.075,true);
    lamp.visible=false;
    ball.userData.launchLamp=lamp;
    group.name='Ricky’s Play Park';
    scene.add(group);
    return ball;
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
    // A ring of towers out past the edge of town, so the skyline shows over the rooftops in every direction.
    for (let i=0;i<54;i++) {
      const a=i/54*Math.PI*2+(rand()-.5)*.05;
      // Far out and modest in size: a distant skyline over the horizon, not neighbours looming over the suburb.
      const r=96+rand()*10;
      const x=Math.sin(a)*r, z=-2+Math.cos(a)*r*.9;
      const h=6+rand()*10;
      tower(x,z,1.5+rand()*1.5,1.6+rand()*1.6,h,i);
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
  // Many glow pools of one colour as a single instanced mesh (one material, one draw call).
  function glowBatch(parent, color, spots, opacity = .22) {
    glow(new THREE.Group(), color, 0, 0, 1, opacity);
    const m = new THREE.MeshBasicMaterial({ map: glowTexture, color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending });
    materials.set(Symbol(), m);
    const geo = customGeo(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
    const mesh = new THREE.InstancedMesh(geo, m, spots.length);
    const matrix = new THREE.Matrix4();
    spots.forEach(([x, y, z, r], i) => mesh.setMatrixAt(i, matrix.makeScale(r, 1, r).setPosition(x, y, z)));
    mesh.frustumCulled = false;
    (parent.userData.set ?? parent).add(mesh);
    return mesh;
  }
  const landKit = { entranceGate, releaseTerrain(mesh) {
    mesh.geometry.dispose(); geometries.delete(mesh.geometry);
    mesh.material.dispose();
    for (const [key,value] of materials) if (value===mesh.material) materials.delete(key);
  }, model, block, sign, glow, glowBatch, material, customGeo, useTexture, gable, props,
    own: m => { materials.set(Symbol(), m); return m; },
    surfaceTexture: kind => kind === 'asphalt' ? (roadTexture ??= groundTexture('asphalt')) : (tileTexture ??= groundTexture('paving')) };
  const exhibitionTextures=new Map();
  const exhibitionLoader=new THREE.TextureLoader();
  function fieldDisplay(builds) {
    const group=new THREE.Group();
    for(const item of builds) {
      if (item.kind==='excavation') continue;
      const [x,z]=item.point;
      const g=new THREE.Group();
      group.add(g);
      g.position.set(x,surfaceAt(x,z),z);
      g.rotation.y=item.rotation;
      const color=item.color ?? '#90baa4';
      if(item.kind==='exhibit' && Number.isSafeInteger(item.artId)) {
        block(g,color,0,1.5,0,2.3,1.55,.13);
        for (const x of [-.91,.91]) block(g,'#454451',x,.63,0,.09,1.26,.18);
        if (!exhibitionTextures.has(item.artId)) {
          const texture=exhibitionLoader.load('/media/drawings/'+item.artId+'.png',undefined,undefined,()=>exhibitionTextures.delete(item.artId));
          texture.colorSpace=THREE.SRGBColorSpace;
          exhibitionTextures.set(item.artId,texture);
        }
        const picture=new THREE.Mesh(plane,new THREE.MeshBasicMaterial({
          map:exhibitionTextures.get(item.artId),side:THREE.DoubleSide
        }));
        picture.position.set(0,1.5,.071);
        picture.scale.set(2.14,1.37,1);
        g.add(picture);
      } else if(item.kind==='assembly') {
        for(const [shape,px,y,pz,w,h,d,partColor] of item.parts ?? []) {
          if(shape==='box') block(g,partColor,px,y+h/2,pz,w,h,d);
          else {
            const geometry=shape==='sphere' ? new THREE.SphereGeometry(.5,12,8) : new THREE.CylinderGeometry(.5,.5,1,12);
            model(g,customGeo(geometry),partColor,[px,y+h/2,pz],[w,h,d]);
          }
        }
      } else if(item.kind==='tree') {
        block(g,'#765945',0,.65,0,.17,1.3,.17);
        model(g,gardenLeaves,'#6fa75e',[0,1.5,0],[.73,.75,.67]);
      } else if(item.kind==='bench') {
        block(g,'#a7816b',0,.44,0,1.5,.14,.5);
        block(g,color,0,.68,-.23,1.5,.36,.09);
        for(const side of [-1,1]) block(g,'#454451',side*.59,.22,0,.13,.44,.38);
      } else if(item.kind==='lantern') {
        block(g,'#586068',0,.67,0,.10,1.34,.10);
        block(g,'#ffbd75',0,1.34,0,.29,.22,.29,true);
        block(g,color,0,1.48,0,.42,.08,.42);
      } else if(item.kind==='shelter') {
        for(const sx of [-1,1]) for(const sz of [-1,1]) block(g,'#776672',sx*.78,.96,sz*.56,.12,1.92,.12);
        block(g,color,0,1.99,0,1.95,.19,1.55);
        block(g,'#a38572',0,.44,-.43,1.37,.16,.45);
      } else if(item.kind==='planter') {
        block(g,'#7d6557',0,.17,0,.9,.34,.71);
        for(let i=0;i<4;i++) model(g,gardenLeaves,i%2 ? color : '#8fad67',[0,.45+i*.06,0],[.42-i*.075,.14,.33-i*.05]);
      } else {
        block(g,'#58535f',0,.2,0,.68,.4,.68);
        model(g,gardenLeaves,color,[0,.88,0],[.6,.84,.39]).rotation.z=.36;
        model(g,gardenLeaves,'#e6ba85',[.22,1.31,0],[.24,.33,.21]).rotation.z=-.44;
      }
    }
    v2?.restyle(group);
    return group;
  }

  function decorateWard(works, group, slot=0, cache=null) {
    if(cache) {
      model(group,customGeo(new THREE.SphereGeometry(.115,10,8)),'#f2ad51',[9.9,.13,-16.5]);
    }
    for (const item of works) {
      const color=tone(item.color,-wardWear(item,slot)*.15);
      const place=landmarks[item.target];
      if (!place || place.outdoor) continue;
      const [x,z]=place.center;
      const [width,depth,h]=place.size;
      const lateral=place.front[0] && item.kind!=='architecture';
      const [w,d]=lateral ? [depth,width] : [width,depth];
      const side=place.front[1] || 1;
      const front=z+side*(d/2+.16);
      const decoration=new THREE.Group();
      if (lateral) {
        const facade=new THREE.Group();
        facade.position.set(x,0,z);
        facade.rotation.y=place.front[0]*Math.PI/2;
        decoration.position.set(-x,0,-z);
        facade.add(decoration);
        group.add(facade);
      } else group.add(decoration);
      if (item.kind==='architecture') {
        block(decoration,item.color,x,h+.25,z,w*.91,.47,d*.78);
        if (item.style==='gable') {
          const roof=new THREE.Shape();
          roof.moveTo(-w*.43,0); roof.lineTo(w*.43,0); roof.lineTo(0,1.25); roof.closePath();
          model(decoration,customGeo(new THREE.ExtrudeGeometry(roof,{depth:d*.76,bevelEnabled:false})),
            item.color,[x,h+.45,z-d*.38]);
        } else if (item.style==='tower') block(decoration,item.color,x+w*.26,h+1,z,w*.26,1.5,d*.43);
        else for (let i=0;i<3;i++) block(decoration,item.color,x,h+.52+i*.27,z,w*(.73-i*.16),.28,d*.6);
      } else if (item.kind==='awning') {
        const canopy=new THREE.Group();
        canopy.position.set(x,0,front);
        canopy.rotation.y=side<0 ? Math.PI : 0;
        decoration.add(canopy);
        const width=Math.min(3.2,w-.6);
        block(canopy,item.color,0,2.45,.55,width,.13,1.35).rotation.x=.12;
        for(const sign of [-1,1]) props.tube(canopy,'#818393',[sign*width*.45,2.08,.03],[sign*width*.45,2.4,1.08],.045);
      } else if (item.kind==='paint') {
        const px=x+w*.37;
        block(decoration,item.color,px,h*.48,front,w*.17,h*.60,.06);
      } else if (item.kind==='banner') {
        const px=x+w*.3*(item.side ?? -1);
        block(decoration,'#484353',px,h*.81,front,1.55,.055,.055);
        block(decoration,color,px,h*.81-.65,front,.98,1.25,.035);
        block(decoration,'#fff0c5',px,h*.81-.61,front+side*.03,.43,.16,.028).rotation.z=.38;
      } else if (item.kind==='graffiti' || item.kind==='stencil') {
        const stencil=item.kind==='stencil';
        const px=x+w*(stencil ? -.35 : .33), y=h*(stencil ? .33 : .48);
        const canvas=Object.assign(document.createElement('canvas'),{width:512,height:288});
        const g=canvas.getContext('2d');
        g.translate(256,144);
        g.rotate(-.13);
        g.font='italic 900 76px system-ui';
        g.textAlign='center';
        g.textBaseline='middle';
        g.lineWidth=9;
        g.strokeStyle='#252033';
        g.fillStyle=color;
        const word=String(item.title).split(/\s+/).find(part=>part.length>3)?.slice(0,14).toUpperCase() ?? 'ROCKY';
        for(const dy of [-68,71]) {
          g.fillRect(-167,dy,330,8);
          g.fillRect(-201,dy+15,85,7);
        }
        g.strokeText(word,0,4,460);
        g.fillText(word,0,4,460);
        g.globalCompositeOperation='destination-out';
        for(let i=0;i<wardWear(item,slot)*17;i++) g.clearRect((i*53%420)-210,(i*31%176)-88,13+i%10,5+i%8);
        const m=new THREE.MeshStandardMaterial({map:useTexture(canvas),roughness:1,alphaTest:.5,side:THREE.FrontSide});
        materials.set(Symbol(),m);
        model(decoration,plane,m,[px,y,front],[stencil ? .9 : Math.min(2.3,w*.41),stencil ? .49 : 1.24,1]).rotation.y=side<0 ? Math.PI : 0;
      }
    }
    v2?.restyle(group);
  }

  function sailingShip(color) {
    const group = new THREE.Group();
    const hull=rowboat();
    hull.oars.forEach(oar=>oar.visible=false);
    hull.group.scale.set(1.8,1.5,1.72);
    group.add(hull.group);
    const rig = new THREE.Group();
    group.add(rig);
    for (const [z,height,width] of [[.33,2.9,2.22],[-.92,2.18,1.58]]) {
      block(rig,'#80543f',0,height/2,z,.10,height,.10);
      block(rig,'#80543f',0,height-.36,z,width+.22,.07,.08);
      const cloth=new THREE.Shape();
      cloth.moveTo(-width/2,height-.41); cloth.lineTo(width/2,height-.41);
      cloth.quadraticCurveTo(width*.52,height-1.25,width*.38,height-1.45);
      cloth.quadraticCurveTo(0,height-1.24,-width*.4,height-1.47); cloth.closePath();
      const m=new THREE.MeshStandardMaterial({color,side:THREE.DoubleSide,roughness:.91});
      materials.set(Symbol(),m);
      model(rig,customGeo(new THREE.ShapeGeometry(cloth)),m,[0,0,z+.05]);
    }
    block(rig,color,.27,2.82,.33,.52,.20,.028);
    return {group,rig,oars:[]};
  }

  let holidayCone, holidayBauble, holidayEgg;
  function decorateSeason(group, season, home=false) {
    group.clear();
    holidayCone ??= customGeo(new THREE.ConeGeometry(1,1,9));
    holidayBauble ??= customGeo(new THREE.SphereGeometry(1,9,6));
    holidayEgg ??= customGeo(new THREE.SphereGeometry(1,12,8));
    const emit=(color,x,y,z,size)=>model(group,holidayBauble,color,[x,y,z],[size,size,size],true);
    function tree(x,y,z,scale) {
      block(group,'#674938',x,y+.29*scale,z,.22*scale,.58*scale,.22*scale);
      for(let layer=0;layer<3;layer++) {
        const width=(.71-layer*.15)*scale;
        model(group,holidayCone,layer%2 ? '#315745' : '#294c45',[x,y+(.62+layer*.41)*scale,z],[width,.93*scale,width]);
      }
      for(let i=0;i<16;i++) {
        const angle=i*2.4, t=i/16, radius=(.61-t*.49)*scale;
        emit(['#e36b69','#ffe3a6','#a3e0ca'][i%3],x+Math.sin(angle)*radius,y+(.38+t*1.43)*scale,z+Math.cos(angle)*radius,.048*scale);
      }
      block(group,'#ffe3a6',x,y+1.98*scale,z,.16*scale,.16*scale,.16*scale,true).rotation.z=.78;
      for(let i=0;i<3;i++) {
        const px=x+(.32+i*.31)*scale, pz=z+.36*scale;
        block(group,['#bf5861','#527e84','#c88b58'][i],px,y+.12*scale,pz,.27*scale,.24*scale,.25*scale).rotation.y=.3*i;
        block(group,'#e5ca91',px,y+.247*scale,pz,.065*scale,.02,.24*scale);
      }
    }
    if(season.events.includes('christmas')) {
      if(home) tree(-2.55,.035,.48,.92);
      else {
        tree(5.7,.04,18.3,1.45);
        tree(-14.7,surfaceAt(-14.7,-3.45),-3.45,1.22);
        tree(22.6,surfaceAt(22.6,3.55),3.55,1.22);
      }
    }
    if(home) return;
    for(const [index,id] of season.events.entries()) {
      const {colors}=celebrations[id];
      if(id==='easter') {
        for(const [i,[x,z]] of [[0.7,17.7],[7.4,-16.5],[12,21.9],[17.2,24.2],[-13.8,-3.4],[8.5,4.1]].entries()) {
          const y=surfaceAt(x,z);
          model(group,holidayEgg,colors[i%3],[x,y+.16,z],[.11,.17,.115]).rotation.z=(i%2 ? .31 : -.28);
          model(group,holidayEgg,'#eee3cb',[x,y+.17,z],[.113,.034,.117]).rotation.z=(i%2 ? .31 : -.28);
        }
      } else if(id==='halloween') {
        for(const [x,z] of [[-8,-3.55],[5.4,3.6],[17.2,-3.5],[-23.8,13.9]]) {
          const y=surfaceAt(x,z);
          model(group,holidayEgg,'#d77939',[x,y+.22,z],[.30,.24,.27]);
          block(group,'#506443',x,y+.47,z,.09,.13,.09);
          for(const side of [-1,1]) block(group,'#ffcf7d',x+side*.095,y+.26,z+.255,.07,.055,.024,true).rotation.z=.3*side;
          block(group,'#ffd585',x,y+.16,z+.256,.17,.035,.021,true);
        }
      } else if(id==='andrews' || id==='union') {
        for(const [x,z] of [[-7.7,-3.1],[4.9,3.1],[17.4,-3.29]]) {
          const y=surfaceAt(x,z);
          block(group,'#666c79',x,y+1.45,z,.065,2.9,.065);
          if(id==='andrews') {
            block(group,colors[0],x+.46,y+2.46,z,.9,.54,.035);
            for(const direction of [-1,1]) block(group,'#f6f0da',x+.46,y+2.46,z+.023,1.02,.073,.015).rotation.z=.54*direction;
          } else {
            for(let row=0;row<3;row++) block(group,['#162831','#f3ecd6','#4cb185'][row],x+.52,y+2.29+row*.175,z,.79,.175,.04);
            block(group,colors[0],x+.11,y+2.465,z,.22,.525,.05);
          }
        }
      } else {
        for(const x of [-12,0,12]) {
          const y=4.1+index*.36;
          for(let i=0;i<13;i++) {
            const t=i/12, z=-2.55+t*5.1;
            const height=y-.69*Math.sin(Math.PI*t);
            emit(colors[i%3],x,height,z,id.startsWith('eid') ? .12 : .069);
            if(i<12) {
              const next=y-.69*Math.sin(Math.PI*(i+1)/12);
              const cable=block(group,'#323948',x,(height+next)/2,z+.2125,.022,.018,Math.hypot(.425,next-height));
              cable.rotation.x=-Math.atan2(next-height,.425);
            }
          }
          for(const z of [-2.55,2.55]) block(group,'#48475b',x,y/2,z,.07,y,.07);
        }
      }
    }
    if(season.snow) {
      for(let i=0;i<36;i++) {
        const x=-28+i*1.62, z=(i%2?1:-1)*(2.75+(i%4)*.17);
        model(group,holidayEgg,'#d5e0ec',[x,surfaceAt(x,z)+.065,z],[.31+i%5*.09,.067,.15+i%3*.05]);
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
    skyline(sky);
    bake(sky);
    scene.userData.skyline = sky;
    street(set);
    scene.userData.waterClock=drawLand(landKit,set,scene);
    let home = null;
    Object.entries(landmarks).filter(([,place])=>!place.outdoor).forEach(([id,place],i) => { home = building(set,id,place,i+3) ?? home; });
    if (v2) v2.kennel(set, { glow }); else kennel(set);
    scene.userData.home = home;
    scene.userData.doorways=doorways;
    scene.userData.wall = wallScreens;
    scene.userData.set = set;
    scene.userData.keepLit = [home?.lights, wallScreens?.board?.material, wallScreens?.gallery?.material].filter(Boolean);
    lampLight(scene,-9.7,2.3,-3.0,'#64e8fc',13,13);
    lampLight(scene,9.5,2.4,2.7,'#f697aa',12,14);
    lampLight(scene,0,5.2,-6,'#88b8ec',7.0,12);
    bake(set);
    if (v2) {
      const trees = new THREE.Group();
      v2.veg.build(trees);
      trees.traverse(node => { node.userData.dynamic = true; });
      scene.add(trees);
      v2.restyle(scene);
      scene.userData.storybook = v2;
    }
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
    for(const id of doorways.keys()) if(id.startsWith('rocky-')) doorways.delete(id);
    const group = new THREE.Group();
    for (const info of districts) drawDistrict(kit, group, info);
    for (const place of places) rockyBuilding(kit, group, place);
    bake(group);
    const sky = new THREE.Group();
    skyline(sky);
    bake(sky);
    scene.userData.skyline?.removeFromParent();
    scene.userData.skyline = sky;
    scene.add(sky, group);
    scene.userData.grown = [group];
    v2?.restyle(group);
    v2?.restyle(sky);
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
    const wishlist=new THREE.Group();
    block(wishlist,'#d2af80',2.26,.785,-1.76,.44,.021,.30);
    block(wishlist,'#e4cfab',2.26,.799,-1.76,.39,.014,.26);
    const note=Object.assign(document.createElement('canvas'),{width:512,height:384});
    const pen=note.getContext('2d');
    pen.fillStyle='#eee0bd'; pen.fillRect(0,0,512,384);
    pen.fillStyle='#563d46'; pen.font='italic 22px cursive';
    let lineY=39;
    for (const paragraph of wishbookNote) {
      let line='';
      for (const word of paragraph.split(' ')) {
        if (line && pen.measureText(line+' '+word).width>450) {
          pen.fillText(line,28,lineY);
          lineY+=26;
          line='';
        }
        line+=(line ? ' ' : '')+word;
      }
      pen.fillText(line,28,lineY);
      lineY+=34;
    }
    const paper=new THREE.MeshStandardMaterial({map:useTexture(note),roughness:.95});
    materials.set(Symbol(),paper);
    model(wishlist,plane,paper,[2.26,.809,-1.76],[.36,.245,1]).rotation.x=-Math.PI/2;
    wishlist.visible=false;
    scene.add(wishlist);
    scene.userData = { posters, window, ...(place.theme==='home' ? {wishlist} : {}) };
    if(place.theme!=='home') wishlist.removeFromParent();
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
  function resourceDisplays(scene, collection, color) {
    if (!collection) return;
    const exhibits=collection.items.filter(item=>item.image || item.video).slice(0,4);
    const backZ=-4.20;
    if (collection.game) {
      sign(scene,'RELAY ARCADE','THREE IN A ROW · LIGHTS OUT',color,3.9,2.03,backZ,3,.75);
      return;
    }
    const frames=exhibits.map((_,index)=>{
      const x=(index-(exhibits.length-1)/2)*2.62;
      const frame=screen(480,300);
      block(scene,'#392c3c',x,1.55,backZ,2.25,1.42,.11);
      model(scene,plane,frame.material,[x,1.55,backZ+.063],[2.11,1.32,1]);
      return frame;
    });
    function draw(frame,item) {
      if (!item || frame.item===item.id) return;
      frame.item=item.id;
      const pen=frame.canvas.getContext('2d');
      pen.fillStyle='#211a2c';
      pen.fillRect(0,0,480,300);
      pen.fillStyle=color;
      pen.font='bold 23px sans-serif';
      pen.textAlign='center';
      pen.fillText(item.title,240,148,440);
      pen.font='16px sans-serif';
      pen.fillText(item.video ? 'COOKING VIDEO · OPEN THE COLLECTION' : item.credit,240,180,440);
      frame.texture.needsUpdate=true;
      if(!item.image) return;
      const image=new Image();
      image.crossOrigin='anonymous';
      image.onload=()=>{
        if(frame.item!==item.id) return;
        const ratio=Math.min(480/image.width,300/image.height);
        const width=image.width*ratio,height=image.height*ratio;
        pen.fillStyle='#211a2c';
        pen.fillRect(0,0,480,300);
        pen.drawImage(image,(480-width)/2,(300-height)/2,width,height);
        frame.texture.needsUpdate=true;
      };
      image.src=item.image;
    }
    frames.forEach((frame,i)=>draw(frame,exhibits[i]));
    if(collection.featured) scene.userData.updateExhibits=items=>frames.forEach((frame,i)=>draw(frame,items[i]));
  }
  function room(place) {
    if (place.theme === 'home' || place.theme === 'cottage') return homeRoom(place);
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
    const collection=venueResources(place);
    sign(set,place.sign,place.suffix,place.color,0,collection ? 2.91 : 2.54,-4.22,5.3,1.15);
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
    if (layout.type==='network' && place===landmarks.relay) {
      const channel=sign(scene,'AFTER HOURS','OPEN CHANNEL','#a5edd3',-1.5,1.48,-2.57,.59,.39);
      channel.visible=false;
      scene.userData.cafeChannel=channel;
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
    resourceDisplays(scene,collection,place.color);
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
    const shadow = model(group,circle,v2 ? v2.blob(.55) : new THREE.MeshBasicMaterial({color:'#141326',transparent:true,opacity:.70}),
      [0,.025,0],v2 ? [.62,.5,1] : [.49,.38,1]);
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
    const shadow = model(group,circle,v2 ? v2.blob(.5) : new THREE.MeshBasicMaterial({color:'#141326',transparent:true,opacity:.62}),
      [0,.02,0],v2 ? [.3,.55,1] : [.2,.46,1]);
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
    const rig = { group, body, head, ears, legs, tail, tongue, pickables };
    // Storybook look: swap the block dog for the CC0 animated dachshund (same rig handles, so dog.js is unchanged).
    if (v2) rig.ricky = v2.ricky(rig);
    return rig;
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
    city, growCity, room, character, dog, dogBowl, dogTreat, reactionSprite, rowboat, playPark, garden, decorateWard, fieldDisplay, sailingShip, decorateSeason, storybook: v2,
    dispose() {
      v2?.dispose();
      for (const m of materials.values()) m.dispose();
      for (const geo of geometries) geo.dispose();
      for (const t of textures) t.dispose();
    }
  };
}
