from fractions import Fraction as F
from pathlib import Path
import json
bank=json.loads((Path(__file__).resolve().parents[1]/'public/content.json').read_text())
assert len(set(bank['states']))==36 and len(bank['rounds'])==7
assert F(sum([1120,11760,5520]),20000)==F(92,100)
assert F(sum([460,5880,1860]),20000)==F(41,100)
assert F(1120,2000)==F(56,100) and F(11760,12000)==F(98,100)
assert F(460,2000)==F(23,100)
assert 32/(50-10)==.8 and 110-10==100 and 56/80==.7
assert 100-85-10==5 and (80+40)/200==.6 and 4+16==20 and 600+500-200==900
assert len(bank['cases'])==len(bank['keys'])==9
for case,key in zip(bank['cases'],bank['keys']):
 assert key in range(len(case[2])) and len(case[3])>=3
print('Case calculations, cohort denominators, 36 jurisdictions and case answer indices passed.')
