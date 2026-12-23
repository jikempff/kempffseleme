"""Builds one HTML file per page of the site from index.html, plus sitemap.xml and robots.txt.

Edit index.html, never the files listed in sitemap.xml that this script writes, then run:
    python3 pages.py
Only the standard library is used. Share pictures live in assets/share (1200 x 630).
"""
import html
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
SITE = 'https://kempffsele.me/'
NAME = 'kempff/seleme'
AUTHOR = 'José I. Kempff Seleme'
TEXT = {
    'bio': f'{AUTHOR} is an architect from Santa Cruz de la Sierra, Bolivia, working at Foster + Partners in Madrid, between architecture and computation.',
    'cv': f'Resume of {AUTHOR}, licensed architect at Foster + Partners in Madrid, with an MSc in Architectural Computation from the Bartlett, UCL.',
    'portfolio': f'Projects by {AUTHOR}: museums, pavilions, zoning and daylight in Midtown Manhattan, and asymptotic gridshells.',
    'computation': f'Computational design by {AUTHOR}: zoning and daylight in 3D, Mite for gridshells in Grasshopper, evolutionary search and BIM.',
    'writings': f'Theses and essays by {AUTHOR} on architecture and computation, to read online.',
    'play': f'Small interactive 3D toys by {AUTHOR}, to play with in the browser.',
    'contact': f'Write to {AUTHOR}, architect in Madrid.',
}
TITLE = {'cv': 'resume'}


def read(name):
    with open(os.path.join(ROOT, name), encoding='utf-8') as f:
        return f.read()


def write(name, text):
    path = os.path.join(ROOT, name)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(text)


def plain(fragment):
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', fragment))).strip()


def swap(text, old, new):
    if text.count(old) != 1:
        sys.exit(f'expected once, found {text.count(old)}: {old[:80]}')
    return text.replace(old, new)


def summary(section):
    """Type, place and year, then as much of the first paragraph as fits."""
    facts = dict(re.findall(r'<dt>(.*?)</dt><dd>(.*?)</dd>', section))
    lead = ', '.join(plain(facts[k]) for k in ('type', 'place', 'year') if k in facts) + '. '
    para = plain(re.search(r'<div class="work-text">\s*<p>(.*?)</p>', section, re.S)[1])
    room, out = 200 - len(lead), ''
    for sentence in re.findall(r'\S.*?[.!?](?=\s|$)', para):
        if len(out) + len(sentence) > room:
            break
        out = (out + ' ' + sentence).strip()
    return lead + (out or para[:room].rsplit(' ', 1)[0].rstrip(',;:') + '…')


def main():
    index = read('index.html')
    sections = {m[1]: m for m in re.finditer(r'    <section class="page[^"]*" id="([^"]+)".*?</section>\n', index, re.S)}
    first, last = index.index('    <section class="page'), max(m.end() for m in sections.values())
    base = re.search(r'<meta name="description" content="([^"]+)">', index)[1]
    head_title = re.search(r'<meta property="og:title" content="([^"]+)">', index)[1]
    made = []
    for pid, m in sections.items():
        if pid == 'home':
            continue
        work = pid.startswith('portfolio/')
        section = m[0]
        title = TITLE.get(pid) or (plain(re.search(r'<h1[^>]*>(.*?)</h1>', section, re.S)[1]) if work else pid)
        text = summary(section) if work else TEXT[pid]
        e = lambda s: html.escape(s, quote=True)
        page = index[:first] + section.replace('class="page', 'class="page active', 1) + index[last:]
        page = swap(page, '<title>kempff/seleme</title>', f'<title>{e(title)} · {NAME}</title>')
        page = page.replace(f'content="{base}"', f'content="{e(text)}"').replace(f'content="{head_title}"', f'content="{e(title)} · {NAME}"')
        page = swap(page, f'<link rel="canonical" href="{SITE}">', f'<link rel="canonical" href="{SITE}{pid}">')
        page = swap(page, f'<meta property="og:url" content="{SITE}">', f'<meta property="og:url" content="{SITE}{pid}">')
        nav = pid.split('/')[0]
        page = swap(page, f'id="nav-{nav}" data-page="{nav}"', f'id="nav-{nav}" data-page="{nav}" aria-current="page"')
        picture = f"assets/share/{pid.split('/')[-1]}.jpg"
        if os.path.exists(os.path.join(ROOT, picture)):
            page = page.replace(f'{SITE}assets/og-image.png', SITE + picture)
            page = re.sub(r'(<meta property="og:image:alt" content=")[^"]*', lambda x: x[1] + e(title), page)
        elif work:
            sys.exit(f'missing {picture}')
        if work:
            year = re.search(r'<dt>year</dt><dd>(.*?)</dd>', section)
            data = {'@context': 'https://schema.org', '@type': 'CreativeWork', 'name': title, 'url': SITE + pid,
                    'description': text, 'image': SITE + picture,
                    'isPartOf': {'@type': 'WebSite', 'name': NAME, 'url': SITE}}
            if year:
                data['dateCreated'] = plain(year[1])[-4:]
            page = swap(page, '</head>', f'  <script type="application/ld+json">{json.dumps(data, ensure_ascii=False)}</script>\n</head>')
        if pid != 'play':  # the toys only load where they are used
            page = re.sub(r'<script type="module" src="/play\.js[^\n]*\n', '', page)
        page = swap(page, '<!DOCTYPE html>\n', f'<!DOCTYPE html>\n<!-- Made by pages.py from index.html. Edit index.html instead. -->\n')
        write(pid + '.html', page)
        made.append(pid)

    # Pages whose section has been removed from index.html
    folder = os.path.join(ROOT, 'portfolio')
    for f in os.listdir(folder):
        if f.endswith('.html') and 'portfolio/' + f[:-5] not in made:
            os.remove(os.path.join(folder, f))
    routes = re.search(r"portfolio\(\\/\(([^)]+)\)\)", read('404.html'))
    if not routes or set(routes[1].split('|')) != {p.split('/')[1] for p in made if '/' in p}:
        sys.exit('404.html lists other projects than index.html')

    urls = [''] + made + ['midtown/', 'mite/']
    write('sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
          + ''.join(f'  <url><loc>{SITE}{u}</loc></url>\n' for u in urls) + '</urlset>\n')
    write('robots.txt', f'User-agent: *\nAllow: /\n\nSitemap: {SITE}sitemap.xml\n')
    print(f'{len(made)} pages')


main()
