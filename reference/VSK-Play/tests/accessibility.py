"""Native keyboard and reduced-motion smoke test for WebKitGTK on an X11 display."""
from webkit import *
x11=ct.CDLL('libX11.so.6');xt=ct.CDLL('libXtst.so.6')
display=fn(x11,'XOpenDisplay',ptr,st)(None)
keysym=fn(x11,'XStringToKeysym',ct.c_ulong,st);keycode=fn(x11,'XKeysymToKeycode',ct.c_uint,ptr,ct.c_ulong)
send=fn(xt,'XTestFakeKeyEvent',word,ptr,ct.c_uint,word,ct.c_ulong)
def key(name):
 k=keycode(display,keysym(name.encode()));send(display,k,1,0);send(display,k,0,0)
 fn(x11,'XFlush',word,ptr)(display);wait(.15)
visit((P/'Vidya-Valley-Rehearsal.html').as_uri());js("document.querySelector('[data-act=demo]').focus()");key('Return');select('#state','Delhi');click('join');click('next')
js("document.querySelector('#estimate').focus()");key('Right');assert value("document.querySelector('#estimate').value")=='19'
key('Tab');assert value('document.activeElement.dataset.act')=='estimate';key('Return');assert value("S.own.q0")==19
go=ct.CDLL('libgobject-2.0.so.0');settings=fn(gtk,'gtk_settings_get_default',ptr)()
go.g_object_set.argtypes=[ptr,st];go.g_object_set(settings,b'gtk-enable-animations',ct.c_int(0),None);wait(.5)
assert value("matchMedia('(prefers-reduced-motion: reduce)').matches")
print('Animation:',value("getComputedStyle(document.querySelector('.guide')).animationName"),flush=True)
assert value("getComputedStyle(document.querySelector('.guide')).animationName")=='none'
print('Native keyboard selection, submission and WebKit reduced-motion behaviour passed.')
