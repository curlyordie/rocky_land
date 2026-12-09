import assert from 'node:assert/strict';
import { test } from 'node:test';
import { communityReading, readingKey } from '../worker/community-reading.js';

test('Rocky reads the text of a real community post and remembers its canonical address',async()=>{
  const seen=new Set();
  const domains=[];
  const request=async url=>{
    domains.push(new URL(url).hostname);
    return new Response(`<feed><entry><title>What to repair first</title>
      <link href="https://www.reddit.com/r/selfhosted/comments/abc123/what_to_repair_first/?utm=feed" />
      <content type="html">&lt;p&gt;We fixed the fan and kept the old server another season. The downside was how loud it got during a rebuild.&lt;/p&gt;</content>
    </entry></feed>`,{headers:{'content-type':'application/atom+xml'}});
  };
  const item=await communityReading({interest:'tech',slot:2,request,seen,reserve:async()=>true});
  assert.equal(item.provider,'Reddit');
  assert.deepEqual(domains,['www.reddit.com']);
  assert.equal(item.url,'https://www.reddit.com/r/selfhosted/comments/abc123/');
  assert.match(item.observation,/fixed the fan/);
  seen.add(readingKey(item.url));
  assert.equal(await communityReading({interest:'tech',slot:2,request,seen,reserve:async provider=>provider==='reddit'}),null);
});

test('a learning question can find a public post outside the default subject communities',async()=>{
  const item=await communityReading({interest:'history',slot:2,query:'memorials after genocide',seen:new Set(),
    reserve:async provider=>provider==='reddit',request:async url=>{
      const endpoint=new URL(url);
      assert.equal(endpoint.pathname,'/search.rss');
      assert.equal(endpoint.searchParams.get('q'),'memorials after genocide');
      return new Response(`<feed><entry><title>Memorials after genocide</title>
        <link href="https://www.reddit.com/r/museology/comments/abc321/memorials/" />
        <content>At our museum, the memorial makes room for families to add personal stories alongside the dates and archival documents.</content>
      </entry></feed>`,{headers:{'content-type':'application/atom+xml'}});
    }});
  assert.equal(item.url,'https://www.reddit.com/r/museology/comments/abc321/');
  assert.match(item.observation,/personal stories/);
});

test('a restricted Reddit feed can fall back to a full-text Hacker News post',async()=>{
  const domains=[];
  const request=async url=>{
    const host=new URL(url).hostname;
    domains.push(host);
    if(host==='www.reddit.com') return new Response('',{status:403});
    return Response.json({hits:[{objectID:'12345',title:'Ask HN: Repairable laptops',
      story_text:'I bought an older machine with standard parts. It has lasted much longer because I can clean the fans and change the battery myself.'}]});
  };
  const item=await communityReading({interest:'tech',slot:2,request,seen:new Set(),reserve:async()=>true});
  assert.deepEqual(domains,['www.reddit.com','hn.algolia.com']);
  assert.equal(item.provider,'Hacker News');
  assert.match(item.observation,/standard parts/);
});
