import * as THREE from 'three';
import { makeArt } from './city-art.js';
import { cityLocation, district, landmarks } from './world-config.js';
import { cityBlocks, footprint, pathBetween, walkable } from './navigation.js';

const axes = { w: 'up', a: 'left', s: 'down', d: 'right',
  arrowup: 'up', arrowleft: 'left', arrowdown: 'down', arrowright: 'right' };
const roomBounds = [6.45, 4.37];
const roomBlocks = [[-5.53,-2.99,5.53,-1.92], [-5.7,.01,-3.51,2.57], [3.51,.01,5.7,2.57]];
const roomLanes = [[-2.8,-1.38], [2.8,-1.38], [0,0], [-2.8,3.4], [2.8,3.4], [0,3.35]];
const point = group => [group.position.x, group.position.z];
const distance = ([x,z],[a,b]) => Math.hypot(x-a,z-b);

export function createWorld(element, { initialWorld, onContext, pin, minimap }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.65));
  renderer.setClearColor(0x000000,0);
  element.append(renderer.domElement);

  const art = makeArt();
  const city = art.city();
  const rooms = new Map();
  const visitor = art.character(true);
  const indoorRocky = art.character();
  const resident = art.character();
  const camera = new THREE.OrthographicCamera(0,0,0,0,.08,170);
  city.add(visitor.group,resident.group);
  visitor.group.position.set(district.spawn[0],.055,district.spawn[1]);
  const initialLocation = cityLocation(initialWorld?.location) ?? 'relay';
  const [initialX,initialZ]=landmarks[initialLocation].stop;
  resident.group.position.set(initialX,.055,initialZ);
  resident.group.rotation.y = .5;
  let location = initialLocation;
  let worldSlot = initialWorld?.slot;
  let changing = false;
  let activeRoom = null;
  let outdoorPosition = point(visitor.group);
  let scene = city;
  let playerRoute = [];
  let npcRoute = [];
  let roamTime = 1.8;
  let roamStep = 0;
  let follow = false;
  let lookX = .5;
  let lookZ = -.15;
  let near = null;
  let reported = '';
  let width = 1;
  let height = 1;
  let elapsed = 0;
  let last = 0;
  let painted = 0;
  let frame;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const input = new Set();
  const touchInput = new Set();
  const ndc = new THREE.Vector3();
  const cameraTarget = new THREE.Vector3();
  const ray = new THREE.Raycaster();
  const ground = new THREE.Plane(new THREE.Vector3(0,1,0),0);
  const colliders = Object.entries(landmarks).map(([id,place]) => {
    const [left,top,right,bottom] = footprint(place);
    return [id,new THREE.Box3(new THREE.Vector3(left,0,top),new THREE.Vector3(right,place.size[2]+.9,bottom))];
  });
  const map = minimap?.getContext('2d');

  function report() {
    const key = [activeRoom,near,changing,follow].join('|');
    if (key === reported) return;
    reported=key;
    onContext({ room: activeRoom, near, walking: changing, follow });
  }
  function resize() {
    width=element.clientWidth || 1;
    height=element.clientHeight || 1;
    renderer.setSize(width,height,false);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(element);
  resize();

  function framing(dt) {
    const actor = point(follow && !activeRoom ? resident.group : visitor.group);
    const mobile = width / height < .95;
    const narrow = width / height < 1.28;
    const view = activeRoom ? (mobile ? 13.5 : 10.7) : follow ? (narrow ? 16.0 : 17.5) : (mobile ? 20 : narrow ? 28 : 26.7);
    const zoomBlend = reduced.matches ? 1 : 1 - Math.exp(-8 * dt);
    const nextTop = view/2;
    camera.top += (nextTop - camera.top) * (last && camera.top ? zoomBlend : 1);
    camera.bottom=-camera.top;
    camera.right=camera.top*width/height;
    camera.left=-camera.right;
    const weight = activeRoom ? .21 : follow ? .88 : mobile ? .86 : .39;
    const x=actor[0]*weight;
    const z=actor[1]*weight-(activeRoom ? .66 : .48);
    lookX += (x-lookX) * zoomBlend;
    lookZ += (z-lookZ) * zoomBlend;
    const [cx,cy,cz] = activeRoom ? [9,13,18] : [10,21,29];
    cameraTarget.set(lookX,activeRoom ? .82 : 1.03,lookZ);
    camera.position.set(lookX+cx,cy,lookZ+cz);
    camera.lookAt(cameraTarget);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  function pose(actor, moving, pace) {
    const swing = moving && !reduced.matches ? Math.sin(elapsed * pace) : 0;
    actor.body.position.y=Math.abs(swing)*.088;
    actor.feet[0].position.z=.055+swing*.11;
    actor.feet[1].position.z=.055-swing*.11;
  }
  function stepRoute(actor, route, amount, lift) {
    if (!route.length) return false;
    const [x,z]=route[0];
    const { position } = actor.group;
    const dx=x-position.x, dz=z-position.z, length=Math.hypot(dx,dz);
    if (length > .03) actor.group.rotation.y=Math.atan2(dx,dz);
    if (length <= amount) {
      position.set(x,lift,z);
      route.shift();
    } else position.set(position.x+dx/length*amount,lift,position.z+dz/length*amount);
    return true;
  }
  const environment = () => activeRoom
    ? { bounds: roomBounds, blocks: landmarks[activeRoom].theme === 'music'
      ? [...roomBlocks,[-1.69,-1.67,1.69,-.43]] : roomBlocks, lanes: roomLanes }
    : { bounds: district.bounds, blocks: cityBlocks };

  function movePlayer(dt) {
    const directions = new Set([...input, ...touchInput]);
    const across=Number(directions.has('right'))-Number(directions.has('left'));
    const along=Number(directions.has('down'))-Number(directions.has('up'));
    const { bounds,blocks }=environment();
    const lift=activeRoom ? .051 : .101;
    if (!across && !along) return stepRoute(visitor,playerRoute,dt*5,lift);
    if (follow) follow=false;
    playerRoute=[];
    const scale=dt*5.4/Math.hypot(across,along);
    const dx=(across*.945+along*.326)*scale;
    const dz=(along*.945-across*.326)*scale;
    const { position }=visitor.group;
    if (walkable([position.x+dx,position.z],bounds,blocks)) position.x+=dx;
    if (walkable([position.x,position.z+dz],bounds,blocks)) position.z+=dz;
    position.y=lift;
    visitor.group.rotation.y=Math.atan2(dx,dz);
    return true;
  }
  function updateResident(dt) {
    const moving=stepRoute(resident,npcRoute,dt*(changing ? 3.14 : 1.15),.10);
    if (!npcRoute.length) {
      if (changing) {
        changing=false;
        roamTime=5.5;
      }
      roamTime-=dt;
      if (roamTime<=0 && !reduced.matches) {
        const [x,z]=landmarks[location].stop;
        const [fx,fz]=landmarks[location].front;
        const shift=(roamStep++ % 3)-1;
        const target=[x+fx*.65-fz*shift*1.15,z+fz*.65+fx*shift*1.15];
        npcRoute=pathBetween(point(resident.group),target);
        roamTime=6.5+roamStep%4;
      }
    }
    pose(resident,moving,9);
    indoorRocky.group.visible=activeRoom===location && !changing;
  }

  function paintMap() {
    if (!map || activeRoom) return;
    const {width:w,height:h}=minimap;
    const [rx,rz] = district.bounds;
    const margin=9;
    const x = v => margin + (v+rx)/(rx*2)*(w-2*margin);
    const y = v => margin + (v+rz)/(rz*2)*(h-2*margin);
    map.clearRect(0,0,w,h);
    map.fillStyle='#151525';
    map.fillRect(0,0,w,h);
    map.strokeStyle='#28263a';
    map.lineWidth=1;
    for(let i=10;i<w;i+=13){ map.beginPath(); map.moveTo(i,0); map.lineTo(i,h); map.stroke(); }
    for(let i=10;i<h;i+=13){ map.beginPath(); map.moveTo(0,i); map.lineTo(w,i); map.stroke(); }
    map.fillStyle='#34314e';
    map.fillRect(x(-rx),y(-1.9),w-2*margin,y(1.9)-y(-1.9));
    map.fillRect(x(-1.9),margin,x(1.9)-x(-1.9),h-margin*2);
    for (const place of Object.values(landmarks)) {
      const [l,t,r,b]=footprint(place);
      map.fillStyle=place.color+'39';
      map.strokeStyle=place.color+'b1';
      map.fillRect(x(l),y(t),x(r)-x(l),y(b)-y(t));
      map.strokeRect(x(l),y(t),x(r)-x(l),y(b)-y(t));
    }
    for (const [actor,tint] of [[resident,'#ff8c67'],[visitor,'#78edf5']]) {
      const [px,pz]=point(actor.group);
      map.beginPath();
      map.arc(x(px),y(pz),3.65,0,Math.PI*2);
      map.fillStyle=tint;
      map.fill();
      map.strokeStyle='#101021';
      map.stroke();
    }
  }
  function drawPin() {
    if (!pin) return;
    const actor=activeRoom ? indoorRocky : resident;
    actor.group.getWorldPosition(ndc);
    ndc.y+=1.70;
    ndc.project(camera);
    const visible=actor.group.visible && Math.abs(ndc.x)<.94 && Math.abs(ndc.y)<.88 && ndc.z>-1 && ndc.z<1;
    pin.hidden=!visible;
    if (visible) pin.style.transform=`translate3d(${(ndc.x+1)*width/2}px,${(1-ndc.y)*height/2}px,0) translate(-50%,-100%)`;
  }
  function tick(time) {
    const dt=last ? Math.min(.15,(time-last)/1000) : 0;
    last=time;
    elapsed+=dt;
    pose(visitor,movePlayer(dt),14);
    updateResident(dt);
    near=activeRoom ? (distance(point(visitor.group),[0,3.58])<1.35 ? 'exit' : null)
      : Object.keys(landmarks).find(id=>distance(point(visitor.group),landmarks[id].stop)<1.32) ?? null;
    report();
    framing(dt);
    renderer.render(scene,camera);
    drawPin();
    if (time-painted>110) {
      painted=time;
      paintMap();
    }
    frame=requestAnimationFrame(tick);
  }
  frame=requestAnimationFrame(tick);

  function moveTo(target) {
    follow=false;
    playerRoute=pathBetween(point(visitor.group),target,environment());
  }
  function click(event) {
    if (event.button!==0) return;
    const box=renderer.domElement.getBoundingClientRect();
    ndc.set((event.clientX-box.left)/box.width*2-1,1-(event.clientY-box.top)/box.height*2,0);
    ray.setFromCamera(ndc,camera);
    let selected;
    let best=Infinity;
    if (!activeRoom) {
      for (const [id,bounds] of colliders) {
        const hit=ray.ray.intersectBox(bounds,new THREE.Vector3());
        if (!hit) continue;
        const d=hit.distanceTo(ray.ray.origin);
        if (d<best) { selected=id; best=d; }
      }
    }
    if (selected) {
      if (selected===near) interact();
      else moveTo(landmarks[selected].stop);
    } else {
      const hit=ray.ray.intersectPlane(ground,new THREE.Vector3());
      if (hit) moveTo([hit.x,hit.z]);
    }
    element.focus({preventScroll:true});
  }
  function enter(id) {
    if (activeRoom || !landmarks[id]) return;
    activeRoom=id;
    outdoorPosition=point(visitor.group);
    if(!rooms.has(id)) rooms.set(id,art.room(landmarks[id]));
    scene=rooms.get(id);
    scene.add(visitor.group,indoorRocky.group);
    visitor.group.position.set(0,.055,2.26);
    visitor.group.rotation.y=Math.PI;
    indoorRocky.group.position.set(-1.69,.06,-1.38);
    indoorRocky.group.rotation.y=.18;
    follow=false;
    resetInteraction();
  }
  function exit() {
    if (!activeRoom) return;
    activeRoom=null;
    scene=city;
    scene.add(visitor.group);
    visitor.group.position.set(outdoorPosition[0],.101,outdoorPosition[1]);
    resetInteraction();
  }
  function resetInteraction() {
    near=null;
    playerRoute=[];
    clear();
    report();
  }
  function interact() {
    if (near==='exit') exit();
    else if (near) enter(near);
  }
  function clear() {
    input.clear();
    touchInput.clear();
  }
  function keydown(event) {
    const key=event.key.toLowerCase();
    if (event.metaKey || event.ctrlKey || event.altKey || event.target?.closest('button,a,input,textarea,select,[contenteditable],dialog[open]')) return;
    if (axes[key]) {
      event.preventDefault();
      input.add(axes[key]);
    } else if (key==='e' && !event.repeat) interact();
    else if (key==='escape') exit();
  }
  const keyup = event => input.delete(axes[event.key.toLowerCase()]);
  renderer.domElement.addEventListener('click',click);
  window.addEventListener('keydown',keydown);
  window.addEventListener('keyup',keyup);
  window.addEventListener('blur',clear);
  document.addEventListener('visibilitychange',clear);
  return {
    update(world) {
      if (!world || world.slot===worldSlot) return;
      const next=cityLocation(world.location);
      if (!next) return;
      worldSlot=world.slot;
      if (location===next) return;
      location=next;
      if (reduced.matches) {
        const [x,z]=landmarks[next].stop;
        resident.group.position.set(x,.10,z);
        npcRoute=[];
        changing=false;
      } else {
        npcRoute=pathBetween(point(resident.group),landmarks[next].stop);
        changing=npcRoute.length>0;
      }
      roamTime=6;
      report();
    },
    focus() {
      exit();
      follow=!follow;
      if (follow) playerRoute=[];
      report();
      element.focus({preventScroll:true});
    },
    waypoint(id) {
      if (!landmarks[id]) return;
      exit();
      moveTo(landmarks[id].stop);
      element.focus({preventScroll:true});
    },
    interact,
    exit,
    clear,
    direction(direction, pressed) {
      if (pressed) touchInput.add(direction);
      else touchInput.delete(direction);
    },
    dispose() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      renderer.domElement.removeEventListener('click',click);
      window.removeEventListener('keydown',keydown);
      window.removeEventListener('keyup',keyup);
      window.removeEventListener('blur',clear);
      document.removeEventListener('visibilitychange',clear);
      renderer.dispose();
      renderer.domElement.remove();
      art.dispose();
      if(pin) pin.hidden=true;
    }
  };
}
