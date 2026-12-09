import assert from 'node:assert/strict';
import { test } from 'node:test';
import { publicReading } from '../worker/public-reading.js';

test('YouTube supplies a relevant description and its watch link within the public lookup budget', async () => {
  const inputs = {interest:'science', slot:0, query:'rain clouds', seen:new Set(), reserve:async()=>true};
  const request = async url => {
    assert.equal(new URL(url).pathname,'/feeds/videos.xml');
    return new Response('<feed><entry><yt:videoId>abcDEF12345</yt:videoId><title>Rain clouds</title>'+
      '<media:description>Water droplets are suspended in clouds until they are heavy enough to fall as rain.</media:description></entry></feed>',
      {headers:{'content-type':'application/atom+xml'}});
  };
  const item = await publicReading({...inputs,request});
  assert.equal(item.provider,'YouTube description');
  assert.equal(item.url,'https://www.youtube.com/watch?v=abcDEF12345');
  assert.match(item.observation,/droplets/);
  assert.equal(await publicReading({...inputs,request,query:'paint pigment'}),null);
  assert.equal(await publicReading({...inputs,request,seen:new Set([item.url])}),null);
  assert.equal(await publicReading({...inputs,reserve:async()=>false,request:()=>assert.fail('budget exhausted')}),null);
});

test('Stack Exchange reads an accepted answer and budgets each request', async () => {
  let calls=0, reservations=0;
  const question = {title:'Fog over water',link:'https://physics.stackexchange.com/questions/42/fog',accepted_answer_id:43};
  const item = await publicReading({interest:'science',slot:1,query:'fog water',seen:new Set(),
    reserve:async()=>++reservations<=2,request:async url=>{
      const endpoint=new URL(url);
      assert.equal(endpoint.hostname,'api.stackexchange.com');
      assert.equal(endpoint.searchParams.get('site'),'physics');
      calls++;
      return Response.json({items:endpoint.pathname.includes('/answers/') ?
        [{body:'<p>Fog can form when moist air moves over cooler water, bringing it to saturation.</p>'}] : [question]});
    }});
  assert.equal(calls,2);
  assert.equal(reservations,2);
  assert.equal(item.provider,'Stack Exchange accepted answer');
  assert.match(item.observation,/saturation/);
});
