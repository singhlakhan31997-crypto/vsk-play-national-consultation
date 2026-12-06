"""Run against a disposable test database. No student or venue data is used."""
import asyncio,os,time,statistics,sys
from collections import Counter
from pathlib import Path
from aiohttp import ClientSession,TCPConnector
import json
URL=os.getenv('VSK_URL','http://127.0.0.1:8078')
KEY=os.environ['VSK_HOST_KEY']
D=json.loads((Path(__file__).resolve().parents[1]/'public/content.json').read_text())
async def main():
    results=[]
    async with ClientSession(connector=TCPConnector(limit=0)) as s:
        async def req(method,path,b=None,h=None):
            async with s.request(method,URL+path,json=b,headers=h) as r:
                body=await r.text();assert r.status==200,(r.status,body[:100]);return json.loads(body)
        for n in [80,120,200,300]:
            h={'X-Host':KEY};code=(await req('POST','/api/create',{'duration':35},h))['code'];route='/api/'+code+'/'
            async def join(i):
                a=await req('POST',route+'join',{'state':D['states'][i%36],'role':''});return {'X-Player':a['id']}
            users=await asyncio.gather(*(join(i) for i in range(n)))
            await req('POST',route+'host',{'act':'next'},h)
            times=[]
            async def play(i,u):
                for j in range(5):
                    start=time.perf_counter()
                    await req('POST',route+'answer',{'k':f'q{j}','v':i%37},u)
                    snap=await req('GET',route+'state',h=u)
                    assert snap['own'][f'q{j}']==i%37 and not snap['stats']
                    times.append((time.perf_counter()-start)*1000)
                return snap['group']
            groups=Counter(await asyncio.gather(*(play(i,u) for i,u in enumerate(users))))
            await req('POST',route+'answer',{'k':'q0','v':36},users[0])
            await req('POST',route+'host',{'act':'reveal'},h)
            snap=await req('GET',route+'state',h=users[0]);assert snap['own']['q0']==0 and snap['m']['people']==n and sum(x['n'] for x in snap['stats'])==5*n
            results.append(dict(participants=n,verified_responses=n*5,requests_timed=n*10,groups=dict(groups),p50_pair_ms=round(statistics.median(times)),p95_pair_ms=round(sorted(times)[int(.95*len(times))]),unique_states=snap['m']['states']))
            print(results[-1],flush=True)
    (Path(__file__).resolve().parents[1]/'evidence/load.json').write_text(json.dumps(results,indent=2))
asyncio.run(main())
