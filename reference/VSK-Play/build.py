from pathlib import Path
import base64,json
base=Path(__file__).resolve().parent
p=base/'public'
assets={f.name:'data:image/svg+xml;base64,'+base64.b64encode(f.read_bytes()).decode() for f in p.glob('*.svg')}
html=(p/'index.html').read_text().replace('<link rel="stylesheet" href="/assets/style.css">','<style>'+(p/'style.css').read_text()+'</style>').replace('<script src="/assets/app.js"></script>','<script>window.OFFLINE=true;window.BANK='+(p/'content.json').read_text()+';window.ASSETS='+json.dumps(assets)+'</script><script>'+(p/'app.js').read_text()+'</script>')
(base/'Vidya-Valley-Rehearsal.html').write_text(html)
