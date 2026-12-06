"""WebKit participant + delayed network proxy. Run with a disposable server at port 8078."""
from webkit import *
import asyncio, threading, urllib.request
from aiohttp import web,ClientSession
offline=False
async def proxy(request):
 await asyncio.sleep(.35)
 if offline:return web.Response(status=503,text='Rehearsal link interruption')
 async with ClientSession() as sess:
    headers={k:v for k,v in request.headers.items() if k.lower() not in ['host','origin','accept-encoding','content-length']}
    async with sess.request(request.method,'http://127.0.0.1:8078'+request.path_qs,headers=headers,data=await request.read()) as r:
        return web.Response(status=r.status,body=await r.read(),content_type=r.content_type)
app=web.Application();app.router.add_route('*','/{path:.*}',proxy)
threading.Thread(target=lambda:web.run_app(app,host='127.0.0.1',port=8079,handle_signals=False,print=None),daemon=True).start()
def req(path,b,h):
 return json.load(urllib.request.urlopen(urllib.request.Request('http://127.0.0.1:8078'+path,headers={'Content-Type':'application/json',**h},data=json.dumps(b).encode())))
h={'X-Host':os.environ['VSK_HOST_KEY']};code=req('/api/create',{},h)['code'];route='/api/'+code+'/'
visit('http://127.0.0.1:8079/?room='+code);wait(1.3);select('#state','Assam');click('join');wait(1.1)
req(route+'host',{'act':'next'},h);wait(3)
assert value('!!document.querySelector("#estimate")')
js("document.querySelector('#estimate').focus()")
assert value('document.activeElement.id')=='estimate'
click('estimate');wait(1.1);offline=True;wait(3)
assert value("document.querySelector('#clock').textContent.includes('interrupted')")
req(route+'host',{'act':'next'},h);offline=False;wait(3)
assert value("document.querySelector('h2').textContent.includes('Mystery')")
print('Delayed responses, polling-only phase transitions, interruption and automatic recovery passed.')
