import sys
from pathlib import Path
from playwright.sync_api import sync_playwright
base=Path(__file__).resolve().parents[1]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 page=b.new_page(viewport={'width':1440,'height':900})
 page.goto((base/'Vidya-Valley-Rehearsal.html').as_uri())
 page.locator('h1').wait_for()
 page.screenshot(path=str(base/'evidence'/('home-'+sys.argv[1]+'.png')))
 page.get_by_text('Enter rehearsal →').click()
 page.locator('#state').select_option('Delhi')
 page.get_by_text('Enter the valley →').click()
 page.screenshot(path=str(base/'evidence'/('arrival-'+sys.argv[1]+'.png')))
 page.get_by_text('Next round →').click()
 page.get_by_text('Next round →').click()
 page.locator('[data-act="pre-0"]').click()
 page.locator('[data-act="clue"]').click()
 page.screenshot(path=str(base/'evidence'/('investigation-'+sys.argv[1]+'.png')))
 b.close()
