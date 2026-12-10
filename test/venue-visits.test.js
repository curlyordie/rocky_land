import assert from 'node:assert/strict';
import test from 'node:test';
import { arcadeMove, lineWinner, pressLight, venueResources } from '../src/venue-resources.js';
import { landmarks } from '../src/world-config.js';
import { recordVenueVisit, venueOptions } from '../worker/venue-visits.js';

test('gallery, food counter and arcade are optional indoor activities with real source links',()=>{
  const state={slot:100,interests:{art:12},art:{ukiyo:{practices:1}},life:{}};
  const roll=()=>.1;
  const options=venueOptions(state,roll).map(([item])=>item);
  const art=options.find(item=>item.location==='gallery');
  assert.equal(art.venueItem.style,venueResources(landmarks.gallery,state.slot).featured.style);
  assert.match(art.venueItem.image,/commons\.wikimedia\.org/);
  assert.ok(venueResources(landmarks.kitchen).items.some(item=>item.video));
  assert.equal(recordVenueVisit(state.life,{...art,free:art},100,roll).title,art.venueItem.title);
  assert.equal(venueOptions(state,roll).some(([item])=>item.location==='gallery'),false);
  assert.ok(venueOptions({...state,slot:125},roll).some(([item])=>item.location==='gallery'));
});

test('Rocky plays legal moves and records the actual result',()=>{
  const life={};
  const visit=recordVenueVisit(life,{location:'relay',action:'arcade',interest:'popculture'},100,(_,salt)=>(salt%13)/13);
  const board=Array(9).fill(null);
  visit.moves.forEach((cell,index)=>{
    assert.equal(board[cell],null);
    assert.equal(lineWinner(board),null);
    board[cell]=index%2===0 ? 'X' : 'O';
  });
  assert.ok(lineWinner(board) || board.every(Boolean));
  assert.equal(arcadeMove(board,'X'),null);
  assert.equal(life.venueVisits[0],visit);
});

test('Lights Out records only legal presses that clear its starting puzzle',()=>{
  const visit=recordVenueVisit({}, {location:'relay',action:'arcade',interest:'popculture',free:{game:'lights'}},101,()=>.5);
  assert.equal(visit.id,'lights');
  assert.ok(visit.moves.length>0);
  assert.ok(!visit.moves.reduce(pressLight,visit.board).some(Boolean));
});
