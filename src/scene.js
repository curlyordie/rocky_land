import * as T from 'three';
import { landmarks, rocky, sceneSettings } from './world-config.js';

const material = (color) => new T.MeshStandardMaterial({ color, roughness: 1, flatShading: true });
const pineColors = ['#486344', '#617b4c', '#718c55'];
const stoneColors = ['#89877a', '#a39a84', '#b4a994', '#777d6e'];
let randomState = 58;
function random() {
  randomState = (Math.imul(1664525, randomState) + 1013904223) >>> 0;
  return randomState / 4294967296;
}

function mesh(parent, geometry, surface, x, y, z, shadows = true) {
  const object = new T.Mesh(geometry, typeof surface === 'string' ? material(surface) : surface);
  object.position.set(x, y, z);
  object.castShadow = shadows;
  object.receiveShadow = true;
  parent.add(object);
  return object;
}

function box(parent, color, x, y, z, w, h, d) {
  return mesh(parent, new T.BoxGeometry(w, h, d), color, x, y, z);
}

function stone(parent, x, y, z, w, h, d, color) {
  const object = mesh(parent, new T.IcosahedronGeometry(1, 0), color, x, y, z);
  object.scale.set(w, h, d);
  object.rotation.y = random() * Math.PI;
  return object;
}

function patch(parent, color, x, z, rx, rz, elevation, points = 15) {
  const shape = new T.Shape();
  for (let i = 0; i < points; i++) {
    const angle = i / points * Math.PI * 2;
    const wobble = 0.93 + random() * 0.13;
    const cx = Math.cos(angle) * rx * wobble;
    const cy = Math.sin(angle) * rz * wobble;
    if (i === 0) shape.moveTo(cx, cy);
    else shape.lineTo(cx, cy);
  }
  shape.closePath();
  const object = mesh(parent, new T.ShapeGeometry(shape), color, x, elevation, z, false);
  object.rotation.x = -Math.PI / 2;
  return object;
}

function terrain(parent) {
  const { grass, rock, islandRadius } = sceneSettings;
  const rings = [[], [], [], [], []];
  const segments = 25;
  for (let i = 0; i < segments; i++) {
    const theta = i * 2 * Math.PI / segments;
    const wobble = 0.90 + random() * 0.19;
    const x = Math.cos(theta) * islandRadius[0] * wobble;
    const z = Math.sin(theta) * islandRadius[1] * wobble;
    rings[0].push([x * 0.56, 0, z * 0.56]);
    rings[1].push([x, -0.06, z]);
    rings[2].push([x * 1.01, -0.25 - random() * 0.10, z * 1.01]);
    rings[3].push([x * (0.9 + random() * 0.13), -1.21 - random() * 0.33, z * 0.94]);
    rings[4].push([x * (0.67 + random() * 0.15), -1.92 - random() * 0.23, z * 0.72]);
  }
  const positions = [];
  const colors = [];
  function triangle(a, b, c, palette) {
    positions.push(...a, ...b, ...c);
    const color = new T.Color(palette[Math.floor(random() * palette.length)]);
    for (let vertex = 0; vertex < 3; vertex++) colors.push(color.r, color.g, color.b);
  }
  for (let i = 0; i < segments; i++) {
    const j = (i + 1) % segments;
    triangle([0, 0, 0], rings[0][j], rings[0][i], grass);
    for (let r = 0; r < rings.length - 1; r++) {
      const palette = r === 0 ? grass : r === 1 ? ['#788c55', '#899754', '#a0a76a'] : rock;
      triangle(rings[r][i], rings[r][j], rings[r + 1][i], palette);
      triangle(rings[r][j], rings[r + 1][j], rings[r + 1][i], palette);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  mesh(parent, geometry, new T.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, side: T.DoubleSide }), 0, 0, 0);
}

function path(parent) {
  const points = [[-2.8,-0.35],[-1.7,-0.12],[-0.95,0.1],[-0.35,0.46],[0.38,0.9],[1.4,1.05],[2.4,1.1]];
  const branch = [[-0.35,0.46],[-0.55,1.2],[-1.15,1.63],[-1.65,2.05]];
  for (const trail of [points, branch]) {
    const vertices = [];
    for (let i = 0; i < trail.length - 1; i++) {
      const [x,z] = trail[i];
      const [nextX,nextZ] = trail[i+1];
      const w = 0.22 + random() * 0.12;
      const n = 0.22 + random() * 0.12;
      vertices.push(x,.014,z-w, x,.014,z+w, nextX,.014,nextZ+n,
        x,.014,z-w, nextX,.014,nextZ+n, nextX,.014,nextZ-n);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(vertices,3));
    geo.computeVertexNormals();
    mesh(parent, geo, new T.MeshStandardMaterial({ color: '#cbb081', side: T.DoubleSide }), 0,0,0,false);
  }
}

function tree(parent, x, z, size) {
  const group = new T.Group();
  group.position.set(x, 0, z);
  group.scale.setScalar(size);
  parent.add(group);
  mesh(group, new T.CylinderGeometry(.10,.16,1.18,6), '#79664c', 0,.58,0);
  for (let i = 0; i < 3; i++) {
    const tier = mesh(group, new T.ConeGeometry(.73-i*.14,1.07-i*.08,7), pineColors[i], 0, .95+i*.45,0);
    tier.rotation.y = i*.27;
  }
}

function cabin(parent) {
  const group = new T.Group();
  const [x,z] = landmarks.cabin.center;
  group.position.set(x, 0, z);
  group.rotation.y = .13;
  parent.add(group);
  box(group, '#b9a48a', 0,.12,0,2.05,.25,1.62);
  box(group, '#aa7149', 0,.76,0,1.86,1.22,1.42);
  for (let y=.35; y<1.33; y+=.145) {
    box(group,'#8c5c3b',0,y,.715,1.85,.018,.022);
    box(group,'#8c5c3b',.935,y,0,.021,.018,1.42);
  }
  const side = new T.Shape();
  side.moveTo(-1.06,0); side.lineTo(1.06,0); side.lineTo(0,.78); side.closePath();
  mesh(group,new T.ExtrudeGeometry(side,{ depth:1.46, bevelEnabled:false }),'#8e603f',0,1.32,-.73);
  for (const sign of [-1,1]) {
    const roof = box(group,'#5c493d',sign*.555,1.73,0,1.36,.13,1.92);
    roof.rotation.z = -sign*.62;
    for (let i=0;i<7;i++) {
      const seam=box(group,'#695348',sign*.555,1.79,-.83+i*.275,1.32,.035,.03);
      seam.rotation.z=-sign*.62;
    }
  }
  box(group,'#807465',.51,1.92,-.36,.32,.83,.35);
  box(group,'#665d52',.51,2.34,-.36,.4,.10,.43);
  box(group,'#8a6549',0,.145,.98,2.04,.22,.66);
  box(group,'#a97e58',0,.055,1.30,1.18,.10,.27);
  for (const x of [-.83,.83]) box(group,'#73533d',x,.62,1.12,.09,.85,.09);
  box(group,'#594334',-.27,.56,.731,.46,.72,.08);
  box(group,'#dcac62',-.14,.55,.78,.042,.048,.035);
  for (const [x,z,sideWindow] of [[.41,.738,false],[.946,-.13,true]]) {
    const window = new T.Group();
    window.position.set(x,.85,z);
    window.rotation.y = sideWindow ? Math.PI/2 : 0;
    group.add(window);
    box(window,'#634936',0,0,0,.53,.52,.05);
    box(window,new T.MeshStandardMaterial({color:'#ffd788',emissive:'#e48830',emissiveIntensity:.38}),0,0,.038,.42,.41,.04);
    box(window,'#875e3f',0,0,.067,.04,.44,.02);
    box(window,'#875e3f',0,0,.067,.44,.04,.02);
    box(window,'#bd9060',0,-.25,.075,.56,.07,.16);
  }
}

function landmarkGroup(scene, id, originalX, originalZ) {
  const group = new T.Group();
  const [x, z] = landmarks[id].center;
  group.position.set(x - originalX, 0, z - originalZ);
  scene.add(group);
  return group;
}

function pond(scene) {
  const parent = landmarkGroup(scene, 'pond', 2.55, 1.94);
  patch(parent,'#a9a47f',2.55,1.94,1.60,1.00,.024);
  patch(parent,'#668f92',2.55,1.94,1.44,.87,.034);
  patch(parent,'#7fa6a4',2.59,1.97,1.18,.69,.043);
  for (let i=0;i<8;i++) {
    const angle=i*Math.PI/4;
    stone(parent,2.55+Math.cos(angle)*1.5,.06,1.94+Math.sin(angle)*.90,.22+random()*.16,.13,.20,'#a5a28d');
  }
  for (let i=0;i<6;i++) {
    const x=1.65+random()*1.8;
    const z=1.63+random()*.58;
    const line=box(parent,i%2 ? '#b1c7b7':'#9ebeb5',x,.046,z,.16+random()*.30,.003,.018);
    line.castShadow=false;
  }
}

function garden(scene) {
  const parent = landmarkGroup(scene, 'garden', -2.13, 2.03);
  for (let row=0;row<2;row++) {
    const x=-2.13-row*.76;
    const z=2.03+row*.14;
    box(parent,'#957052',x,.13,z,.62,.25,1.18);
    box(parent,'#695542',x,.257,z,.54,.025,1.07);
    for(let i=0;i<4;i++) {
      const pz=z-.43+i*.28;
      box(parent,'#537547',x,.36,pz,.06,.25,.05);
      stone(parent,x-.06,.40,pz,.14,.09,.10,'#7f9951');
      stone(parent,x+.08,.41,pz,.13,.09,.12,'#94a962');
      if ((row+i)%2===0) stone(parent,x,.49,pz,.07,.065,.07,'#dfb35c');
    }
  }
}

function lookout(scene) {
  const parent = landmarkGroup(scene, 'lookout', 3.65, -2.46);
  stone(parent,3.65,.03,-2.46,1.30,.61,.80,'#a09a83');
  stone(parent,4.12,.36,-2.51,.95,.44,.74,'#ada692');
  stone(parent,3.65,.58,-2.66,.94,.24,.65,'#b5ad98');
  stone(parent,3.23,.08,-1.96,.49,.25,.41,'#a9a18a');
  for (let i=0;i<3;i++) {
    const x=3.60+i*.38;
    box(parent,'#806446',x,.90,-2.93,.065,.55,.065);
  }
  box(parent,'#957653',3.98,1.03,-2.93,.85,.073,.06);
}

function resident(parent) {
  const group=new T.Group();
  parent.add(group);
  group.scale.setScalar(rocky.scale);
  const body = new T.Group();
  group.add(body);
  const pebble=mesh(body,new T.IcosahedronGeometry(.48,2),rocky.stone,0,.58,0);
  pebble.scale.set(.99,1.10,.90);
  for (const x of [-.185,.185]) {
    const foot=mesh(group,new T.SphereGeometry(.15,9,6),rocky.feet,x,.125,.045);
    foot.scale.set(1,.72,1.3);
    const eye=mesh(body,new T.SphereGeometry(.044,10,7),'#36352c',x*.72,.68,.394);
    eye.scale.set(.75,1.22,.65);
    mesh(body,new T.SphereGeometry(.013,7,5),'#fff2d8',x*.72-.008,.695,.420);
  }
  mesh(body,new T.SphereGeometry(.028,8,6),'#726752',0,.57,.431).scale.set(1.12,.52,.55);
  const scarf=mesh(body,new T.TorusGeometry(.338,.069,7,24),rocky.scarf,0,.36,.013);
  scarf.rotation.x=Math.PI/2;
  scarf.scale.y=.95;
  const tail=box(body,rocky.scarf,.28,.25,.28,.13,.32,.07);
  tail.rotation.z=.40;
  return { group, body };
}

function groundDetails(parent) {
  for (const [x,z,s] of [[-4.05,-1.78,1.1],[-3.55,-2.72,.8],[-1.17,-3.18,1.22],[-.28,-3.41,.77],[1.33,-3.12,1],[2.03,-2.85,.71],[4.45,-1.25,.80],[-4.21,.94,.72],[-3.79,1.87,.57]]) tree(parent,x,z,s);
  for(let i=0;i<34;i++) {
    const angle=random()*Math.PI*2;
    const range=.78+random()*.18;
    const x=Math.cos(angle)*5.35*range;
    const z=Math.sin(angle)*3.97*range;
    const size=.12+random()*.43;
    stone(parent,x,.015,z,size,size*.56,size*.72,stoneColors[i%4]);
  }
  for(let i=0;i<108;i++) {
    const x=random()*9.4-4.7;
    const z=random()*7.0-3.5;
    if ((x/5)**2+(z/3.75)**2>.91 || (x<-.95&&z<-.6) ||
        (x>1.1&&z>.65) || (x>2.7&&z<-.9) ||
        (x< -1.4&&z>1.4) || Math.abs(z-.2-x*.25)<.36) continue;
    for(let b=0;b<3;b++) {
      const blade=mesh(parent,new T.ConeGeometry(.04,.12+random()*.15,3),
        i%3===0?'#69844b':'#a8b77b',x+b*.048,.08,z,false);
      blade.rotation.z=(b-1)*.29;
    }
    if(i%4===0) {
      const color=i%8===0?'#f2dc9b':'#f6e9bf';
      mesh(parent,new T.DodecahedronGeometry(.051,0),color,x+.075,.18,z,false);
    }
  }
}

function clouds(parent) {
  for (const [x,z,s] of [[-6.4,-1.6,.9],[5.7,-3.4,1],[5.8,3,.73],[-5.3,3.6,.50]]) {
    const group = new T.Group();
    group.position.set(x,-.8,z);
    group.scale.setScalar(s);
    parent.add(group);
    for(const [dx,dy,w] of [[-.54,-.04,.53],[.01,.08,.61],[.59,-.04,.47]]) {
      const puff=mesh(group,new T.IcosahedronGeometry(1,1),new T.MeshBasicMaterial({color:'#f1f3e9'}),dx,dy,0,false);
      puff.scale.set(w,.25,.38);
    }
  }
}

export function createWorld(element) {
  randomState=58;
  const renderer=new T.WebGLRenderer({ antialias:true, alpha:true, powerPreference:'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.75));
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.setClearColor(0x000000,0);
  renderer.domElement.setAttribute('aria-hidden','true');
  element.append(renderer.domElement);

  const scene=new T.Scene();
  const camera=new T.OrthographicCamera(-7,7,4,-4,.1,80);
  camera.position.set(...sceneSettings.camera);
  camera.lookAt(0,-.14,0);
  scene.add(new T.HemisphereLight('#fff3d8','#87887f',2.05));
  const sun=new T.DirectionalLight('#ffe5b7',2.35);
  sun.position.set(-6,10,4);
  sun.castShadow=true;
  sun.shadow.mapSize.set(1024,1024);
  Object.assign(sun.shadow.camera,{left:-8,right:8,bottom:-7,top:7,near:.5,far:25});
  sun.shadow.normalBias=.035;
  sun.shadow.bias=-.0004;
  scene.add(sun);

  terrain(scene);
  path(scene);
  cabin(scene);
  pond(scene);
  garden(scene);
  lookout(scene);
  groundDetails(scene);
  clouds(scene);
  const { group, body }=resident(scene);
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  let frame;
  let target;
  let start;
  let started;
  let destination;
  let travel;
  group.visible=false;
  group.rotation.y=.58;
  const resize=new ResizeObserver(() => {
    const {clientWidth:w,clientHeight:h}=element;
    if (!w || !h) return;
    const width=Math.max(sceneSettings.framing, w/h*8.0);
    const height=width*h/w;
    Object.assign(camera,{left:-width/2,right:width/2,top:height/2,bottom:-height/2});
    camera.updateProjectionMatrix();
    renderer.setSize(w,h,false);
  });
  resize.observe(element);
  function animate(now) {
    frame=requestAnimationFrame(animate);
    const moving=target && started !== undefined && now-started<2100 && !motion.matches;
    if (moving) {
      const progress=Math.min(1,(now-started)/2100);
      const smooth=progress*progress*(3-2*progress);
      const waypoint=smooth<.5 ? travel[0] : travel[1];
      const direction=new T.Vector3().subVectors(waypoint[1],waypoint[0]);
      group.position.lerpVectors(waypoint[0],waypoint[1],smooth*2%1);
      group.rotation.y=Math.atan2(direction.x,direction.z);
      body.position.y=Math.abs(Math.sin(progress*32))*.105;
    } else if (target) {
      if (started !== undefined) {
        started=undefined;
        group.rotation.y=.58;
      }
      group.position.copy(target);
      body.position.y=motion.matches?0:Math.sin(now*.0023)*.016;
    }
    renderer.render(scene,camera);
  }
  frame=requestAnimationFrame(animate);
  return {
    update(location) {
      if (!landmarks[location] || location===destination) return;
      destination=location;
      const [x,z]=landmarks[location].stop;
      start=group.position.clone();
      target=new T.Vector3(x,.025,z);
      if (group.visible && !motion.matches) {
        const center=new T.Vector3(0,.025,.15);
        travel=[[start,center],[center,target]];
        started=performance.now();
      } else group.position.copy(target);
      group.visible=true;
    },
    dispose() {
      cancelAnimationFrame(frame);
      resize.disconnect();
      scene.traverse(object => {
        object.geometry?.dispose();
        object.material?.dispose();
      });
      sun.shadow.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    }
  };
}
