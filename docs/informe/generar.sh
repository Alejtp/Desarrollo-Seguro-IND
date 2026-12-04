#!/usr/bin/env bash
# Genera docs/informe/Informe_Tecnico_Eval4_AlejandroTapia.pdf desde INFORME.md
set -euo pipefail
cd "$(dirname "$0")"
python3 - <<'PY'
import re
md=open('INFORME.md').read()
idx=open('../evidencia/INDICE.md').read().split('\n',2)[2]
md=md.replace('__INDICE__', idx.strip())
open('/tmp/informe_final.md','w').write(md)
PY
pandoc /tmp/informe_final.md -s --toc --toc-depth=2 -c informe.css --embed-resources \
  --resource-path=.:../evidencia --metadata lang=es -o /tmp/informe.html
python3 - <<'PY'
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg=b.new_page(); pg.goto("file:///tmp/informe.html"); pg.wait_for_timeout(800)
    pg.pdf(path="Informe_Tecnico_Eval4_AlejandroTapia.pdf", format="A4", print_background=True,
      display_header_footer=True, header_template="<span></span>",
      footer_template='<div style="font-size:8px;width:100%;text-align:center;color:#888">Informe técnico Eval. 4 · Alejandro Tapia · <span class="pageNumber"></span>/<span class="totalPages"></span></div>',
      margin={"top":"15mm","bottom":"17mm","left":"14mm","right":"14mm"})
    b.close()
PY
echo "PDF generado"
