import fitz, json, re, sys
import os
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PDF=os.path.join(ROOT,'Goethe-Zertifikat_B1_Wortliste.pdf')
d=fitz.open(PDF)
FIRST,LAST=16,102   # 1-based alphabetical pages

def lines_of(pg):
    out=[]
    for b in pg.get_text('dict')['blocks']:
        for l in b.get('lines',[]):
            t=''.join(s['text'] for s in l['spans'])
            if not t.strip(): continue
            x0,y0,x1,y1=l['bbox']
            if y0<80 or y0>790: continue
            out.append([x0,y0,t])
    return out

def zone(x):
    if x<131.3: return ('L','h')
    if x<300: return ('L','e')
    if x<410.5: return ('R','h')
    return ('R','e')

def group(ls):
    # merge same-baseline fragments, then group by vertical gap
    ls=sorted(ls,key=lambda l:(round(l[1]),l[0]))
    rows=[]
    for x,y,t in ls:
        if rows and abs(rows[-1][1]-y)<3: rows[-1][2]+=t if rows[-1][2].endswith(' ') or t.startswith(' ') else ' '+t
        else: rows.append([x,y,t])
    gs=[]
    for r in rows:
        if gs and r[1]-gs[-1][-1][1]<15: gs[-1].append(r)
        else: gs.append([r])
    return gs

def join(lines):
    s=''
    for t in lines:
        t=t.strip()
        if not s: s=t; continue
        if s.endswith('-') and not s.endswith(' -') and t and t[0].islower() and not re.match(r'(und|oder|bzw)\b',t):
            s=s[:-1]+t
        elif s.endswith('-') and not s.endswith(' -') and t and t[0].isupper() and len(s)>1 and s[-2].isalpha():
            s=s+t
        elif s.endswith('/'): s=s+t
        else: s=s+' '+t
    return re.sub(r'\s+',' ',s).strip()

def split_examples(rows,ebase=None):
    exs=[];cur=[]
    for r in rows:
        x,t=(r[0],r[2]) if not isinstance(r,str) else (0,r)
        if re.match(r'\s*\d+\.(\s|[A-ZÄÖÜ])',t) and cur and (ebase is None or x<ebase+5):
            exs.append(join(cur));cur=[]
        cur.append(t)
    if cur: exs.append(join(cur))
    return [re.sub(r'^(\d+)\.(?=\S)',r'\1. ',e) for e in exs]

def gapsplit(rows):
    gs=[]
    for r in rows:
        if gs and r[1]-gs[-1][-1][1]<15: gs[-1].append(r)
        else: gs.append([r])
    return gs

def rows_of(ls):
    ls=sorted(ls,key=lambda l:(round(l[1]),l[0]))
    rows=[]
    for x,y,t in ls:
        if rows and abs(rows[-1][1]-y)<3: rows[-1][2]+=t if rows[-1][2].endswith(' ') or t.startswith(' ') else ' '+t
        else: rows.append([x,y,t])
    return rows

def split_at(groups,pred):
    out=[];changed=False
    for g in groups:
        cur=[g[0]]
        for i in range(1,len(g)):
            if pred(g,i):
                out.append(cur);cur=[];changed=True
            cur.append(g[i])
        out.append(cur)
    return out,changed


def noun(t):
    m=re.match(r'(?:der|die|das)\s+([A-ZÄÖÜ][\wäöüß]+)',t.strip())
    return m.group(1) if m else None

def fold(t): return t.lower().replace('ä','a').replace('ö','o').replace('ü','u')
def new_head(g,i,base):
    prev,cur=g[i-1],g[i]
    p=prev[2].strip(); c=cur[2].strip()
    sofar=join([r[2] for r in g[:i]])
    # restrict "sofar" to the current entry: walk back to last accepted split is handled by caller (g is re-evaluated left to right)
    if cur[0]>base+5 and prev[0]<base+2 and p.endswith('-') and re.fullmatch(r'[\wäöüÄÖÜß]+-(, [\wäöüß]+-)*',p): return True
    if re.search(r'[,→;:/]$',p) or (p.endswith('-') and not p.endswith(' -') and not p.endswith(',-')): return False
    if re.match(r'[(→/]|hat |ist |sich$|[A-Z]: |[A-Z], [A-Z]|(D|A|CH)\b',c): return False
    if re.search(r'\b(hat|ist|sich|es|der|die|das|als|ist/hat|hat/ist)$',p): return False
    if p.endswith('-') and re.fullmatch(r'(e|en|n|er|s|nen|se)',c): return False
    return None  # undecided
def entry_incomplete(txt):
    if txt.count('(')>txt.count(')'): return True
    t=txt.strip()
    if re.match(r'(der|die|das|die/das|der/die|der/das)\s+[A-ZÄÖÜ]',t): return False
    if re.match(r'(\([\wäöü-]+\)\s?|sich )?[a-zäöü]',t) and ',' in t and t.count(',')<3: return True   # verb with <4 forms
    return False
FORCE={(44,'L',305):False,(80,'L',525):False,(51,'L',107):False,(28,'R',206):False}
def split_heads(g,base,pno=0,col=''):
    out=[[g[0]]]
    for i in range(1,len(g)):
        r=new_head(g,i,base)
        k=(pno,col,round(g[i][1]))
        if k in FORCE: r=FORCE[k]
        cur=join([x[2] for x in out[-1]])
        if r is None:
            c=g[i][2].strip(); p=out[-1][0][2].strip()
            n1,n2=noun(p),noun(c)
            if entry_incomplete(cur): r=False
            elif n1 and n2 and p.startswith('der ') and c.startswith('die ') and fold(n1[:3])==fold(n2[:3]) and len(out[-1])==1: r=False
            else: r=True
        if r: out.append([g[i]])
        else: out[-1].append(g[i])
    return out
entries=[];warn=[]
for pno in range(FIRST,LAST+1):
    ls=lines_of(d[pno-1])
    for col in 'LR':
        base=35.2 if col=='L' else 314.6
        hr=[r for r in rows_of([l for l in ls if zone(l[0])==(col,'h')])
            if not (re.fullmatch(r'[A-ZÄÖÜ]|\d',r[2].strip()) or 'Alphabetischer Wortschatz' in r[2])]
        er=rows_of([l for l in ls if zone(l[0])==(col,'e')])
        hg=gapsplit(hr); eg=gapsplit(er)
        hg=[x for g in hg for x in split_heads(g,base,pno,col)]
        ebase=131.6 if col=='L' else 411.1
        eg,_=split_at(eg,lambda g,i: re.match(r'\s*1\.\s',g[i][2]) is not None and g[i][0]<ebase+5)
        # continuation of previous column's last example
        cont=None
        if eg and re.match(r'\s*([2-9]|\d\d)\.',eg[0][0][2]): cont=eg.pop(0)
        heads=[g for g in hg if not (len(g)==1 and re.fullmatch(r'[\wäöüÄÖÜß]+-(, [\wäöü]+-)?',g[0][2].strip()) and g[0][0]<base+2 and g[0][2].strip()[0].isupper()==g[0][2].strip()[0].isupper() and False)]
        if cont is None and len(eg)==len(hg)+1 and eg[0][0][1]<90 and hg and hg[0][0][1]>eg[0][-1][1]: cont=eg.pop(0)
        if len(eg)<len(hg):
            hs=[h[0][1] for h in hg]
            eg,_=split_at(eg,lambda g,i: any(abs(h-g[i][1])<3 for h in hs) and not re.match(r'\s*\d+\.\s',g[i][2]))
        if cont is not None:
            if entries: entries[-1]['ex']+=split_examples(cont,ebase); entries[-1]['cont']=True
            else: warn.append(('CONT?',pno,col))
        pairs={}
        if len(eg)==len(hg):
            pairs={i:i for i in range(len(hg))}
        else:
            n,m=len(hg),len(eg); INF=1e9; SKIP=40
            D=[[INF]*(m+1) for _ in range(n+1)]; B=[[None]*(m+1) for _ in range(n+1)]
            D[0][0]=0
            for i in range(n+1):
                for j in range(m+1):
                    if D[i][j]>=INF: continue
                    if i<n and j<m:
                        c=D[i][j]+abs(eg[j][0][1]-hg[i][0][1])
                        if c<D[i+1][j+1]: D[i+1][j+1]=c;B[i+1][j+1]='M'
                    if i<n and D[i][j]+SKIP<D[i+1][j]: D[i+1][j]=D[i][j]+SKIP;B[i+1][j]='H'
                    if j<m and D[i][j]+SKIP<D[i][j+1]: D[i][j+1]=D[i][j]+SKIP;B[i][j+1]='E'
            i,j=n,m
            while i or j:
                t=B[i][j]
                if t=='M': pairs[i-1]=j-1;i-=1;j-=1
                elif t=='H': i-=1
                else:
                    warn.append(('ORPHAN_EX',pno,col,round(eg[j-1][0][1]),join([r[2] for r in eg[j-1]])[:110])); j-=1
        for i,g in enumerate(hg):
            de=join([r[2] for r in g])
            ex=split_examples(eg[pairs[i]],ebase) if i in pairs else []
            if i not in pairs: warn.append(('NOEX',pno,col,round(g[0][1]),de))
            dy=round(eg[pairs[i]][0][1]-g[0][1]) if i in pairs else None
            entries.append({'de':de,'ex':ex,'page':pno,'col':col,'y':round(g[0][1]),'dy':dy,'sub':g[0][0]>base+5})

# ---- manual patches / validation
PREFIX=re.compile(r'[\wäöüÄÖÜß]+-(, [\wäöüß]+-)*$')
out=[]
for e in entries:
    if not e['ex'] and PREFIX.match(e['de']): e['heading']=True
    if e['de'].startswith('der Briefträger'): e['de']='der Briefträger, - / die Briefträgerin, -nen → CH: Pöstler'
    out.append(e)
for i,e in enumerate(out):
    if e['de']=='behindert' and not e['ex']:
        prev=out[i-1]; e['ex']=[re.sub(r'^\d+\.\s*','',prev['ex'][1])]; prev['ex']=[re.sub(r'^\d+\.\s*','',prev['ex'][0])]
entries=out
for e in entries:
    nums=[int(m.group(1)) for x in e['ex'] for m in [re.match(r'(\d+)\.',x)] if m]
    if nums and (nums!=list(range(1,len(nums)+1)) or len(nums)!=len(e['ex'])):
        warn.append(('NUMBERING',e['page'],e['col'],e['y'],e['de'][:40],nums,len(e['ex'])))
    if len(e['ex'])>1 and not nums: warn.append(('MULTI_UNNUM',e['page'],e['col'],e['y'],e['de'][:40],e['ex']))
json.dump(entries,open(os.path.join(ROOT,'tools','pdf_entries_raw.json'),'w'),ensure_ascii=False,indent=1)
print(len(entries),'entries;',len(warn),'warnings')
for w in warn: print(w)
import collections
print(collections.Counter(e['dy'] for e in entries))
for e in entries:
    if e['dy'] not in (0,None) and abs(e['dy'])>12: print('DY',e['page'],e['col'],e['y'],e['dy'],e['de'][:40],'|',e['ex'][0][:50])
