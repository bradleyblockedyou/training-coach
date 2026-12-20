# Usage: python3 extract.py Longview.html  -> writes engine.js next to the sims
import re, sys
s = open(sys.argv[1]).read()
eng = re.findall(r'<script>(.*?)</script>', s, re.S)[0].replace('"use strict";', '')
open('engine.js', 'w').write(eng + '\nmodule.exports={program,plan,decide,report,review,date,add,goal,quality,pace,fitness,prediction,vdot,targets,longs,get db(){return db},set db(v){db=v},defaults};')
