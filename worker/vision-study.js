export const visionModel='@cf/meta/llama-3.2-11b-vision-instruct';
// Cloudflare lists a 128k context and 4410/61493 neurons per million input/output tokens.
export const visionReservation=600;
const limit=96*1024;

export async function referencePixels(url,request=fetch) {
  if (!url) return null;
  try {
    const target=new URL(url);
    if (target.origin!=='https://upload.wikimedia.org' || !target.pathname.startsWith('/wikipedia/')) return null;
    const response=await request(target.href,{redirect:'manual',signal:AbortSignal.timeout(3500)});
    const type=response.headers.get('content-type')?.split(';')[0];
    if (!response.ok || !['image/jpeg','image/png','image/webp'].includes(type) || Number(response.headers.get('content-length'))>limit) {
      await response.body?.cancel();
      return null;
    }
    const reader=response.body.getReader();
    const data=new Uint8Array(limit);
    let length=0;
    try {
      for (;;) {
        const {value,done}=await reader.read();
        if (done) break;
        if (length+value.length>limit) {
          await reader.cancel();
          return null;
        }
        data.set(value,length);
        length+=value.length;
      }
    } finally {
      reader.releaseLock();
    }
    let binary='';
    for(let i=0;i<length;i+=8192) binary+=String.fromCharCode(...data.subarray(i,Math.min(i+8192,length)));
    return length ? 'data:'+type+';base64,'+btoa(binary) : null;
  } catch {
    return null;
  }
}

export async function planWithReference(ai,prompt,image,maxTokens) {
  return ai.run(visionModel,{max_tokens:maxTokens,messages:[{role:'user',content:[
    {type:'text',text:prompt+'\nLook closely at the image yourself. Use a specific visible choice in your reasoning if it gives you an idea. You choose what to do and author your own marks. Return only JSON with want, why and steps.'},
    {type:'image_url',image_url:{url:image}}
  ]}]});
}

export function visionNeurons(usage) {
  const {prompt_tokens:input,completion_tokens:output}=usage ?? {};
  return Number.isFinite(input) && Number.isFinite(output) && input>=0 && output>=0
    ? Math.ceil(input*.004410+output*.061493) : null;
}
