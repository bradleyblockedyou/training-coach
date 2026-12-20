import json, datetime as dt
D=dt.date
start=D(2026,12,21)
E=4.4
NOM={'E':4.4,'T':5.5,'I':6.0,'R':6.9,'P5':6.45,'PH':6.29}
def seg(kind,mins,key,label=None): return {'k':kind,'min':mins,'p':key,'l':label or ''}
def reps(n,on,key,off,label):
    out=[]
    for i in range(n):
        out.append(seg('work',on,key,label))
        if i<n-1: out.append(seg('rec',off,'E','Jog'))
    return {'reps':n,'on':on,'off':off,'key':key,'segs':out}
def q(title,kind,wu,main,cd,why):
    segs=[seg('wu',wu,'E','Warm-up')]+main['segs']+[seg('cd',cd,'E','Cool-down')]
    mi=sum(s['min']/60*NOM[s['p']] for s in segs)
    return {'type':'quality','q':kind,'title':title,'segs':segs,'group':{k:main[k] for k in ('reps','on','off','key')},'mi':round(mi,2),'why':why}
def cont(mins,key,label):
    return {'reps':1,'on':mins,'off':0,'key':key,'segs':[seg('work',mins,key,label)]}
def combo(parts):
    segs=[];
    for i,p in enumerate(parts):
        if i: segs.append(seg('rec',3,'E','Jog'))
        segs+=p['segs']
    return {'reps':None,'on':None,'off':None,'key':None,'segs':segs}
T=lambda n,m,off=2: reps(n,m,'T',off,'Threshold')
I=lambda n,m,off: reps(n,m,'I',off,'Interval')
R=lambda n,m=1,off=1.5: reps(n,m,'R',off,'Repetition')
P5=lambda n,m,off: reps(n,m,'P5',off,'5K goal pace')
PH=lambda n,m,off: reps(n,m,'PH',off,'Half goal pace')
WHY={'T':'Threshold raises the pace you can hold before you start to fade. It matters most for both the 5K and the half.',
 'I':'Interval pace works your aerobic ceiling (VO2max). Reps of 3–5 minutes, no longer.',
 'R':'Short, fast and relaxed: running economy and leg speed. Full recovery between reps.',
 'P5':'Race pace, practised. If your form falls apart, drop to sub-30 pace (6.2 mph) and finish the set.',
 'PH':'Half-marathon goal pace, so race day feels familiar.'}
def tq(n,m,off=2): return q(f'Threshold {n} × {m} min' if n>1 else f'Threshold {m} min steady','T',12,T(n,m,off) if n>1 else cont(m,'T','Threshold'),10,WHY['T'])
def iq(n,m,off): return q(f'Intervals {n} × {m} min','I',12,I(n,m,off),10,WHY['I'])
def rq(n): return q(f'Reps {n} × 1 min fast','R',12,R(n),10,WHY['R'])
def p5q(n,m,off): return q(f'5K pace {n} × {m} min','P5',12,P5(n,m,off),10,WHY['P5'])
def phq(n,m,off): return q(f'Half pace {n} × {m} min','PH',12,PH(n,m,off),10,WHY['PH'])
# weeks: (block, total, long, Q1, Q2, special dict)
W=[
('Foundation',21,5.5,tq(3,6),rq(8),{'q2day':3}),
('Foundation',23,6.5,tq(3,8),rq(10),{}),
('Corona build',25,7.5,tq(2,12,3),iq(5,3,2),{}),
('Corona build · cutback',20,None,tq(3,6),None,{'race':(6,'Rose Bowl 5K','C','Benchmark. Run it hard. This race sets your first real VDOT.'),'noL2':True}),
('Corona build',26,8,tq(3,10),iq(6,3,2),{}),
('Corona build',28,9,tq(4,8),iq(5,4,3),{}),
('Corona build',30,10,tq(1,20),iq(6,4,3),{}),
('Corona build · cutback',24,7,tq(3,8),iq(4,3,2),{}),
('Corona sharpen',28,8,tq(2,12,3),p5q(5,4,2),{}),
('Corona race week',19,4,p5q(3,3,3),None,{'race':(5,'Corona 5000','A','Goal race. A: sub-28:52 (PR). B: sub-30. C: beat 30:24 (course PR).'),'taper':True}),
('Half build',26,9,tq(3,8),None,{'race':(5,'LA 5K','C','Run it at a hard tempo effort, not all-out. Date to confirm (LA Marathon weekend).'),'noL2':True}),
('Half build',29,11,tq(3,10),iq(5,4,3),{}),
('Half build',31,13.1,tq(2,12,3),None,{'virtual':True,'l2easy':True}),
('Half build · cutback',24,8,tq(3,8),rq(8),{}),
('Half build',31,11,tq(2,15,3),phq(3,10,3),{}),
('Half build',33,12,tq(3,12,3),iq(5,4,3),{'longHM':2}),
('Half build',33,10,tq(2,15,3),None,{'race':(5,'Santa Ana 5K','C','A training run. Add 2 mi easy before and 1 after, and run the 5K at threshold-plus effort.'),'noL2':True}),
('Half build',34,13,tq(4,8),phq(2,15,3),{'longHM':3}),
('Half build · cutback',27,8,tq(3,8),None,{'race':(5,'OC Fair 5K','C','Sharpening, 3 weeks out from Brooklyn. Race it, with no taper. Date to confirm (OC Marathon weekend).'),'noL2':True}),
('Half build',34,12,tq(2,15,3),phq(3,12,3),{'longHM':4}),
('Brooklyn taper',27,9,tq(3,8),phq(2,10,3),{'lightL2':True}),
('Brooklyn race week',20,None,phq(3,5,3),None,{'race':(5,'Brooklyn Half','A','Goal race. A: sub-2:05. B: sub-2:15. If your prediction reaches 2:00, we go for sub-2.'),'taper':True,'half':True}),
]
L1={'id':'L1','name':'Lift 1','items':[('Back squat','3×5','Start 115'),('Bench press','3×5','Start 115'),('Barbell row','3×8','Start 95'),('Pull-up negatives','3×3','5–10 s down'),('Standing calf raise','3×12','')]}
L2={'id':'L2','name':'Lift 2','items':[('Romanian deadlift','3×5','Start 75'),('Paused bench','3×5','1 s pause. Start 105'),('Overhead press','3×6','DB 40s'),('Pull-ups, assisted or negatives','3×5',''),('Bulgarian split squat','2×8 / leg',''),('Tib raise + band eversion','2×20 · 2×15','Heel work'),('Plank','3×30 s','')]}
days=[]
for wi,(block,total,long,q1,q2,sp) in enumerate(W):
    ws=start+dt.timedelta(weeks=wi)
    week=[None]*7
    # rest wed
    week[2]={'type':'rest','title':'Rest','mi':0}
    week[1]=dict(q1); week[1]['lift']='L1'
    if sp.get('taper'): week[1]['liftNote']='Upper body only, light. No heavy legs within 4 days of the race.'
    q2day=sp.get('q2day',4)
    if q2:
        week[q2day]=dict(q2); week[q2day]['lift']='L2'
        if sp.get('lightL2'): week[q2day]['liftNote']='Two sets each, nothing near failure.'
    race=sp.get('race')
    if race:
        rd,name,cls,note=race
        dist=13.1 if sp.get('half') else 3.1
        week[rd]={'type':'race','title':name,'cls':cls,'note':note,'mi':round(dist+2.5,1),'raceDist':dist}
    if sp.get('taper'):
        week[4]={'type':'easy','title':'Shakeout','mi':2,'strides':4,'note':'20 minutes easy, 4 strides. Legs should feel springy.'}
        week[6]={'type':'rest','title':'Rest · walk','mi':0} if sp.get('half') else {'type':'easy','title':'Easy 4 mi','mi':4,'note':'Easy recovery run, the day after the race.'}
    if sp.get('virtual'):
        week[6]={'type':'long','title':'Virtual half: 13.1, finish only','mi':13.1,'note':'Not a goal and not a race. Easy effort, walk whenever you want; just finish the distance in one go. Fuel every 30–40 min after the first 45.'}
    elif long and week[6] is None:
        lt=f'Long run {long:g} mi'
        n='Easy, HR ≤ 145. Walk breaks are fine.'
        if sp.get('longHM'): lt+=f', last {sp["longHM"]} at half pace'; n=f'Easy for the first {long-sp["longHM"]:g} mi, then {sp["longHM"]} mi at half goal pace.'
        week[6]={'type':'long','title':lt,'mi':long,'note':n,'hm':sp.get('longHM',0)}
    if sp.get('half') and week[6] is None: week[6]={'type':'rest','title':'Rest','mi':0}
    if wi==3 and week[6]['type']!='race': pass
    # easy fill
    fixed=sum((d or {}).get('mi',0) for d in week)
    rem=max(0,total-fixed)
    easy=[i for i in (0,3,4,5) if week[i] is None]
    wts={0:.30,3:.35,4:.30,5:.35}
    tw=sum(wts[i] for i in easy)
    for i in easy:
        mi=max(2,round(rem*wts[i]/tw*4)/4)
        if sp.get('taper') and i in (0,3): mi=3
        week[i]={'type':'easy','title':f'Easy {mi:g} mi','mi':mi}
        if i in (3,5): week[i]['strides']=4
        if sp.get('noL2') and i==4: week[i]['note']='No Lift 2 this week: race '+('tomorrow.' if race and race[0]==5 else 'on Sunday.')
        if sp.get('l2easy') and i==4: week[i]['lift']='L2'
    for i in range(7):
        d=week[i]; d['date']=(ws+dt.timedelta(days=i)).isoformat(); d['week']=wi+1; d['block']=block
        if d['type'] in ('long',):
            d['segs']=[seg('easy',round(d['mi']/E*60),'E','Long')]
        if d['type']=='easy':
            d['title']=f'Easy {d["mi"]:g} mi' if d['title'].startswith('Easy') else d['title']
            d['segs']=[seg('easy',round(d['mi']/E*60),'E','Easy')]
        days.append(d)
    # christmas: W1 q2 on Thu 24, Fri 25 easy
weeks=[{'n':i+1,'block':w[0],'target':w[1],'start':(start+dt.timedelta(weeks=i)).isoformat()} for i,w in enumerate(W)]
plan={'version':1,'start':start.isoformat(),'days':days,'weeks':weeks,'lifts':{'L1':L1,'L2':L2},
 'races':[
  {'date':'2027-01-17','name':'Rose Bowl 5K','cls':'C','dist':5000},
  {'date':'2027-02-27','name':'Corona 5000','cls':'A','dist':5000,'goals':[['A','Sub-28:52 (PR)',28*60+52],['B','Sub-30:00',1800],['C','Beat 30:24 (course PR)',30*60+24]]},
  {'date':'2027-03-06','name':'LA 5K','cls':'C','dist':5000,'tbc':True},
  {'date':'2027-03-21','name':'Virtual half','cls':'finish','dist':21097},
  {'date':'2027-04-17','name':'Santa Ana 5K','cls':'C','dist':5000},
  {'date':'2027-05-01','name':'OC Fair 5K','cls':'C','dist':5000,'tbc':True},
  {'date':'2027-05-22','name':'Brooklyn Half','cls':'A','dist':21097,'ballot':True,'tbc':True,'goals':[['A','Sub-2:05',7500],['B','Sub-2:15',8100],['Push','Sub-2:00 if the prediction gets there',7200]]}]}
json.dump(plan,open('plan.json','w'),indent=0)
for w in weeks:
    ds=[d for d in days if d['week']==w['n']]
    print(w['n'],w['start'],w['block'],'target',w['target'],'sum',round(sum(d['mi'] for d in ds),1),' | '.join(f"{d['title']}({d['mi']})"+('+'+d['lift'] if d.get('lift') else '') for d in ds))
