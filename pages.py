"""Builds one HTML file per page of the site from index.html, plus sitemap.xml and robots.txt.

Edit index.html, never the files listed in sitemap.xml that this script writes, then run:
    python3 pages.py
Every page is also written in Spanish under es/, with the text in es.json: "translate" holds
English and Spanish side by side, "same" lists names that stay as they are. The script stops
and lists any text of index.html that is in neither.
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
    'cota': f'Zoning rules turned into geometry by {AUTHOR}: what the law allows on real lots in New York, Japan, Europe and beyond, with the article behind each rule.',
    'writings': f'Theses and essays by {AUTHOR} on architecture and computation, to read online.',
    'play': f'Small interactive 3D toys by {AUTHOR}, to play with in the browser.',
    'contact': f'Write to {AUTHOR}, architect in Madrid.',
}
TITLE = {'cv': 'resume'}
NOTE = '<!-- Made by pages.py from index.html. Edit index.html instead. -->\n'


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


BOOK = json.loads(read('es.json'))
SAME = set(BOOK['same'])
missing = []


def spanish(text):
    """Spanish for one piece of plain text, keeping the spaces around it."""
    key = re.sub(r'\s+', ' ', text).strip()
    if key in SAME or not re.search(r'[^\W\d_]', key):
        return text
    found = BOOK['translate'].get(key)
    if found is None and ': ' in key:  # picture texts: "project: caption"
        name, caption = key.split(': ', 1)
        found = BOOK['translate'].get(caption[0].upper() + caption[1:]) if name in SAME else None
        if name in SAME and caption[0].upper() + caption[1:] in SAME:
            return text
        found = found and f'{name}: {found[0].lower() + found[1:]}'
    if not found:
        missing.append(key)
        return text
    before, after = re.match(r'\s*', text)[0], re.search(r'\s*$', text)[0]
    return ('' if found[0] in ',.;:' else before) + found + after


def spanish_words(value):
    return {k: spanish_words(v) for k, v in value.items()} if isinstance(value, dict) else spanish(value)


def translate(index):
    """The whole of index.html in Spanish, with its links to other pages under /es."""
    parts = re.split(r'(<!--.*?-->|<script.*?</script>|<style.*?</style>|<[^>]+>)', index, flags=re.S)
    for i, part in enumerate(parts):
        if not part.startswith('<'):
            text = html.unescape(part)
            new = spanish(text)
            if new != text:
                parts[i] = html.escape(new, quote=False)
        elif part.startswith('<script'):
            parts[i] = re.sub(r'(const words = )(\{.*?\n  \})(?=;)', lambda m: m[1] + json.dumps(
                spanish_words(json.loads(m[2])), ensure_ascii=False, indent=4).replace('\n', '\n  '), part, flags=re.S)
        elif not part.startswith(('<!--', '<style')):
            names = 'aria-label|alt|title|placeholder'
            if re.search(r'(description|:title|:alt)"', part) and part.startswith('<meta'):
                names = 'content'
            part = re.sub(rf'(\s(?:{names})=")([^"]+)"', lambda m: m[1] + html.escape(spanish(html.unescape(m[2]))) + '"', part)
            if 'data-page="' in part:
                part = part.replace('href="/', 'href="/es/')
            parts[i] = part
    if missing:
        sys.exit('Not in es.json:\n' + '\n'.join(dict.fromkeys(missing)))
    page = swap(''.join(parts), '<html lang="en">', '<html lang="es">')
    page = swap(page, f'<link rel="canonical" href="{SITE}">', f'<link rel="canonical" href="{SITE}es/">')
    page = swap(page, f'<meta property="og:url" content="{SITE}">', f'<meta property="og:url" content="{SITE}es/">')
    page = page.replace(' aria-label="English" aria-current="true"', ' aria-label="English"')
    return page.replace(' aria-label="Español"', ' aria-label="Español" aria-current="true"')


def summary(section, say):
    """Type, place and year, then as much of the first paragraph as fits."""
    facts = dict(re.findall(r'<dt>(.*?)</dt><dd>(.*?)</dd>', section))
    lead = ', '.join(plain(facts[k]) for k in map(say, ('type', 'place', 'year')) if k in facts) + '. '
    para = plain(re.search(r'<div class="work-text">\s*<p>(.*?)</p>', section, re.S)[1])
    room, out = 200 - len(lead), ''
    for sentence in re.findall(r'\S.*?[.!?](?=\s|$)', para):
        if len(out) + len(sentence) > room:
            break
        out = (out + ' ' + sentence).strip()
    return lead + (out or para[:room].rsplit(' ', 1)[0].rstrip(',;:') + '…')


def build(index, folder, say):
    """Write one page per section of index into folder ('' or 'es/'); returns their names."""
    base_url = SITE + folder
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
        title = plain(re.search(r'<h1[^>]*>(.*?)</h1>', section, re.S)[1]) if work else say(TITLE.get(pid, pid))
        text = summary(section, say) if work else say(TEXT[pid])
        e = lambda s: html.escape(s, quote=True)
        page = index[:first] + section.replace('class="page', 'class="page active', 1) + index[last:]
        page = swap(page, '<title>kempff/seleme</title>', f'<title>{e(title)} – {NAME}</title>')
        page = page.replace(f'content="{base}"', f'content="{e(text)}"').replace(f'content="{head_title}"', f'content="{e(title)} – {NAME}"')
        page = swap(page, f'<link rel="canonical" href="{base_url}">', f'<link rel="canonical" href="{base_url}{pid}">')
        page = swap(page, f'<meta property="og:url" content="{base_url}">', f'<meta property="og:url" content="{base_url}{pid}">')
        page = re.sub(rf'(<link rel="alternate" hreflang="[^"]+" href="{SITE}(?:es/)?)"', rf'\g<1>{pid}"', page)
        page = re.sub(r'(<a href="/(?:es/)?)" data-lang', rf'\g<1>{pid}" data-lang', page)
        nav = pid.split('/')[0]
        page = swap(page, f'id="nav-{nav}" data-page="{nav}"', f'id="nav-{nav}" data-page="{nav}" aria-current="page"')
        picture = f"assets/share/{pid.split('/')[-1]}.jpg"
        if os.path.exists(os.path.join(ROOT, picture)):
            page = page.replace(f'{SITE}assets/og-image.png', SITE + picture)
            page = re.sub(r'(<meta property="og:image:alt" content=")[^"]*', lambda x: x[1] + e(title), page)
        elif work:
            sys.exit(f'missing {picture}')
        if work:
            year = re.search(rf'<dt>{say("year")}</dt><dd>(.*?)</dd>', section)
            data = {'@context': 'https://schema.org', '@type': 'CreativeWork', 'name': title, 'url': base_url + pid,
                    'description': text, 'inLanguage': 'es' if folder else 'en', 'image': SITE + picture,
                    'isPartOf': {'@type': 'WebSite', 'name': NAME, 'url': SITE}}
            if year:
                data['dateCreated'] = plain(year[1])[-4:]
            page = swap(page, '</head>', f'  <script type="application/ld+json">{json.dumps(data, ensure_ascii=False)}</script>\n</head>')
        if pid != 'play':  # the toys only load where they are used
            page = re.sub(r'<script type="module" src="/play\.js[^\n]*\n', '', page)
        page = swap(page, '<!DOCTYPE html>\n', f'<!DOCTYPE html>\n{NOTE}')
        write(folder + pid + '.html', page)
        made.append(pid)

    # Pages whose section has been removed from index.html
    works = os.path.join(ROOT, folder, 'portfolio')
    for f in os.listdir(works):
        if f.endswith('.html') and 'portfolio/' + f[:-5] not in made:
            os.remove(os.path.join(works, f))
    return made


def main():
    index = read('index.html')
    made = build(index, '', lambda text: text)
    index = translate(index)
    build(index, 'es/', spanish)
    if missing:
        sys.exit('Not in es.json:\n' + '\n'.join(missing))
    write('es/index.html', swap(index, '<!DOCTYPE html>\n', f'<!DOCTYPE html>\n{NOTE}'))

    routes = re.search(r"portfolio\(\\/\(([^)]+)\)\)", read('404.html'))
    if not routes or set(routes[1].split('|')) != {p.split('/')[1] for p in made if '/' in p}:
        sys.exit('404.html lists other projects than index.html')

    urls = [''] + made + ['es/'] + ['es/' + p for p in made] + ['midtown/', 'mite/', 'topo/']
    write('sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
          + ''.join(f'  <url><loc>{SITE}{u}</loc></url>\n' for u in urls) + '</urlset>\n')
    write('robots.txt', f'User-agent: *\nAllow: /\n\nSitemap: {SITE}sitemap.xml\n')
    print(f'{len(made)} pages in each language')


main()
