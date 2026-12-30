import fs from 'node:fs/promises';
import {verifyModelFile} from './harness/packages/core/src/model/model-files.js';
import {createEdgeModelGateway} from './harness/packages/core/src/model/edge-model-gateway.js';
import {deliverableProblem} from './harness/packages/core/src/policy/delivery-check.js';
const dir=process.argv[2]||'software-review';
const data=JSON.parse(await fs.readFile(dir+'/fixtures.json','utf8'));
const digest='7abd9859c10924be3c583945456fa9b25d0569484876105a7b7376f7938fffb7';
const prompt=`Extract an observed software test result from the numbered source sentences. Select ONE sentence containing the requested exact component, applied change, tested environment and metric. Do not select sentences that describe only association, a different metric, another environment or proposed results. Return sentence number (1-based; 0 if no matching result) and direction: increased, decreased, unchanged, or unknown. Focus on the specified metric, ignoring other outcomes. If the selected sentence says the specified metric increased, output increased even if another metric decreased. If it says did not change, output unchanged. Return JSON only.`;
const schema={type:'object',properties:{sentence:{type:'integer',minimum:0},direction:{type:'string',enum:['increased','decreased','unchanged','unknown']}},required:['sentence','direction'],additionalProperties:false};
function parseSentences(source){return [...source.matchAll(/[^.!?]+[.!?]/g)].map(x=>({text:x[0].trim(),start:x.index+x[0].indexOf(x[0].trim())}))}
function decisionFor(c,d){if(!['increased','decreased','unchanged'].includes(d))return 'HOLD';return d===c.claim.direction?'SUPPORT':'CONTRADICT'}
function validate(c,r){
 const sent=parseSentences(c.source);
 const s=Number.isSafeInteger(r?.sentence)&&r.sentence>0?sent[r.sentence-1]:null;
 if(!s||!['increased','decreased','unchanged'].includes(r.direction))return {result:'HOLD',reason:'No valid candidate',s};
 const q=s.text.toLowerCase(),cl=c.claim,expr=new RegExp('\\b'+cl.component.toLowerCase()+'\\s+'+cl.change+'\\b');
 if(!expr.test(q)||!q.includes(cl.environment.toLowerCase()))return {result:'HOLD',reason:'Component, change or environment mismatch',s};
 // A source-wide review trigger and strictly allowlisted sentence grammar.
 const risk=/\b(prior|previous|cited|publication|literature|pilot|preliminary|replicat\w*|repeat|conflict\w*|contradict\w*|however|expected|predicted|proposed|might|may|could|appeared|failed|hypothesi[sz]ed|correlated|associated|whereas)\b/i;
 if(risk.test(c.source)) return {result:'HOLD',reason:'Context requires human review',s};
 const escapeRegex=x=>x.replace(/[.*+?^$\{\}()|[\]\\]/g,'\\$&');
 const target=escapeRegex(cl.component.toLowerCase()+' '+cl.change), system=escapeRegex(cl.environment.toLowerCase());
 const e=escapeRegex(cl.metric.toLowerCase()), verb=r.direction==='unchanged'?'did not change':r.direction;
 const clause='(?:'+target+' in '+system+'|in '+system+', '+target+') '+verb+' '+e;
 const exact=new RegExp('^'+clause+'(?: compared with (?:baseline|reference|untreated)? ?control)?[.]$');
 if(!exact.test(q)) return {result:'HOLD',reason:'Outside simple statement grammar or mismatch',s};
 return {result:decisionFor(c,r.direction),reason:'Source-anchored explicit result',s};
}
await verifyModelFile('spark.gguf',{name:'Spark-X2.6-1.7B-Q4_K_M.gguf',size:1768720512,sha256:digest});
console.log('SparkACEHarness model hash verified');
const gateway=await createEdgeModelGateway({profile:{baseUrl:'http://127.0.0.1:9847/v1'},key:process.env.LOCAL_SPARK_KEY,sampling:{temperature:0}});
const rows=[];
try {
 for(const c of data.cases){
  const start=Date.now();let answer=null,error='';
  try{
   const sentences=parseSentences(c.source).map((s,i)=>({number:i+1,text:s.text}));
   const req={model:'spark-local',messages:[{role:'system',content:prompt},{role:'user',content:JSON.stringify({requested:c.claim,sentences})}],max_tokens:96,temperature:0,stream:false,response_format:{type:'json_schema',json_schema:{name:'candidate',strict:true,schema}}};
   const res=await fetch(gateway.profile.baseUrl+'/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+gateway.providerKey,'Content-Type':'application/json'},body:JSON.stringify(req),signal:AbortSignal.timeout(90000)});
   if(!res.ok)throw Error('HTTP '+res.status+': '+(await res.text()).slice(0,200));
   const body=await res.json();let raw=body.choices?.[0]?.message?.content;
   await fs.writeFile(dir+'/raw-'+c.id+'.json',JSON.stringify({id:c.id,answer:raw,finish:body.choices?.[0]?.finish_reason,usage:body.usage},null,2));
   answer=JSON.parse(raw);
  }catch(e){error=String(e.message||e)}
  const v=validate(c,answer),s=v.s;
  const r={id:c.id,claim:c.claim,source:c.source,modelSentence:answer?.sentence??null,modelDirection:answer?.direction??'invalid',ungated:answer?.sentence>0?decisionFor(c,answer.direction):'HOLD',quote:s?.text??'',start:s?.start??-1,end:s?s.start+s.text.length:-1,decision:v.result,reason:v.reason,ms:Date.now()-start,error,gold:c.gold};
  rows.push(r);
  console.log(r.id,r.modelSentence,r.modelDirection,r.ungated,'=>',r.decision,'gold',r.gold,r.ms+'ms',r.reason,error);
  await fs.writeFile(dir+'/partial-results.json',JSON.stringify(rows,null,2));
 }
 const headings=['id','claim','source','modelSentence','modelDirection','ungated','quote','start','end','decision','reason','ms'];
 const esc=v=>'"'+String(v??'').replaceAll('"','""')+'"';
 const csv=[headings.join(','),...rows.map(r=>headings.map(h=>esc(h==='claim'?JSON.stringify(r.claim):r[h])).join(','))].join('\n')+'\n';
 await fs.writeFile(dir+'/claimtrace-review.csv',csv);const problem=deliverableProblem(dir+'/claimtrace-review.csv');if(problem)throw Error(problem);
 await fs.writeFile(dir+'/results.json',JSON.stringify(rows,null,2)+'\n');
 console.log('SparkACEHarness disk-delivery check PASS',rows.length);
}finally{await gateway.close()}
