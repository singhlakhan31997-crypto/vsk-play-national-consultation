"""Original paper-cut scenery and six illustrated field guides."""
from pathlib import Path
import random,math
P=Path(__file__).parent/'public'
def path(d,c,extra=''):return f'<path d="{d}" fill="{c}" {extra}/>'
def circ(x,y,r,c):return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{c}"/>'
def ellipse(x,y,rx,ry,c):return f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry}" fill="{c}"/>'
def line(d,c,w):return path(d,'none',f'stroke="{c}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round"')
def group(s,x,y,z=1):return f'<g transform="translate({x} {y}) scale({z})">{s}</g>'
def face(x,y):
 return circ(x-10,y,2.5,'#202e3c')+circ(x+10,y,2.5,'#202e3c')+line(f'M{x-3} {y+5} q3 4 6 0','#202e3c',2)
def icon(i):
 ink='#283b3d';feet=line('M36 79l-3 11h-7 M61 79l3 11h7',ink,4)
 bodies=[path('M17 66Q19 46 35 38Q29 15 42 13L55 30Q72 20 77 26L71 44Q87 61 73 76Q52 89 29 78L14 82Z','#f6b345')+path('M23 58q12-7 21 5l-16 9Z','#dc782f')+path('M74 52l16 6-14 7Z','#f2754c'),path('M15 40l32-12 36 7-4 45-29-3-28 8Z','#ba9bd2')+line('M48 35l2 40','#694f78',3)+path('M18 36l29-9 34 5-4 5-28-4-29 10Z','#fff0ca'),path('M23 43h52l5 37H18Z','#ec8061')+path('M15 44l17-23h36l16 23Z','#355b62')+circ(49,35,9,'#ffe5a4')+line('M49 30v5l4 2',ink,2),path('M24 27q23 7 49-1l4 24Q77 72 50 84Q25 73 21 52Z','#79b8ad')+path('M29 33q20 5 39 0l2 15q1 18-20 29-20-10-22-29Z','#aad6bb'),path('M19 81q-4-35 29-41 32 3 33 39Z','#9cc876')+line('M49 45q0-17 9-24',ink,3)+path('M51 33Q29 34 25 12Q46 9 51 33M54 27Q58 7 78 9Q76 29 54 27','#356e55'),path('M46 13q5-8 9 0l7 18 18 4q10 3 3 11L70 58l2 19q0 10-9 6L48 75l-17 8q-10 3-8-7l3-18-14-14q-6-7 4-10l20-4Z','#a598e1')]
 return feet+bodies[i]+face(53 if i==0 else 49,56)+ellipse(37,62,4,2,'#ef9a84')+ellipse(65,62,4,2,'#ef9a84')
for i in range(6):(P/f'guide{i}.svg').write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'+icon(i)+'</svg>')
def scene():
 r=random.Random(713)
 s='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 620" preserveAspectRatio="xMidYMid slice"><defs><pattern id="paper" width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="2" cy="4" r=".8" fill="#283c39" opacity=".08"/></pattern></defs><rect width="1000" height="620" fill="#fae6b7"/>'
 s+=circ(714,122,73,'#efab59')+circ(714,122,61,'#f1b96a')
 for x,y,z in [(30,74,1),(320,95,.72),(802,60,.8),(540,130,.6)]:s+=group(path('M0 24q8-19 26-13 8-24 28-16 14-2 22 16 18-4 27 13Z','#fff4d5'),x,y,z)
 s+=path('M0 254 118 116l65 58 101-132 137 154 72-74 98 89 98-98 150 82 83-74 90 82v180H0Z','#b7bca3')
 s+=path('m284 42-61 80 32-10 13 10 22-25 30 16-13-19 32 11Z','#fff1cb')+path('m118 116-42 49 27-10 8 9 13-16 29 6Z','#fff1cb')
 s+=path('M0 227q106-78 240 11 101 50 222-18 115-69 242-20 159 56 296-41v200H0Z','#8fa99b')+path('M0 280q120-91 318-21 116 46 243-11 206-87 439-23v250H0Z','#70968a')
 s+=path('M0 320q221-92 382-25 142 55 303-18 137-57 315-25v245H0Z','#afbe82')
 for i in range(75):
  x=r.randrange(1000);y=r.randrange(290,345);z=r.uniform(.25,.6)
  s+=group(path('M0 0l-10 25h5l-8 13h27L6 25h5Z','#557e69'),x,y,z)
 s+=path('M0 382q136-62 323-22 172 44 354-32 163-62 323-28v320H0Z','#d5cf90')
 s+=path('M736 304q-160 38-64 66 81 23-65 51-161 31-98 85l112 114H362q-87-108 46-168 66-26 151-43 104-24 60-38-107-32 117-67Z','#86b8ab')
 def tree(x,y,z):
  return group(line('M0 0v32','#555944',5)+path('M0-47q-23 1-18 18-18 14-6 30-5 15 14 19 23 10 30-7 19-8 6-25 2-25-26-35Z','#47765d')+path('M0-39q-6 19 3 47-22-2-21-16-4-18 18-31Z','#598967'),x,y,z)
 def house(x,y,z,c):
  return group(path('M0 0h48v38H0Z','#ffe8b6')+path('M48 0l17-8v38l-17 8Z','#ddbb81')+path('M-6 1l12-20h48L49 1Z',c)+path('M49 1l5-20 16 11-6 9Z','#a85a46')+path('M8 14h7v11H8zm14 0h7v11h-7zm13 3h8v21h-8Z','#4f7270'),x,y,z)
 for x,y,z in [(94,309,.8),(155,299,.62),(240,315,.6),(806,296,.65),(864,284,.55),(922,311,.8)]:s+=house(x,y,z,'#c97352')
 # railway viaduct with open arches revealing the river
 for i in range(9):
  x=198+i*60;y=371-i*3
  s+=group(path('M0 0h61v47H52V31q0-20-22-19Q9 13 9 32v15H0Z','#b67758')+line('M2 6h56','#f2bb85',3),x,y)
 s+=line('M187 369l560-28','#4f6257',5)
 s+='<g class="train">'
 for i in range(3):s+=group(path('M0 0h37v15H0Z','#c9634a')+path('M4 3h7v5H4zm11 0h7v5h-7zm11 0h7v5h-7Z','#fff0d3')+circ(8,16,3,'#354d49')+circ(29,16,3,'#354d49'),447+i*39,340-i*2)
 s+='</g>'
 s+=house(712,387,1.5,'#bc6649')+house(780,367,.97,'#c87951')+group(path('M0 0h28v45H0Z','#fff1c6')+path('M-5 1l20-25L34 1Z','#527868')+circ(14,10,6,'#d9bc7c')+line('M14 6v4l3 2','#605e49',1.5),736,368,1.3)
 s+=path('M0 433q145-73 320 19l63 82q-201-48-383 37Z','#8fa872')+path('M0 517q189-73 384 23 169 82 329-5 160-86 287-66v151H0Z','#739771')
 for x,y,z in [(37,410,1.15),(108,395,.8),(893,410,1.2),(956,390,1.6),(237,467,.8),(286,485,1.1),(52,526,1.65),(872,518,.95),(947,529,1.6)]:s+=tree(x,y,z)
 s+=path('M155 620q55-74 190-117 60-19 4-41-51-18-7-33 18-6 58-13-59 20-39 30 106 33 43 64-103 47-151 110Z','#edd5a0')
 for i in range(110):
  x=r.randrange(1000);y=r.randrange(530,625);s+=line(f'M{x} {y}l2 -5','#567e64',1.5)
  if i%3==0:s+=circ(x+2,y-6,2.6,'#f0ba72')
 s+=group(icon(0),141,454,1.4)+group(icon(4),630,502,.85)
 balloon=path('M0 0C-34-32-26-68 1-67 32-68 39-35 9 0Z','#d67c59')+path('M1-67C-10-50-10-21 2 0h5c10-35 8-49-6-67Z','#f8cc83')+line('M0 0l3 10m6-10-2 10','#685d46',1.7)+path('M0 10h11l-2 8H2Z','#876d48')
 s+='<g class="balloon">'+group(balloon,542,128,.85)+'</g>'
 return s+'<style>.balloon{animation:float 8s ease-in-out infinite alternate}.train{animation:rail 16s linear infinite alternate}@keyframes float{to{transform:translate(10px,-9px)}}@keyframes rail{to{transform:translate(86px,-4px)}}@media(prefers-reduced-motion:reduce){.balloon,.train{animation:none}}</style><rect width="1000" height="620" fill="url(#paper)" pointer-events="none"/></svg>'
(P/'valley.svg').write_text(scene())

import re
(P/'valley-still.svg').write_text(re.sub(r'<style>.*?</style>','',scene()))
