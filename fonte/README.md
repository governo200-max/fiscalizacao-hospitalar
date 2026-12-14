# Código-fonte — Fiscalização Hospitalar

- `src.html`: código do app (HTML/CSS/JS), com marcadores `__LOGO__`, `__MF__`, `__MTQ__`, `__MS__`, `__MB__` no lugar das imagens.
- `build.py`: gera `index.html` (versão para o link do claude.ai) e `deploy/index.html` (versão publicada, com viewport de celular). Rode `python3 build.py` dentro desta pasta.
- `*.b64` / `*.png`: logo e sprites do assistente Dr. Fisco.
- `sw.js`, `manifest.webmanifest`, `icon-*.png`: arquivos do app instalável (PWA).
- `deploy/netlify.toml`, `deploy/robots.txt`: cabeçalhos de segurança e bloqueio de buscadores usados na hospedagem.
- `exemplos/`: PDFs de teste **fictícios** (nenhum dado real de paciente).

Para publicar no GitHub Pages: rode o build e copie `deploy/index.html` para a raiz da branch `main`/`gh-pages`.
