"""Record the standalone edition in a real WebKitGTK view. Requires ffmpeg with x11grab."""
from webkit import *
resize(win,1280,800);visit((P/'Vidya-Valley-Rehearsal.html').as_uri());wait(1)
proc=subprocess.Popen(['ffmpeg','-loglevel','error','-y','-f','x11grab','-framerate','15','-video_size','1280x800','-i',os.environ['DISPLAY'],'-c:v','libx264','-preset','veryfast','-crf','23','-pix_fmt','yuv420p','-movflags','+faststart',str(P/'evidence/Gameplay.mp4')],stdin=subprocess.PIPE)
try:
 wait(1.2);click('demo');select('#state','Delhi');click('join');click('seed-0');click('simulate');wait(1)
 click('next')
 for i in [29,18,21,10,14]:select('#estimate',str(i));js("document.querySelector('#estimate').dispatchEvent(new Event('input'))");click('estimate')
 click('reveal');wait(1);click('next');click('pre-1');click('clue');wait(1)
 for i in range(4):click('site-'+str(i))
 click('lasso')
 for i in range(4):click('sort-'+str(i))
 click('post-0');wait(1.5);click('next')
 for i in [0,0,0,0,1,2,2,1]:click('shield-'+str(i))
 snap('circuit-desktop');wait(.6)
 for i in range(5):click('wire-'+str(i))
 for i in [0,1,1,0,1]:click('ai-'+str(i))
 wait(.6);click('next');select('#kind','Solution');select('#body','Verify pending uploads against the open-school calendar every Friday.');click('plant');js("document.querySelector('.garden').scrollIntoView({block:'center'})");wait(1);snap('garden-final');click('next');select('#body','Review missing returns with each block coordinator for six weeks.');click('plant');wait(.7);click('next');wait(1.2);snap('rehearsal-finale')
 assert value("document.body.innerText.includes('Small steps.')")
finally:
 proc.communicate(b'q',timeout=15)
