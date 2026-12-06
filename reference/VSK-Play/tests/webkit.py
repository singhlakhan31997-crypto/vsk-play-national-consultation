"""Small WebKitGTK browser harness for Linux hosts with a display."""
import ctypes as ct, time, json, os, subprocess
from pathlib import Path
P=Path(__file__).resolve().parents[1]
ptr=ct.c_void_p; word=ct.c_int; st=ct.c_char_p
gtk=ct.CDLL('libgtk-3.so.0');wk=ct.CDLL('libwebkit2gtk-4.1.so.0')
def fn(lib,name,ret,*args):
 f=getattr(lib,name);f.restype=ret;f.argtypes=args;return f
fn(gtk,'gtk_init',None,ptr,ptr)(None,None)
win=fn(gtk,'gtk_window_new',ptr,word)(0)
resize=fn(gtk,'gtk_window_resize',None,ptr,word,word)
fn(gtk,'gtk_window_set_default_size',None,ptr,word,word)(win,1440,900)
view=fn(wk,'webkit_web_view_new',ptr)()
fn(gtk,'gtk_container_add',None,ptr,ptr)(win,view)
fn(gtk,'gtk_widget_show_all',None,ptr)(win)
tick=fn(gtk,'gtk_main_iteration_do',word,word)
def wait(n=.18):
 end=time.monotonic()+n
 while time.monotonic()<end:tick(0);time.sleep(.003)
load=fn(wk,'webkit_web_view_load_uri',None,ptr,st)
run=fn(wk,'webkit_web_view_run_javascript',None,ptr,st,ptr,ptr,ptr)
title=fn(wk,'webkit_web_view_get_title',st,ptr)
def js(s):run(view,s.encode(),None,None,None);wait()
def value(s):
 token=str(time.monotonic());js('document.title='+json.dumps(token)+'+JSON.stringify('+s+')')
 t=(title(view) or b'').decode()
 if not t.startswith(token):raise AssertionError(('JS evaluation failed',s,t))
 return json.loads(t[len(token):])
def click(act):js(f'document.querySelector(\'[data-act="{act}"]\').click()')
def visit(url):load(view,str(url).encode());wait(1.1)
def snap(name):
 wait();w,h=value('[innerWidth,innerHeight]');subprocess.run(['import','-window','root','-crop',f'{w}x{h}+0+0',str(P/'evidence'/(name+'.png'))],check=True)
def select(sel,val):js(f'document.querySelector({json.dumps(sel)}).value={json.dumps(val)}')
if __name__=='__main__':
 import sys
 tag=sys.argv[1];visit((P/'Vidya-Valley-Rehearsal.html').as_uri());assert value('document.querySelector("h1").textContent').startswith('Welcome');snap('home-'+tag)
 click('demo');select('#state','Delhi');click('join');snap('arrival-'+tag);click('next');click('next');click('pre-0');click('clue');snap('investigation-'+tag)
