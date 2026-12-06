"""Single-process venue server. All mutations run atomically on its event loop."""
import asyncio, collections, csv, hmac, io, json, os, re, secrets, sqlite3, time
from pathlib import Path
from aiohttp import web
from reportlab.graphics.barcode.qr import QrCodeWidget
from reportlab.graphics.shapes import Drawing
from reportlab.graphics import renderSVG
from openpyxl import Workbook
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer
from reportlab.lib.styles import getSampleStyleSheet
from xml.sax.saxutils import escape

BASE=Path(__file__).resolve().parent
D=json.loads((BASE/'public/content.json').read_text())
DB=sqlite3.connect(os.getenv('VSK_DB','valley.db'),isolation_level=None)
DB.row_factory=sqlite3.Row
DB.executescript((BASE/'schema.sql').read_text())
KEY=os.getenv('VSK_HOST_KEY') or secrets.token_urlsafe(18)
CACHE={}
LIMIT=collections.defaultdict(collections.deque)
def rows(sql,*args):return [dict(x) for x in DB.execute(sql,args)]
def fail(message):raise web.HTTPBadRequest(text=message)
def require(ok,message):
    if not ok:fail(message)
def host(r):return hmac.compare_digest(r.headers.get('X-Host',''),KEY)
def auth(r):
    if not host(r):raise web.HTTPForbidden(text='Moderator key required.')
def load(code):
    a=rows('SELECT config FROM rooms WHERE code=?',code)
    if not a:raise web.HTTPNotFound(text='Room not found.')
    return json.loads(a[0]['config'])
def save(code,c):
    DB.execute('UPDATE rooms SET config=?, touched=? WHERE code=?',(json.dumps(c),time.time(),code))
def wake(code):
    CACHE.pop(code,None)
def minutes(c):return [3,5,8,5,9,3,2][c['round']]*60*c['duration']/35
def person(r,code):
    a=rows('SELECT * FROM players WHERE room=? AND id=?',code,r.headers.get('X-Player',''))
    return a[0] if a else None
def tally(code):
    if code in CACHE:return CACHE[code]
    p=rows('SELECT state,count(*) AS n FROM players WHERE room=? GROUP BY state',code)
    posts=rows("SELECT p.id,p.kind,p.topic,p.body,u.state FROM posts p JOIN players u ON p.author=u.id WHERE p.room=? AND status='approved' ORDER BY p.id",code)
    matches=[(c['id'],s['id']) for c in posts if c['kind']=='Challenge' for s in posts if s['kind'] in ('Solution','Innovation') and s['state']!=c['state'] and s['topic']==c['topic']]
    metrics={k:sum(x['kind']==k for x in posts) for k in ('Innovation','Challenge','Solution','Action')}
    metrics.update(people=sum(x['n'] for x in p),states=len(p),matches=len(matches),interests=DB.execute("SELECT count(*) FROM marks WHERE room=? AND kind='interest' AND value='yes'",(code,)).fetchone()[0])
    CACHE[code]=p,posts,matches,metrics
    return CACHE[code]
def snapshot(r,code,c):
    u=person(r,code); p,posts,matches,metrics=tally(code);m=metrics.copy()
    if u: DB.execute('UPDATE players SET last=? WHERE id=? AND last<?',(time.time(),u['id'],time.time()-15))
    a=rows('SELECT k,v FROM answers WHERE room=? AND id=?',code,u['id']) if u else []
    own={x['k']:json.loads(x['v']) for x in a}
    board=rows("SELECT DISTINCT v FROM answers JOIN players USING(id) WHERE answers.room=? AND grp=? AND k='clue'",code,u['grp']) if u else []
    ishost=host(r)
    stats=rows("SELECT k,v,count(*) n FROM answers WHERE room=? AND (k LIKE 'q%' OR k IN ('pre','post','lasso','wire','shield','ai')) GROUP BY k,v",code) if c['reveal'] or c['round']==6 or ishost else []
    paired=rows("SELECT a.v AS before,b.v AS after,count(*) n FROM answers a JOIN answers b ON a.room=b.room AND a.id=b.id WHERE a.room=? AND a.k='pre' AND b.k='post' GROUP BY a.v,b.v",code) if c['round']==6 or ishost or c['reveal'] else []
    missions=rows('SELECT DISTINCT k FROM answers WHERE room=?',code)
    done={x['k'] for x in missions}
    m['missions']=sum([m['people']>0,'q0' in done,'post' in done,{'shield','ai','wire'}<=done,any(x['kind']!='Action' for x in posts),m['Action']>0,c['round']==6])
    m['hubs']=sum(x['n'] for x in rows("SELECT count(*) n FROM answers WHERE room=? AND k='wire'",code))
    m['insights']=len(rows("SELECT DISTINCT v FROM answers WHERE room=? AND k='clue'",code))
    out=dict(c=c,m=m,posts=posts,matches=matches[:180],stats=stats,paired=paired,own=own,avatar=int(u['id'][:5],16)%6 if u else 0,group=u['grp'] if u else None,state=u['state'] if u else None,clue=(int(u['id'][:6],16)%len(D['cases'][c['case']][3])) if u else 0,board=[json.loads(x['v']) for x in board],marks=rows('SELECT post,kind,value,challenge FROM marks WHERE room=? AND id=?',code,u['id']) if u else [],mine=rows('SELECT id,kind,status FROM posts WHERE room=? AND author=?',code,u['id']) if u else [])
    if ishost:out.update(queue=rows("SELECT id,kind,topic,body FROM posts WHERE room=? AND status='pending'",code),online=DB.execute('SELECT count(*) FROM players WHERE room=? AND last>?',(code,time.time()-45)).fetchone()[0])
    return out
@web.middleware
async def guard(r,handler):
    # Large shared venue NATs are common; keep per-participant and credential-failure budgets separate.
    if r.method=='POST':
        origin=r.headers.get('Origin')
        if origin and origin.split('://')[-1]!=r.host:raise web.HTTPForbidden(text='Different origin.')
        ident=(r.remote,r.path,r.headers.get('X-Player','')[:64])
        if r.path.endswith('/host') or r.path=='/api/create':ident=(r.remote,'moderation',host(r))
        q=LIMIT[ident]; now=time.monotonic()
        while q and q[0]<now-60:q.popleft()
        ceiling=1200 if r.path.endswith('/join') else (15 if ident[-1] is False else 160)
        if len(q)>=ceiling:raise web.HTTPTooManyRequests(text='Please wait before retrying.')
        q.append(now)
    try:resp=await handler(r)
    except (ValueError,KeyError,TypeError) as e:raise web.HTTPBadRequest(text='Invalid request.') from e
    resp.headers.update({'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cache-Control':'no-store'})
    return resp
async def create(r):
    auth(r); b=await r.json(); dur=b.get('duration',35);require(dur in (25,35,45,60),'Invalid duration')
    code=secrets.token_hex(3).upper()
    c=dict(round=0,duration=dur,paused=True,left=180*dur/35,end=0,reveal=False,backup=False,case=0,questions=D['questions'],figures=D['figures'],source=D['source'],date='',approved=False)
    DB.execute('INSERT INTO rooms VALUES(?,?,?)',(code,json.dumps(c),time.time()))
    return web.json_response({'code':code})
async def api(r):
    code=r.match_info['code'];op=r.match_info['op'];c=load(code)
    if op=='state' and r.method=='GET':
        return web.json_response(snapshot(r,code,c))
    if op=='qr' and r.method=='GET':
        widget=QrCodeWidget(str(r.url.origin())+'/?room='+code);d=Drawing(91,91);d.add(widget)
        return web.Response(text=renderSVG.drawToString(d),content_type='image/svg+xml')
    if op=='export' and r.method=='GET':
        auth(r);return report(code,c,r.query.get('format','json'))
    if r.method!='POST':raise web.HTTPMethodNotAllowed(r.method,['POST'])
    b=await r.json();require(isinstance(b,dict),'Object required.')
    # No coroutine yields during this transaction. Moderator transitions and retries see one durable state.
    DB.execute('BEGIN IMMEDIATE')
    try:
        response=mutate(r,code,op,load(code),b)
        DB.execute('COMMIT')
        return response
    except Exception:
        DB.execute('ROLLBACK')
        wake(code)
        raise

def mutate(r,code,op,c,b):
    if op=='join':
        state=b.get('state');role=b.get('role','');require(state in D['states'] and role in ['']+D['roles'],'Select a State/UT.')
        u=person(r,code)
        if u:return web.json_response({'id':u['id']})
        roster=rows('SELECT grp,state,role FROM players WHERE room=?',code)
        n=min(6,1+len(roster)//4)
        grp=min(range(n),key=lambda g:(sum(p['grp']==g for p in roster),sum(p['grp']==g and p['state']==state for p in roster),sum(p['grp']==g and role==p['role'] for p in roster)))
        ident=secrets.token_hex(18);DB.execute('INSERT INTO players VALUES(?,?,?,?,?,?)',(ident,code,state,role,grp,time.time()))
        wake(code);return web.json_response({'id':ident})
    if op=='host':
        auth(r);act=b.get('act');now=time.time()
        if act in ('next','back','reset'):
            if act=='reset':require(b.get('confirm')==code,'Type the room code to reset.');clear(code);c['skip']=[]
            c['round']=0 if act=='reset' else max(0,min(6,c['round']+(1 if act=='next' else -1)))
            c.update(paused=act=='reset',left=minutes(c),end=now+minutes(c),reveal=False,backup=False)
        elif act=='skipgame':
            require(c['round']==3 and b.get('game') in ('shield','wire','ai'),'Unknown mini-game.')
            c['skip']=sorted(set(c.get('skip',[])+[b['game']]))
        elif act=='pause':
            if not c['paused']:c.update(paused=True,left=max(0,c['end']-now))
        elif act=='resume':
            if c['paused']:c.update(paused=False,end=now+c['left'])
        elif act=='extend':c['left']+=60;c['end']+=60
        elif act=='reveal':c['reveal']=True
        elif act=='backup':c['backup']=True
        elif act in ('approve','reject'):DB.execute('UPDATE posts SET status=? WHERE room=? AND id=?',('approved' if act=='approve' else 'rejected',code,int(b['id'])))
        elif act=='configure':
            require(c['round']==0 and not rows('SELECT k FROM answers WHERE room=? LIMIT 1',code),'Configure before the first response.');index=int(b['case']);require(0<=index<len(D['cases']),'Unknown case.')
            qs=b['questions'];fs=b['figures']
            require(len(qs)==5 and all(len(q)==3 and isinstance(q[1],int) and 0<=q[1]<=36 and all(isinstance(q[j],str) and 0<len(q[j])<=400 for j in [0,2]) for q in qs),'Invalid questions.')
            require(len(fs)==5 and all(len(f)==2 and type(f[0])==int and 0<=f[0]<=36 and (f[1] is None or type(f[1])==int and 0<=f[1]<=f[0]) for f in fs),'Invalid figures.')
            c.update(case=index,questions=qs,figures=fs,source=str(b['source'])[:200],date=str(b['date'])[:20],approved=b.get('approved') is True)
        else:fail('Unknown control.')
        save(code,c)
    else:
        u=person(r,code)
        if not u:raise web.HTTPUnauthorized(text='Join the room first.')
        require(not c['paused'] and c['end']>time.time(),'The activity is paused or time has ended.')
        k=b.get('k');v=b.get('v');rd=c['round']
        if op=='answer':
            valid=False
            if rd==1:valid=k in [f'q{i}' for i in range(5)] and type(v)==int and 0<=v<=36 and not c['reveal']
            if rd==1 and k=='trend':
                valid=v==[9,6,8] and not c['reveal']
            if rd==1 and k=='sequence':
                valid=v==D['checks'] and not c['reveal']
            if rd==2:
                prior={x['k'] for x in rows('SELECT k FROM answers WHERE room=? AND id=?',code,u['id'])}
                valid=(k=='pre' and v in range(3)) or ('pre' in prior and ((k=='clue' and v==int(u['id'][:6],16)%len(D['cases'][c['case']][3])) or (k=='sort' and v=='verified') or (k=='lasso' and isinstance(v,list) and sorted(v)==[0,1,2,3]) or (k=='post' and v in range(3) and 'sort' in prior and ('lasso' in prior or c['case']!=0))))
            if rd==3:valid=(k=='wire' and v==list(range(5))) or (k=='shield' and v==[p[1] for p in D['packets']]) or (k=='ai' and v==[a[1] for a in D['ai']])
            require(valid,'This answer is unavailable. Refresh and check your selection.')
            DB.execute('INSERT OR IGNORE INTO answers VALUES(?,?,?,?)',(code,u['id'],k,json.dumps(v)))
        elif op=='plant':
            kind=b['kind'];require((rd==4 and kind in ('Innovation','Challenge','Solution')) or (rd==5 and kind=='Action'),'Wrong activity.')
            body=b['body'].strip();require(8<=len(body)<=320 and b['topic'] in D['topics'],'Use 8–320 characters and choose a topic.')
            require(not rows("SELECT id FROM posts WHERE room=? AND author=? AND kind=? AND status!='rejected'",code,u['id'],kind),'Already submitted.')
            DB.execute('INSERT INTO posts(room,author,kind,topic,body) VALUES(?,?,?,?,?)',(code,u['id'],kind,b['topic'],body))
        elif op=='mark':
            require(rd in (4,5,6) and b['kind'] in ('bookmark','interest','match','coauthor') and v in ('yes','no'),'Invalid preference.')
            require(rows("SELECT id FROM posts WHERE id=? AND room=? AND status='approved'",int(b['post']),code),'Entry unavailable.')
            if b['kind']=='coauthor':
                require(rows("SELECT p.id FROM posts p JOIN players a ON a.id=p.author WHERE p.id=? AND a.state=? AND a.id!=?",int(b['post']),u['state'],u['id']),'Same-State/UT colleague entries only.')
            challenge=int(b.get('challenge',0)) if b['kind']=='match' else 0
            if b['kind']=='match':
                require((challenge,int(b['post'])) in tally(code)[2],'Suggested pair unavailable.')
            DB.execute('INSERT OR REPLACE INTO marks VALUES(?,?,?,?,?,?)',(code,u['id'],int(b['post']),b['kind'],v,challenge))
        else:fail('Unknown action.')
    wake(code);return web.json_response({'ok':True})
def clear(code):
    for table in ['answers','posts','marks','players']:DB.execute(f'DELETE FROM {table} WHERE room=?',(code,))
def report(code,c,fmt):
    states,posts,matches,metrics=tally(code)
    paired=rows("SELECT a.v AS initial,b.v AS final,count(*) AS people FROM answers a JOIN answers b ON a.id=b.id AND a.room=b.room WHERE a.room=? AND a.k='pre' AND b.k='post' GROUP BY a.v,b.v",code)
    topics=rows("SELECT topic,kind,count(*) entries,count(distinct state) jurisdictions FROM posts JOIN players ON author=players.id WHERE posts.room=? AND status='approved' GROUP BY topic,kind",code)
    completion={r['k'] for r in rows('SELECT DISTINCT k FROM answers WHERE room=?',code)}
    metrics=dict(metrics,missions=sum([metrics['people']>0,'q0' in completion,'post' in completion,{'shield','wire','ai'}<=completion,any(p['kind']!='Action' for p in posts),metrics['Action']>0,c['round']==6]),distinct_shared_clues=len(rows("SELECT DISTINCT v FROM answers WHERE room=? AND k='clue'",code)))
    data={'Summary':[dict(room=code,**metrics,interpretation='Workshop responses and individual proposals. Review suggested matches with contributors.')],'Representation':states,'KPI estimates':rows("SELECT k AS question,v AS estimate,count(*) responses FROM answers WHERE room=? AND k LIKE 'q%' GROUP BY k,v",code),'KPI key':[dict(question=q[0],answer=q[1],explanation=q[2],source=c['source'],snapshot=c['date']) for q in c['questions']],'Fictional case':[{'case':D['cases'][c['case']][0],'matched_people':sum(x['people'] for x in paired),'supported_option_zero_based':D['keys'][c['case']],'interpretation':'Immediate matched choices only. No retention or causation inference.'}],'Paired choices':paired,'Submitted by status':rows('SELECT kind,status,count(*) entries FROM posts WHERE room=? GROUP BY kind,status',code),'Approved contributions':posts,'Topic reach':topics,'Suggested matches':[dict(challenge=a,practice=b) for a,b in matches],'Preferences':rows('SELECT post,challenge,kind,value,count(*) people FROM marks WHERE room=? GROUP BY post,challenge,kind,value',code),'Follow-up':[{'action':'Invite interested groups to review suggested matches and check progress on individual 90-day proposals.'}]}
    out=io.BytesIO()
    if fmt=='json':out.write(json.dumps(data,ensure_ascii=False,indent=2).encode())
    elif fmt=='csv':
        s=io.StringIO();w=csv.writer(s);w.writerow(['section','record','field','value'])
        for name,rs in data.items():
            for i,row in enumerate(rs,1):
                for field,val in row.items():w.writerow([name,i,field,clean(val)])
        out.write(s.getvalue().encode('utf-8-sig'))
    elif fmt=='xlsx':
        wb=Workbook();wb.remove(wb.active)
        for name,rs in data.items():
            ws=wb.create_sheet(name)
            if rs:
                ws.append(list(rs[0]))
                for row in rs:ws.append([clean(v) for v in row.values()])
                ws.freeze_panes='A2'
        wb.save(out)
    elif fmt=='pdf':
        styles=getSampleStyleSheet();story=[Paragraph('National Conclave Collective Intelligence and Innovation Report',styles['Title'])]
        for name,rs in data.items():
            story.append(Paragraph(name,styles['Heading2']))
            for row in rs:story.extend([Paragraph(escape(' · '.join(f'{k}: {v}' for k,v in row.items())),styles['BodyText']),Spacer(1,4)])
        SimpleDocTemplate(out).build(story)
    else:fail('Unknown report format.')
    return web.Response(body=out.getvalue(),headers={'Content-Disposition':f'attachment; filename=VSK-{code}.{fmt}'})
def clean(v):return "'"+v if isinstance(v,str) and v.lstrip().startswith(('=','+','-','@')) else v
async def index(r):return web.FileResponse(BASE/'public/index.html')
app=web.Application(middlewares=[guard],client_max_size=24000)
app.router.add_post('/api/create',create);app.router.add_route('*','/api/{code}/{op}',api)
app.router.add_get('/',index);app.router.add_static('/assets',BASE/'public')
if __name__=='__main__':
    days=int(os.getenv('RETENTION_DAYS','30'))
    for x in rows('SELECT code FROM rooms WHERE touched<?',time.time()-days*86400):clear(x['code']);DB.execute('DELETE FROM rooms WHERE code=?',(x['code'],))
    if not os.getenv('VSK_HOST_KEY'):print('Temporary moderator key:',KEY,flush=True)
    web.run_app(app,host=os.getenv('BIND','127.0.0.1'),port=int(os.getenv('PORT','8080')))
