const MAX_CLOCK_SKEW_SECONDS = 300;
const MIN_SECRET_LENGTH = 32;
const MAX_CALLBACK_BODY_BYTES = 1024 * 1024;

export interface RendererCallbackAuthResult {
  ok: boolean;
  reason?: 'missing_secret'|'invalid_headers'|'stale_timestamp'|'invalid_signature'|'body_too_large';
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, value => value.toString(16).padStart(2,'0')).join('');
}
function fromHex(value: string): Uint8Array | null {
  if (!/^[a-f0-9]{64}$/i.test(value)) return null;
  return new Uint8Array(value.match(/.{2}/g)!.map(byte => Number.parseInt(byte,16)));
}
async function readBoundedBody(request:Request):Promise<Uint8Array>{
  const reader=request.clone().body?.getReader();
  if(!reader)return new Uint8Array();
  const chunks:Uint8Array[]=[];
  let total=0;
  while(true){
    const {done,value}=await reader.read();
    if(done)break;
    total+=value.byteLength;
    if(total>MAX_CALLBACK_BODY_BYTES){await reader.cancel();throw new RangeError('Renderer callback body too large.');}
    chunks.push(value);
  }
  const body=new Uint8Array(total);
  let offset=0;
  for(const chunk of chunks){body.set(chunk,offset);offset+=chunk.byteLength;}
  return body;
}
async function sha256Hex(value: Uint8Array): Promise<string> {
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256',value)));
}
export async function rendererCallbackSigningPayload(request: Request, timestamp: string, nonce: string): Promise<string> {
  const bodyHash = await sha256Hex(await readBoundedBody(request));
  const url = new URL(request.url);
  return [timestamp,nonce,request.method.toUpperCase(),url.pathname,bodyHash].join('\n');
}
export async function verifyTrustedRendererCallback(
  request: Request,
  secret: string | undefined,
  now = new Date(),
): Promise<RendererCallbackAuthResult> {
  if (!secret || secret.length < MIN_SECRET_LENGTH) return {ok:false,reason:'missing_secret'};
  const timestamp = request.headers.get('X-Render-Timestamp') ?? '';
  const nonce = request.headers.get('X-Render-Nonce') ?? '';
  const signature = fromHex(request.headers.get('X-Render-Signature') ?? '');
  if (!/^\\d{10}$/.test(timestamp) || !/^[A-Za-z0-9_-]{16,128}$/.test(nonce) || !signature) {
    return {ok:false,reason:'invalid_headers'};
  }
  const seconds = Number(timestamp);
  if (!Number.isSafeInteger(seconds) || Math.abs(Math.floor(now.getTime()/1000)-seconds)>MAX_CLOCK_SKEW_SECONDS) {
    return {ok:false,reason:'stale_timestamp'};
  }
  const key = await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  let payload:string;
  try{payload=await rendererCallbackSigningPayload(request,timestamp,nonce);}
  catch(error){if(error instanceof RangeError)return {ok:false,reason:'body_too_large'};throw error;}
  const valid = await crypto.subtle.verify('HMAC',key,signature,new TextEncoder().encode(payload));
  return valid ? {ok:true} : {ok:false,reason:'invalid_signature'};
}
export async function signRendererCallbackForTest(request:Request,secret:string,timestamp:string,nonce:string):Promise<string>{
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const payload=await rendererCallbackSigningPayload(request,timestamp,nonce);
  return toHex(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(payload))));
}
