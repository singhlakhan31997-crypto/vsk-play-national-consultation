"""Browser walkthrough. Use a disposable running server on VSK_URL."""
from webkit import *
import urllib.request,urllib.error
url=os.getenv('VSK_URL','http://127.0.0.1:8078')
key=os.environ['VSK_HOST_KEY']
def api(route,b=None,host=False):
 h={'Content-Type':'application/json'}
 if host:h['X-Host']=key
 req=urllib.request.Request(url+route,headers=h,data=json.dumps(b).encode() if b is not None else None)
 return json.load(urllib.request.urlopen(req))
visit(url);click('desk');select('#key',key);click('create');wait(.6)
code=value('new URLSearchParams(location.search).get("room")')
assert value('document.body.innerText').find('Moderation queue')>=0
snap('moderator')
route='/api/'+code+'/'
def host(act,**kw):return api(route+'host',{'act':act,**kw},True)
def change(act):host(act);js('sync(true)');wait(.12)
def has(s):assert value('document.body.innerText.toLowerCase().includes('+json.dumps(s.lower())+')'),(s,value('document.body.innerText.slice(0,600)'))
visit(url+'/?room='+code);resize(win,390,844);wait();select('#state','Delhi');click('join');has('Explore the valley');click('seed-0');snap('mobile-arrival')
change('next')
for i in range(5):click('estimate')
has('Estimates sealed');change('reveal');has('mean estimate');change('next')
click('pre-1');click('clue')
# Exercise actual SVG pointer path, including a concavity and a closed boundary.
js("""(()=>{let s=document.querySelector('#map');s.setPointerCapture=()=>{};let poly=[[58,58],[116,58],[119,89],[117,123],[61,124],[64,92],[58,58]];poly.forEach(([x,y],i)=>{let p=s.createSVGPoint();p.x=x;p.y=y;p=p.matrixTransform(s.getScreenCTM());s.dispatchEvent(new PointerEvent(i===0?'pointerdown':i===poly.length-1?'pointerup':'pointermove',{clientX:p.x,clientY:p.y,pointerId:1,bubbles:true}))})})()""")
has('4 sites selected');click('lasso')
for i in range(4):click('sort-'+str(i))
click('post-0');change('reveal');has('18,400');snap('mobile-reveal')
change('next');has('Route the data packet')
for i in [0,0,0,0,1,2,2,1]:click('shield-'+str(i))
snap('hub-final')
for i in range(5):click('wire-'+str(i))
for i in [0,1,1,0,1]:click('ai-'+str(i))
has('The hub is connected');change('next');select('#body','Compare pending returns with the school calendar each Friday.');click('plant');has('pending')
info=api(route+'state',host=True);assert len(info['queue'])==1 and not info['posts'];host('approve',id=info['queue'][0]['id']);js('sync(true)');has('Friday');pid=api(route+'state')['posts'][0]['id'];click('bookmark-'+str(pid))
change('next');select('#body','Pilot a weekly review of stale returns in five schools.');click('plant');info=api(route+'state',host=True);host('approve',id=info['queue'][0]['id']);change('next');has('1 bookmarks')
visit(url+'/?room='+code);has('1 bookmarks')
for width,height in [(390,844),(768,1024),(1440,900)]:
 resize(win,width,height);wait();assert value('document.documentElement.scrollWidth<=innerWidth')
visit(url+'/?room='+code+'&view=led');resize(win,1920,1080);wait();has('The Grand Finale');snap('led-finale')
for f in ['xlsx','csv','pdf','json']:
 r=urllib.request.urlopen(urllib.request.Request(url+route+'export?format='+f,headers={'X-Host':key})).read()
 assert len(r)>500
 if f=='xlsx':assert r.startswith(b'PK')
 if f=='pdf':assert r.startswith(b'%PDF')
print('Browser journey passed:',code,flush=True)
