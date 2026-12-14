# Gera index.html (link do claude.ai) e deploy/index.html (Netlify, com doctype e viewport de celular).
import pathlib
d=pathlib.Path(__file__).parent
s=(d/'src.html').read_text()
for k,f in [('__LOGO__','logo'),('__MF__','m_front'),('__MTQ__','m_tq'),('__MS__','m_side'),('__MB__','m_back')]:
    s=s.replace(k,'data:image/png;base64,'+(d/(f+'.b64')).read_text().strip())
(d/'index.html').write_text(s)
head=('<!doctype html>\n<html lang="pt-BR">\n<meta charset="utf-8">\n'
      '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n'
      '<meta name="apple-mobile-web-app-status-bar-style" content="default">\n<meta name="mobile-web-app-capable" content="yes">\n')
(d/'deploy'/'index.html').write_text(head+s)
print('ok')
