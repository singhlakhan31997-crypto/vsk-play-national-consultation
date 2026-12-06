"""Independent integration test with a temporary database, including a service restart."""
import tempfile,subprocess,os,time,json,urllib.request,urllib.error,sqlite3
from pathlib import Path
P=Path(__file__).resolve().parents[1]
def main():
 with tempfile.TemporaryDirectory() as folder:
    base='http://127.0.0.1:8091';env=dict(os.environ,VSK_HOST_KEY='ephemeral-check',VSK_DB=folder+'/qa.db',PORT='8091')
    def start():
        proc=subprocess.Popen([os.sys.executable,str(P/'server.py')],env=env,stdout=subprocess.DEVNULL)
        for _ in range(80):
            try:urllib.request.urlopen(base).read();break
            except OSError:time.sleep(.1)
        return proc
    def req(path,b=None,headers=None,expected=200):
        r=urllib.request.Request(base+path,headers={'Content-Type':'application/json',**(headers or {})},data=json.dumps(b).encode() if b is not None else None)
        try:
            with urllib.request.urlopen(r) as out:
                data=out.read();assert out.status==expected;return json.loads(data) if 'json' in out.headers.get('Content-Type','') else data
        except urllib.error.HTTPError as ex:
            assert ex.code==expected,(ex.code,expected,ex.read())
    proc=start()
    try:
        h={'X-Host':env['VSK_HOST_KEY']};mk=lambda:req('/api/create',{'duration':35},h)['code']
        room=mk();other=mk();prefix=f'/api/{room}/';alt=f'/api/{other}/'
        def host(act,**kw):return req(prefix+'host',dict(act=act,**kw),h)
        def add(state):return {'X-Player':req(prefix+'join',{'state':state})['id']}
        u,w=add('Delhi'),add('Assam');req(prefix+'join',{'state':'Unknown'},expected=400);req(prefix+'host',{'act':'next'},u,403)
        assert req(alt+'state',headers=u)['state'] is None
        assert b'<svg' in req(prefix+'qr')
        host('next');req(prefix+'answer',{'k':'q1','v':50},u,400);host('pause');req(prefix+'answer',{'k':'q1','v':12},u,400)
        host('extend');host('resume');req(prefix+'answer',{'k':'q1','v':12},u);req(prefix+'answer',{'k':'q1','v':9},u)
        req(prefix+'answer',{'k':'trend','v':[9,6,8]},u);req(prefix+'answer',{'k':'sequence','v':['Collection','Validation','Standardisation','Authorisation','Secure integration','Analytics']},u)
        assert req(prefix+'state',headers=u)['own']['q1']==12
        proc.terminate();proc.wait();proc=start()
        snap=req(prefix+'state',headers=u);assert snap['own']['q1']==12 and snap['c']['round']==1
        late=add('Kerala');assert req(prefix+'state',headers=late)['c']['round']==1
        host('reveal');assert req(prefix+'state',headers=w)['stats']
        for _ in range(3):host('next')
        for user,kind in [(u,'Challenge'),(w,'Solution')]:
            req(prefix+'plant',{'kind':kind,'topic':'Attendance','body':'Check whether returns arrived after the deadline.'},user)
        guest=req(prefix+'state');assert not guest['posts'] and 'queue' not in guest
        pending=req(prefix+'state',headers=h)['queue']
        for row in pending:host('approve',id=row['id'])
        snap=req(prefix+'state');assert len(snap['matches'])==1
        a,b=snap['matches'][0]
        req(prefix+'mark',{'kind':'match','post':b,'challenge':a,'v':'yes'},u)
        req(prefix+'mark',{'kind':'interest','post':b,'v':'yes'},u)
        req(prefix+'mark',{'kind':'interest','post':b,'v':'yes'},u)
        assert req(prefix+'state')['m']['interests']==1
        req(prefix+'export?format=json',headers=u,expected=403)
        report=req(prefix+'export?format=json',headers=h)
        assert len(json.loads(report)['Suggested matches'])==1
        subprocess.run([os.sys.executable,str(P/'backup.py'),env['VSK_DB'],folder+'/backup.db'],check=True)
        with sqlite3.connect(folder+'/backup.db') as db:assert db.execute('SELECT count(*) FROM players').fetchone()[0]==3
        req(prefix+'host',{'act':'reset','confirm':'wrong'},h,400)
        host('reset',confirm=room);assert req(prefix+'state')['m']['people']==0 and req(alt+'state')['m']['people']==0
        print('Recovery, room isolation, backup, moderation, suggestion and controls passed.')
    finally:proc.terminate();proc.wait()
if __name__=='__main__':main()
