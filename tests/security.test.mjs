import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {encodeBytes,Receiver,bits,parseBits,crc16,MAX_BYTES} from '../ripple/packet.mjs';
import {encryptMessage,decryptMessage,MAX_TEXT_BYTES} from '../ripple/crypto.mjs';

test('frame counts are bounded without changing the maximum valid payload',()=>{
 const data=crypto.getRandomValues(new Uint8Array(MAX_BYTES)), frames=encodeBytes(data,1), receiver=new Receiver();
 const forged=frames[0].slice();
 const total=frames.length+1;
 forged[3]=(forged[3]&240)|(total>>8);forged[4]=total&255;
 const crc=crc16(forged.slice(0,33));forged[33]=crc>>8;forged[34]=crc&255;
 assert.equal(parseBits(bits(forged)),null);
 assert.equal(receiver.accept(forged),false);
 for(const frame of frames.toReversed())assert.equal(receiver.accept(frame),true);
 assert.deepEqual(receiver.bytes,data);
});
test('oversized ciphertext is rejected before key derivation; valid and tampered messages retain behavior',async()=>{
 const key='test-password-2026';
 const oversized=new Uint8Array(MAX_TEXT_BYTES+49);
 oversized.set([71,83,69,1]);
 await assert.rejects(decryptMessage(oversized,key),/対応する暗号化データ/);
 const sealed=await encryptMessage('光の手紙',key);
 assert.equal(await decryptMessage(sealed,key),'光の手紙');
 const tampered=sealed.slice();tampered[tampered.length-1]^=1;
 await assert.rejects(decryptMessage(tampered,key));
 await assert.rejects(decryptMessage(sealed,key+'wrong'));
});
test('failed update does not overwrite the previous active cache',async()=>{
 const source=await readFile(new URL('../ripple/sw.js',import.meta.url),'utf8');
 const handlers={},old=new Map([['sentinel','previous release']]),stores=new Map([['afterlight-ripple-pwa-v1',old]]);
 const caches={open:async name=>{if(!stores.has(name))stores.set(name,new Map());return {put:async(k,v)=>stores.get(name).set(k,v)}},keys:async()=>[...stores.keys()],delete:async name=>stores.delete(name)};
 let calls=0;
 const fetch=async()=>{if(++calls===2)throw Error('fixture network failure');return new Response('AFTERLIGHT / RIPPLE');};
 const self={location:new URL('https://example.test/ripple/sw.js'),addEventListener:(n,f)=>handlers[n]=f};
 vm.runInNewContext(source,{self,caches,fetch,URL,Request,Response,Set,Error});
 let pending;handlers.install({waitUntil:p=>pending=p});
 await assert.rejects(pending,/fixture network failure/);
 assert.equal(old.size,1);
 assert.equal(old.get('sentinel'),'previous release');
});
