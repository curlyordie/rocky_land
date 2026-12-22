import { playerAir, pressJump, stepAir } from './player-air.js';
import { excavationDepth, openDigs } from './dig-sites.js';
import { fetchFlightSeconds, fetchReturns, fetchRound, fetchStage } from './fetch-round.js';
import { venueResources } from './venue-resources.js';
import { treeStage, wardWear } from './ward-life.js';
import { seasonAt } from './seasons.js';
import { activityPhase, activityWindows, dogAgenda, dogStops, fetchPark, STUDY_END, worldSeconds } from './life-world.js';
import { nearbyPoint, pathAt, timedPath, viewingPath } from './world-motion.js';
import { crossesDoor, doorwayAt, entryPhase, streetPortal, venueLayout } from './venues.js';
import * as THREE from 'three';
import { makeArt } from './city-art.js';
import { look, tierFor } from './look.js';
import { createAtmosphere } from './atmosphere.js';
import { createDog } from './dog.js';
import { builtPlaces, cityLocation, cottagePlaces, district, homeInterior, kennel, landmarks, placeOf, wallLayout } from './world-config.js';
import { DRAW_MS, DRAW_START_MS, drawingProgress, paintBoard, paintGallery, paintKennelWindow, paintPoster, revealStrokes, wallDrawing, wallGallery } from './wall.js';
import { cityLayout, footprint, pathBetween, setCityLayout, walkable } from './navigation.js';
import { downtown as _downtown, lake as lakeShape, lakeInlet, sailingWaypoints, setLakeInlet, lookout as lookoutSpot, mapBounds, pier, roads, surfaceAt, waterDistance, waterLevel, waterways, bridges as bridgeList, pond } from './world-map.js';
const pierEnd=[pier.center[0]+pier.dir[0]*pier.length/2,pier.center[1]+pier.dir[1]*pier.length/2];
import { createRockyRig, disposeRockyModel, loadRockyModel } from './rocky-model.js';

const dogKeys = { f: 'pet', g: 'feed', t: 'treat' };
const axes = { w: 'up', a: 'left', s: 'down', d: 'right', arrowup: 'up', arrowdown: 'down',
  arrowleft: 'turnLeft', arrowright: 'turnRight' };
const point = group => [group.position.x, group.position.z];
const distance = ([x,z],[a,b]) => Math.hypot(x-a,z-b);
const angleTo = ([x,z],[a,b]) => Math.atan2(a-x,z-b);
const angleDifference = (from,to) => Math.atan2(Math.sin(to-from),Math.cos(to-from));

export function createWorld(element, { storybook, initialWorld, onContext, onTalk, onPlayInstallation, onDog, onDogFood, onDogFed, pin, rickyPin, minimap }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.setClearColor(0x000000,0);
  element.append(renderer.domElement);
  const canvas=renderer.domElement;

  setLakeInlet(false);
  const art=makeArt({ storybook });
  const city=art.city();
  const fetchBall=art.playPark(city);
  const launchBall=fetchBall.position.clone();
  // Sun, moon, sky and weather on the Dubai clock. ?time=21:00&weather=rain forces a preview.
  const atmosphere=createAtmosphere({ scene:city, renderer, search:window.location.search, mobile:matchMedia('(pointer: coarse)').matches });
  const boat=art.rowboat();
  // The boat is moored at the end of the pier and rows a loop round the middle of the round lake.
  const [lakeX,lakeZ]=lakeShape.center;
  const boatY=waterLevel+.02;
  const harbor=new THREE.Vector3(pierEnd[0]+1.25,boatY,pierEnd[1]+.4);
  const course=new THREE.CatmullRomCurve3([harbor,
    ...[0,1,2,3,4,5,6].map(i=>{ const a=Math.PI*.15+i*Math.PI*2/7.6; return new THREE.Vector3(lakeX+Math.sin(a)*6.2,boatY,lakeZ+Math.cos(a)*6.2); })
  ],true,'centripetal');
  boat.group.position.copy(harbor);
  boat.group.rotation.y=Math.PI/2;
  city.add(boat.group);
  const sailingCourse=new THREE.CatmullRomCurve3([harbor,
    ...sailingWaypoints.map(([x,z])=>new THREE.Vector3(x,boatY,z))
  ],true,'centripetal');
  let ship=null, inletOpen=false, worksKey='', decorations=null;
  let cityPlan={};
  let rowTime=null;
  const lakeSeat=new THREE.Vector3(), heading=new THREE.Vector3();
  const rooms=new Map();
  const visitor={group:new THREE.Object3D()};
  const resident=art.character();
  const indoorRocky=art.character();
  const rockyActors=[resident,indoorRocky];
  let rockyModel, disposed=false;
  (art.storybook ? Promise.resolve({ storybook: art.storybook.rocky }) : loadRockyModel()).then(asset=>{
    if(disposed) {
      if(!asset.storybook) disposeRockyModel(asset);
      return;
    }
    rockyModel=asset;
    for(const actor of rockyActors) {
      actor.rig=asset.storybook ? asset.storybook.createRig() : createRockyRig(asset);
      actor.body.add(actor.rig.model);
      if(lookV2) lookV2.shade(actor.rig.model,{ receive:false });
      actor.body.position.y=0;
      actor.placeholder.visible=false;
      for(const foot of actor.feet) foot.visible=false;
      actor.drink.position.x=.54;
      actor.food.position.x=.55;
      actor.bag.position.set(-.62,.37,.18);
    }
  }).catch(error=>{
    if(!disposed) console.warn('Could not load Rocky’s character model',error);
  });
  const camera=new THREE.PerspectiveCamera(60,1,.055,320);
  // Storybook look (?look=v2): sky-lit environment, soft sun shadows, AO, bloom and a light grade. Off by default.
  const lookV2=art.storybook ? storybook.createLookRenderer({ renderer, city, camera,
    tier: tierFor({ forcedTier: look.forcedTier, coarsePointer: matchMedia('(pointer: coarse)').matches, deviceMemory: navigator.deviceMemory }) }) : null;
  if(lookV2) {
    lookV2.shade(city);
    art.storybook.dress(city, root=>lookV2.shade(root));
  }
  city.add(resident.group);
  visitor.group.position.set(...[district.spawn[0],0,district.spawn[1]]);
  let location=cityLocation(initialWorld?.location) ?? 'relay';
  const [initialX,initialZ]=(placeOf(location) ?? landmarks.relay).stop;
  resident.group.position.set(initialX,.10,initialZ);
  let terrain=null;
  // The town's walking grid takes a moment to build; do it just after the first frame is on screen rather than before.
  requestAnimationFrame(()=>setTimeout(()=>(window.requestIdleCallback ?? (f=>setTimeout(f,30)))(()=>cityLayout().grid,{timeout:1500}),0));
  city.traverse(obj=>{ if(obj.userData.terrain) terrain=obj; });
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const dog=createDog(art,reduced,{onReaction:text=>onDog?.(text)});
  const dogView=new THREE.Vector3();
  let fieldGroup, fieldKey, digKey;
  let dogKey, dogTrip=null, dogWander=null, garden=null, gardenKey=null;
  let travel=null, kennelApproach=null, homeEntry=null, stroll=null, indoorWalk=null;
  let rockyInside=false, rockyDoor=0;
  // Rocky's House: lights go off and a slow Zzz rises over the roof while he sleeps.
  const house=city.userData.home;
  const dark=new THREE.Color('#15131f');
  const houseZ=Array.from({length:3},()=>art.reactionSprite('z'));
  const bedZ=Array.from({length:3},()=>art.reactionSprite('z'));
  city.add(...houseZ);
  // While he composes, a little guitar and a few music notes drift up from Rocky.
  const noteSprites=Array.from({length:3},()=>art.reactionSprite('note'));
  resident.group.add(...noteSprites);
  let bedtime='awake';
  let housePosters=[];
  let windowClock=0;
  // Rocky's Chalk Wall: the board repaints as he draws, and the gallery beside it shows his earlier pictures.
  const wall=city.userData.wall;
  let drawings=[];
  let wallDirty=true;
  let boardKey;
  let wallPainted=-1;
  let wallLive={progress:1,tip:null};
  let sleepClock=0;
  let playedDogBreak=null;
  let nearDog=false;
  let residentMoving=false;

  let worldSlot=initialWorld?.slot;
  let residentState=null;
  let changing=false;
  let activeRoom=null;
  let outdoorPosition=point(visitor.group);
  let outdoorYaw=.12;
  let dogRoom=null, dogDoor=null, dogDoorOpen=0, dogIndoorWalk=null;
  let scene=city;
  let playerRoute=[];
  // After walking to a door or the kennel, turn to look at it.
  let lookAtOnArrival=null;
  // Which character the camera is following: null, 'rocky' or 'ricky'.
  let follow=null;
  let followTime=0;
  let yaw=.095;
  let pitch=.055;
  let near=null;
  let installations=[], nearbyInstallation=null;
  let canTalk=false;
  let nearWall=false, atLake=false, atGarden=false;
  let reported='';
  let width=1;
  let height=1;
  let elapsed=0;
  let last=0;
  let painted=0;
  let frame;
  let gesture=null;
  const input=new Set();
  const air=playerAir();
  let lastLanding=null;
  let excavations=[];
  const visitorSurface=(x,z)=>Math.max(waterLevel,surfaceAt(x,z)-
    excavations.reduce((depth,dig)=>Math.max(depth,excavationDepth(dig,x,z)),0));
  const touchInput=new Set();
  const ndc=new THREE.Vector3();
  const target=new THREE.Vector3();
  const rayHit=new THREE.Vector3();
  const hiddenRay=new THREE.Ray();
  const ray=new THREE.Raycaster();
  const ground=new THREE.Plane(new THREE.Vector3(0,1,0),0);
  let colliders=[];
  // Rocky's own buildings are added to the colliders whenever his city changes.
  function rebuildColliders() {
    colliders=[...Object.entries(landmarks).filter(([,place])=>!place.outdoor),...[...cottagePlaces,...builtPlaces()].map(place=>[place.id,place])].map(([id,place])=>{
      const [left,top,right,bottom]=footprint(place);
      return [id,new THREE.Box3(new THREE.Vector3(left,0,top),new THREE.Vector3(right,place.size[2]+.8,bottom))];
    });
    const [left,top,right,bottom]=footprint(kennel);
    colliders.push(['kennel',new THREE.Box3(new THREE.Vector3(left,0,top),new THREE.Vector3(right,1,bottom))]);
  }
  rebuildColliders();
  let plaque=null;
  let mapExtent=null;
  const map=minimap?.getContext('2d');

  function report() {
    const key=[activeRoom,near,nearbyInstallation,changing,follow,canTalk,nearDog,nearWall,plaque,bedtime,atLake,atGarden,rowTime!==null,air.flying].join('|');
    if(key===reported) return;
    reported=key;
    onContext({room:activeRoom,near,nearbyInstallation,walking:changing,follow:follow==='rocky',followRicky:follow==='ricky',canTalk,nearDog,nearWall,plaque,bedtime,atLake,atGarden,rowing:rowTime!==null,flying:air.flying});
  }
  function resize() {
    width=element.clientWidth || 1;
    height=element.clientHeight || 1;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2.25, 2400 / width, 1600 / height));
    renderer.setSize(width,height,false);
    camera.aspect=width/height;
    camera.fov=camera.aspect < .85 ? 67 : 59;
    camera.updateProjectionMatrix();
  }
  const observer=new ResizeObserver(resize);
  observer.observe(element);
  resize();

  // Preview only: ?cam=x,y,z,lookX,lookY,lookZ pins the camera (used for aerial screenshots). Thins the fog so the whole map reads.
  const pinnedCam=(new URLSearchParams(window.location.search).get('cam') ?? '').split(',').map(Number);
  const camPinned=pinnedCam.length===6 && pinnedCam.every(Number.isFinite);
  if(camPinned) { camera.far=400; camera.updateProjectionMatrix(); }
  // Preview only: ?rockycam=distance,height,yawDegrees frames the camera on Rocky himself (character-art screenshots).
  const rockyCam=(new URLSearchParams(window.location.search).get('rockycam') ?? '').split(',').map(Number);
  const rockyCamOn=rockyCam.length===3 && rockyCam.every(Number.isFinite);
  let eyeY=0;
  function framing() {
    if(rockyCamOn && !activeRoom) {
      const {x,y,z}=resident.group.position, a=rockyCam[2]*Math.PI/180;
      camera.position.set(x+Math.sin(a)*rockyCam[0],y+rockyCam[1],z+Math.cos(a)*rockyCam[0]);
      camera.lookAt(x,y+.7,z);
      camera.updateMatrixWorld();
      return;
    }
    if(camPinned && !activeRoom) {
      camera.position.set(pinnedCam[0],pinnedCam[1],pinnedCam[2]);
      camera.lookAt(pinnedCam[3],pinnedCam[4],pinnedCam[5]);
      camera.updateMatrixWorld();
      return;
    }
    const {x,z}=visitor.group.position;
    const groundY=activeRoom ? 0 : visitorSurface(x,z);
    eyeY=Math.abs(eyeY-groundY)>3 ? groundY : eyeY+(groundY-eyeY)*.25;
    camera.position.set(x,1.50+eyeY+air.height,z);
    const flat=Math.cos(pitch);
    target.set(x+Math.sin(yaw)*flat,camera.position.y+Math.sin(pitch),z-Math.cos(yaw)*flat);
    camera.lookAt(target);
    camera.updateMatrixWorld();
  }

  function pose(actor,moving,pace,dt,resting=false) {
    if(actor.rig) {
      actor.body.position.y=0;
      actor.rig.animate(dt,moving,reduced.matches || resting);
      return;
    }
    const swing=moving && !reduced.matches ? Math.sin(elapsed*pace) : 0;
    actor.body.position.y=Math.abs(swing)*.065;
    actor.feet[0].position.z=.055+swing*.17;
    actor.feet[1].position.z=.055-swing*.17;
    actor.feet[0].rotation.x=swing*.23;
    actor.feet[1].rotation.x=-swing*.23;
  }
  function advance(actor,route,amount,lift) {
    if(!route.length) return false;
    const [x,z]=route[0];
    const {position}=actor.group;
    const dx=x-position.x,dz=z-position.z,len=Math.hypot(dx,dz);
    if(len>.035) {
      const heading=Math.atan2(dx,dz);
      actor.group.rotation.y+=angleDifference(actor.group.rotation.y,heading)*Math.min(1,amount*3.8);
    }
    if(len<=amount) {
      position.set(x,lift,z);
      route.shift();
    } else position.set(position.x+dx/len*amount,lift,position.z+dz/len*amount);
    return true;
  }
  const interior=()=>venueLayout(placeOf(activeRoom));
  const environment=() => activeRoom ? interior() : cityLayout();

  function face(heading,dt) {
    yaw+=angleDifference(yaw,heading)*(reduced.matches ? 1 : 1-Math.exp(-6.5*dt));
    pitch*=Math.exp(-3.5*dt);
  }
  function followRocky(dt) {
    if(follow!=='rocky' || activeRoom) return;
    const from=point(visitor.group);
    const to=point(resident.group);
    followTime-=dt;
    if(rockyInside) {
      const threshold=placeOf(location)?.stop;
      if(threshold && followTime<=0) {
        walkToDoor(location);
        follow='rocky';
        followTime=.42;
      }
      return;
    }
    if(location==='lake' && action()==='row' && age()<270) {
      const pier=landmarks.lake.stop;
      if(distance(from,pier)<.65) {
        playerRoute=[]; lookAtOnArrival=null;
        face(angleTo(from,rowTime===null ? [harbor.x,harbor.z] : to),dt);
      } else if(followTime<=0) playerRoute=pathBetween(from,pier);
      if(followTime<=0) followTime=.42;
      return;
    }
    target.set(to[0],1.48,to[1]);
    if(distance(from,to)<2.21 && !blockedView(target)) {
      playerRoute=[]; lookAtOnArrival=null;
      face(angleTo(from,to),dt);
      return;
    }
    if(followTime>0) return;
    followTime=.42;
    playerRoute=pathBetween(from,to);
  }
  // Find Ricky: walk the visitor to a viewing spot about 3.5 units from the dog and keep him in view.
  // If Ricky is somewhere the visitor can't stand (asleep in his kennel, out on the rowboat), the ring search
  // settles on the nearest open spot. If Rocky stands between the spot and Ricky, a spot off to the side is picked.
  const rickyLos=new THREE.Vector3(), rickyFrom=new THREE.Vector3();
  let rickySpot=null, rickySpotDog=null;
  function losBlocked(fromXZ,toWorld) {
    if(activeRoom) return false;
    rickyFrom.set(fromXZ[0],1.5+surfaceAt(fromXZ[0],fromXZ[1]),fromXZ[1]);
    rickyLos.copy(toWorld).sub(rickyFrom);
    const length=rickyLos.length();
    hiddenRay.set(rickyFrom,rickyLos.normalize());
    return colliders.some(([,bounds])=>{
      const hit=hiddenRay.intersectBox(bounds,rayHit);
      return hit && hit.distanceTo(rickyFrom)<length-.12;
    });
  }
  // Rocky is a boulder about 0.6 units wide; if he sits on the line from the spot to Ricky and is nearer the spot, he hides the dog.
  function rockyHidesDog(from,dogPos) {
    if(activeRoom || !resident.group.visible) return false;
    const r=point(resident.group);
    const vx=dogPos[0]-from[0], vz=dogPos[1]-from[1], len2=vx*vx+vz*vz;
    if(len2<1e-6) return false;
    const t=((r[0]-from[0])*vx+(r[1]-from[1])*vz)/len2;
    if(t<=.05 || t>=.97) return false;
    return Math.hypot(r[0]-(from[0]+vx*t), r[1]-(from[1]+vz*t)) < .8;
  }
  function rickyViewSpot(dogPos,from) {
    const env=environment();
    dog.group.getWorldPosition(dogWorld);
    const dogAim=new THREE.Vector3(dogWorld.x,dogWorld.y+.3,dogWorld.z);
    let best=null, bestScore=Infinity;
    for(const radius of [3.5,3.0,4.1,2.6,4.7]) {
      for(let i=0;i<20;i++) {
        const a=i/20*Math.PI*2;
        const p=[dogPos[0]+Math.sin(a)*radius,dogPos[1]-Math.cos(a)*radius];
        if(!walkable(p,env.bounds,env.blocks)) continue;
        let score=distance(from,p)+Math.abs(radius-3.5)*2;
        if(rockyHidesDog(p,dogPos)) score+=9;
        if(losBlocked(p,dogAim)) score+=12;
        if(score<bestScore) {
          if(distance(from,p)>.08 && !pathBetween(from,p,env).length) continue;
          bestScore=score; best=p;
        }
      }
    }
    return best;
  }
  function aimAtRicky(from,to,dt) {
    face(angleTo(from,to),dt);
    const eye=camera.position.y;
    dog.group.getWorldPosition(dogWorld);
    const aim=dogWorld.y+.45;
    // Gentle downward tilt: from ~3.5 units away the dog sits in the lower-middle of the frame without diving at the ground.
    const desired=THREE.MathUtils.clamp(Math.atan2(aim-eye,Math.max(distance(from,to),.6))*.6,-.26,.1);
    pitch+=(desired-pitch)*(reduced.matches ? 1 : 1-Math.exp(-4*dt));
  }
  const dogWorld=new THREE.Vector3();
  function followRicky(dt) {
    if(follow!=='ricky') { rickySpot=null; return; }
    if(dogRoom && dogRoom!==activeRoom) {
      if(activeRoom) exit();
      if(followTime<=0) {
        walkToDoor(dogRoom);
        follow='ricky';
        followTime=.7;
      }
      followTime-=dt;
      return;
    }
    if(dog.group.parent!==scene) {
      if(activeRoom) exit();
      return;
    }
    const from=point(visitor.group);
    const to=[dog.group.position.x,dog.group.position.z];
    followTime-=dt;
    const dogMoved=!rickySpotDog || distance(rickySpotDog,to)>.7;
    if(!rickySpot || dogMoved || (followTime<=0 && (rockyHidesDog(from,to) && distance(from,rickySpot)<.6))) {
      rickySpot=rickyViewSpot(to,from);
      rickySpotDog=[to[0],to[1]];
    }
    if(!rickySpot) return;
    const arrived=distance(from,rickySpot)<.45;
    if(arrived) {
      playerRoute=[]; lookAtOnArrival=null;
      aimAtRicky(from,to,dt);
      followTime=Math.max(followTime,0);
      return;
    }
    if(followTime>0 && playerRoute.length) return;
    followTime=.42;
    playerRoute=pathBetween(from,rickySpot,environment());
  }

  function useDoor(from,to) {
    if(activeRoom) {
      if(crossesDoor(from,to,interior().exit,[0,-1])) {
        exit(true);
        return true;
      }
      return false;
    }
    for(const id of city.userData.doorways.keys()) {
      const place=placeOf(id);
      if(place && place.enter!==false && crossesDoor(from,to,streetPortal(place),place.front)) {
        enter(id,true);
        return true;
      }
    }
    return false;
  }
  function walkToDoor(id) {
    const place=placeOf(id);
    const approach=streetPortal(place,.95), threshold=streetPortal(place,.65);
    moveTo(approach,place.center);
    if(playerRoute.length || distance(point(visitor.group),approach)<.25) {
      playerRoute.push(threshold);
      return true;
    }
    return false;
  }
  function movePlayer(dt) {
    const directions=new Set([...input,...touchInput]);
    const across=Number(directions.has('right'))-Number(directions.has('left'));
    const forward=Number(directions.has('up'))-Number(directions.has('down'));
    const turn=Number(directions.has('turnRight'))-Number(directions.has('turnLeft'));
    if(turn) {
      follow=null;
      playerRoute=[]; lookAtOnArrival=null;
      yaw+=turn*dt*1.85;
    }
    if (rowTime === null) stepAir(air, dt, Number(input.has('climb')) - Number(input.has('descend')));
    if (air.flying) {
      const {position}=visitor.group;
      const {bounds,blocks}=environment();
      const speed=dt*12/Math.max(1,Math.hypot(across,forward));
      const dx=(Math.sin(yaw)*forward+Math.cos(yaw)*across)*speed;
      const dz=(-Math.cos(yaw)*forward+Math.sin(yaw)*across)*speed;
      const move=(x,z)=>{
        if (walkable([x,z],bounds,blocks)) {
          lastLanding=[x,z];
          return true;
        }
        return air.height>=8 && x>mapBounds[0] && x<mapBounds[2] && z>mapBounds[1] && z<mapBounds[3] && !colliders.some(([,box])=>
          x>=box.min.x && x<=box.max.x && z>=box.min.z && z<=box.max.z &&
          air.height+visitorSurface(x,z)<box.max.y+.5);
      };
      if (move(position.x+dx,position.z)) position.x+=dx;
      if (move(position.x,position.z+dz)) position.z+=dz;
      return;
    }
    if(!across && !forward) {
      followRocky(dt);
      followRicky(dt);
      if(playerRoute.length) {
        face(angleTo(point(visitor.group),playerRoute[0]),dt);
        const from=point(visitor.group);
        advance(visitor,playerRoute,dt*3.85,0);
        useDoor(from,point(visitor.group));
      } else if(lookAtOnArrival) {
        const heading=angleTo(point(visitor.group),lookAtOnArrival);
        face(heading,dt);
        if(Math.abs(angleDifference(yaw,heading))<.02) lookAtOnArrival=null;
      }
      return;
    }
    follow=null;
    playerRoute=[]; lookAtOnArrival=null;
    const {bounds,blocks}=environment();
    const scale=dt*3.9/Math.hypot(across,forward);
    const dx=(Math.sin(yaw)*forward+Math.cos(yaw)*across)*scale;
    const dz=(-Math.cos(yaw)*forward+Math.sin(yaw)*across)*scale;
    const {position}=visitor.group;
    if(useDoor([position.x,position.z],[position.x+dx,position.z+dz])) return;
    if(walkable([position.x+dx,position.z],bounds,blocks)) position.x+=dx;
    if(walkable([position.x,position.z+dz],bounds,blocks)) position.z+=dz;
  }
  const action=()=>residentState?.experience?.action;
  const age=()=>worldSeconds(worldSlot);
  function applyPosition(actor, frame, lift) {
    actor.group.position.set(frame.point[0],lift,frame.point[1]);
    if(frame.heading!==null) actor.group.rotation.y=frame.heading;
    return frame.moving;
  }
  function prepareRoutes() {
    const place=placeOf(location) ?? landmarks.relay;
    const target=residentState?.experience?.site ?? place.stop;
    const journey=residentState?.journey;
    const previous=placeOf(journey?.from);
    const layout=cityLayout();
    const routeStart=journey?.fromSite ?? (previous && !residentState?.life?.selfDirected && Number.isFinite(journey?.fromSlot) && journey.fromAction!=='sleep' && !reduced.matches
      ? nearbyPoint(previous.stop,journey.fromSlot,layout) : previous?.stop ?? target);
    travel=timedPath(routeStart,[target],2.4);
    if(action()==='sleep') {
      kennelApproach=timedPath(routeStart,[kennel.visit],2.4);
      homeEntry=timedPath(kennel.visit,[landmarks.home.stop],1.65);
    }
    stroll=timedPath(target,[nearbyPoint(target,worldSlot,layout)],1.63);
    const room=venueLayout(place);
    indoorWalk=timedPath(room.door,[action()==='wishDesk' ? [2.2,-.92] : room.station],1.72,room);
  }
  function lightsOut(on, instant) {
    resident.group.visible=!on;
    if(on) sleepClock=instant ? 2 : 0;
    else {
      const threshold=doorwayAt(landmarks.home);
      resident.group.position.set(threshold[0],.1,threshold[1]);
      if(house) house.lights.color.copy(house.color);
      for(const z of houseZ) z.visible=false;
    }
  }
  function paintHousePosters() {
    const surfaces=rooms.get('home')?.userData?.posters;
    if(!surfaces) return;
    surfaces.forEach((surface,i)=>{
      const kept=i===0 && drawings.find(item=>item.slot!==(worldSlot ?? -1));
      if(kept) paintGallery(surface.canvas,[kept],true);
      else paintPoster(surface.canvas,housePosters[i] ?? null);
      surface.texture.needsUpdate=true;
    });
  }
  function paintHouseWindow(force) {
    const surface=rooms.get('home')?.userData?.window;
    if(!surface || (activeRoom!=='home' && !force)) return;
    paintKennelWindow(surface.canvas,{asleep:bedtime==='inside' || dog.asleep,time:elapsed});
    surface.texture.needsUpdate=true;
  }
  // Both transitions are projected from the visit clock, including when the page opens mid-transition.
  function updateBedtime(seconds) {
    const sleepy=action()==='sleep';
    if(!sleepy) {
      if(bedtime==='inside') { lightsOut(false); dog.wake(); }
      bedtime='awake';
      return;
    }
    const next=seconds<24 ? 'toKennel' : seconds<35 ? 'tuckingIn' : seconds<55 ? 'entering' : 'inside';
    if(next==='tuckingIn' || next==='entering' || next==='inside') dog.sleep(kennel,{already:true});
    if(next==='inside' && bedtime!=='inside') lightsOut(true,true);
    bedtime=next;
    if(bedtime!=='inside') return;
    if(house) house.lights.color.lerpColors(house.color,dark,Math.min(1,(seconds-55)/1.2));
    sleepClock=seconds-55;
    const [hx,hz]=landmarks.home.center;
    for(const [i,z] of houseZ.entries()) {
      const t=(sleepClock*.3+i/houseZ.length)%1;
      z.visible=true;
      z.position.set(hx-.2+t*.6,landmarks.home.size[2]+1.5+t*1.2,hz+landmarks.home.front[1]*.4);
      z.material.opacity=reduced.matches ? .85 : Math.sin(t*Math.PI);
      z.scale.setScalar(.25+t*.2);
    }
  }
  function updateCare(seconds,moving) {
    const kind=action();
    if(!['feed','pet','treat'].includes(kind) || moving || bedtime!=='awake' || dog.busy || dog.asleep ||
        playedDogBreak===worldSlot || activityPhase(kind,seconds)===null || distance(dog.point(),point(resident.group))>=3) return;
    const elapsed=seconds-52;
    if(elapsed>=(kind==='feed' ? 4 : 2.4)) return;
    const options={quiet:true,elapsed};
    if(kind==='feed') dog.fed(point(resident.group),options);
    else dog.react(kind,point(resident.group),options);
    playedDogBreak=worldSlot;
  }
  const drawingNow=()=>action()==='draw' && location==='wall' && bedtime==='awake';
  // Keeps the board in step with the clock of the visit it belongs to, so every visitor sees the same stroke at the same moment.
  function updateWall() {
    if(!wall) return;
    const working=drawingNow();
    const current=wallDrawing(drawings,worldSlot,working);
    const live=working && !!current;
    const progress=live ? drawingProgress(current.slot) : 1;
    const key=[working,current?.slot,progress===1].join(':');
    wallLive.progress=progress;
    const [vx,vz]=point(visitor.group);
    const close=!activeRoom && distance([vx,vz],landmarks.wall.center)<26;
    if(!wallDirty && key===boardKey && !(live && progress<1 && close && elapsed-wallPainted>.14)) return;
    boardKey=key;
    wallPainted=elapsed;
    if(wallDirty) paintGallery(wall.gallery.canvas,wallGallery(drawings));
    paintBoard(wall.board.canvas,current,progress,{time:elapsed,
      ...(working ? {waiting:"Rocky is working out a new piece."} : {})});
    wallLive.tip=current && progress<1 ? revealStrokes(current.strokes,progress).tip : null;
    wall.board.texture.needsUpdate=true;
    if(wallDirty) wall.gallery.texture.needsUpdate=true;
    wallDirty=false;
  }
  // While he draws, Rocky stands at the board with chalk in hand and slides along beside the pen as the picture grows.
  function updateDrawing(dt,moving) {
    const working=drawingNow() && !changing && wallLive.progress<1;
    resident.chalk.visible=working && !reduced.matches;
    if(!working) { resident.body.rotation.x=0; return false; }
    const [from,to]=wallLayout.rockyRange;
    const along=wallLive.tip ? wallLive.tip[0]/100 : wallLive.progress;
    const goal=from+(to-from)*Math.min(1,Math.max(0,along));
    if(!moving) resident.group.position.set(goal,.10,wallLayout.rockyZ);
    if(!moving) {
      // Turn square to the wall and scribble.
      resident.group.rotation.y+=angleDifference(resident.group.rotation.y,0)*Math.min(1,dt*6);
      const stroke=reduced.matches ? 0 : Math.sin(elapsed*7);
      resident.chalk.position.set(.44+stroke*.07,.78+Math.sin(elapsed*5.3)*.06,.2);
      resident.body.rotation.x=Math.abs(stroke)*.035;
    }
    return true;
  }
  // Composing: a tune from this visit's score is in the Studio. He strums while he is awake and the visit's tune is his latest.
  function updateComposing() {
    const playing=!!residentState?.experience?.composing && bedtime==='awake' && activityPhase('compose',age())!==null;
    resident.guitar.visible=playing;
    for(const [i,note] of noteSprites.entries()) {
      note.visible=playing;
      if(!playing) continue;
      const t=reduced.matches ? (i+1)/4 : (elapsed*.35+i/noteSprites.length)%1;
      note.position.set(.3+Math.sin(t*6+i*2)*.28,1.75+t*.9,.25);
      note.material.opacity=Math.sin(t*Math.PI);
      note.scale.setScalar(.28+t*.12);
    }
  }
  function row(dt,progress) {
    rowTime=progress;
    resident.group.visible=true;
    const strokeTime=age();
    const sailing=residentState?.experience?.sailing && ship;
    const vessel=sailing ? ship : boat;
    const track=sailing ? sailingCourse : course;
    track.getPointAt(progress,vessel.group.position);
    track.getTangentAt(progress,heading);
    vessel.group.rotation.y=Math.atan2(heading.x,heading.z);
    vessel.group.position.y+=reduced.matches ? 0 : Math.sin(elapsed*2.1)*.028;
    const stroke=sailing || reduced.matches ? 0 : Math.sin(strokeTime*4.8);
    vessel.oars.forEach((oar,i)=>{
      oar.rotation.y=(i===0 ? -1 : 1)*stroke*.59;
      oar.rotation.z=(i===0 ? -1 : 1)*(reduced.matches ? 0 : Math.cos(strokeTime*4.8)*.13);
    });
    vessel.group.updateMatrixWorld();
    resident.group.position.copy(vessel.group.localToWorld(lakeSeat.set(0,.22,-.40)));
    resident.group.rotation.y=vessel.group.rotation.y+Math.PI;
    pose(resident,false,0,dt);
    resident.body.position.y=-.17+stroke*.03;
    resident.body.rotation.x=stroke*.12;
    showActivity(resident,false);
    if(sailing) {
      resident.body.position.y=.06;
    } else if(resident.rig) {
      resident.rig.arms.forEach((arm,i)=>{
        arm.rotation.set(-1.28+stroke*.38,(i===0 ? -1 : 1)*stroke*.42,0);
      });
    } else {
      resident.rowingArms.forEach((arm,i)=>{
        arm.visible=true;
        arm.rotation.y=(i===0 ? -1 : 1)*stroke*.53;
        arm.rotation.x=stroke*.16;
      });
    }
    indoorRocky.group.visible=false;
    if(dogAgenda(residentState?.life?.dog,worldSlot)?.mode==='together') {
      dog.attach(city,resident);
      dog.ride(vessel.group.localToWorld(lakeSeat.set(0,.26,.52)),vessel.group.rotation.y);
    }
  }
  function endRow() {
    if(rowTime===null) return;
    rowTime=null;
    resident.body.rotation.x=0;
    resident.rowingArms.forEach(arm=>{arm.visible=false;});
    boat.group.position.copy(harbor);
    boat.group.rotation.y=Math.PI/2;
    for(const oar of boat.oars) oar.rotation.set(0,0,0);
    if(ship?.rig.visible) { ship.group.position.copy(harbor); ship.group.rotation.y=Math.PI/2; }
  }
  // Preview only (?preview=lookout): Rocky stands at the lookout bench whatever the simulation is doing.
  const previewLookout=new URLSearchParams(window.location.search).get('preview')==='lookout';
  function updateResident(dt) {
    const seconds=age();
    const kind=action();
    const sleepTime=residentState?.journey?.continuingSleep ? seconds+600 : seconds;
    updateBedtime(sleepTime);
    rockyInside=false;
    rockyDoor=kind==='sleep' && sleepTime>=50 && sleepTime<55 ? Math.min(1,(sleepTime-50)*2) : 0;
    const voyage=action()==='row' ? activityPhase('row',seconds) : null;
    if(location==='lake' && voyage!==null) {
      changing=residentMoving=false;
      row(dt,voyage);
      return;
    }
    endRow();
    if(!travel) prepareRoutes();
    const travelTime=reduced.matches ? travel.duration : seconds;
    const traveling=kind==='sleep'
      ? (sleepTime<35 ? pathAt(kennelApproach,Math.min(sleepTime/24,1)*kennelApproach.duration) : pathAt(homeEntry,(sleepTime-35)/16*homeEntry.duration))
      : pathAt(travel,travelTime);
    changing=traveling.moving;
    const taskEnd=kind==='study' ? STUDY_END : kind==='draw' ? (DRAW_START_MS+DRAW_MS)/1000 : activityWindows[kind]?.[1] ?? 65;
    const place=placeOf(location);
    const visiting=place && !residentState?.experience?.site && place.enter!==false && city.userData.doorways.has(location) && !['sleep','feed','pet','treat','craftWard','wishInspect','cafeFlyer'].includes(kind);
    const doorway=visiting ? entryPhase(seconds,travel.duration,taskEnd) : null;
    const strollStart=Math.max(travel.duration+25,taskEnd+13);
    let ambient=residentState?.life?.selfDirected || reduced.matches || kind==='sleep' || seconds<strollStart || changing ? traveling : pathAt(stroll,seconds-strollStart);
    if(kind==='sleep' && sleepTime>=51 && sleepTime<55) {
      const target=doorwayAt(landmarks.home);
      const start=landmarks.home.stop;
      ambient={point:start.map((value,i)=>value+(target[i]-value)*(sleepTime-51)/4),heading:angleTo(start,target),moving:true};
    }
    if(doorway) {
      rockyInside=doorway.inside;
      rockyDoor=doorway.open;
      if(doorway.progress>0) {
        const threshold=doorwayAt(place);
        const through=doorway.progress;
        ambient={point:place.stop.map((value,i)=>value+(threshold[i]-value)*through),
          heading:doorway.entering ? angleTo(place.stop,threshold) : angleTo(threshold,place.stop),moving:!rockyInside};
      }
    }
    resident.group.visible=bedtime!=='inside' && !rockyInside;
    const moving=applyPosition(resident,ambient,.10);
    updateCare(seconds,moving);
    updateDrawing(dt,moving);
    updateComposing();
    pose(resident,moving,9,dt);
    showActivity(resident,moving);
    if(!moving && action()==='talkDog' && activityPhase('talkDog',seconds)!==null && distance(dog.point(),point(resident.group))<3) {
      const [x,z]=point(resident.group),[dx,dz]=dog.point();
      resident.group.rotation.y+=angleDifference(resident.group.rotation.y,Math.atan2(dx-x,dz-z))*Math.min(1,dt*3);
      if(resident.rig && !reduced.matches) resident.rig.arms[1].rotation.x=-.53+.15*Math.sin(elapsed*3.1);
    }
    if(!moving && resident.rig && action()==='garden' && activityPhase('garden',seconds)!==null && !reduced.matches) {
      resident.rig.arms[0].rotation.x=-.70+.22*Math.sin(elapsed*3.5);
    }
    residentMoving=moving;
    // At the lookout he stands just in front of the bench (his usual lookout stop, on the platform) and looks out over the town.
    const sitting=previewLookout || (!moving && location==='lookout' && action()==='lookout' && activityPhase('lookout',seconds)!==null && bedtime==='awake');
    if(sitting) {
      resident.group.position.set(lookoutSpot.stop[0],.10,lookoutSpot.stop[1]);
      resident.group.rotation.y+=angleDifference(resident.group.rotation.y,lookoutSpot.rotation)*Math.min(1,dt*5);
    }
    const inBed=activeRoom==='home' && bedtime==='inside';
    if(inBed) {
      const [bx,bz]=homeInterior.bed;
      indoorRocky.group.visible=true;
      indoorRocky.group.position.set(bx,.34,bz);
      indoorRocky.group.rotation.set(Math.PI/2,0,Math.PI/2);
      pose(indoorRocky,false,0,dt,true);
      indoorRocky.body.rotation.x=0;
      indoorRocky.chalk.visible=false;
      indoorRocky.bag.visible=false;
      indoorRocky.drink.visible=false;
      indoorRocky.food.visible=false;
      for(const [i,z] of bedZ.entries()) {
        const t=(sleepClock*.35+i/bedZ.length)%1;
        z.visible=true;
        z.position.set(bx+.15+t*.45,1.15+t*.7,bz);
        z.material.opacity=reduced.matches ? .85 : Math.sin(t*Math.PI);
        z.scale.setScalar(.2+t*.16);
      }
      residentMoving=false;
    } else {
      for(const z of bedZ) z.visible=false;
      indoorRocky.group.rotation.set(0,indoorRocky.group.rotation.y,0);
      indoorRocky.group.visible=activeRoom===location && rockyInside && bedtime==='awake';
      if(indoorRocky.group.visible) {
        const leaving=doorway.untilExit<indoorWalk.duration && !reduced.matches;
        const frame=pathAt(indoorWalk,reduced.matches ? indoorWalk.duration : leaving ? doorway.untilExit : doorway.at);
        if(leaving && frame.heading!==null) frame.heading+=Math.PI;
        const walking=applyPosition(indoorRocky,frame,.056);
        pose(indoorRocky,walking,8,dt);
        showActivity(indoorRocky,walking);
        residentMoving=walking;
      }
    }
    if(activeRoom==='home' && elapsed-windowClock>.16) { windowClock=elapsed; paintHouseWindow(); }
  }
  // Ricky has his own plans and only joins Rocky during a shared activity.
  let fetchPaths=[];
  let ballGrip=0;
  const mouthPosition=new THREE.Vector3();
  function playFetch(chosen) {
    const round=fetchRound(chosen.seconds,dogTrip.duration,chosen.target ?? 0,fetchPark.targets.length);
    if(!round) return pathAt(dogTrip,chosen.seconds);
    const target=fetchPark.targets[round.target];
    const {chase,returning}=fetchPaths[round.target];
    const {time}=round;
    const stage=fetchStage(time,chase.duration,returning.duration);
    const flight=Math.min(1,time/fetchFlightSeconds);
    const ground=surfaceAt(...target)+.125;
    const bounce=Math.max(0,1-(time-fetchFlightSeconds)/.38);
    const hop=flight===1 ? Math.sin(Math.PI*bounce)*.19 : Math.sin(Math.PI*flight)*.97;
    fetchBall.position.set(THREE.MathUtils.lerp(launchBall.x,target[0],flight),
      THREE.MathUtils.lerp(launchBall.y,ground,flight)+(reduced.matches ? 0 : hop),
      THREE.MathUtils.lerp(launchBall.z,target[1],flight));
    fetchBall.userData.launchLamp.visible=time<.36;
    const caught=fetchReturns(chosen.returns,round.round);
    if(stage.mode==='chase') return pathAt(chase,stage.seconds);
    if(stage.mode==='pickup') {
      ballGrip=caught ? stage.seconds : 0;
      return pathAt(chase,chase.duration);
    }
    if(stage.mode==='return') {
      ballGrip=caught ? 1 : 0;
      return pathAt(returning,stage.seconds);
    }
    if(caught) {
      const x=fetchPark.start[0]-.43, z=fetchPark.start[1];
      fetchBall.position.set(x,surfaceAt(x,z)+.125,z);
      ballGrip=1-stage.seconds;
    }
    return pathAt(returning,returning.duration);
  }

  const indoorsGround=()=>0;
  function updateDog(dt) {
    fetchBall.position.copy(launchBall);
    fetchBall.userData.launchLamp.visible=false;
    ballGrip=0;
    dogRoom=null; dogDoor=null; dogDoorOpen=0; dog.group.visible=true;
    const chosen=dogAgenda(residentState?.life?.dog,worldSlot);
    if(rowTime!==null && chosen?.mode==='together') { nearDog=false; return; }
    const own=chosen && chosen.mode!=='together' && bedtime==='awake';
    const roomPlace=own && chosen.inside ? placeOf(chosen.location) : null;
    let inside=!own && activeRoom && indoorRocky.group.visible && bedtime==='awake';
    if(own) {
      const key=[worldSlot,chosen.at,chosen.location,chosen.from].join(':');
      if(key!==dogKey) {
        dogKey=key;
        const target=chosen.point ?? roomPlace?.stop ?? dogStops[chosen.location] ?? placeOf(chosen.location)?.stop ?? dogStops.relay;
        const start=dogStops[chosen.from] ?? placeOf(chosen.from)?.stop ?? target;
        dogTrip=timedPath(start,[target],2.05);
        if(chosen.mode==='fetch') {
          fetchPaths=fetchPark.targets.map(ballSpot=>{
            const distance=Math.hypot(ballSpot[0]-target[0],ballSpot[1]-target[1]);
            const catchAt=ballSpot.map((value,i)=>value+(target[i]-value)*.43/distance);
            return {chase:timedPath(target,[catchAt],3),returning:timedPath(catchAt,[target],1.8)};
          });
        }
        if(roomPlace) {
          const room=venueLayout(roomPlace);
          dogIndoorWalk=timedPath(room.door,[room.station],1.35,room);
        }
        const [x,z]=target;
        const layout=cityLayout();
        const spot=nearbyPoint([x,z],worldSlot+chosen.at,layout,2.4);
        dogWander=timedPath(target,[spot],chosen.mode==='play' ? 2.8 : 1.16);
      }
      const trip=pathAt(dogTrip,chosen.seconds);
      const roaming=chosen.seconds>=dogTrip.duration && ['play','explore','sniff'].includes(chosen.mode);
      let frame=chosen.mode==='fetch' ? playFetch(chosen) : roaming && !reduced.matches ? pathAt(dogWander,chosen.seconds-dogTrip.duration-3) : trip;
      if(roomPlace) {
        const place=roomPlace;
        const portal=entryPhase(chosen.seconds,dogTrip.duration,480);
        dogDoor=chosen.location;
        dogDoorOpen=portal.open;
        dogRoom=portal.inside ? chosen.location : null;
        if(dogRoom) {
          inside=activeRoom===dogRoom;
          dog.group.visible=inside;
          if(inside) {
            const leaving=portal.untilExit<dogIndoorWalk.duration && !reduced.matches;
            frame=pathAt(dogIndoorWalk,reduced.matches ? dogIndoorWalk.duration : leaving ? portal.untilExit : portal.at);
            if(leaving && frame.heading!==null) frame.heading+=Math.PI;
          }
        } else if(portal.progress>0) {
          const threshold=doorwayAt(place);
          frame={point:place.stop.map((value,i)=>value+(threshold[i]-value)*portal.progress),
            heading:portal.entering ? angleTo(place.stop,threshold) : angleTo(threshold,place.stop),moving:true};
        } else frame=trip;
      }
      dog.attach(inside ? scene : city,inside ? indoorRocky : resident);
      if(chosen.mode==='stash') {
        if(frame.moving) {
          const [x,z]=frame.point;
          fetchBall.position.set(x+Math.sin(frame.heading ?? 0)*.23,surfaceAt(x,z)+.23,z+Math.cos(frame.heading ?? 0)*.23);
        } else fetchBall.position.set(9.9,.13,-16.5);
      }
      const digging=chosen.mode==='dig' && chosen.seconds>=dogTrip.duration && chosen.seconds<dogTrip.duration+6;
      if(chosen.mode==='dig' && chosen.seconds>=dogTrip.duration+6 && displayedDig!==worldSlot) {
        displayedDig=worldSlot;
        if(syncFieldDisplay(residentState,worldSlot,true)) atmosphere.refresh();
      }
      const pose=chosen.mode==='dig' && !digging ? 'watch' : chosen.mode;
      dog.update(dt,elapsed,frame.moving,activeRoom && !inside ? null : point(visitor.group),frame,inside && roomPlace ? 'watch' : pose,inside ? indoorsGround : surfaceAt,inside ? .05 : 0);
      if(ballGrip>0) {
        dog.mouthPoint(mouthPosition);
        mouthPosition.y+=surfaceAt(dog.group.position.x,dog.group.position.z);
        fetchBall.position.lerp(mouthPosition,ballGrip);
      }
    } else {
      dogKey=null;
      if(chosen?.mode==='together' && rockyInside) {
        dogRoom=location;
        dog.group.visible=!!inside;
      }
      dog.attach(inside ? scene : city,inside ? indoorRocky : resident);
      const lead=inside ? indoorRocky : resident;
      const [x,z]=point(lead.group);
      const direction=lead.group.rotation.y;
      // The storybook Rocky is a chunky boulder, so his Ricky tags along a little further back and out to the side.
      const back=dog.ricky ? 1.3 : .82, side=dog.ricky ? .65 : .35;
      const behind=[x-Math.sin(direction)*back+side,z-Math.cos(direction)*back];
      const layout=inside ? interior() : cityLayout();
      // If the spot behind him is blocked (Rocky against a wall), try beside and in front before standing inside him.
      const options=dog.ricky ? [behind,[x+.95,z+.2],[x-.95,z+.2],[x+.4,z+1.1],[x-.4,z+1.1],[x+.95,z-.8]] : [behind];
      const free=options.find(spot=>walkable(spot,layout.bounds,layout.blocks,.18));
      const follower={point:free ?? [x,z],heading:direction,moving:residentMoving};
      dog.update(dt,elapsed,residentMoving,activeRoom && !inside ? null : point(visitor.group),bedtime==='inside' ? null : follower,undefined,inside ? indoorsGround : surfaceAt,inside ? .05 : 0);
    }
    nearDog=false;
    if((activeRoom && !inside) || !dog.group.visible) return;
    const spot=dog.point();
    if(distance(point(visitor.group),spot)>2.1) return;
    dogView.set(spot[0],.3,spot[1]);
    if(!activeRoom && blockedView(dogView)) return;
    dogView.project(camera);
    nearDog=dogView.z>-1 && dogView.z<1 && Math.abs(dogView.x)<.95 && Math.abs(dogView.y)<.95;
  }
  // Feeding and treats come out of the same kibble and treat stock Rocky buys at the supermarket.
  function treatDog(kind) {
    if(!nearDog) return false;
    clear();
    const from=point(visitor.group);
    if(kind!=='pet' && !dog.asleep) {
      const reason=onDogFood?.(kind);
      if(reason) return dog.refuse(reason==='empty' && kind==='treat' ? 'emptyTreat' : reason,from);
    }
    const result=dog.react(kind,from);
    if(result===kind && kind!=='pet') onDogFed?.(kind);
    return !!result;
  }
  function showActivity(actor,moving) {
    const action=residentState?.experience?.action;
    const occurring=activityPhase(action,age())!==null;
    actor.bag.visible=(action==='shop' && age()<120) || (action==='feed' && age()<52);
    actor.drink.visible=occurring && !moving && ['beer','coffee','water'].includes(action);
    actor.food.visible=occurring && !moving && ['soup','burger'].includes(action);
    if (actor.drink.visible) {
      const sip=age()%8;
      actor.drink.position.y=.60+(sip<1.8 && !reduced.matches ? Math.sin(sip/1.8*Math.PI)*.24 : 0);
    }
    if(actor.rig && !reduced.matches) {
      const [left,right]=actor.rig.arms;
      if(actor.bag.visible) left.rotation.x=-.55;
      if(actor.chalk.visible) right.rotation.x=-1.58+Math.sin(elapsed*7)*.23;
      else if(action==='craftWard' && occurring && !moving) right.rotation.x=-1.15+Math.sin(elapsed*4)*.19;
      else if(actor.drink.visible) right.rotation.x=-1.06-(actor.drink.position.y-.60)*2;
      else if(actor.food.visible) right.rotation.x=-1.02;
      else if(actor.guitar.visible && !moving) right.rotation.x=-1.27+Math.sin(elapsed*8)*.16;
    }
  }
  function blockedView(position) {
    target.copy(position).sub(camera.position);
    const length=target.length();
    hiddenRay.set(camera.position,target.normalize());
    return colliders.some(([,bounds])=>{
      const hit=hiddenRay.intersectBox(bounds,rayHit);
      return hit && hit.distanceTo(camera.position)<length-.12;
    });
  }
  function visibleResident() {
    const actor=activeRoom ? indoorRocky : resident;
    if(!actor.group.visible) return null;
    actor.group.getWorldPosition(ndc);
    // The bubble's anchor: the top of his head, with a hair of room so it sits just above it.
    ndc.y+=actor.rig ? actor.rig.height*actor.group.scale.y-.06 : 1.3;
    if(!activeRoom && blockedView(ndc)) return null;
    ndc.project(camera);
    return ndc.z>-1 && ndc.z<1 && Math.abs(ndc.x)<.94 && Math.abs(ndc.y)<.91 ? actor : null;
  }

  // Status bubbles fade out as they get far away so they never shout from across the ward.
  function pinFade(object) {
    object.getWorldPosition(pinSpot);
    return Math.max(0,Math.min(1,1.9-pinSpot.distanceTo(camera.position)/11)).toFixed(2);
  }
  const pinSpot=new THREE.Vector3(), dogSpot=new THREE.Vector3();
  function shown(object) {
    for(let node=object; node; node=node.parent) if(!node.visible) return false;
    return !!object.parent;
  }
  // Ricky's bubble hangs just above his back, only while he's actually in view and not behind a wall.
  function placeRickyPin() {
    const visible=shown(dog.group);
    if(visible) {
      dog.group.getWorldPosition(dogSpot);
      dogSpot.y+=.78;
    }
    const clear=visible && (activeRoom || !blockedView(dogSpot));
    if(clear) {
      const fade=pinFade(dog.group);
      dogSpot.project(camera);
      if(dogSpot.z>-1 && dogSpot.z<1 && Math.abs(dogSpot.x)<.96 && Math.abs(dogSpot.y)<.94) {
        rickyPin.hidden=false;
        rickyPin.style.transform=`translate3d(${(dogSpot.x+1)*width/2}px,${(1-dogSpot.y)*height/2}px,0) translate(-50%,-100%)`;
        rickyPin.style.opacity=fade;
        return;
      }
    }
    rickyPin.hidden=true;
  }

  // The minimap: the whole town drawn once onto an offscreen canvas (ground, water, roads, buildings), then the
  // walkers dotted on top every repaint.
  let mapBase=null;
  function paintMap() {
    if(!map || activeRoom) return;
    const {width:w,height:h}=minimap;
    const [ml,mt,mr,mb]=mapBounds;
    const margin=4;
    const scale=Math.min((w-2*margin)/(mr-ml),(h-2*margin)/(mb-mt));
    const ox=(mr+ml)/2, oz=(mb+mt)/2;
    const x=v=>w/2+(v-ox)*scale;
    const y=v=>h/2+(v-oz)*scale;
    if(!mapBase || mapBase.width!==w || mapBase.height!==h || mapExtent===null) {
      mapExtent=true;
      mapBase=Object.assign(document.createElement('canvas'),{width:w,height:h});
      const g=mapBase.getContext('2d');
      g.fillStyle='#141725'; g.fillRect(0,0,w,h);
      g.fillStyle='#1d3a2c'; g.fillRect(x(ml),y(mt),(mr-ml)*scale,(mb-mt)*scale);
      // The hill as a few soft contour rings.
      g.strokeStyle='#2c5a40';
      for(const r of [12,8,4]) { g.beginPath(); g.arc(x(-30),y(-38),r*scale,0,Math.PI*2); g.stroke(); }
      g.fillStyle='#2b2f45'; g.fillRect(x(_downtown[0]+6.4),y(_downtown[1]+2.2),(_downtown[2]-_downtown[0]-9.6)*scale,(_downtown[3]-_downtown[1]-3.5)*scale);
      g.fillStyle='#2f6f8c';
      g.beginPath(); g.arc(x(lakeShape.center[0]),y(lakeShape.center[1]),lakeShape.radius*scale,0,Math.PI*2); g.fill();
      if(inletOpen) { g.beginPath(); g.arc(x(lakeInlet.center[0]),y(lakeInlet.center[1]),lakeInlet.radius*scale,0,Math.PI*2); g.fill(); }
      g.beginPath(); g.arc(x(pond.center[0]),y(pond.center[1]),pond.radius*scale,0,Math.PI*2); g.fill();
      g.strokeStyle='#2f6f8c'; g.lineCap='round'; g.lineJoin='round';
      for(const river of waterways) {
        g.lineWidth=river.width*scale;
        g.beginPath(); river.line.forEach(([px,pz],i)=>i ? g.lineTo(x(px),y(pz)) : g.moveTo(x(px),y(pz))); g.stroke();
      }
      const roadStyle={road:['#4a4f6c',1],lane:['#474a63',1],path:['#6b6476',.8],trail:['#7a6a55',.8]};
      for(const road of roads) {
        const [color,k]=roadStyle[road.kind];
        g.strokeStyle=color; g.lineWidth=Math.max(1,road.width*scale*k);
        g.beginPath(); road.line.forEach(([px,pz],i)=>i ? g.lineTo(x(px),y(pz)) : g.moveTo(x(px),y(pz)));
        if(road.loop) g.closePath();
        g.stroke();
      }
      g.fillStyle='#8a7a6a';
      for(const deck of [...bridgeList,pier]) {
        g.save(); g.translate(x(deck.center[0]),y(deck.center[1])); g.rotate(Math.atan2(deck.dir[1],deck.dir[0]));
        g.fillRect(-deck.length*scale/2,-deck.width*scale/2,deck.length*scale,deck.width*scale); g.restore();
      }
      for(const place of [...Object.values(landmarks),...builtPlaces()]) {
        if(place.theme==='lake' || place.theme==='lookout') continue;
        const [l,t,r,b]=footprint(place);
        g.fillStyle=place.color+'59';
        g.strokeStyle=place.color+'d0';
        g.fillRect(x(l),y(t),x(r)-x(l),y(b)-y(t));
        g.strokeRect(x(l),y(t),x(r)-x(l),y(b)-y(t));
      }
      g.fillStyle='#ffd28c';
      g.beginPath(); g.arc(x(lookoutSpot.bench[0]),y(lookoutSpot.bench[1]),2.4,0,Math.PI*2); g.fill();
      g.font='700 7px system-ui'; g.textAlign='center'; g.textBaseline='middle';
      for(const place of Object.values(landmarks)) {
        if(!place.everyday) continue;
        g.fillStyle=place.color;
        const [px,pz]=place.theme==='lookout' ? [place.center[0],place.center[1]-3.4] : place.center;
        g.fillText(place.short.toUpperCase(),x(px),y(pz));
      }
    }
    map.drawImage(mapBase,0,0);
    const [kl,kt,kr,kb]=footprint(kennel);
    map.fillStyle='#c47a3a';
    map.fillRect(x(kl),y(kt),Math.max(2,x(kr)-x(kl)),Math.max(2,y(kb)-y(kt)));
    const [vx,vz]=point(visitor.group);
    map.beginPath();
    map.moveTo(x(vx),y(vz));
    map.lineTo(x(vx)+Math.sin(yaw-.42)*13,y(vz)-Math.cos(yaw-.42)*13);
    map.lineTo(x(vx)+Math.sin(yaw+.42)*13,y(vz)-Math.cos(yaw+.42)*13);
    map.fillStyle='#78edf555';
    map.fill();
    if(dog.group.parent===city) {
      const [dx,dz]=dog.point();
      map.beginPath();
      map.arc(x(dx),y(dz),2.2,0,Math.PI*2);
      map.fillStyle='#c47a3a';
      map.fill();
    }
    for(const [actor,tint] of [[resident,'#ff8c67'],[visitor,'#78edf5']]) {
      const [px,pz]=point(actor.group);
      map.beginPath();
      map.arc(x(px),y(pz),3.6,0,Math.PI*2);
      map.fillStyle=tint;
      map.fill();
      map.strokeStyle='#101021';
      map.stroke();
    }
  }
  // The simulation works on the flat map; just before drawing, everything walking around town is raised onto the
  // ground (or bridge) under it, then put back so the next frame starts from the same flat positions.
  const lifted=[];
  function liftToGround() {
    lifted.length=0;
    if(scene!==city) return;
    const rowing=rowTime!==null;
    const dogAboard=rowing && dogAgenda(residentState?.life?.dog,worldSlot)?.mode==='together';
    for(const object of [resident.group,...dog.movers]) {
      if(object.parent!==city || (rowing && object===resident.group) || (dogAboard && object===dog.group)) continue;
      const dy=surfaceAt(object.position.x,object.position.z);
      object.position.y+=dy;
      lifted.push([object,dy]);
    }
  }
  function dropFromGround() {
    for(const [object,dy] of lifted) object.position.y-=dy;
    lifted.length=0;
  }
  let seasonKey=null, nextSeasonCheck=0, season=null;
  const holidayDressing=new THREE.Group();
  city.add(holidayDressing);
  function dressHome(room) {
    if(!room || !season) return;
    const group=room.userData.holidays ?? new THREE.Group();
    if(!group.parent) room.add(group);
    room.userData.holidays=group;
    art.decorateSeason(group,season,true);
  }
  function syncSeason(now) {
    if(now<nextSeasonCheck) return;
    nextSeasonCheck=now+30000;
    const current=seasonAt(now);
    if(current.key===seasonKey) return;
    season=current; seasonKey=current.key;
    const ground=city.userData.updateSnow(current.snow);
    if(ground && lookV2) lookV2.shade(ground);
    art.decorateSeason(holidayDressing,current);
    if(lookV2) lookV2.shade(holidayDressing);
    dressHome(rooms.get('home'));
    atmosphere.refresh();
  }
  function tick(time) {
    syncSeason(Date.now());
    const dt=last ? Math.min(.29,(time-last)/1000) : 0;
    last=time;
    elapsed+=dt;
    city.userData.waterClock.value=elapsed;
    movePlayer(dt);
    updateWall();
    updateResident(dt);
    framing();
    updateDog(dt);
    for(const [id,setDoor] of city.userData.doorways) {
      const threshold=placeOf(id)?.stop;
      const visitorNear=!activeRoom && threshold && distance(point(visitor.group),threshold)<1.5;
      setDoor(Math.max(id===location ? rockyDoor : 0,id===dogDoor ? dogDoorOpen : 0, visitorNear ? 1 : 0));
    }

    liftToGround();
    const actor=visibleResident();
    const aerial=air.flying || air.height>1.1;
    if (aerial) nearDog=false;
    canTalk=!aerial && !!actor && distance(point(visitor.group),point(actor.group))<2.5 && Math.abs(ndc.x)<.45 && bedtime!=='inside' && rowTime===null;
    near=!aerial && !activeRoom && action()==='row' && age()<270 && distance(point(visitor.group),landmarks.lake.stop)<1.46 ? 'lake' : null;
    nearbyInstallation=!aerial && !activeRoom && rowTime===null ?
      installations.find(item=>distance(point(visitor.group),item.build.point)<3.7)?.slot ?? null : null;
    // The "built by Rocky" plaque shows when a visitor walks up to one of his buildings.
    plaque=activeRoom || aerial ? null : builtPlaces().find(place=>distance(point(visitor.group),place.stop)<3.3)?.id ?? null;
    {
      const [vx,vz]=point(visitor.group);
      const [lx,lz]=lakeShape.center, [gx,gz]=landmarks.garden.center, [wx,wz]=landmarks.wall.center;
      atLake=!aerial && !activeRoom && (Math.hypot(vx-lx,vz-lz)<lakeShape.radius+4.2 || inletOpen && Math.hypot(vx-lakeInlet.center[0],vz-lakeInlet.center[1])<lakeInlet.radius+3);
      atGarden=!aerial && !activeRoom && Math.abs(vx-gx)<landmarks.garden.size[0]/2+1.2 && Math.abs(vz-gz)<landmarks.garden.size[1]/2+1.6;
      nearWall=!aerial && !activeRoom && Math.abs(vx-wx)<6.2 && vz>wz-4.6 && vz<wz-.6;
    }
    report();
    if(scene===city) {
      atmosphere.update(dt,camera);
      if(camPinned || air.flying) city.fog.density*=.2;
      if(lookV2) {
        lookV2.update(dt,atmosphere.state);
        art.storybook.glowFor(lookV2.night);
        art.storybook.veg.wind.value+=dt;
      }
    }
    else renderer.toneMappingExposure=1.18;
    if(lookV2) lookV2.render(scene,camera);
    else renderer.render(scene,camera);
    if(pin) {
      pin.hidden=!actor;
      if(actor) {
        pin.style.transform=`translate3d(${(ndc.x+1)*width/2}px,${(1-ndc.y)*height/2}px,0) translate(-50%,-100%)`;
        pin.style.opacity=pinFade(actor.group);
      }
    }
    if(rickyPin) placeRickyPin();
    dropFromGround();
    if(time-painted>110) {
      painted=time;
      paintMap();
    }
    frame=requestAnimationFrame(tick);
  }
  frame=requestAnimationFrame(tick);

  function moveTo(destination,lookAt=null) {
    lookAtOnArrival=lookAt;
    follow=null;
    playerRoute=pathBetween(point(visitor.group),destination,environment());
  }
  function selectAt(event) {
    if (air.flying) return;
    const rect=canvas.getBoundingClientRect();
    ndc.set((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2,0);
    ray.setFromCamera(ndc,camera);
    if(dog.group.parent===scene && ray.intersectObjects(dog.pickables,false).length) {
      if(nearDog) treatDog('pet');
      else moveTo(dog.point());
      return;
    }
    let selected=null;
    let best=Infinity;
    if(!activeRoom) {
      for(const [id,bounds] of colliders) {
        const hit=ray.ray.intersectBox(bounds,new THREE.Vector3());
        if(!hit) continue;
        const d=hit.distanceTo(ray.ray.origin);
        if(d<best) {selected=id;best=d;}
      }
    }
    if(selected) {
      const place=placeOf(selected);
      if (place && city.userData.doorways.has(selected)) walkToDoor(selected);
      else if (place) moveTo(place.visit ?? place.stop,place.center);
      else moveTo(kennel.visit,kennel.center);
    } else {
      const land=!activeRoom && terrain ? ray.intersectObject(terrain,false)[0]?.point : null;
      const hit=land ?? ray.ray.intersectPlane(ground,new THREE.Vector3());
      if(hit && activeRoom && Math.abs(hit.x)<.8 && hit.z>=interior().exit[1]-.25) {
        const [x,z]=interior().exit;
        moveTo([x,z-.21],[x,z+1]);
        if(playerRoute.length || distance(point(visitor.group),[x,z-.21])<.4) playerRoute.push([x,z+.1]);
      } else if(hit) moveTo([hit.x,hit.z]);
    }
  }
  function pointerDown(event) {
    if(event.button!==0 || !event.isPrimary) return;
    gesture={pointer:event.pointerId,x:event.clientX,y:event.clientY,moved:0};
    canvas.setPointerCapture(event.pointerId);
    element.focus({preventScroll:true});
  }
  function pointerMove(event) {
    if(gesture?.pointer!==event.pointerId) return;
    const dx=event.clientX-gesture.x,dy=event.clientY-gesture.y;
    gesture.x=event.clientX;
    gesture.y=event.clientY;
    gesture.moved+=Math.abs(dx)+Math.abs(dy);
    if(gesture.moved<4) return;
    follow=null;
    playerRoute=[]; lookAtOnArrival=null;
    yaw+=dx*.0045;
    pitch=THREE.MathUtils.clamp(pitch-dy*.004,-.92,.79);
  }
  function pointerUp(event) {
    if(gesture?.pointer!==event.pointerId) return;
    if(gesture.moved<6) selectAt(event);
    gesture=null;
  }
  function pointerCancel() { gesture=null; }

  function enter(id, walking=false) {
    if(activeRoom || !placeOf(id) || placeOf(id).enter===false) return;
    if(!rooms.has(id)) rooms.set(id,art.room(placeOf(id)));
    activeRoom=id;
    const place=placeOf(id);
    outdoorPosition=streetPortal(place,1.04);
    const inward=angleTo(outdoorPosition,place.center);
    outdoorYaw=inward+Math.PI;
    scene=rooms.get(id);
    if(scene.userData.updateExhibits) scene.userData.updateExhibits(venueResources(place).items);
    if(scene.userData.cafeChannel) scene.userData.cafeChannel.visible=!!residentState?.life?.cafeChat;
    if(scene.userData.wishlist) scene.userData.wishlist.visible=!!residentState?.life?.wishlist;
    scene.add(indoorRocky.group);
    const hut=placeOf(id)?.theme==='home';
    const spawn=interior().spawn;
    visitor.group.position.set(spawn[0],0,spawn[1]);
    if(hut) indoorRocky.group.position.set(homeInterior.bed[0],.056,1.0);
    else indoorRocky.group.position.set(-1.70,.056,-1.38);
    indoorRocky.group.rotation.y=.19;
    yaw=walking ? angleDifference(inward,yaw) : 0;
    pitch=.03;
    if(hut) {
      if(!scene.userData.holidays) dressHome(scene);
      for(const z of bedZ) scene.add(z);
      paintHousePosters(); paintHouseWindow(true);
    }
    resetInteraction(walking);
  }
  function exit(walking=false) {
    if(!activeRoom) return;
    activeRoom=null;
    scene=city;
    visitor.group.position.set(outdoorPosition[0],0,outdoorPosition[1]);
    yaw=walking ? outdoorYaw+angleDifference(Math.PI,yaw) : outdoorYaw;
    pitch=.025;
    resetInteraction(walking);
  }
  function resetInteraction(walking=false) {
    Object.assign(air,playerAir());
    near=null;
    canTalk=false;
    playerRoute=[]; lookAtOnArrival=null;
    if(!walking) clear();
    report();
  }
  function talk() {
    clear();
    onTalk();
  }
  function watchBoat() {
    if(air.flying || action()!=='row' || age()>=270) return;
    follow='rocky';
    followTime=0;
    playerRoute=[];
    lookAtOnArrival=null;
    report();
    element.focus({preventScroll:true});
  }
  function interact() {
    if(near==='lake') watchBoat();
    else if(nearbyInstallation!=null) onPlayInstallation?.(nearbyInstallation);
    else if(canTalk) talk();
  }
  function clear() {
    input.clear();
    touchInput.clear();
    gesture=null;
    air.lastTap=null;
  }
  function pause() {
    follow=null;
    playerRoute=[]; lookAtOnArrival=null;
    clear();
    report();
  }
  function keydown(event) {
    const key=event.key.toLowerCase();
    if(event.metaKey || event.ctrlKey || event.altKey || event.target?.closest('button,a,input,textarea,select,[contenteditable],dialog[open]')) return;
    if (event.code==='Space' && rowTime===null && !camPinned && !rockyCamOn) {
      event.preventDefault();
      input.add('climb');
      if (event.repeat) return;
      if (pressJump(air,event.timeStamp,!activeRoom)) {
        follow=null;
        playerRoute=[]; lookAtOnArrival=null;
        const {position}=visitor.group;
        const {bounds,blocks}=environment();
        if (air.flying) lastLanding=[position.x,position.z];
        else if (lastLanding && !walkable(point(visitor.group),bounds,blocks)) {
          position.x=lastLanding[0];
          position.z=lastLanding[1];
        }
        report();
      }
    } else if (key==='shift' && air.flying) {
      input.add('descend');
    } else if(axes[key]) {
      event.preventDefault();
      input.add(axes[key]);
    } else if(key==='e' && !event.repeat) interact();
    else if(dogKeys[key] && !event.repeat) treatDog(dogKeys[key]);
    else if(key==='escape') exit();
  }
  const keyup=event=>{
    if (event.code==='Space') input.delete('climb');
    else if (event.key==='Shift') input.delete('descend');
    else input.delete(axes[event.key.toLowerCase()]);
  };
  const pointerEvents={pointerdown:pointerDown,pointermove:pointerMove,pointerup:pointerUp,pointercancel:pointerCancel,lostpointercapture:pointerCancel};
  for(const [event,handler] of Object.entries(pointerEvents)) canvas.addEventListener(event,handler);
  window.addEventListener('keydown',keydown);
  window.addEventListener('keyup',keyup);
  window.addEventListener('blur',clear);
  document.addEventListener('visibilitychange',clear);
  let displayedDig=null;
  function syncFieldDisplay(state,slot,includePending=false) {
    const builds=state?.life?.fieldBuilds ?? [];
    const archaeology=state?.life?.dog?.archaeology;
    const history=includePending && archaeology?.pending
      ? [...archaeology.digs,archaeology.pending] : archaeology?.digs ?? [];
    excavations=builds.filter(item=>item.kind==='excavation');
    const digs=[...openDigs(history,builds,slot ?? 0),...excavations];
    let changed=false;
    const nextDigs=digs.map(item=>[item.id,item.at]).join(':');
    if(nextDigs!==digKey) {
      if(digKey!==undefined || digs.length) {
        const terrain=city.userData.updateDigs(digs);
        if(terrain && lookV2) lookV2.shade(terrain);
        changed=true;
      }
      digKey=nextDigs;
    }
    const pieces=[...builds,...installations.map(item=>item.build)];
    const nextFields=pieces.map(item=>item.id+':'+item.at).join(';');
    if(nextFields!==fieldKey) {
      fieldKey=nextFields;
      fieldGroup?.removeFromParent();
      fieldGroup=art.fieldDisplay(pieces);
      city.add(fieldGroup);
      if(lookV2) lookV2.shade(fieldGroup);
      changed=true;
    }
    return changed;
  }
  function syncWorld(world,state,liveInstallations=[]) {
    if(activeRoom && scene.userData.updateExhibits) scene.userData.updateExhibits(venueResources(placeOf(activeRoom),world?.slot).items);
    const firstState=!residentState && !!state;
    residentState=state;
    installations=liveInstallations;
    const cafeChannel=rooms.get('relay')?.userData.cafeChannel;
    if(cafeChannel) cafeChannel.visible=!!state?.life?.cafeChat;
    const wishDesk=rooms.get('home')?.userData.wishlist;
    if(wishDesk) wishDesk.visible=!!state?.life?.wishlist;
    const ward=state?.life?.ward;
    const inlet=(ward?.lake?.stage ?? 0)>=2;
    let resized=false;
    if(inlet!==inletOpen) {
      inletOpen=inlet;
      setLakeInlet(inlet);
      const terrain=city.userData.updateInlet(inlet);
      if(terrain && lookV2) lookV2.shade(terrain);
      setCityLayout(cityPlan);
      mapBase=null;
      resized=true;
    }
    resized=syncFieldDisplay(state,world?.slot,displayedDig===world?.slot) || resized;
    const works=ward?.works ?? [];
    const ageSlot=world?.slot ?? 0;
    const cache=state?.life?.dog?.cache;
    const signature=works.map(item=>[item.target,item.kind,item.at,wardWear(item,ageSlot)].join(':')).join(';')+'|'+(cache?.at ?? '');
    let sceneChanged=resized;
    if(signature!==worksKey) {
      worksKey=signature;
      decorations?.removeFromParent();
      decorations=new THREE.Group();
      art.decorateWard(works,decorations,ageSlot,cache);
      city.add(decorations);
      if(lookV2) lookV2.shade(decorations);
      sceneChanged=true;
    }
    if(inlet && !ship) {
      ship=art.sailingShip(ward.lake.color);
      ship.group.position.copy(harbor).add(new THREE.Vector3(2.9,0,-.45));
      ship.group.rotation.y=Math.PI/2;
      ship.rig.visible=false;
      city.add(ship.group);
      if(lookV2) lookV2.shade(ship.group);
      sceneChanged=true;
    }
    if(ship && ward?.lake?.stage===3 && !ship.rig.visible) {
      ship.rig.visible=true;
      ship.group.position.copy(harbor);
      boat.group.visible=false;
      sceneChanged=true;
    }
    if(sceneChanged) atmosphere.refresh();
    const changes=state?.life?.garden ?? [];
    const key=changes.map(item=>[item.plot,item.kind,treeStage(item.at,ageSlot)].join(':')).join(';');
    if(key!==gardenKey) {
      gardenKey=key;
      if(garden) city.remove(garden);
      garden=art.garden(changes,world?.slot ?? 0);
      city.add(garden);
    }
    if(!world) return;
    const next=cityLocation(world.location);
    if(!next) return;
    if(worldSlot!==world.slot || !travel || firstState || resized) {
      worldSlot=world.slot;
      location=next;
      prepareRoutes();
      report();
    }
  }
  return {
    update:syncWorld,
    focus() {
      exit();
      follow=follow==='rocky' ? null : 'rocky';
      followTime=0;
      playerRoute=[]; lookAtOnArrival=null;
      report();
      element.focus({preventScroll:true});
    },
    focusDog() {
      if(dog.group.parent!==scene) exit();
      follow=follow==='ricky' ? null : 'ricky';
      followTime=0;
      playerRoute=[]; lookAtOnArrival=null;
      report();
      element.focus({preventScroll:true});
    },
    waypoint(id) {
      const place=placeOf(id);
      if(!place) return;
      exit();
      if(city.userData.doorways.has(id)) walkToDoor(id);
      else moveTo(place.visit ?? place.stop,place.center);
      element.focus({preventScroll:true});
    },
    visitProject({location,point:site,look,room}) {
      const place=placeOf(location);
      if(!site && !place) return false;
      if(room && activeRoom===room) return true;
      exit();
      if(site) {
        const route=viewingPath(point(visitor.group),site,environment());
        if(route===null) return false;
        follow=null;
        playerRoute=route;
        lookAtOnArrival=site;
      } else if(room && place.enter!==false && city.userData.doorways.has(location)) {
        return walkToDoor(location);
      } else {
        const stop=place.visit ?? place.stop;
        moveTo(stop,look ?? place.center);
        if(!playerRoute.length && distance(point(visitor.group),stop)>.25) return false;
      }
      return true;
    },
    // Rocky's own city: open districts and his buildings (already registered with setBuiltPlaces).
    setCity({ districts=[], places=[] }={}) {
      cityPlan={ districts, places };
      setCityLayout(cityPlan);
      const grownGroup=art.growCity(city,{ districts, places });
      if(lookV2) lookV2.shade(grownGroup);
      atmosphere.refresh();
      rebuildColliders();
      mapExtent=null; mapBase=null;
      if(worldSlot!==undefined && residentState) prepareRoutes();
      if(activeRoom && !placeOf(activeRoom)) exit();
      const here=placeOf(location);
      if(!here) location='relay';
    },
    // Rocky's drawings, newest first. The first one is on the big board, the next few hang beside it.
    drawings(list) {
      drawings=Array.isArray(list) ? list : [];
      wallDirty=true;
      paintHousePosters();
    },
    posters(list) {
      housePosters=Array.isArray(list) ? list : [];
      paintHousePosters();
    },
    enterNearest() { if(near==='lake') watchBoat(); },
    talk, pause, exit,
    dog(kind) { return treatDog(kind); },
    direction(direction,pressed) {
      if(pressed) touchInput.add(direction);
      else touchInput.delete(direction);
    },
    dispose() {
      disposed=true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      for(const [event,handler] of Object.entries(pointerEvents)) canvas.removeEventListener(event,handler);
      window.removeEventListener('keydown',keydown);
      window.removeEventListener('keyup',keyup);
      window.removeEventListener('blur',clear);
      document.removeEventListener('visibilitychange',clear);
      renderer.dispose();
      canvas.remove();
      for(const actor of rockyActors) actor.rig?.dispose();
      if(rockyModel && !rockyModel.storybook) disposeRockyModel(rockyModel);
      lookV2?.dispose();
      atmosphere.dispose();
      art.dispose();
      setLakeInlet(false);
      if(pin) pin.hidden=true;
      if(rickyPin) rickyPin.hidden=true;
    }
  };
}
