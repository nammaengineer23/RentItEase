import { rendererCallbackSigningPayload, verifyTrustedRendererCallback } from './renderer-callback-auth';

async function signForTest(request:Request,secret:string,timestamp:string,nonce:string):Promise<string>{
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const payload=await rendererCallbackSigningPayload(request,timestamp,nonce);
  return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(payload))),b=>b.toString(16).padStart(2,'0')).join('');
}

export async function runRendererCallbackAuthSyntheticTests():Promise<Record<string,boolean>> {
  const secret='local-test-renderer-secret-32-bytes-minimum';
  const now=new Date('2026-12-09T12:00:00.000Z');
  const timestamp=String(Math.floor(now.getTime()/1000));
  const nonce='nonce_12345678901234567890';
  const body=JSON.stringify({jobId:'job-1',leaseToken:'lease-token'});
  const unsigned=new Request('https://worker.example.test/internal/renderer/callback',{method:'POST',headers:{'Content-Type':'application/json'},body});
  const signature=await signForTest(unsigned,secret,timestamp,nonce);
  const signed=()=>new Request(unsigned.url,{method:'POST',headers:{
    'Content-Type':'application/json','X-Render-Timestamp':timestamp,
    'X-Render-Nonce':nonce,'X-Render-Signature':signature,
  },body});
  const valid=await verifyTrustedRendererCallback(signed(),secret,now);
  const wrongSecret=await verifyTrustedRendererCallback(signed(),'wrong-secret-that-is-long-enough-123',now);
  const stale=await verifyTrustedRendererCallback(signed(),secret,new Date(now.getTime()+301_000));
  const tampered=await verifyTrustedRendererCallback(new Request(unsigned.url,{method:'POST',headers:{
    'Content-Type':'application/json','X-Render-Timestamp':timestamp,
    'X-Render-Nonce':nonce,'X-Render-Signature':signature,
  },body:JSON.stringify({jobId:'job-2',leaseToken:'lease-token'})}),secret,now);
  const missing=await verifyTrustedRendererCallback(signed(),undefined,now);
  const malformed=await verifyTrustedRendererCallback(new Request(unsigned.url,{method:'POST',headers:{
    'X-Render-Timestamp':'not-a-time','X-Render-Nonce':'short','X-Render-Signature':'bad',
  },body}),secret,now);
  const oversized=new Request(unsigned.url,{method:'POST',headers:{
    'X-Render-Timestamp':timestamp,'X-Render-Nonce':nonce,'X-Render-Signature':signature,
  },body:'x'.repeat(1024*1024+1)});
  const oversizedResult=await verifyTrustedRendererCallback(oversized,secret,now);
  const checks={
    validHmacAccepted:valid.ok,
    oversizedBodyRejected:!oversizedResult.ok && oversizedResult.reason==='body_too_large',
    wrongSecretRejected:!wrongSecret.ok && wrongSecret.reason==='invalid_signature',
    timestampOutsideFiveMinuteWindowRejected:!stale.ok && stale.reason==='stale_timestamp',
    bodyTamperingRejected:!tampered.ok && tampered.reason==='invalid_signature',
    missingSecretFailsClosed:!missing.ok && missing.reason==='missing_secret',
    malformedHeadersRejected:!malformed.ok && malformed.reason==='invalid_headers',
  };
  if(Object.values(checks).some(value=>!value))throw new Error('Renderer callback auth synthetic test failed');
  return checks;
}
