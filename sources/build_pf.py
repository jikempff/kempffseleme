import warnings; warnings.filterwarnings('ignore')
import sys; sys.path.insert(0,__import__('os').path.dirname(__import__('os').path.abspath(__file__)))
from neon import neon
import pymupdf,io,os,re,json
from html import escape as E
from PIL import Image
d=pymupdf.open('assets/portfolio.pdf')
Image.MAX_IMAGE_PIXELS=None
D='originals/'
import glob,subprocess
def src(k): return glob.glob(D+'*'+k+'.*')[0]
def shot(name,pg,r,w):
    # pg: page of the portfolio, or (file key, page) for a pdf, or file key for an image (r in fractions)
    if isinstance(pg,str):
        im=Image.open(src(pg)); im=(im.convert('RGBA') if im.mode in('RGBA','P','LA') else im.convert('RGB'))
        if im.mode=='RGBA': bg=Image.new('RGB',im.size,'black' if name.startswith('eixo') else 'white'); bg.paste(im,mask=im.split()[3]); im=bg
        if r: im=im.crop((round(r[0]*im.width),round(r[1]*im.height),round(r[2]*im.width),round(r[3]*im.height)))
        im=neon(im,pg); w=min(w,im.width); im=im.resize((w,round(im.height*w/im.width)),Image.LANCZOS)
        return put(name,im)
    f='assets/portfolio.pdf'
    if isinstance(pg,tuple): f,pg=src(pg[0]),pg[1]
    r=pymupdf.Rect(r); z=w/r.width
    W=round(w); H=round(r.height*z)
    raw=subprocess.run(['pdftoppm','-f',str(pg),'-l',str(pg),'-r',str(72*z),'-x',str(round(r.x0*z)),'-y',str(round(r.y0*z)),'-W',str(W),'-H',str(H),'-png',f],capture_output=True).stdout
    im=Image.open(io.BytesIO(raw)).convert('RGB')
    return put(name,im)
def put(name,im):
    q=80
    out=f'assets/portfolio/{name}.webp'; im.save(out,'WEBP',quality=q,method=6); 
    sm=im.resize((800,round(im.height*800/im.width)),Image.LANCZOS); sm.save(f'assets/portfolio/{name}-800.webp','WEBP',quality=78,method=6)
    return im.size
P=[{'slug': 'super-man', 'title': 'super m.a.n.', 'year': '2022–2023', 'place': 'Madrid', 'type': 'Master’s thesis', 'prof': 'Víctor Navarro and Juan Herreros', 'text': ['The legacy of the archaeology museum as a type dates back to the 18th century, when kingdoms and empires were established. At a time when knowledge institutions are perceived to be in crisis, the role of the National Archaeological Museum (M.A.N.) changes. With an anti-colonialist attitude, the museum expands its temporary exhibition spaces and offers new programmes.', 'The project refers to heritage and tries to have the least visual influence when people are near the museum. From far away it is a claim, appearing and disappearing with special attention to the heights of Madrid.', 'Current spaces are reorganised while more inclusive and diverse programmes are accommodated. They are organised into separate platforms, intermediate planes and flowing boxes, which together dictate the distinctive faceted form of the project.'], 'im': [('view', 'p239i0', None, 2400, 'The extension above the National Archaeological Museum, seen from Calle Serrano'), ('interior', 'r33vuf', None, 2200, 'The new exhibition level'), ('section', 6, (0, 135, 708.6, 498.9), 2200, 'Section'), ('axonometric', 9, (0, 0, 708.6, 498.9), 2200, 'Sectional axonometric, with sun, view and sky exposure studies'), ('courtyard', 'q217fy', None, 1300, 'The courtyard under the new roof'), ('hall', 'lziieg', None, 1300, 'The entrance hall'), ('plan', 7, (0, 0, 708.6, 498.9), 2200, 'Fifth floor plan'), ('skin', 10, (0, 0, 708.6, 498.9), 2200, 'The skin as a project strategy')]}, {'slug': 'scoring-the-sky', 'title': 'scoring the sky', 'year': '2026', 'place': 'New York City', 'type': 'Master’s thesis', 'prof': 'Christopher Leung', 'role': 'supervisor', 'award': 'Alasdair Turner Prize', 'link': ('/assets/w_scoring-the-sky.pdf', 'Read the thesis'), 'text': ['New York has written four rulebooks over the same ground: the unregulated street wall before 1916, the setback envelope of 1916, the tower-in-plaza of 1961, and the contextual street wall the 1982 Midtown amendments restored. The 1984 Daylight Evaluation Chart gave the city a way to score the result: the share of sky a pedestrian keeps.', 'The thesis tests the four against each other. Four lot typologies are each evolved under every regime, ten thousand individuals at a time, against daylight and buildable volume. Fifteen Midtown buildings are then scored by the same procedure and checked against measured sky.', 'The regime written to deliver light to the street is the one that surrenders the most ground in the attempt.'], 'im': [('envelopes', ('2y0hnh', 4), (232, 24, 684, 475), 1800, 'Best-scoring envelopes, before 1916 and under the 1916 rules'), ('envelopes-2', ('2y0hnh', 5), (232, 24, 684, 475), 1800, 'Best-scoring envelopes under the 1961 and 1982 rules'), ('@retained', None, None, 0, 'How much of the possible design space each rulebook leaves open, across the four lot types'), ('chart', ('2y0hnh', 2), (26, 190, 686, 476), 2200, 'The Daylight Evaluation Chart, read from the street centreline'), ('map', ('2y0hnh', 6), (236, 26, 684, 475), 2000, 'The fifteen buildings among Midtown’s office stock')]}, {'slug': 'vertical-village', 'title': 'vertical village', 'year': '2021', 'place': 'Munich', 'type': 'Studio project', 'prof': 'Francis Kéré, Inês Dantas and Barbara Schudock', 'team': 'Team project', 'text': ['Houses with gardens, piled up to form a vertical village, where residents find open-air spaces and the independence of living in a house. They are stacked into three volumes of seven, eight and nine floors, connected by platforms.', 'A community centre, cafeteria, day-care and gym give residents a place to meet, pick up food, practise sport and leave the children while they work, even in a future lockdown. This is what makes a social and cohesive community.', 'At the scale of the city, stairs and small buildings link the plaza to the abandoned railway, which becomes a green space for the entire neighbourhood.'], 'im': [('elevation', '038cbm', None, 2300, 'Elevation to Lagerhausstrasse'), ('platforms', 'g7l8qf', None, 2300, 'Life on the platforms'), ('axonometric', 't02vw4', None, 2400, 'Axonometric'), ('plaza', '3aavp1', None, 1800, 'The plaza and the co-working houses'), ('model', 'e7p4w3', None, 1300, 'Model, 1:200'), ('interior', '7me0x0', None, 1300, 'Interior model'), ('plan', 'pvw7x6', (0, 0.16, 0.94, 0.86), 2400, 'Ground floor plan'), ('sections', '5u1a9v', (0.02, 0.03, 0.98, 0.46), 2400, 'Section and elevation along the railway')]}, {'slug': 'morphogenetic-midtown', 'title': 'morphogenetic midtown', 'year': '2026', 'place': 'New York City', 'type': 'Programming project', 'prof': 'Martha Tsigkari', 'text': ['In 1916 New York adopted the United States’ first comprehensive zoning resolution, which introduced a prescriptive geometric envelope. This project takes that envelope as a morphological grammar: the seven genes of the genotype map directly to its legal parameters, from base height and setbacks to tower height and coverage.', 'The 1984 Daylight Evaluation Chart is the fitness function. It measures the sky visible from the public street as a numerical score suitable for optimisation.', 'A genetic algorithm closes the loop between the two. The implementation is a single C# component in Grasshopper, working on real Midtown lot polylines.'], 'im': [('score', 16, (237.5, 27.5, 680.5, 300), 2000, 'Daylight score per lot'), ('generations', 15, (20, 20, 688, 479), 2200, 'Generated variations'), ('algorithm', 14, (237, 27, 681, 472), 1800, 'The algorithm')]}, {'slug': 'iberian-pavilion', 'title': 'iberian pavilion + italo-iberian foundation', 'year': '2022', 'place': 'Venice', 'type': 'Studio project', 'prof': 'Gonzalo Moure', 'text': ['The project proposes a new pavilion at the Venice Biennale that brings together Spain and Portugal, and three buildings for the Italo-Iberian Foundation: an administrative and teaching area; a library, conference room and exhibition spaces; and a residential area for fellows and researchers.', 'With a clear structure, the project creates new public squares on an urban scale. It opens the back street to the southwest to connect it with the entrance to the Biennale, while the new pavilion takes the current place of the Spanish Pavilion, connected to the foundation.'], 'im': [('street', 'ohuxvj', (0, 0, 1, 0.4745), 2300, 'View from the street'), ('square', 'ohuxvj', (0, 0.5255, 1, 1), 2300, 'The foundation and the new pavilion'), ('site', 'i1mqpp', None, 2200, 'Site and the gardens of the Biennale'), ('elevations', 23, (20, 160, 690, 480), 2200, 'Current state, longitudinal elevation and section'), ('plans', 24, (0, 0, 708.6, 498.9), 2200, 'Current state and ground floor'), ('floors', 25, (0, 0, 708.6, 498.9), 2200, 'First and second floors')]}, {'slug': 'asymptotic-gridshells', 'title': 'asymptotic gridshells', 'year': '2025–2026', 'place': '', 'type': 'Digital studio project', 'prof': 'Sherif Tarabishy, Marcin Kosicki, Adam Davis, Vishu Booshan, Tommaso Casucci and Valentina Soana', 'team': 'Team project', 'text': ['The first part, adaptive behaviour, investigates deployable asymptotic gridshells derived from minimal surfaces, focusing on achieving transformation through geometric logic rather than mechanical complexity. Digital simulations and physical models show that deployability is embedded in the flat-state geometry of the system and enabled through articulated joints rather than bending capacity alone.', 'The second part, a case study guide, moves from continuous NURBS-based workflows to meshes through a comparative matrix of six progressively complex case studies. The findings reveal a non-linear relationship between geometry and performance, with a zone of controlled complexity where the structure achieves balanced axial transfer, uniform stress and feasible fabrication.'], 'im': [('surface', 17, (238.5, 28.5, 679.5, 471.5), 1800, 'Asymptotic gridshell surface'), ('process', 18, (20, 20, 688, 479), 2200, 'From the 3-Enneper surface to the flattened model'), ('cases', 19, (232, 20, 688, 479), 1800, 'The six case studies')]}, {'slug': 'mnau', 'title': 'mnau', 'year': '2021', 'place': 'Madrid', 'type': 'Studio project', 'prof': 'Gonzalo Moure', 'text': ['The project reshapes the existing Museo del Traje in Madrid to create a National Museum of Architecture and Urbanism. A new volume follows the rhythm and modulation of the principal building, and the programme is completed in the tower and the basement.', 'The central stairs are removed and vegetation is brought in to create new patios in the main volume and between it and the extension. Bridges open the basement to view, and a new garden to the north plays with the original organic garden to the south and east.'], 'im': [('section', '67u8dl', (0.06, 0.08, 0.94, 0.86), 2400, 'Section through the tower'), ('plan', 'ojhs12', (0, 0.17, 1, 0.82), 2000, 'Ground floor plan'), ('long-section', 'jl9lie', (0, 0.16, 1, 0.84), 2400, 'Longitudinal section')]}, {'slug': 'casas-vivas', 'title': 'casas vivas', 'year': '2021', 'place': 'San Rafael, Mendoza', 'type': 'Green technologies research', 'prof': 'Ferdinand Ludwig', 'team': 'Team project', 'text': ['Casas Vivas de Árboles is a long-standing project developed by the Argentinean couple Alberto and Loly Polkonsnik, focused on designing buildings primarily supported by living trees.', 'This research analyses four selected buildings. An interest in their construction processes and current condition led to a speculative outlook exploring two possible futures: one utopian and one dystopian. For each case, a computer-generated model was developed and complemented with 2D drawings to document its present state.'], 'im': [('futures', 26, (255, 15, 680, 485), 1700, 'Current state, dystopian future and utopian future'), ('development', 27, (0, 0, 354, 498.9), 1500, 'The buildings’ development over time'), ('drawings', 28, (165, 20, 690, 485), 2000, 'The four buildings')]}, {'slug': 'el-pardo', 'title': 'el pardo', 'year': '2017', 'place': 'Madrid', 'type': 'Studio project', 'prof': 'Juan Carlos Arnuncio and Emilio Pemjean', 'text': ['A house in the woods. Respecting the topography, it emerges from the curves and breaks the natural aspect of the site. With dynamic stairs inside and outside, it develops on three levels: a ground floor for the common areas, a more private first floor, and a rooftop with multiple uses that can also be reached from the hillside.'], 'im': [('stair', '034x01', (0.0337, 0.4762, 0.4825, 0.9512), 2000, 'Interior model, the stair'), ('axonometric', '7urzck', (0.004, 0.004, 0.996, 0.996), 1800, 'Axonometric'), ('models', '034x01', (0.03, 0.045, 0.975, 0.405), 2400, 'Site model'), ('living', '034x01', (0.5168, 0.4762, 0.9657, 0.9512), 2000, 'Interior model, the living room')]}, {'slug': 'uru-uru', 'title': 'uru-uru', 'year': '2019', 'place': 'Chipaya, Bolivia', 'type': 'Studio project', 'prof': 'Victoria Acebo and Paula Montoya', 'text': ['A church-like cult centre for the Uru-Chipaya community near Oruro, Bolivia, where the millenary civilisation currently lives. The proposal is a brick elliptical base with a metallic cross passage inside. The exterior is covered by a truss roof clad in totora, a plant that grows near Lake Poopó.'], 'im': [('drawings', 30, (225, 5, 708.6, 498.9), 2000, 'Floor plan, roof plan and exploded perspective')]}, {'slug': 'eixo-atlantico', 'title': 'eixo atlántico', 'year': '2020', 'place': 'Vigo, Viana do Castelo, Matosinhos', 'type': 'Studio project', 'prof': 'Ginés Garrido and Arturo Franco', 'text': ['An analysis of rising water in three cities on the Atlantic coast of Galicia and northern Portugal. Magenta marks the land flooded by 2050, pink by 2100.'], 'im': [('viana', 'a9vkun', (0.004, 0.006, 0.996, 0.993), 2200, 'Viana do Castelo'), ('vigo', 'xgim1c', (0.004, 0.006, 0.996, 0.994), 2200, 'Vigo'), ('matosinhos', 'w4asgm', (0.004, 0.006, 0.996, 0.994), 2200, 'Matosinhos')]}, {'slug': 'travesy', 'title': 'travesy', 'year': '2017', 'place': 'El Pardo, Madrid', 'type': 'Studio project', 'prof': 'Juan Carlos Arnuncio and Emilio Pemjean', 'text': ['A tower-like passage built from ramps that turn to frame particular views of the landscape. It would be used for birdwatching in El Pardo, Madrid.'], 'im': [('axonometric', '9jd0wf', None, 1600, 'Axonometric')]}, {'slug': 'glasshouse', 'title': 'glasshouse', 'year': '2018', 'place': 'Madrid', 'type': 'Studio project', 'prof': 'Juan Coll-Barreu', 'text': ['Glasshouse models created to shelter different programmes, such as performing arts or urban gardens, set in the surroundings of Plaza de España in Madrid: the Temple of Debod, the Sabatini Gardens and the plaza itself. The intersecting ellipsoids are designed with a triangulated structure of glass and steel, making the installations more ephemeral and temporary.'], 'im': [('models', 31, (238.5, 29.5, 679.5, 469.5), 1800, 'Glasshouse models')]}]

def retained():
    # Numbers from the thesis: hypervolume kept, relative to building with no envelope rules
    rows=[('before 1916',100,100),('1982',74,86),('1916',47,59),('1961',35,45)]
    X=lambda v:150+v*7.6
    o=['<svg class="work-chart" viewBox="0 0 960 330" role="img" aria-labelledby="ret-t"><title id="ret-t">Share of the design space each regime retains: before 1916, 100 per cent; 1982, 74 to 86; 1916, 47 to 59; 1961, 35 to 45.</title><defs><pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V8" stroke="#0a0a0a" stroke-width="2"/></pattern></defs>']
    for v in (0,25,50,75,100): o.append(f'<path d="M{X(v)} 20V270" stroke="#d8d8d8"/><text x="{X(v)}" y="300" text-anchor="middle">{v}%</text>')
    for k,(n,a,b) in enumerate(rows):
        y=34+k*60; lab=f'{a}%' if a==b else f'{a}–{b}%'
        o.append(f'<text x="0" y="{y+26}">{n}</text><rect x="{X(0)}" y="{y}" width="{a*7.6}" height="38" fill="#0a0a0a"/>')
        if b>a: o.append(f'<rect x="{X(a)}" y="{y}" width="{(b-a)*7.6}" height="38" fill="url(#hatch)" stroke="#0a0a0a"/><text x="{X(b)+10}" y="{y+26}" class="v">{lab}</text>')
    return ''.join(o)+'</svg>'
_q={p['slug']:p for p in P}
# No model photographs anywhere
_q['vertical-village']['im']=[x for x in _q['vertical-village']['im'] if x[0] not in('model','interior')]
_q['el-pardo']['im']=[('cutaway','houseclean',None,2400,'Sectional axonometric'),[x for x in _q['el-pardo']['im'] if x[0]=='axonometric'][0],
 ('section',('ein8fc',1),(0,250,595,595),2000,'Section through the living room'),('long-section',('f8ozkl',1),(0,215,595,480),2000,'Longitudinal section'),('elevations',('7d0ojf',1),(60,20,535,575),1600,'Elevations')]
_g=_q['asymptotic-gridshells']; _g['im']=[('surface',17,(238.5,28.5,679.5,471.5),1800,'Visualisation of an asymptotic gridshell facade'),
 ('process',18,(20,20,336,479),1800,'From the 3-Enneper surface to its members'),('stages',18,(342,22,688,270),2000,'Stages of flattening')]+[x for x in _g['im'] if x[0]=='cases']
def img(p,i,eager=False,sizes='(max-width: 860px) 92vw, 55vw'):
    n,pg,r,w,cap=p['im'][i]; W,H=[q for q,z in zip(p['size'],[z for z in p['im'] if z[0][0]!='@']) if z[0]==n][0]; b=f'/assets/portfolio/{p["slug"]}-{n}'
    return f'<img src="{b}-800.webp" srcset="{b}-800.webp 800w, {b}.webp {W}w" sizes="{sizes}" width="{W}" height="{H}" loading="lazy" decoding="async"'
def lnk(p):
    if 'link' not in p: return ''
    return f'<a class="cv-download" href="{p["link"][0]}" target="_blank" rel="noopener">{p["link"][1]}<span class="sr-only"> (PDF, opens in a new tab)</span></a>'
PICK=dict(zip([p['slug'] for p in P],'A'*len(P))); PICK.update({'vertical-village':'B','morphogenetic-midtown':'B','mnau':'C','uru-uru':'C','eixo-atlantico':'B'})
import os.path
def cover(p):
    n=p['slug']; h=os.path.dirname(os.path.abspath(__file__)); im=Image.open(f'{h}/sq2/{n}.png' if os.path.exists(f'{h}/sq2/{n}.png') else f'{h}/sq/{n}-{PICK[n]}.webp').convert('RGB'); b=f'assets/portfolio/{n}-cover'
    im.save(b+'.webp','WEBP',quality=80,method=6); im.resize((600,600),Image.LANCZOS).save(b+'-600.webp','WEBP',quality=80,method=6)
    return f'<img src="/{b}-600.webp" srcset="/{b}-600.webp 600w, /{b}.webp 1200w" sizes="(max-width: 540px) 92vw, 28vw" width="1200" height="1200" loading="lazy" decoding="async" alt="">'
cards=[];secs=[]
for p in P: p['size']=[shot(f"{p['slug']}-{n}",pg,r,w) for n,pg,r,w,c in p['im'] if n[0]!='@']
for k,p in enumerate(P):
    sub=' · '.join(x for x in (p['place'],p['year']) if x)
    cards.append(f'''        <li><a class="work-card" href="/portfolio/{p['slug']}" data-page="portfolio/{p['slug']}">
          <span class="work-thumb">{cover(p)}</span>
          <span class="work-name">{E(p['title'])}</span>
          <span class="work-sub">{E(sub)}</span>
        </a></li>''')
    meta=''.join(f'<div><dt>{a}</dt><dd>{E(v)}</dd></div>' for a,v in (('type',p['type']),('place',p['place']),('year',p['year']),(p.get('role') or ('professors' if (' and ' in p['prof']) else 'professor'),p['prof']),('team',p.get('team','')),('award',p.get('award',''))) if v)
    figs=[]
    for i,(n,pg,r,w,cap) in enumerate(p['im']):
        if n[0]=='@':
            figs.append(f'        <figure class="work-figure">{retained()}<figcaption>{E(cap)}</figcaption></figure>'); continue
        half=' half' if w<=1300 and len(p['im'])>2 else ''
        figs.append(f'''        <figure class="work-figure{half}"><a href="/assets/portfolio/{p['slug']}-{n}.webp" target="_blank" rel="noopener">{img(p,i)} alt="{E(p['title'])}: {E(cap[0].lower()+cap[1:] if not cap.startswith(('3D',)) else cap)}"><span class="sr-only"> (full size, opens in a new tab)</span></a><figcaption>{E(cap)}</figcaption></figure>''')
    nx=P[(k+1)%len(P)]
    secs.append(f'''    <section class="page work-page" id="portfolio/{p['slug']}" aria-label="{E(p['title'])}">
      <a class="work-back" href="/portfolio" data-page="portfolio"><span aria-hidden="true">&larr;</span> all projects</a>
      <h1 class="cv-name">{E(p['title'])}</h1>
      <div class="work-intro">
        <dl class="work-meta">{meta}</dl>
        <div class="work-text">{''.join('<p>'+E(t)+'</p>' for t in p['text'])}{lnk(p)}</div>
      </div>
      <div class="work-figures">
'''+'\n'.join(figs)+f'''
      </div>
      <a class="work-next" href="/portfolio/{nx['slug']}" data-page="portfolio/{nx['slug']}"><span class="work-sub">next project</span><span class="work-next-name">{E(nx['title'])} <span aria-hidden="true">&rarr;</span></span></a>
    </section>
''')
html=f'''    <!-- Portfolio: index, then one page per project -->
    <section class="page" id="portfolio" aria-label="Portfolio"><h1 class="sr-only">Portfolio</h1>
      <ul class="work-grid">
'''+'\n'.join(cards)+'''
      </ul>
      <a href="/assets/portfolio.pdf" class="cv-download" target="_blank" rel="noopener">Full portfolio<span class="sr-only"> (PDF, 57 MB, opens in a new tab)</span></a>
    </section>

'''+'\n'.join(secs)+'\n'
s=open('index.html').read()
def rep(a,b,n=1):
    global s
    assert s.count(a)==n,(a[:70],s.count(a)); s=s.replace(a,b)
rep('    <section class="page" id="cv" ',html+'    <section class="page" id="cv" ')
s=re.sub(r'<a href="/assets/portfolio.pdf" id="nav-portfolio".*?</a>','<a href="/portfolio" id="nav-portfolio" data-page="portfolio">portfolio</a>',s,1)
# project URLs are two levels deep, so every asset path must be root-absolute
s=s.replace('src="assets/','src="/assets/').replace('href="assets/','href="/assets/').replace('src="play.js','src="/play.js')
s=s.replace('srcset="assets/','srcset="/assets/').replace(' 480w, assets/',' 480w, /assets/')
slugs=[p['slug'] for p in P]
rep("  const internalPages = ['bio', 'writings', 'play', 'cv', 'contact'];\n","  const projects = "+json.dumps({p['slug']:p['title'] for p in P},ensure_ascii=False).replace('"',"'")+";\n  const internalPages = ['bio', 'portfolio', 'writings', 'play', 'cv', 'contact'];\n")
rep("contact: 'contact' };\n","contact: 'contact', portfolio: 'portfolio' };\n  Object.keys(projects).forEach(p => { internalPages.push('portfolio/' + p); pageTitles['portfolio/' + p] = projects[p]; });\n")
rep("""      el.classList.toggle('active', p === id);
      if (p === id) el""","""      const on = p === id.split('/')[0]; // project pages keep "portfolio" active
      el.classList.toggle('active', on);
      if (on) el""")
rep('''    /* ── Contact ── */''','''    /* ── Portfolio ── */
    .work-grid { list-style: none; display: grid; grid-template-columns: 1fr 1fr; gap: clamp(28px, 3vw, 48px) clamp(16px, 2vw, 32px); margin-bottom: clamp(32px, 4vw, 56px); }
    .work-card { display: block; color: var(--fg); text-decoration: none; }
    .work-thumb { display: block; aspect-ratio: 1; overflow: hidden; background: #f6f6f6; margin-bottom: 12px; }
    .work-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform 0.6s cubic-bezier(0.25, 0.46, 0.45, 0.94); }
    .work-chart { width: 100%; height: auto; display: block; }
    .work-chart text { font: 400 20px 'Sohne', Helvetica, Arial, sans-serif; fill: #0a0a0a; }
    .work-card:hover img { transform: scale(1.03); }
    .work-name { display: block; font-weight: 500; line-height: 1.35; }
    .work-sub { display: block; font-size: clamp(0.72rem, 0.85vw, 1rem); letter-spacing: 0.04em; color: var(--muted); }
    .work-back { display: inline-block; color: var(--fg); text-decoration: none; font-size: clamp(0.8rem, 0.95vw, 1.05rem); letter-spacing: 0.04em; margin-bottom: clamp(16px, 2vw, 28px); padding: 4px 0; }
    .work-back:hover, .work-next:hover .work-next-name { color: var(--muted); }
    .work-page .cv-name { margin-bottom: clamp(20px, 2.4vw, 36px); }
    .work-intro { display: grid; grid-template-columns: minmax(140px, 1fr) 2.4fr; gap: clamp(20px, 3vw, 48px); margin-bottom: clamp(32px, 4vw, 56px); }
    .work-meta { font-size: clamp(0.78rem, 0.9vw, 1rem); line-height: 1.5; }
    .work-meta div { margin-bottom: 12px; }
    .work-meta dt { color: var(--muted); letter-spacing: 0.04em; }
    .work-text p { font-size: clamp(0.92rem, 1.1vw, 1.25rem); line-height: 1.7; margin-bottom: 1em; }
    .work-figures { display: grid; grid-template-columns: 1fr 1fr; gap: clamp(24px, 3vw, 44px) clamp(12px, 1.5vw, 24px); align-items: start; }
    .work-figure { grid-column: 1 / -1; min-width: 0; }
    .work-figure.half { grid-column: auto; }
    .work-figure a { display: block; }
    .work-figure img { width: 100%; height: auto; display: block; }
    .work-figure figcaption { margin-top: 8px; font-size: clamp(0.72rem, 0.85vw, 1rem); letter-spacing: 0.04em; color: var(--muted); }
    .work-next { display: block; margin-top: clamp(40px, 5vw, 72px); padding-top: clamp(20px, 2.4vw, 32px); border-top: 1px solid #efefef; color: var(--fg); text-decoration: none; }
    .work-next-name { font-weight: 500; font-size: clamp(1.1rem, 1.5vw, 1.8rem); transition: color 0.2s ease; }

    /* ── Contact ── */''')
rep("      .cv-header { margin-top: 24px; }","      .cv-header { margin-top: 24px; }\n      .work-grid, .work-intro { grid-template-columns: 1fr; }\n      .work-chart text { font-size: 30px; }\n      .work-intro { display: flex; flex-direction: column-reverse; }")
open('index.html','w').write(s)
f=open('404.html').read()
a="/^\\/(bio|cv|writings|play|contact)$/"; assert f.count(a)==1
f=f.replace(a,"/^\\/(bio|cv|writings|play|contact|portfolio(\\/("+'|'.join(slugs)+"))?)$/").replace("(/bio, /cv, /writings, /play, /contact)","(/bio, /cv, /portfolio, ...)")
f=f.replace('      <a href="/cv">resume</a>\n','      <a href="/cv">resume</a>\n      <a href="/portfolio">portfolio</a>\n')
open('404.html','w').write(f)
