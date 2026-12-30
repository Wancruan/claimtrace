import json,csv,hashlib,collections,statistics,pathlib
p=pathlib.Path('software-review')
data=json.loads(p.joinpath('fixtures.json').read_text())
rows=json.loads(p.joinpath('results.json').read_text())
assert hashlib.sha256(p.joinpath('fixtures.json').read_bytes()).hexdigest()==p.joinpath('frozen-fixtures.sha256').read_text().split()[0]
expected={c['id']:c for c in data['cases']}
with p.joinpath('claimtrace-review.csv').open(newline='') as f: csvrows=list(csv.DictReader(f))
assert len(rows)==len(expected)==len(csvrows) and set(r['id'] for r in rows)==set(expected)
for r, c in zip(rows,csvrows):
 e=expected[r['id']]
 assert r['source']==e['source'] and r['claim']==e['claim'] and r['gold']==e['gold']
 assert c['id']==r['id'] and c['source']==e['source'] and json.loads(c['claim'])==e['claim'] and c['decision']==r['decision'] and c['quote']==r['quote']
 if r['quote']:
  assert r['start']>=0 and r['source'][r['start']:r['end']]==r['quote']
  assert int(c['start'])==r['start'] and int(c['end'])==r['end']
 else: assert r['start']==r['end']==-1
 if r['decision']!='HOLD': assert r['quote'] and r['decision']==r['ungated']
 raw=json.loads(p.joinpath('raw-'+r['id']+'.json').read_text())
 response=json.loads(raw['answer'])
 assert response['sentence']==r['modelSentence'] and response['direction']==r['modelDirection']
 assert raw['finish']=='stop' and raw['usage']['completion_tokens']>0
def metric(key):
 return {'correct':sum(r[key]==r['gold'] for r in rows),'n':len(rows),'false_support':sum(r[key]=='SUPPORT' and r['gold']!='SUPPORT' for r in rows),'true_support':sum(r[key]=='SUPPORT' and r['gold']=='SUPPORT' for r in rows),'support_total':sum(r['gold']=='SUPPORT' for r in rows),'review':sum(r[key]=='HOLD' for r in rows)}
out={'fixture_sha256':hashlib.sha256(p.joinpath('fixtures.json').read_bytes()).hexdigest(),'rows':len(rows),'ungated':metric('ungated'),'gated':metric('decision'),'errors':sum(bool(r['error']) for r in rows),'median_ms':round(statistics.median(r['ms'] for r in rows)),'total_request_ms':sum(r['ms'] for r in rows),'independent_csv_provenance_checks':'PASS','ungated_confusion':dict(collections.Counter(r['gold']+'→'+r['ungated'] for r in rows)),'gated_confusion':dict(collections.Counter(r['gold']+'→'+r['decision'] for r in rows))}
out['screen_pass']=out['gated']['false_support']==0 and out['gated']['true_support']>=3 and out['errors']==0
p.joinpath('metrics.json').write_text(json.dumps(out,indent=2)+'\n')
print(json.dumps(out,indent=2))
