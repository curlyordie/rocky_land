import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planWithReference, referencePixels, visionModel, visionNeurons, visionReservation } from '../worker/vision-study.js';

test('Rocky’s planning turn receives image bytes and returns his own drawing instructions',async()=>{
  const pixels=Uint8Array.of(137,80,78,71,13,10,26,10);
  const url='https://upload.wikimedia.org/wikipedia/commons/example.png';
  const image=await referencePixels(url,async()=>new Response(pixels,{headers:{'content-type':'image/png'}}));
  assert.equal(image,'data:image/png;base64,iVBORw0KGgo=');
  assert.equal(await referencePixels('https://example.com/image.png',()=>assert.fail('unexpected destination')),null);
  const plan={want:'Try the light from below',why:'I noticed the diagonal shadow',steps:[
    {tool:'sketch',doing:'Painting a different view',subject:'Beside the steps',marks:'f 432 0,0 100,0 60,64'}
  ]};
  const response=await planWithReference({run:async(model,input)=>{
    assert.equal(model,visionModel);
    assert.equal(input.messages[0].content[1].image_url.url,image);
    return {response:JSON.stringify(plan)};
  }},'Rocky’s current work',image,220);
  assert.deepEqual(JSON.parse(response.response),plan);
  assert.ok(visionNeurons({prompt_tokens:128000,completion_tokens:220})<=visionReservation);
});
